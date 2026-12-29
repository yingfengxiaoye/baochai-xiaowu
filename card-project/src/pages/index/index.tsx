import { useCallback, useEffect, useRef, useState } from 'react'
import { View, Text, Image, Canvas } from '@tarojs/components'
import Taro, { useLoad, useReady, useDidShow, useDidHide, useUnload } from '@tarojs/taro'
import { createScopedThreejs } from '@open-dy/threejs'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { initLandingPhysics } from '@/game/rapier-loader'
import { createSoundPlayer } from '@/game/shared/common/sound.js'
import sfxUrls from '@/game/shared/common/sfx-urls.json'
import { setThreeContext, registerThreeExtra } from '@/game/port/three-context.js'
import { installRoundedBox } from '@/game/port/rounded-box.js'
import { setStageHost } from '@/game/port/stage-host.js'
import { createHost } from '@/game/port/host-shim.js'
import { loadBakedTextures } from '@/game/port/baked-textures.js'
import sceneryUrls from '@/game/port/scenery-data.js'
import { configureAudio } from '@/game/port/audio.js'
import { createMainController } from '@/game/port/main-port.js'
import { readHudSnapshot } from '@/game/port-ui/hud-snapshot.js'
import CommissionHud from '@/game/port-ui/commission-hud'

type StageSize = { w: number; h: number }

const CAMPAIGN_IDS = [0, 1, 5, 2, 6, 7, 8, 9]
const GUIDE_STORAGE_KEY = 'zzk_guide_seen_v1'

function getLandingPR(w: number, h: number) {
  const sysPR = (() => {
    try { return Number((Taro as any).getSystemInfoSync?.()?.pixelRatio || 2) } catch { return 2 }
  })()
  return Math.min(2.5, Math.max(1.75, sysPR), Math.sqrt(2200000 / Math.max(1, w * h)))
}

function queryCanvasNode(gen: number, genRef: { current: number }): Promise<any> {
  return new Promise((resolve, reject) => {
    let tries = 0
    const once = () => {
      if (gen !== genRef.current) return
      try {
        const q = Taro.createSelectorQuery()
        q.select('#landing-world-canvas').fields({ node: true, rect: true, size: true })
        q.exec((res: any[]) => {
          const info = res?.[0]
          if (info?.node && info.width > 0 && info.height > 0) return resolve(info)
          tries += 1
          if (tries > 25) return reject(new Error('画布节点尺寸尚未就绪'))
          setTimeout(once, 200)
        })
      } catch (e) { reject(e) }
    }
    once()
  })
}

