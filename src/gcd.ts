export const GCD_API_BASE = 'https://characters.opengame.io/v1'
export const GCD_WEB_URL = 'https://opengame.io/gcd'
export const GCD_LICENSE_URL = 'https://github.com/opengamehq/game-character-database/blob/main/LICENSE.md'

export type GcdFilterOption = {
  key: string
  label: string
  characters: number
}

export type GcdTypesResponse = {
  characters: number
  istra: number
  animations: number
  sorts: string[]
  style: GcdFilterOption[]
  genre: GcdFilterOption[]
  role: GcdFilterOption[]
  body: GcdFilterOption[]
}

export type GcdCharacterSummary = {
  id: string
  name: string
  art_styles: string[]
  genres: string[]
  roles: string[]
  body_types: string[]
  model: string
  picture: string
  page: string
}

export type GcdCharactersResponse = {
  total: number
  offset: number
  limit: number
  results: GcdCharacterSummary[]
  searched_for?: string
}

export type GcdTurnaroundSide = {
  image: string
  image_1024: string
  image_480: string
}

export type GcdTurnaroundPose = {
  front?: GcdTurnaroundSide
  left?: GcdTurnaroundSide
  back?: GcdTurnaroundSide
  right?: GcdTurnaroundSide
}

export type GcdCharacterDetail = {
  id: string
  name: string
  art_styles: string[]
  genres: string[]
  roles: string[]
  body_types: string[]
  themes?: string[]
  picture: string
  page: string
  model: {
    glb: string
    bytes: number
    triangles: number
    bones: number
    skeleton: string
    height_meters: number
  }
  model_with_animations?: {
    glb: string
    about_bytes: number
    animations: number
  }
  small?: {
    glb: string
    bytes: number
    with_animations?: {
      glb: string
      about_bytes: number
      animations: number
    }
  }
  fbx?: {
    zip: string
    bytes: number
  }
  pictures?: {
    't-pose'?: GcdTurnaroundPose
    'a-pose'?: GcdTurnaroundPose
  }
}

export type GcdAnimationItem = {
  id: string
  name: string
  group: string
  loops: boolean
  seconds: number
  glb: string
  bytes: number
  fbx: string
  fbx_bytes: number
}

export type GcdAnimationsResponse = {
  total: number
  offset: number
  limit: number
  groups: string[]
  results: GcdAnimationItem[]
}

export type GcdModelVariant = 'small' | 'plain' | 'animated'

