import { useCallback, useEffect, useRef, useState } from 'react'
import { View, Text, Image, Canvas } from '@tarojs/components'
import { useCardTaro, useReady, useDidShow, useDidHide, useUnload } from '@tarojs/taro'
import { createScopedThreejs } from '@open-dy/threejs'
import { navigateToMiniProgram } from '@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard'
import { initPhysics } from '@/game/shared/physics/physics.js'
import { createSoundPlayer } from '@/game/shared/sound.js'
import sfxUrls from '@/game/shared/sfx-urls.json'
import { setThreeContext, registerThreeExtra } from '@/game/port/three-context.js'
import { installRoundedBox } from '@/game/port/rounded-box.js'
import { setStageHost } from '@/game/port/stage-host.js'
import { createHost } from '@/game/port/host-shim.js'
import { loadBakedTextures } from '@/game/port/baked-textures.js'
import sceneryUrls from '@/game/port/scenery-data.js'
import { configureAudio } from '@/game/port/audio.js'
import { createMainController } from '@/game/port/main-port.js'
import { baked, readHudSnapshot } from '@/game/port-ui/hud-snapshot.js'
import './index.css'

const PD = 'pointer' + 'down'
const PU = 'pointer' + 'up'

function CardIconCrop(props: { cell: { x: number; y: number; w: number; h: number } | null | undefined; boxW: number; boxH: number }) {
  const { cell, boxW, boxH } = props
  if (!cell) return <View style={{ width: `${boxW}px`, height: `${boxH}px` }} />
  const scale = boxW / cell.w
  const sw = baked.iconW * scale
  const sh = baked.iconH * scale
  const topOff = -cell.y * scale - Math.max(0, (cell.h * scale - boxH) / 2)
  return (
    <View style={{ position: 'relative', width: `${boxW}px`, height: `${boxH}px`, overflow: 'hidden', flexShrink: 0 }}>
      <Image
        src={baked.iconUrl}
        style={{ position: 'absolute', width: `${sw}px`, height: `${sh}px`, left: `${-cell.x * scale}px`, top: `${topOff}px` }}
      />
    </View>
  )
}