export default function Index() {
  const [stageSize, setStageSize] = useState<StageSize>({ w: 390, h: 740 })
  const [stageTop, setStageTop] = useState(89)
  const [sceneryUrl, setSceneryUrl] = useState<string>((sceneryUrls as any)['CAFÉ'])
  const [snap, setSnap] = useState<any>(null)
  const [bootError, setBootError] = useState('')
  const [guidePending, setGuidePending] = useState<boolean>(() => {
    try { return !Taro.getStorageSync(GUIDE_STORAGE_KEY) } catch { return true }
  })

  const initialSiteRef = useRef(0)
  const genRef = useRef(0)
  const mountedRef = useRef(true)
  const hostRef = useRef<any>(null)
  const mainRef = useRef<any>(null)
  const soundRef = useRef<any>(null)
  const threeRef = useRef<any>(null)
  const sizeTimerRef = useRef<any>(null)
  const rectRef = useRef({ left: 0, top: 0, width: 390, height: 740 })
  const lastTouchAtRef = useRef(0)
  const downInfoRef = useRef({ x: 0, y: 0, t: 0 })
  const lastBlankTapRef = useRef({ x: 0, y: 0, t: 0 })
  const lastLogRef = useRef('')

  const handleMarkGuideSeen = useCallback(() => {
    setGuidePending(false)
    try { Taro.setStorageSync(GUIDE_STORAGE_KEY, '1') } catch (e) { void e }
  }, [])

  useLoad((query: any) => {
    const raw = query?.site
    const num = raw !== undefined ? Number(raw) : 0
    if (Number.isInteger(num) && CAMPAIGN_IDS.includes(num)) {
      initialSiteRef.current = num
    }
  })

  const stopTimersAndLoops = useCallback(() => {
    if (sizeTimerRef.current) { clearTimeout(sizeTimerRef.current); sizeTimerRef.current = null }
    const host = hostRef.current
    if (host) host.__destroy()
  }, [])

  const mount = useCallback(async () => {
    const gen = ++genRef.current
    setBootError('')
    try {
      const info = await queryCanvasNode(gen, genRef)
      if (gen !== genRef.current || !mountedRef.current) return
      const left = info.left || 0
      const top = info.top || 0
      rectRef.current = { left, top, width: info.width, height: info.height }

      const THREE = createScopedThreejs(info.node, {
        api: Taro as any,
        displaySize: { height: info.height, left, top, width: info.width },
      })
      threeRef.current = THREE
      setThreeContext(THREE)
      installRoundedBox(THREE, registerThreeExtra)
      if (gen !== genRef.current || !mountedRef.current) return

      const startPR = getLandingPR(info.width, info.height)

      const host = createHost({
        storageApi: Taro as any,
        width: info.width,
        height: info.height,
        pixelRatio: startPR,
        canvasNode: info.node,
        frameDelayMs: 24,
        maxPixelRatio: 2.5,
        minPixelRatio: 1.5,
        maxPixels: 2200000,
      })
      host.adaptive = true
      hostRef.current = host
      setStageHost({
        canvasNode: info.node,
        get innerWidth() { return host.innerWidth },
        get innerHeight() { return host.innerHeight },
        get pixelRatio() { return host.pixelRatio },
        matchMedia: () => ({ matches: false }),
        setWeather() {},
      })
      setStageSize({ w: info.width, h: info.height })
      setStageTop(top || 0)

      await initLandingPhysics(THREE)
      if (gen !== genRef.current || !mountedRef.current) return
      await loadBakedTextures(THREE, Taro as any)
      if (gen !== genRef.current || !mountedRef.current) return

      const sound = createSoundPlayer(Taro as any, sfxUrls)
      soundRef.current = sound
      configureAudio(sound, () => {})

      host.__setPaused(false)
      const M = createMainController()
      mainRef.current = M
      if (gen !== genRef.current || !mountedRef.current) { host.__destroy(); return }

      for (let i = 0; i < 40; i++) {
        if (host.document.getElementById('loading')?.hidden) break
        await new Promise((r) => setTimeout(r, 100))
      }
      if (gen !== genRef.current || !mountedRef.current) return

      M.__startCommissionDirect(initialSiteRef.current)
      let lastJson = ''
      host.afterFrame = () => {
        if (!mountedRef.current || !hostRef.current) return
        try {
          const ms = mainRef.current.__getState()
          const s = readHudSnapshot(hostRef.current, ms)
          const sign = ms.buildingSign || host.document.getElementById('scenery')?.dataset?.building || 'CAFÉ'
          const nextScene = (sceneryUrls as any)[sign] || (sceneryUrls as any)['CAFÉ']
          setSceneryUrl((prev) => (prev === nextScene ? prev : nextScene))
          const js = JSON.stringify(s)
          if (js !== lastJson) {
            lastJson = js
            setSnap(s)
            const sig = `${ms.siteIndex}|${ms.phase}|${ms.count}|${ms.score}|${ms.xray}`
            if (sig !== lastLogRef.current) {
              lastLogRef.current = sig
              console.log('[m1-state]', JSON.stringify({ site: ms.siteIndex, lv: ms.levelNumber, phase: ms.phase, out: ms.count, score: ms.score, eligible: ms.eligible, xray: ms.xray, pr: host.pixelRatio }))
            }
          }
        } catch (e: any) {
          console.warn('[m1-hud-tick]', e?.message || e)
        }
      }
      host.afterFrame()
      if (sizeTimerRef.current) clearTimeout(sizeTimerRef.current)
      sizeTimerRef.current = setTimeout(() => {
        sizeTimerRef.current = null
        if (!mountedRef.current || gen !== genRef.current || !hostRef.current) return
        try {
          const q = Taro.createSelectorQuery()
          q.select('#landing-world-canvas').fields({ rect: true, size: true })
          q.exec((res: any[]) => {
            if (!mountedRef.current || gen !== genRef.current || !hostRef.current) return
            const next = res?.[0]
            if (!next || !(next.width > 0) || !(next.height > 0)) return
            const nLeft = next.left || 0, nTop = next.top || 0
            const prev = rectRef.current
            if (
              Math.abs(next.width - prev.width) > 1 ||
              Math.abs(next.height - prev.height) > 1 ||
              Math.abs(nLeft - prev.left) > 1 ||
              Math.abs(nTop - prev.top) > 1
            ) {
              rectRef.current = { left: nLeft, top: nTop, width: next.width, height: next.height }
              setStageSize({ w: next.width, h: next.height })
              setStageTop(nTop)
              try {
                threeRef.current?.setDisplaySize?.({ height: next.height, left: nLeft, top: nTop, width: next.width })
              } catch (e) { void e }
              hostRef.current.__setSize(next.width, next.height, getLandingPR(next.width, next.height))
            }
          })
        } catch (e) { void e }
      }, 160)
      console.log('[landing] commission M1 engine ready', JSON.stringify({ w: info.width, h: info.height, pr: startPR, site: initialSiteRef.current }))
    } catch (err: any) {
      if (gen !== genRef.current) return
      console.error('[landing] M1 mount failed', err?.message || String(err), err?.stack || '')
      setBootError(err?.message || String(err))
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      genRef.current += 1
      stopTimersAndLoops()
      try { soundRef.current?.dispose?.() } catch (e) { void e }
      try { threeRef.current?.dispose?.() } catch (e) { void e }
    }
  }, [stopTimersAndLoops])

  useReady(() => { void mount() })

  useDidShow(() => {
    const host = hostRef.current
    if (host) {
      host.document.hidden = false
      host.__setPaused(false)
    }
  })

  useDidHide(() => {
    const host = hostRef.current
    if (host) {
      try { host.document.__setVisibility(true) } catch (e) { void e }
      host.__setPaused(true)
    }
    try { soundRef.current?.stopAll?.() } catch (e) { void e }
  })

  useUnload(() => {
    mountedRef.current = false
    genRef.current += 1
    stopTimersAndLoops()
    try { soundRef.current?.dispose?.() } catch (e) { void e }
  })

  const handleAction = useCallback((id: string) => {
    const host = hostRef.current
    if (!host) return
    const el = host.document.getElementById(id)
    if (el && !el.disabled && !el.hidden) el.__fireClick()
  }, [])

  const handleSelectSite = useCallback((siteIndex: number) => {
    const M = mainRef.current
    if (!M) return
    M.__goSite(siteIndex)
  }, [])

  const handleSelectFloor = useCallback((floor: number) => {
    const M = mainRef.current
    if (!M) return
    M.__selectFloor(floor)
  }, [])

  const handleDialogButton = useCallback((id: string) => {
    const host = hostRef.current, M = mainRef.current
    if (!host || !M) return
    if (id.startsWith('choice:')) { M.__clickDialogChoice(Number(id.slice(7))); return }
    const el = host.document.getElementById(id)
    if (el) el.__fireClick()
  }, [])

  const sendPointer = useCallback((type: string, list: any[]) => {
    const M = mainRef.current
    if (!M || !list?.length) return
    const rect = rectRef.current
    for (const t of list) {
      const rawX = typeof t.clientX === 'number' ? t.clientX : (typeof t.x === 'number' ? t.x + rect.left : rect.left)
      const rawY = typeof t.clientY === 'number' ? t.clientY : (typeof t.y === 'number' ? t.y + rect.top : rect.top)
      const id = (t.identifier !== undefined && t.identifier !== null ? Number(t.identifier) : 0) + 1
      M.__canvasEvent(type, rawX - rect.left, rawY - rect.top, id, 0)
    }
  }, [])

  const onTouchStart = useCallback((e: any) => {
    lastTouchAtRef.current = Date.now()
    const list = e?.changedTouches || (e?.touches ? [e.touches[0]] : [])
    if (list.length === 1) {
      const rect = rectRef.current
      const t = list[0]
      const rawX = typeof t.clientX === 'number' ? t.clientX : (typeof t.x === 'number' ? t.x + rect.left : rect.left)
      const rawY = typeof t.clientY === 'number' ? t.clientY : (typeof t.y === 'number' ? t.y + rect.top : rect.top)
      downInfoRef.current = { x: rawX - rect.left, y: rawY - rect.top, t: Date.now() }
      const ms = mainRef.current?.__getState?.()
      if (ms?.endingActive) {
        mainRef.current.__skipEnding()
        return
      }
    }
    sendPointer('pointerdown', list)
  }, [sendPointer])

  const onTouchMove = useCallback((e: any) => {
    sendPointer('pointermove', e?.changedTouches || e?.touches || [])
  }, [sendPointer])

  const onTouchEnd = useCallback((e: any) => {
    const now = Date.now()
    lastTouchAtRef.current = now
    const list = e?.changedTouches || e?.touches || []
    sendPointer('pointerup', list)
    if (list.length === 1 && mainRef.current) {
      const rect = rectRef.current
      const t = list[0]
      const lx = (typeof t.clientX === 'number' ? t.clientX : (typeof t.x === 'number' ? t.x + rect.left : rect.left)) - rect.left
      const ly = (typeof t.clientY === 'number' ? t.clientY : (typeof t.y === 'number' ? t.y + rect.top : rect.top)) - rect.top
      const moved = Math.hypot(lx - downInfoRef.current.x, ly - downInfoRef.current.y)
      if (moved < 10 && now - downInfoRef.current.t < 260) {
        const picked = mainRef.current.__pickAt?.(lx, ly)
        if (!picked?.normal) {
          if (now - lastBlankTapRef.current.t < 320 && Math.hypot(lx - lastBlankTapRef.current.x, ly - lastBlankTapRef.current.y) < 28) {
            mainRef.current.__resetCamera?.()
            lastBlankTapRef.current = { x: 0, y: 0, t: 0 }
          } else {
            lastBlankTapRef.current = { x: lx, y: ly, t: now }
          }
        }
      }
    }
  }, [sendPointer])

  const onTouchCancel = useCallback((e: any) => {
    sendPointer('pointercancel', e?.changedTouches || e?.touches || [])
  }, [sendPointer])

  const onClick = useCallback((e: any) => {
    if (Date.now() - lastTouchAtRef.current < 700) return
    const M = mainRef.current
    if (!M) return
    if (M.__getState?.()?.endingActive) { M.__skipEnding(); return }
    const rect = rectRef.current
    const cx = typeof e?.clientX === 'number' ? e.clientX : (e?.detail?.x !== undefined ? e.detail.x + rect.left : rect.left + rect.width / 2)
    const cy = typeof e?.clientY === 'number' ? e.clientY : (e?.detail?.y !== undefined ? e.detail.y + rect.top : rect.top + rect.height / 2)
    const lx = cx - rect.left, ly = cy - rect.top
    M.__canvasEvent('pointerdown', lx, ly, 1, 0)
    M.__canvasEvent('pointerup', lx, ly, 1, 0)
  }, [])

  const canvasTouchProps: any = {
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onTouchCancel,
  }

  return (
    <View className="flex w-full flex-col overflow-hidden" style={{ height: '100vh', background: '#f7f1e2' }}>
      <CustomNavSpace />
      <View
        id="landing-stage"
        className="relative w-full flex-1 overflow-hidden"
        style={{ background: 'radial-gradient(ellipse at 46% 34%, #fffcf0 0%, #f7f1e2 68%, #efe6d3 100%)' }}
      >
        <Image
          src={sceneryUrl}
          mode="aspectFill"
          style={{
            position: 'absolute',
            left: 0,
            top: '8%',
            width: '100%',
            height: '68%',
            opacity: snap ? 0.45 : 0,
            maskImage: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, #000 24%, #000 76%, rgba(0,0,0,0) 100%)',
          }}
        />
        <View style={{ position: 'absolute', left: 0, top: '64%', height: '12.2%', width: '100%', background: 'linear-gradient(180deg, rgba(247,241,226,0), #f7f1e2)' }} />
        <Canvas
          id="landing-world-canvas"
          type="webgl"
          style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }}
          onClick={onClick}
          {...canvasTouchProps}
        />
        <CommissionHud
          snap={snap}
          viewW={stageSize.w}
          viewH={stageSize.h}
          stageOffsetTop={stageTop}
          firstVisitGuide={guidePending}
          onDismissFirstGuide={handleMarkGuideSeen}
          onAction={handleAction}
          onSelectSite={handleSelectSite}
          onSelectFloor={handleSelectFloor}
          onDialogButton={handleDialogButton}
        />
        {bootError ? (
          <View className="absolute left-4 right-4 bottom-4 rounded-xl bg-[#fff3e0] p-3 text-center">
            <Text className="text-xs text-[#8a3b1a]">{bootError}</Text>
          </View>
        ) : null}
      </View>
    </View>
  )
}
