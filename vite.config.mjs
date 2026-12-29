import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import fs from 'node:fs'
import path from 'node:path'

const GCD_LOCAL_ROOT = path.resolve(process.cwd(), 'downloads/gcd')
const BUCKETS = new Set(['characters', 'animations', 'poses', 'thumbnails'])
const MIME = {
  '.glb': 'model/gltf-binary',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
}

function listIds(dir, suffix) {
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(suffix) && !name.endsWith('.part'))
      .map((name) => name.slice(0, -suffix.length))
  } catch {
    return []
  }
}

// Dev-server-only middleware serving gitignored downloads/gcd/ locally.
// Never bundled into production dist/index.html.
function localGcdPlugin() {
  return {
    name: 'local-gcd-bridge',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = (req.url || '').split('?')[0]
        if (!rawUrl.startsWith('/__gcd_local__/')) return next()
        const rel = rawUrl.slice('/__gcd_local__/'.length)

        if (rel === 'status') {
          const hasCat = fs.existsSync(path.join(GCD_LOCAL_ROOT, 'catalogue.json'))
          const characters = listIds(path.join(GCD_LOCAL_ROOT, 'characters'), '.glb')
          const animations = listIds(path.join(GCD_LOCAL_ROOT, 'animations'), '.glb')
          const poses = listIds(path.join(GCD_LOCAL_ROOT, 'poses'), '.pose.json')
          const thumbnails = listIds(path.join(GCD_LOCAL_ROOT, 'thumbnails'), '.webp')
          const available = hasCat || characters.length > 0 || animations.length > 0 || poses.length > 0
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ available, catalogue: hasCat, characters, animations, poses, thumbnails }))
          return
        }

        if (rel === 'catalogue.json') {
          const file = path.join(GCD_LOCAL_ROOT, 'catalogue.json')
          if (!fs.existsSync(file)) {
            res.statusCode = 404
            res.end('Not found')
            return
          }
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          fs.createReadStream(file).pipe(res)
          return
        }

        const slash = rel.indexOf('/')
        if (slash <= 0) {
          res.statusCode = 404
          res.end('Not found')
          return
        }
        const bucket = rel.slice(0, slash)
        const fileName = path.basename(decodeURIComponent(rel.slice(slash + 1)))
        if (!BUCKETS.has(bucket) || !fileName || fileName.endsWith('.part')) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }
        const file = path.join(GCD_LOCAL_ROOT, bucket, fileName)
        if (!fs.existsSync(file)) {
          res.statusCode = 404
          res.end('Not found')
          return
        }
        const stat = fs.statSync(file)
        const ext = path.extname(fileName).toLowerCase()
        res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream')
        res.setHeader('Content-Length', String(stat.size))
        fs.createReadStream(file).pipe(res)
      })
    },
  }
}

export default defineConfig({
  plugins: [localGcdPlugin(), viteSingleFile()],
  esbuild: { jsx: 'automatic' },
  build: { target: 'es2022', assetsInlineLimit: 60000000, chunkSizeWarningLimit: 15000 },
  assetsInclude: ['**/*.glb'],
})