export default function IndexPage() {
  const taroRef = useRef<any>(null)
  const apiReadyRef = useRef(false)
  const readyRef = useRef(false)
  const disposedRef = useRef(false)
  const activeRef = useRef(true)
  const mountingRef = useRef(false)
  const mountedOkRef = useRef(false)
  const hostRef = useRef<any>(null)
  const mainRef = useRef<any>(null)
  const soundRef = useRef<any>(null)
  const threeRef = useRef<any>(null)
  const rectRef = useRef({ left: 0, top: 0, width: 343, height: 360 })
  const sizeTimerRef = useRef<any>(null)

  const [snap, setSnap] = useState<any>(null)
  const [initError, setInitError] = useState('')

  const computeCardPR = (w: number, h: number, api: any) => {
    const sysPR = (() => {
      try { return Number(api?.getSystemInfoSync?.()?.pixelRatio || 2.5) } catch { return 2.5 }
    })()
    return Math.min(3.25, Math.max(2, sysPR), Math.sqrt(2000000 / Math.max(1, w * h)))
  }

  const syncCanvasSize = useCallback(() => {
    const taro = taroRef.current
    if (!taro || disposedRef.current || !mountedOkRef.current || !hostRef.current) return
    try {
      const q = taro.createSelectorQuery()
      q.select('#card-world-canvas').fields({ rect: true, size: true })
      q.exec((res: any[]) => {
        if (disposedRef.current || !hostRef.current) return
        const info = res?.[0]
        if (!info || !(info.width > 0) || !(info.height > 0)) return
        const left = info.left || 0, top = info.top || 0
        const prev = rectRef.current
        if (
          Math.abs(info.width - prev.width) > 1 ||
          Math.abs(info.height - prev.height) > 1 ||
          Math.abs(left - prev.left) > 1 ||
          Math.abs(top - prev.top) > 1
        ) {
          rectRef.current = { left, top, width: info.width, height: info.height }
          const nextPR = computeCardPR(info.width, info.height, taro)
          try {
            threeRef.current?.setDisplaySize?.({ height: info.height, left, top, width: info.width })
          } catch (e) { void e }
          hostRef.current.__setSize(info.width, info.height, nextPR)
        }
      })
    } catch (e) { void e }
  }, [])

  const scheduleSyncSize = useCallback(() => {
    if (sizeTimerRef.current) clearTimeout(sizeTimerRef.current)
    sizeTimerRef.current = setTimeout(() => {
      sizeTimerRef.current = null
      syncCanvasSize()
    }, 160)
  }, [syncCanvasSize])

  const releaseEngine = useCallback(() => {
    mountingRef.current = false
    mountedOkRef.current = false
    if (sizeTimerRef.current) { clearTimeout(sizeTimerRef.current); sizeTimerRef.current = null }
    if (hostRef.current) { try { hostRef.current.__destroy() } catch (e) { void e } hostRef.current = null }
    if (soundRef.current) { try { soundRef.current.dispose() } catch (e) { void e } soundRef.current = null }
    if (threeRef.current) { try { threeRef.current.dispose?.() } catch (e) { void e } threeRef.current = null }
  }, [])

  const tryMount = useCallback(() => {
    if (disposedRef.current || mountingRef.current || !activeRef.current || mountedOkRef.current || !apiReadyRef.current || !readyRef.current) return
    const taro = taroRef.current
    if (!taro) return
    mountingRef.current = true
    let stepName = 'selector-query'

    const bootCard = async (info: any) => {
      try {
        const left = info.left || 0, top = info.top || 0
        rectRef.current = { left, top, width: info.width, height: info.height }
        const THREE = createScopedThreejs(info.node, {
          api: taro,
          displaySize: { height: info.height, left, top, width: info.width },
        })
        threeRef.current = THREE
        setThreeContext(THREE)
        installRoundedBox(THREE, registerThreeExtra)

        const cardPR = computeCardPR(info.width, info.height, taro)

        const host = createHost({
          storageApi: taro,
          width: info.width,
          height: info.height,
          pixelRatio: cardPR,
          canvasNode: info.node,
          frameDelayMs: 32,
          maxPixelRatio: 3.25,
          minPixelRatio: 1.75,
          maxPixels: 2000000,
        })
        host.adaptive = true
        hostRef.current = host
        setStageHost({
          canvasNode: info.node,
          get innerWidth() { return host.innerWidth },
          get innerHeight() { return host.innerHeight },
          get pixelRatio() { return host.pixelRatio },
          matchMedia: () => ({ matches: false }),
          setWeather: () => {},
        })

        stepName = 'physics-wasm'
        await initPhysics(async (imports: any) => {
          const wasmApi = (taro && (taro.TTWebAssembly || taro.tt?.TTWebAssembly)) || null
          if (wasmApi && typeof wasmApi.instantiate === 'function') {
            for (const p of ['/physics/rapier.wasm', 'physics/rapier.wasm']) {
              try {
                const raw: any = await wasmApi.instantiate(p, imports)
                const instance = raw?.instance ?? raw
                if (instance?.exports) return { instance, module: raw?.module }
              } catch (err) { void err }
            }
          }
          const candidates = ['./physics/rapier.wasm', 'physics/rapier.wasm', '../physics/rapier.wasm', '/physics/rapier.wasm']
          let lastErr: any = null
          for (const url of candidates) {
            try {
              const buf = await new THREE.FileLoader().setResponseType('arraybuffer').loadAsync(url)
              const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf as ArrayBuffer)
              if (bytes.byteLength < 1000 || bytes[0] !== 0 || bytes[1] !== 0x61) continue
              const raw: any = await WebAssembly.instantiate(bytes, imports)
              return { instance: raw?.instance ?? raw, module: raw?.module }
            } catch (err: any) { lastErr = err }
          }
          throw lastErr || new Error('卡面物理 WASM 加载失败')
        })
        if (disposedRef.current || !activeRef.current) return

        stepName = 'textures'
        await loadBakedTextures(THREE, taro)
        if (disposedRef.current || !activeRef.current) return

        stepName = 'audio-config'
        const sound = createSoundPlayer(taro, sfxUrls)
        soundRef.current = sound
        configureAudio(sound, () => {})

        stepName = 'main-port-start'
        host.__setPaused(false)
        const M = createMainController()
        mainRef.current = M
        if (disposedRef.current || !activeRef.current) { host.__destroy(); return }

        for (let i = 0; i < 40; i++) {
          if (host.document.getElementById('loading')?.hidden) break
          await new Promise((r) => setTimeout(r, 100))
        }
        M.__startCommissionDirect(0)
        host.__setPaused(!activeRef.current)

        stepName = 'hud-interval'
        let lastJson = ''
        host.afterFrame = () => {
          if (disposedRef.current || !hostRef.current) return
          try {
            const ms = mainRef.current.__getState()
            const s = readHudSnapshot(hostRef.current, ms)
            const js = JSON.stringify(s)
            if (js !== lastJson) { lastJson = js; setSnap(s) }
          } catch (e: any) { console.warn('[card-hud]', e?.message || e) }
        }
        host.afterFrame()
        mountingRef.current = false
        mountedOkRef.current = true
        scheduleSyncSize()
        console.log('[card-commission] ready', JSON.stringify({ w: info.width, h: info.height, pr: cardPR }))
      } catch (err: any) {
        mountingRef.current = false
        console.error('[card-commission] mount failed at ' + stepName, err?.message || String(err), err?.stack || '')
        setInitError('启动失败[' + stepName + ']: ' + (err?.message || String(err)).slice(0, 80))
      }
    }

    const queryOnce = (tries: number) => {
      if (disposedRef.current || !activeRef.current || mountedOkRef.current) return
      try {
        const q = taro.createSelectorQuery()
        q.select('#card-world-canvas').fields({ node: true, rect: true, size: true })
        q.exec((res: any[]) => {
          if (disposedRef.current || !activeRef.current || mountedOkRef.current) return
          const info = res?.[0]
          if (!info?.node || !(info.width > 0) || !(info.height > 0)) {
            if (tries < 15) setTimeout(() => queryOnce(tries + 1), 200)
            else { mountingRef.current = false; setInitError('卡面画布尚未就绪，点下方重试') }
            return
          }
          void bootCard(info)
        })
      } catch (e: any) {
        mountingRef.current = false
        setInitError('画布查询异常: ' + (e?.message || String(e)))
      }
    }
    queryOnce(0)
  }, [])

  useCardTaro((taro) => {
    taroRef.current = taro
    apiReadyRef.current = true
    tryMount()
  })

  useReady(() => { readyRef.current = true; tryMount() })

  useDidShow(() => {
    if (disposedRef.current) return
    activeRef.current = true
    if (hostRef.current) {
      hostRef.current.document.hidden = false
      hostRef.current.__setPaused(false)
      if (mountedOkRef.current) scheduleSyncSize()
    }
    else tryMount()
  })

  useDidHide(() => {
    activeRef.current = false
    if (sizeTimerRef.current) { clearTimeout(sizeTimerRef.current); sizeTimerRef.current = null }
    if (hostRef.current) hostRef.current.__setPaused(true)
    try { soundRef.current?.stopAll?.() } catch (e) { void e }
  })

  useUnload(() => { disposedRef.current = true; activeRef.current = false; releaseEngine() })

  useEffect(() => {
    return () => { disposedRef.current = true; activeRef.current = false; releaseEngine() }
  }, [releaseEngine])

  const onCanvasTap = (e: any) => {
    const M = mainRef.current
    if (!M) return
    const detail = e?.detail && typeof e.detail === 'object' ? e.detail : {}
    const touch = e?.touches?.[0] || e?.changedTouches?.[0]
    const rect = rectRef.current
    const rawX = detail?.x ?? touch?.clientX ?? e?.clientX
    const rawY = detail?.y ?? touch?.clientY ?? e?.clientY
    if (typeof rawX !== 'number' || typeof rawY !== 'number') return
    const lx = detail?.x !== undefined ? rawX : rawX - rect.left
    const ly = detail?.y !== undefined ? rawY : rawY - rect.top
    M.__canvasEvent(PD, lx, ly, 1, 0)
    M.__canvasEvent(PU, lx, ly, 1, 0)
  }

  const onRestartClick = () => {
    const M = mainRef.current
    if (!M) return
    M.__startCommissionDirect(0)
  }

  const onRetryInit = () => {
    setInitError('')
    releaseEngine()
    disposedRef.current = false
    activeRef.current = true
    tryMount()
  }

  const onGoLanding = () => {
    const taro = taroRef.current as any
    if (!taro) return
    void navigateToMiniProgram(taro, { path: 'pages/index/index?from=card&site=0' }).then((res: any) => {
      console.log('[card-nav] navigate success', res?.errMsg || 'ok')
    }).catch((err: any) => {
      console.error('[card-nav] navigate fail', err?.errMsg || err?.message || err)
    })
  }

  const c = snap?.commission
  const goals = Array.isArray(c?.goals) ? c.goals : []
  const phase = snap?.phase || 'idle'
  const collapsed = phase === 'fall' || phase === 'lost'
  const verified = !!c?.canVerify

  let tipLine = '手痒了？点柱子砸一锤试试手气！'
  let tipTone = 'card-tip-normal'
  if (collapsed) { tipLine = '哇塌了！点「再拆一次」换根砸'; tipTone = 'card-tip-danger' }
  else if (verified) { tipLine = '稳住过关！点「进入闯关」挑战8关'; tipTone = 'card-tip-done' }

  return (
    <View className="widget-root baochai-widget-root">
      <View className="widget-body baochai-widget-body" __lynx_timing_flag="__lynx_timing_actual_fmp">
        <View className="card-stage">
          <Image src={(sceneryUrls as any)['CAFÉ']} mode="aspectFill" className="card-scenery" />
          <View className="card-fade-top" />
          <View className="card-fade-bottom" />
          <Canvas id="card-world-canvas" type="webgl" className="card-canvas" onClick={onCanvasTap} />

          {/* Compact Commission Top Bar */}
          {c ? (
            <View className="card-hud-overlay">
              <View className="card-hud-row">
                <View className="card-level-pill">
                  <Text className="card-level-badge">01</Text>
                  <Text className="card-level-name">{c.levelTitle || '街角咖啡馆'}</Text>
                </View>
                <View className="card-score-pill">
                  <CardIconCrop cell={c.coinIconCell} boxW={18} boxH={18} />
                  <Text className="card-score-text">{snap.scoreVal}</Text>
                </View>
              </View>
              {goals.length > 0 ? (
                <View className="card-goal-row">
                  {goals.map((g: any, i: number) => (
                    <View key={i} className={g.complete ? 'card-goal-chip card-goal-done' : 'card-goal-chip'}>
                      <CardIconCrop cell={g.complete ? g.doneCell : g.iconCell} boxW={15} boxH={15} />
                      <Text className={g.complete ? 'card-goal-text card-goal-text-done' : 'card-goal-text'}>
                        {`${g.label.replace('拆', '')} ${Math.min(g.n, g.need)}/${g.need}`}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Target bubble */}
          {snap?.prompt && !snap.prompt.hidden && !collapsed ? (
            <View
              className="card-prompt"
              style={{ left: `${snap.prompt.left}px`, top: `${snap.prompt.top}px` }}
            >
              <Text className="card-prompt-text">{snap.prompt.text}</Text>
            </View>
          ) : null}

          {/* Durability pill */}
          {snap?.pill && !collapsed ? (
            <View
              className="card-pill"
              style={{ left: `${snap.pill.left}px`, top: `${snap.pill.top}px`, width: `${snap.pill.width}px` }}
            >
              {snap.pill.segs.map((fill: string, i: number) => (
                <View key={i} className="card-pill-seg" style={{ left: `${i * 26 + 3}px`, background: fill }} />
              ))}
            </View>
          ) : null}

          {/* Floating score text */}
          {snap?.plus && !snap.plus.hidden ? (
            <View
              className="card-plus"
              style={{ left: `${snap.plus.left}px`, top: `${snap.plus.top}px`, opacity: snap.plus.opacity }}
            >
              <Text className="card-plus-text">{snap.plus.text}</Text>
            </View>
          ) : null}

          {/* Compact bottom tip inside stage */}
          {snap ? (
            <View className={`card-tip ${tipTone}`}>
              <Text className="card-tip-text">{tipLine}</Text>
            </View>
          ) : null}

          {initError ? (
            <View className="card-error-layer" onClick={onRetryInit}>
              <Text className="card-error-text">{initError}</Text>
            </View>
          ) : null}
        </View>
        <View className="card-bottom-bar">
          <View className="card-btn card-btn-secondary" onClick={onRestartClick}>
            <Text className="card-btn-secondary-text">再拆一次</Text>
          </View>
          <View className="card-btn card-btn-primary" onClick={onGoLanding}>
            <Text className="card-btn-primary-text">进入闯关</Text>
          </View>
        </View>
      </View>
    </View>
  )
}
