#!/usr/bin/env node
import { mkdir, readFile, rename, stat, writeFile, appendFile } from 'node:fs/promises'
import path from 'node:path'

const API = 'https://characters.opengame.io/v1'
const CDN = 'https://characters.opengame.io'
const CATALOGUE_URL = `${CDN}/catalogue.json`
const LICENSE_NOTE =
  'License: Free to use in your own games (including commercial), no credit needed. Do not redistribute characters or animations as a pack or library.'

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token.startsWith('--')) {
      const key = token.slice(2)
      const next = argv[i + 1]
      if (!next || next.startsWith('--')) {
        flags[key] = true
      } else {
        flags[key] = next
        i++
      }
    } else {
      positional.push(token)
    }
  }
  return { positional, flags }
}

function fmtBytes(n) {
  if (!n || n <= 0) return '?'
  if (n >= 1048576) return `${(n / 1048576).toFixed(2)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return res.json()
}

async function saveBinary(url, destPath) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await mkdir(path.dirname(destPath), { recursive: true })
  await writeFile(destPath, buf)
  console.log(`Saved ${destPath} (${fmtBytes(buf.length)})`)
}

function printHelp() {
  console.log(`OpenGame GCD Downloader (saves to gitignored downloads/gcd/ by default)

Usage:
  node scripts/gcd-download.mjs types
  node scripts/gcd-download.mjs search [query] [--style s] [--genre g] [--role r] [--body b] [--istra] [--sort best|detail|az] [--limit 12]
  node scripts/gcd-download.mjs character <id> [--variant small|plain|animated|fbx] [--turnarounds] [--out downloads/gcd]
  node scripts/gcd-download.mjs animations [--q query] [--group name] [--download id] [--out downloads/gcd]
  node scripts/gcd-download.mjs pose <anim-id> [--frame peak|0..1] [--out downloads/gcd]
  node scripts/gcd-download.mjs sync-all [--variant small|plain] [--concurrency 8] [--skip-chars] [--skip-thumbs] [--limit N] [--out downloads/gcd]

${LICENSE_NOTE}`)
}

async function fileReady(destPath, expectedBytes = 0) {
  try {
    const s = await stat(destPath)
    if (!s.isFile() || s.size <= 0) return false
    if (expectedBytes > 0 && s.size !== expectedBytes) return false
    return true
  } catch {
    return false
  }
}

async function downloadAtomic(url, destPath, expectedBytes = 0, retries = 3) {
  if (await fileReady(destPath, expectedBytes)) return { skipped: true, bytes: expectedBytes }
  await mkdir(path.dirname(destPath), { recursive: true })
  const partPath = `${destPath}.part`
  let lastErr = null
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length <= 0) throw new Error('Empty response')
      await writeFile(partPath, buf)
      await rename(partPath, destPath)
      return { skipped: false, bytes: buf.length }
    } catch (err) {
      lastErr = err
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt - 1)))
      }
    }
  }
  throw lastErr || new Error(`Failed downloading ${url}`)
}

async function extractPeakPoseFromGlb(buf, id, name, T, GLTFLoader) {
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  const gltf = await new GLTFLoader().parseAsync(ab, '')
  const clip = gltf.animations?.[0]
  if (!clip) throw new Error('No animation clip found in GLB')

  const nodes = []
  const tracked = new Set()
  for (const tr of clip.tracks) {
    const dot = tr.name.lastIndexOf('.')
    if (dot > 0) tracked.add(tr.name.slice(0, dot))
  }
  gltf.scene.traverse((o) => {
    if (o.name && (tracked.has(o.name) || tracked.has(T.PropertyBinding.sanitizeNodeName(o.name)))) {
      nodes.push(o)
    }
  })
  const restQuats = nodes.map((n) => n.quaternion.clone())
  const restPos = nodes.map((n) => n.position.clone())
  const duration = Math.max(clip.duration, 1 / 30)
  const frames = Math.max(2, Math.round(duration * 30) + 1)
  const mixer = new T.AnimationMixer(gltf.scene)
  const action = mixer.clipAction(clip)
  action.setLoop(T.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()

  let bestScore = -1
  let bestTime = 0
  let bestQuats = []
  let bestPos = []
  for (let f = 0; f < frames; f++) {
    const t = f === frames - 1 ? duration : (f / (frames - 1)) * duration
    mixer.setTime(t)
    let score = 0
    for (let i = 0; i < nodes.length; i++) {
      const d = Math.min(1, Math.abs(nodes[i].quaternion.dot(restQuats[i])))
      score += 2 * Math.acos(d)
    }
    if (score > bestScore) {
      bestScore = score
      bestTime = t
      bestQuats = nodes.map((n) => n.quaternion.clone())
      bestPos = nodes.map((n) => n.position.clone())
    }
  }

  const rotations = {}
  const positions = {}
  const inv = new T.Quaternion()
  const euler = new T.Euler()
  nodes.forEach((n, i) => {
    const key = T.PropertyBinding.sanitizeNodeName(n.name)
    inv.copy(restQuats[i]).invert().multiply(bestQuats[i])
    euler.setFromQuaternion(inv, 'XYZ')
    const deg = [
      Number(T.MathUtils.radToDeg(euler.x).toFixed(2)),
      Number(T.MathUtils.radToDeg(euler.y).toFixed(2)),
      Number(T.MathUtils.radToDeg(euler.z).toFixed(2)),
    ]
    if (Math.abs(deg[0]) > 1e-3 || Math.abs(deg[1]) > 1e-3 || Math.abs(deg[2]) > 1e-3) {
      rotations[key] = deg
    }
    if (/hips$/i.test(key)) {
      const dp = bestPos[i].clone().sub(restPos[i])
      if (dp.length() > 1e-4) {
        positions[key] = [Number(dp.x.toFixed(5)), Number(dp.y.toFixed(5)), Number(dp.z.toFixed(5))]
      }
    }
  })
  return {
    payload: {
      id: `gcd_${id}`,
      name,
      rotations,
      ...(Object.keys(positions).length ? { positions } : {}),
    },
    bestTime,
    duration,
  }
}

async function runPool(items, concurrency, worker) {
  let cursor = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++
      await worker(items[idx], idx)
    }
  })
  await Promise.all(runners)
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2))
  const cmd = positional[0]
  if (!cmd || flags.help || cmd === 'help') {
    printHelp()
    return
  }

  const outBase = String(flags.out || path.join('downloads', 'gcd'))

  if (cmd === 'types') {
    const data = await fetchJson(`${API}/types`)
    console.log(`OpenGame GCD: ${data.characters} characters, ${data.animations} animations, ${data.istra} Istra`)
    for (const k of ['style', 'genre', 'role', 'body']) {
      console.log(`\n${k}:`)
      for (const opt of data[k] || []) {
        console.log(`  ${opt.key.padEnd(20)} ${opt.label} (${opt.characters})`)
      }
    }
    return
  }

  if (cmd === 'search') {
    const params = new URLSearchParams()
    const q = positional.slice(1).join(' ').trim() || (typeof flags.q === 'string' ? flags.q : '')
    if (q) params.set('q', q)
    for (const k of ['style', 'genre', 'role', 'body', 'sort', 'limit', 'offset']) {
      if (typeof flags[k] === 'string') params.set(k, flags[k])
    }
    if (!params.has('limit')) params.set('limit', '12')
    if (flags.istra) params.set('istra', '1')
    const data = await fetchJson(`${API}/characters?${params.toString()}`)
    console.log(`Showing ${data.results.length} of ${data.total} characters`)
    for (const c of data.results) {
      const meta = [...(c.art_styles || []), ...(c.genres || [])].slice(0, 2).join(', ')
      console.log(`  ${c.id.padEnd(36)} ${c.name} [${meta}]`)
    }
    return
  }

  if (cmd === 'character') {
    const id = positional[1]
    if (!id) throw new Error('Missing character id. Example: npm run gcd -- character istra-gale-of-observatory')
    const variant = String(flags.variant || 'small')
    const detail = await fetchJson(`${API}/characters/${encodeURIComponent(id)}`)
    const dir = path.join(outBase, detail.id)

    if (variant === 'fbx') {
      if (!detail.fbx?.zip) throw new Error('FBX zip not available for this character')
      await saveBinary(detail.fbx.zip, path.join(dir, `${detail.id}_fbx.zip`))
    } else if (variant === 'animated') {
      const url = detail.model_with_animations?.glb || detail.small?.with_animations?.glb
      if (!url) throw new Error('Animated GLB not available for this character')
      await saveBinary(url, path.join(dir, `${detail.id}_animated.glb`))
    } else if (variant === 'plain') {
      await saveBinary(detail.model.glb, path.join(dir, `${detail.id}.glb`))
    } else {
      const url = detail.small?.glb || detail.model.glb
      await saveBinary(url, path.join(dir, `${detail.id}.glb`))
    }

    if (flags.turnarounds && detail.pictures) {
      for (const pose of ['t-pose', 'a-pose']) {
        const set = detail.pictures[pose]
        if (!set) continue
        for (const side of ['front', 'left', 'back', 'right']) {
          const url = set[side]?.image_1024 || set[side]?.image
          if (!url) continue
          await saveBinary(url, path.join(dir, `${pose}_${side}.webp`))
        }
      }
    }
    console.log(`\n${LICENSE_NOTE}`)
    return
  }

  if (cmd === 'animations') {
    const data = await fetchJson(`${API}/animations?limit=200`)
    let list = data.results || []
    if (typeof flags.group === 'string') {
      const g = flags.group.toLowerCase()
      list = list.filter((a) => a.group.toLowerCase().includes(g))
    }
    if (typeof flags.q === 'string') {
      const q = flags.q.toLowerCase()
      list = list.filter((a) => a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q))
    }
    if (typeof flags.download === 'string') {
      const target = (data.results || []).find((a) => a.id === flags.download)
      if (!target) throw new Error(`Animation not found: ${flags.download}`)
      const ext = flags.fbx ? 'fbx' : 'glb'
      await saveBinary(target[ext], path.join(outBase, 'animations', `${target.id}.${ext}`))
      console.log(`\n${LICENSE_NOTE}`)
      return
    }
    console.log(`Found ${list.length} animations (groups: ${data.groups.join(', ')})`)
    for (const a of list) {
      console.log(`  ${a.id.padEnd(28)} ${a.name.padEnd(28)} ${a.group.padEnd(18)} ${a.seconds.toFixed(2)}s ${fmtBytes(a.bytes)}`)
    }
    return
  }

  if (cmd === 'pose') {
    const animId = positional[1]
    if (!animId) throw new Error('Missing animation id. Example: npm run gcd -- pose sword_and_shield_idle')
    const data = await fetchJson(`${API}/animations?limit=200`)
    const target = (data.results || []).find((a) => a.id === animId)
    if (!target) throw new Error(`Animation not found: ${animId}`)
    const res = await fetch(target.glb)
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${target.glb}`)
    const buf = await res.arrayBuffer()
    const T = await import('three')
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
    const gltf = await new GLTFLoader().parseAsync(buf, '')
    const clip = gltf.animations?.[0]
    if (!clip) throw new Error('No animation clip found in GLB')

    const nodes = []
    const tracked = new Set()
    for (const tr of clip.tracks) {
      const dot = tr.name.lastIndexOf('.')
      if (dot > 0) tracked.add(tr.name.slice(0, dot))
    }
    gltf.scene.traverse((o) => {
      if (o.name && (tracked.has(o.name) || tracked.has(T.PropertyBinding.sanitizeNodeName(o.name)))) {
        nodes.push(o)
      }
    })
    const restQuats = nodes.map((n) => n.quaternion.clone())
    const restPos = nodes.map((n) => n.position.clone())
    const duration = Math.max(clip.duration, 1 / 30)
    const frames = Math.max(2, Math.round(duration * 30) + 1)
    const mixer = new T.AnimationMixer(gltf.scene)
    const action = mixer.clipAction(clip)
    action.setLoop(T.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()

    const frameArg = flags.frame === undefined || flags.frame === true ? 'peak' : String(flags.frame)
    let bestTime = 0
    let bestQuats = []
    let bestPos = []
    if (frameArg === 'peak') {
      let bestScore = -1
      for (let f = 0; f < frames; f++) {
        const t = f === frames - 1 ? duration : (f / (frames - 1)) * duration
        mixer.setTime(t)
        let score = 0
        for (let i = 0; i < nodes.length; i++) {
          const d = Math.min(1, Math.abs(nodes[i].quaternion.dot(restQuats[i])))
          score += 2 * Math.acos(d)
        }
        if (score > bestScore) {
          bestScore = score
          bestTime = t
          bestQuats = nodes.map((n) => n.quaternion.clone())
          bestPos = nodes.map((n) => n.position.clone())
        }
      }
    } else {
      const pct = Math.max(0, Math.min(1, Number(frameArg)))
      if (!Number.isFinite(pct)) throw new Error('Invalid --frame value. Use "peak" or a number between 0 and 1.')
      bestTime = pct * duration
      mixer.setTime(bestTime)
      bestQuats = nodes.map((n) => n.quaternion.clone())
      bestPos = nodes.map((n) => n.position.clone())
    }

    const rotations = {}
    const positions = {}
    const inv = new T.Quaternion()
    const euler = new T.Euler()
    nodes.forEach((n, i) => {
      const key = T.PropertyBinding.sanitizeNodeName(n.name)
      inv.copy(restQuats[i]).invert().multiply(bestQuats[i])
      euler.setFromQuaternion(inv, 'XYZ')
      const deg = [
        Number(T.MathUtils.radToDeg(euler.x).toFixed(2)),
        Number(T.MathUtils.radToDeg(euler.y).toFixed(2)),
        Number(T.MathUtils.radToDeg(euler.z).toFixed(2)),
      ]
      if (Math.abs(deg[0]) > 1e-3 || Math.abs(deg[1]) > 1e-3 || Math.abs(deg[2]) > 1e-3) {
        rotations[key] = deg
      }
      if (/hips$/i.test(key)) {
        const dp = bestPos[i].clone().sub(restPos[i])
        if (dp.length() > 1e-4) {
          positions[key] = [Number(dp.x.toFixed(5)), Number(dp.y.toFixed(5)), Number(dp.z.toFixed(5))]
        }
      }
    })

    const payload = {
      id: `gcd_${target.id}`,
      name: target.name,
      rotations,
      ...(Object.keys(positions).length ? { positions } : {}),
    }
    const destPath = path.join(outBase, 'poses', `${target.id}.pose.json`)
    await mkdir(path.dirname(destPath), { recursive: true })
    await writeFile(destPath, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    console.log(
      `Saved ${destPath} (${Object.keys(rotations).length} bones @ ${bestTime.toFixed(2)}s / ${duration.toFixed(2)}s)`,
    )
    console.log(`\n${LICENSE_NOTE}`)
    return
  }

  if (cmd === 'sync-all') {
    const variant = String(flags.variant || 'small')
    const concurrency = Math.max(1, Math.min(16, Number(flags.concurrency || 8)))
    const skipChars = Boolean(flags['skip-chars'])
    const skipThumbs = Boolean(flags['skip-thumbs'])
    const limit = flags.limit ? Math.max(1, Number(flags.limit)) : 0
    const errLog = path.join(outBase, 'errors.log')
    const manifestPath = path.join(outBase, 'manifest.json')
    const catPath = path.join(outBase, 'catalogue.json')

    await mkdir(outBase, { recursive: true })
    console.log(`Fetching catalogue.json from ${CATALOGUE_URL}...`)
    const catRes = await fetch(CATALOGUE_URL)
    if (!catRes.ok) throw new Error(`HTTP ${catRes.status} fetching catalogue.json`)
    const catText = await catRes.text()
    await writeFile(`${catPath}.part`, catText, 'utf8')
    await rename(`${catPath}.part`, catPath)
    const catalogue = JSON.parse(catText)

    const allAnims = catalogue.animations || []
    const allChars = limit ? (catalogue.characters || []).slice(0, limit) : catalogue.characters || []

    const counts = {
      downloadedAnimations: 0,
      downloadedPoses: 0,
      downloadedThumbnails: 0,
      downloadedCharacters: 0,
      errors: 0,
    }

    const writeManifest = async () => {
      const m = {
        updatedAt: new Date().toISOString(),
        variant,
        totalCharacters: (catalogue.characters || []).length,
        targetCharacters: skipChars ? 0 : allChars.length,
        downloadedCharacters: counts.downloadedCharacters,
        totalAnimations: allAnims.length,
        downloadedAnimations: counts.downloadedAnimations,
        totalPoses: allAnims.length,
        downloadedPoses: counts.downloadedPoses,
        totalThumbnails: skipThumbs ? 0 : allChars.length,
        downloadedThumbnails: counts.downloadedThumbnails,
        errors: counts.errors,
      }
      await writeFile(`${manifestPath}.part`, JSON.stringify(m, null, 2) + '\n', 'utf8')
      await rename(`${manifestPath}.part`, manifestPath)
    }

    const logErr = async (msg) => {
      counts.errors++
      await appendFile(errLog, `[${new Date().toISOString()}] ${msg}\n`, 'utf8')
    }

    // 1. Download all 168 animations + extract 168 peak poses
    console.log(`Syncing ${allAnims.length} animations + extracting peak poses...`)
    const T = await import('three')
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
    await runPool(allAnims, Math.min(concurrency, 8), async (a) => {
      const animPath = path.join(outBase, 'animations', `${a.i}.glb`)
      const posePath = path.join(outBase, 'poses', `${a.i}.pose.json`)
      const animUrl = `${CDN}/a/${a.i}.${a.h}.glb?via=api`
      try {
        await downloadAtomic(animUrl, animPath, a.z || 0)
        counts.downloadedAnimations++
        if (!(await fileReady(posePath))) {
          const buf = await readFile(animPath)
          const { payload } = await extractPeakPoseFromGlb(buf, a.i, a.n, T, GLTFLoader)
          await mkdir(path.dirname(posePath), { recursive: true })
          await writeFile(`${posePath}.part`, JSON.stringify(payload, null, 2) + '\n', 'utf8')
          await rename(`${posePath}.part`, posePath)
        }
        counts.downloadedPoses++
      } catch (err) {
        await logErr(`anim ${a.i}: ${err?.message || err}`)
      }
    })
    await writeManifest()
    console.log(
      `Animations ready: ${counts.downloadedAnimations}/${allAnims.length}, Poses ready: ${counts.downloadedPoses}/${allAnims.length}`,
    )

    // 2. Download character thumbnails (480px WebP)
    if (!skipThumbs && allChars.length) {
      console.log(`Syncing ${allChars.length} character thumbnails...`)
      let done = 0
      await runPool(allChars, Math.min(concurrency * 2, 12), async (c) => {
        if (!c.k) return
        const thumbPath = path.join(outBase, 'thumbnails', `${c.i}.webp`)
        const thumbUrl = `${CDN}/i/${c.i}/t-front.${c.k}.480.webp`
        try {
          await downloadAtomic(thumbUrl, thumbPath, 0)
          counts.downloadedThumbnails++
        } catch (err) {
          await logErr(`thumb ${c.i}: ${err?.message || err}`)
        }
        done++
        if (done % 250 === 0 || done === allChars.length) {
          console.log(`  Thumbnails: ${done}/${allChars.length} (ok: ${counts.downloadedThumbnails})`)
          await writeManifest()
        }
      })
    }

    // 3. Download character GLBs (small or plain)
    if (!skipChars && allChars.length) {
      const estBytes = allChars.reduce(
        (s, c) => s + (variant === 'plain' ? c.u?.[1] || 0 : c.z || 0),
        0,
      )
      console.log(
        `Syncing ${allChars.length} characters (${variant}, ~${(estBytes / 1073741824).toFixed(2)} GB, concurrency=${concurrency})...`,
      )
      let done = 0
      let dlBytes = 0
      await runPool(allChars, concurrency, async (c) => {
        const dest = path.join(outBase, 'characters', `${c.i}.glb`)
        const hash = variant === 'plain' ? c.u?.[0] : c.m
        const expected = variant === 'plain' ? c.u?.[1] || 0 : c.z || 0
        if (!hash) {
          await logErr(`char ${c.i}: missing hash for ${variant}`)
          return
        }
        const url = variant === 'plain'
          ? `${CDN}/p/${c.i}.${hash}.glb?via=api`
          : `${CDN}/m/${c.i}.${hash}.glb?via=api`
        try {
          const r = await downloadAtomic(url, dest, expected)
          if (!r.skipped) dlBytes += r.bytes
          counts.downloadedCharacters++
        } catch (err) {
          await logErr(`char ${c.i}: ${err?.message || err}`)
        }
        done++
        if (done % 50 === 0 || done === allChars.length) {
          console.log(
            `  Characters: ${done}/${allChars.length} (ok: ${counts.downloadedCharacters}, new: ${(dlBytes / 1048576).toFixed(1)} MB, errors: ${counts.errors})`,
          )
          await writeManifest()
        }
      })
    }

    await writeManifest()
    console.log(`\nSync complete -> ${manifestPath}`)
    console.log(`Errors: ${counts.errors}${counts.errors ? ` (see ${errLog})` : ''}`)
    console.log(`\n${LICENSE_NOTE}`)
    return
  }

  printHelp()
  process.exitCode = 1
}

main().catch((err) => {
  console.error(err.message || err)
  process.exitCode = 1
})
