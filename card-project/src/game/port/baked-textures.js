import baked from './baked-assets-data.js'

let subTextures = {}
let baseTextures = []

function bytesToBase64(bytes) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0
    const triple = (a << 16) | (b << 8) | c
    out += chars[(triple >> 18) & 63] + chars[(triple >> 12) & 63] + (i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '=') + (i + 2 < bytes.length ? chars[triple & 63] : '=')
  }
  return out
}

export async function loadBakedTextures(T, api) {
  if (Object.keys(subTextures).length) return subTextures
  baseTextures = await Promise.all(baked.texPages.map(async (p) => {
    const loader = new T.FileLoader().setResponseType('arraybuffer')
    /** @type {any} */
    const buf = await loader.loadAsync(p.url)
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(/** @type {ArrayBuffer} */ (buf))
    const b64 = (api && typeof api.arrayBufferToBase64 === 'function') ? api.arrayBufferToBase64(bytes.buffer.byteLength === bytes.byteLength ? bytes.buffer : bytes) : bytesToBase64(bytes)
    const tex = await new T.TextureLoader().loadAsync('data:image/png;base64,' + b64)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 8
    tex.needsUpdate = true
    return tex
  }))
  const map = {}
  for (const [tag, e] of Object.entries(baked.texEntries)) {
    const pageMeta = baked.texPages[e.page]
    const base = baseTextures[e.page]
    if (!base || !pageMeta) continue
    const sub = base.clone()
    sub.repeat.set(e.w / pageMeta.w, e.h / pageMeta.h)
    sub.offset.set(e.x / pageMeta.w, 1 - (e.y + e.h) / pageMeta.h)
    sub.generateMipmaps = false
    sub.minFilter = T.LinearFilter
    sub.magFilter = T.LinearFilter
    sub.colorSpace = T.SRGBColorSpace
    sub.anisotropy = 8
    sub.needsUpdate = true
    map[tag] = sub
  }
  subTextures = map
  return map
}

export function getBakedTexture(tag) {
  if (!tag) return subTextures['shade'] || Object.values(subTextures)[0]
  if (subTextures[tag]) return subTextures[tag]
  if (tag.startsWith('fracture:')) {
    const parts = tag.split(':')
    const fb = subTextures[parts[0] + ':' + parts[1] + ':1']
    if (fb) return fb
  }
  // Label fallback: pick OPEN label or first label so geometry still renders cleanly.
  if (tag.startsWith('label:')) return subTextures['label:LAB#fffbdf'] || Object.entries(subTextures).find(([k]) => k.startsWith('label:'))?.[1]
  return subTextures['shade']
}

export function disposeBakedTextures() {
  for (const t of Object.values(subTextures)) { try { t.dispose() } catch (e) { void e } }
  for (const t of baseTextures) { try { t.dispose() } catch (e) { void e } }
  subTextures = {}; baseTextures = []
}