export type GcdCharacterQuery = {
  q?: string
  style?: string
  genre?: string
  role?: string
  body?: string
  istra?: boolean
  sort?: string
  limit?: number
  offset?: number
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

export function buildGcdCharactersUrl(query: GcdCharacterQuery = {}): string {
  const params = new URLSearchParams()
  if (query.q?.trim()) params.set('q', query.q.trim())
  if (query.style?.trim()) params.set('style', query.style.trim())
  if (query.genre?.trim()) params.set('genre', query.genre.trim())
  if (query.role?.trim()) params.set('role', query.role.trim())
  if (query.body?.trim()) params.set('body', query.body.trim())
  if (query.istra) params.set('istra', '1')
  if (query.sort?.trim()) params.set('sort', query.sort.trim())
  if (query.limit != null) params.set('limit', String(query.limit))
  if (query.offset != null) params.set('offset', String(query.offset))
  const qs = params.toString()
  return `${GCD_API_BASE}/characters${qs ? '?' + qs : ''}`
}

export function buildGcdCharacterDetailUrl(id: string): string {
  return `${GCD_API_BASE}/characters/${encodeURIComponent(id)}`
}

export function buildGcdAnimationsUrl(
  opts: { q?: string; group?: string; limit?: number; offset?: number } = {},
): string {
  const params = new URLSearchParams()
  if (opts.q?.trim()) params.set('q', opts.q.trim())
  if (opts.group?.trim()) params.set('group', opts.group.trim())
  if (opts.limit != null) params.set('limit', String(opts.limit))
  if (opts.offset != null) params.set('offset', String(opts.offset))
  const qs = params.toString()
  return `${GCD_API_BASE}/animations${qs ? '?' + qs : ''}`
}

export function resolveGcdVariant(
  detail: GcdCharacterDetail,
  variant: GcdModelVariant,
): { url: string; bytes: number; fileName: string } | null {
  if (variant === 'small') {
    if (detail.small?.glb) {
      return { url: detail.small.glb, bytes: detail.small.bytes || 0, fileName: `${detail.id}.glb` }
    }
    if (detail.model?.glb) {
      return { url: detail.model.glb, bytes: detail.model.bytes || 0, fileName: `${detail.id}.glb` }
    }
    return null
  }
  if (variant === 'animated') {
    if (detail.model_with_animations?.glb) {
      return {
        url: detail.model_with_animations.glb,
        bytes: detail.model_with_animations.about_bytes || 0,
        fileName: `${detail.id}_animated.glb`,
      }
    }
    if (detail.small?.with_animations?.glb) {
      return {
        url: detail.small.with_animations.glb,
        bytes: detail.small.with_animations.about_bytes || 0,
        fileName: `${detail.id}_animated.glb`,
      }
    }
    if (detail.model?.glb) {
      return { url: detail.model.glb, bytes: detail.model.bytes || 0, fileName: `${detail.id}.glb` }
    }
    return null
  }
  if (detail.model?.glb) {
    return { url: detail.model.glb, bytes: detail.model.bytes || 0, fileName: `${detail.id}.glb` }
  }
  return null
}

export function formatGcdBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—'
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

let cachedTypes: GcdTypesResponse | null = null
const cachedDetails = new Map<string, GcdCharacterDetail>()
let cachedAnimations: GcdAnimationsResponse | null = null

export function clearGcdCache() {
  cachedTypes = null
  cachedDetails.clear()
  cachedAnimations = null
}

export async function fetchGcdTypes(
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<GcdTypesResponse> {
  if (cachedTypes && fetchImpl === fetch) return cachedTypes
  const res = await fetchImpl(`${GCD_API_BASE}/types`, { signal })
  if (!res.ok) throw new Error(`OpenGame GCD API error (${res.status})`)
  const data = (await res.json()) as GcdTypesResponse
  if (fetchImpl === fetch) cachedTypes = data
  return data
}

export async function fetchGcdCharacters(
  query: GcdCharacterQuery = {},
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<GcdCharactersResponse> {
  const url = buildGcdCharactersUrl(query)
  const res = await fetchImpl(url, { signal })
  if (!res.ok) throw new Error(`OpenGame GCD API error (${res.status})`)
  return (await res.json()) as GcdCharactersResponse
}

export async function fetchGcdCharacterDetail(
  id: string,
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<GcdCharacterDetail> {
  if (fetchImpl === fetch && cachedDetails.has(id)) return cachedDetails.get(id)!
  const url = buildGcdCharacterDetailUrl(id)
  const res = await fetchImpl(url, { signal })
  if (!res.ok) throw new Error(`OpenGame GCD API error (${res.status})`)
  const data = (await res.json()) as GcdCharacterDetail
  if (fetchImpl === fetch) cachedDetails.set(id, data)
  return data
}

export async function fetchGcdAnimations(
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<GcdAnimationsResponse> {
  if (cachedAnimations && fetchImpl === fetch) return cachedAnimations
  const url = buildGcdAnimationsUrl({ limit: 200 })
  const res = await fetchImpl(url, { signal })
  if (!res.ok) throw new Error(`OpenGame GCD API error (${res.status})`)
  const data = (await res.json()) as GcdAnimationsResponse
  if (fetchImpl === fetch) cachedAnimations = data
  return data
}

export async function fetchGcdBinary(
  url: string,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<ArrayBuffer> {
  const res = await fetchImpl(url, { signal })
  if (!res.ok) throw new Error(`OpenGame GCD download error (${res.status})`)
  const totalHeader = Number(res.headers.get('content-length') || 0)
  const total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : 0

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let loaded = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        chunks.push(value)
        loaded += value.byteLength
        onProgress?.(loaded, total)
      }
    }
    const merged = new Uint8Array(loaded)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.byteLength
    }
    return merged.buffer
  }

  const buf = await res.arrayBuffer()
  onProgress?.(buf.byteLength, total || buf.byteLength)
  return buf
}

export const GCD_CDN_BASE = 'https://characters.opengame.io'

export type GcdCatalogueAnimation = {
  i: string
  n: string
  c: string
  l: boolean
  d: number
  h: string
  z: number
  f?: [string, number]
}

export type GcdCatalogueCharacter = {
  i: string
  n: string
  s?: string[]
  g?: string[]
  r?: string[]
  b?: string[]
  t?: string[]
  q?: number
  p?: number
  j?: number
  k?: string
  m?: string
  z?: number
  w?: [string, number]
  u?: [string, number]
  o?: [string, number]
  f?: string
  v?: string
}

export type GcdCatalogueFile = {
  version: number
  generatedAt: string
  animations: GcdCatalogueAnimation[]
  characters: GcdCatalogueCharacter[]
}

export type GcdLocalStatus = {
  available: boolean
  catalogue: boolean
  characters: string[]
  animations: string[]
  poses: string[]
  thumbnails: string[]
}

export type GcdLocalIndex = {
  types: GcdTypesResponse
  characters: GcdCharacterSummary[]
  details: Map<string, GcdCharacterDetail>
  animations: GcdAnimationItem[]
  groups: string[]
}

function countFacets(values: string[][]): GcdFilterOption[] {
  const map = new Map<string, number>()
  for (const list of values) {
    for (const v of list) {
      map.set(v, (map.get(v) || 0) + 1)
    }
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([label, characters]) => ({ key: label, label, characters }))
}

export function parseCatalogueToIndex(
  cat: GcdCatalogueFile,
  localStatus?: Pick<GcdLocalStatus, 'characters' | 'animations' | 'poses' | 'thumbnails'>,
  localBase = '/__gcd_local__',
): GcdLocalIndex {
  const localChars = new Set(localStatus?.characters ?? [])
  const localAnims = new Set(localStatus?.animations ?? [])
  const localThumbs = new Set(localStatus?.thumbnails ?? [])

  const characters: GcdCharacterSummary[] = []
  const details = new Map<string, GcdCharacterDetail>()

  for (const c of cat.characters || []) {
    const thumbUrl = localThumbs.has(c.i)
      ? `${localBase}/thumbnails/${encodeURIComponent(c.i)}.webp`
      : c.k
        ? `${GCD_CDN_BASE}/i/${c.i}/t-front.${c.k}.480.webp`
        : ''
    const smallUrl = localChars.has(c.i)
      ? `${localBase}/characters/${encodeURIComponent(c.i)}.glb`
      : c.m
        ? `${GCD_CDN_BASE}/m/${c.i}.${c.m}.glb?via=api`
        : ''
    const plainUrl = c.u?.[0] ? `${GCD_CDN_BASE}/p/${c.i}.${c.u[0]}.glb?via=api` : smallUrl
    const page = `${GCD_WEB_URL}/${c.i}`

    characters.push({
      id: c.i,
      name: c.n,
      art_styles: c.s || [],
      genres: c.g || [],
      roles: c.r || [],
      body_types: c.b || [],
      model: smallUrl || plainUrl,
      picture: thumbUrl,
      page,
    })

    const tPose: GcdTurnaroundPose | undefined = c.k
      ? {
          front: {
            image: `${GCD_CDN_BASE}/i/${c.i}/t-front.${c.k}.2048.webp?via=api`,
            image_1024: `${GCD_CDN_BASE}/i/${c.i}/t-front.${c.k}.1024.webp`,
            image_480: thumbUrl || `${GCD_CDN_BASE}/i/${c.i}/t-front.${c.k}.480.webp`,
          },
          left: {
            image: `${GCD_CDN_BASE}/i/${c.i}/t-left.${c.k}.2048.webp?via=api`,
            image_1024: `${GCD_CDN_BASE}/i/${c.i}/t-left.${c.k}.1024.webp`,
            image_480: `${GCD_CDN_BASE}/i/${c.i}/t-left.${c.k}.480.webp`,
          },
          back: {
            image: `${GCD_CDN_BASE}/i/${c.i}/t-back.${c.k}.2048.webp?via=api`,
            image_1024: `${GCD_CDN_BASE}/i/${c.i}/t-back.${c.k}.1024.webp`,
            image_480: `${GCD_CDN_BASE}/i/${c.i}/t-back.${c.k}.480.webp`,
          },
          right: {
            image: `${GCD_CDN_BASE}/i/${c.i}/t-right.${c.k}.2048.webp?via=api`,
            image_1024: `${GCD_CDN_BASE}/i/${c.i}/t-right.${c.k}.1024.webp`,
            image_480: `${GCD_CDN_BASE}/i/${c.i}/t-right.${c.k}.480.webp`,
          },
        }
      : undefined

    details.set(c.i, {
      id: c.i,
      name: c.n,
      art_styles: c.s || [],
      genres: c.g || [],
      roles: c.r || [],
      body_types: c.b || [],
      themes: c.t || [],
      picture: thumbUrl,
      page,
      model: {
        glb: plainUrl,
        bytes: c.u?.[1] || c.z || 0,
        triangles: c.p || 0,
        bones: c.j || 52,
        skeleton: 'humanoid, Mixamo bone names',
        height_meters: 1.8,
      },
      small: smallUrl
        ? {
            glb: smallUrl,
            bytes: c.z || 0,
          }
        : undefined,
      fbx: c.o?.[0]
        ? {
            zip: `${GCD_CDN_BASE}/f/${c.i}.${c.o[0]}.zip?via=api`,
            bytes: c.o[1] || 0,
          }
        : undefined,
      pictures: tPose ? { 't-pose': tPose } : undefined,
    })
  }

  const groupSet = new Set<string>()
  const animations: GcdAnimationItem[] = (cat.animations || []).map((a) => {
    groupSet.add(a.c)
    return {
      id: a.i,
      name: a.n,
      group: a.c,
      loops: Boolean(a.l),
      seconds: a.d || 0,
      glb: localAnims.has(a.i)
        ? `${localBase}/animations/${encodeURIComponent(a.i)}.glb`
        : `${GCD_CDN_BASE}/a/${a.i}.${a.h}.glb?via=api`,
      bytes: a.z || 0,
      fbx: a.f?.[0] ? `${GCD_CDN_BASE}/a/${a.i}.${a.f[0]}.fbx?via=api` : '',
      fbx_bytes: a.f?.[1] || 0,
    }
  })

  const types: GcdTypesResponse = {
    characters: characters.length,
    istra: characters.filter((c) => c.id.startsWith('istra-')).length,
    animations: animations.length,
    sorts: ['best', 'az', 'detail'],
    style: countFacets(characters.map((c) => c.art_styles)),
    genre: countFacets(characters.map((c) => c.genres)),
    role: countFacets(characters.map((c) => c.roles)),
    body: countFacets(characters.map((c) => c.body_types)),
  }

  return { types, characters, details, animations, groups: Array.from(groupSet) }
}

const EMPTY_LOCAL_STATUS: GcdLocalStatus = {
  available: false,
  catalogue: false,
  characters: [],
  animations: [],
  poses: [],
  thumbnails: [],
}

export async function checkLocalGcdStatus(
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<GcdLocalStatus> {
  if (fetchImpl === fetch && typeof location !== 'undefined' && location.protocol === 'file:') {
    return EMPTY_LOCAL_STATUS
  }
  try {
    const res = await fetchImpl('/__gcd_local__/status', { signal })
    if (!res.ok) return EMPTY_LOCAL_STATUS
    const data = (await res.json()) as GcdLocalStatus
    if (!data || typeof data.available !== 'boolean') return EMPTY_LOCAL_STATUS
    return data
  } catch {
    return EMPTY_LOCAL_STATUS
  }
}

export async function fetchLocalGcdCatalogue(
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<GcdCatalogueFile> {
  const res = await fetchImpl('/__gcd_local__/catalogue.json', { signal })
  if (!res.ok) throw new Error(`Local catalogue not available (${res.status})`)
  return (await res.json()) as GcdCatalogueFile
}

export type LocalFolderBundle = {
  catalogue: GcdCatalogueFile | null
  characters: Map<string, File>
  animations: Map<string, File>
  poses: Map<string, File>
  thumbnails: Map<string, File>
  status: GcdLocalStatus
}

export async function buildLocalFolderIndex(files: FileList): Promise<LocalFolderBundle> {
  let catalogue: GcdCatalogueFile | null = null
  const characters = new Map<string, File>()
  const animations = new Map<string, File>()
  const poses = new Map<string, File>()
  const thumbnails = new Map<string, File>()

  for (let i = 0; i < files.length; i++) {
    const f = files[i]
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
    const norm = rel.replace(/\\/g, '/')
    if (norm.endsWith('.part')) continue
    if (/(?:^|\/)catalogue\.json$/i.test(norm)) {
      try {
        catalogue = JSON.parse(await f.text()) as GcdCatalogueFile
      } catch {}
    } else if (/\/characters\/([^/]+)\.glb$/i.test(norm)) {
      characters.set(RegExp.$1, f)
    } else if (/\/animations\/([^/]+)\.glb$/i.test(norm)) {
      animations.set(RegExp.$1, f)
    } else if (/\/poses\/([^/]+)\.pose\.json$/i.test(norm)) {
      poses.set(RegExp.$1, f)
    } else if (/\/thumbnails\/([^/]+)\.webp$/i.test(norm)) {
      thumbnails.set(RegExp.$1, f)
    }
  }

  const status: GcdLocalStatus = {
    available: Boolean(catalogue || characters.size || animations.size || poses.size),
    catalogue: Boolean(catalogue),
    characters: Array.from(characters.keys()),
    animations: Array.from(animations.keys()),
    poses: Array.from(poses.keys()),
    thumbnails: Array.from(thumbnails.keys()),
  }

  return { catalogue, characters, animations, poses, thumbnails, status }
}
