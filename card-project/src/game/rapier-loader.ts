import Taro from '@tarojs/taro'
import { initPhysics } from './shared/physics/physics.js'

declare const tt: any

let initPromise: Promise<void> | null = null

function findWasmApi(): any {
  try {
    if (typeof tt !== 'undefined' && tt && tt.TTWebAssembly) return tt.TTWebAssembly
  } catch (e) { void e }
  try {
    const t = Taro as any
    if (t?.tt?.TTWebAssembly) return t.tt.TTWebAssembly
    const pageTt = t?.getCurrentInstance?.()?.page?.tt
    if (pageTt?.TTWebAssembly) return pageTt.TTWebAssembly
  } catch (e) { void e }
  return null
}

function isWasmBytes(u8: Uint8Array) {
  return u8.byteLength > 1000 && u8[0] === 0x00 && u8[1] === 0x61 && u8[2] === 0x73 && u8[3] === 0x6d
}

export function initLandingPhysics(THREE?: any): Promise<void> {
  if (initPromise) return initPromise
  initPromise = (async () => {
    const wasmApi = findWasmApi()
    console.log('[physics] TTWebAssembly available:', !!wasmApi)

    await initPhysics(async (imports) => {
      if (wasmApi && typeof wasmApi.instantiate === 'function') {
        const paths = ['/physics/rapier.wasm', 'physics/rapier.wasm']
        let lastErr: any = null
        for (const p of paths) {
          try {
            console.log('[physics] instantiate via TTWebAssembly', p)
            const res = await wasmApi.instantiate(p, imports)
            const raw: any = res
            const instance = raw?.instance ?? raw
            if (!instance || !instance.exports) throw new Error('invalid instance from TTWebAssembly')
            return { instance, module: raw?.module }
          } catch (err: any) {
            lastErr = err
            console.warn('[physics] TTWebAssembly path failed', p, err?.errMsg || err?.message || err)
          }
        }
        throw lastErr || new Error('TTWebAssembly instantiate failed')
      }

      // Browser H5 preview path (official integration.md: H5 preview uses browser WebAssembly.instantiate).
      if (typeof WebAssembly === 'undefined' || typeof WebAssembly.instantiate !== 'function') {
        throw new Error('当前环境既无 TTWebAssembly 也无浏览器 WebAssembly')
      }
      if (!THREE?.FileLoader) throw new Error('缺少资源加载器，无法加载物理模块')
      const candidates = [
        './physics/rapier.wasm',
        'physics/rapier.wasm',
        'static/physics/rapier.wasm',
        'static/dist/physics/rapier.wasm',
        '../physics/rapier.wasm',
      ]
      let lastErr: any = null
      for (const url of candidates) {
        try {
          const loader = new THREE.FileLoader().setResponseType('arraybuffer')
          const buf = await loader.loadAsync(url)
          const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
          if (!isWasmBytes(bytes)) { console.warn('[physics] not wasm magic at', url); continue }
          const raw: any = await WebAssembly.instantiate(bytes, imports)
          const instance = raw?.instance ?? raw
          console.log('[physics] browser preview WASM ready bytes:', bytes.byteLength, 'url:', url)
          return { instance, module: raw?.module }
        } catch (err: any) {
          lastErr = err
          console.warn('[physics] wasm preview candidate failed', url, err?.message || err)
        }
      }
      throw lastErr || new Error('预览环境未找到 physics/rapier.wasm')
    })
  })().catch((err) => {
    initPromise = null
    throw err
  })
  return initPromise
}
