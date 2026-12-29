import { Model, campaign, missions, partName, dt as PHYS_DT } from './shared/physics/physics.js'
import { targetScore } from './shared/physics/trial.js'
import { createSoundPlayer } from './shared/common/sound.js'
import sfxUrls from './shared/common/sfx-urls.json'

export type LandingMode = 'commission' | 'survival' | 'sandbox'

const SITE_COLORS: Record<string, number> = {
  post: 0xc98b4b,
  brick: 0xe0664b,
  window: 0x8ecfc5,
  deck: 0xeedcb8,
  base: 0xd5cab1,
  bar: 0xb9824c,
  books: 0x4f8a86,
  table: 0xc48b54,
  stool: 0xe09a4f,
  pot: 0xe07d52,
  planter: 0x68ad7c,
  case: 0xd8a55f,
  crate: 0xd59b52,
  toolbox: 0xe86a33,
  tank: 0x6aa8b5,
  vent: 0x87999b,
  cup: 0xfff4da,
  stack: 0xb98955,
  mug: 0xf8efe0,
  book: 0xe88a52,
  lamp: 0xffd26b,
  trophy: 0xffc933,
  chip: 0xd79b62,
  splinter: 0xc98b4b,
  scrap: 0xd9b277,
  partition: 0xe9dec6,
  sign: 0x148c7b,
}

export type LandingHud = {
  mode: LandingMode
  phase: string // cover | playing | won | lost
  levelNumber: number
  levelTitle: string
  score: number
  best: number
  timeLeft: number
  goalText: string
  goalTarget: number
  statusText: string
  outcomeTitle: string
  outcomeSub: string
  combo: number
  lowGravity: boolean
  mega: boolean
  ready: boolean
}

export function createLandingEngine(opts: {
  THREE: any
  width: number
  height: number
  pixelRatio?: number
  apiForAudio: any
  loadSave: () => any
  storeSave: (s: any) => void
  initialMode?: LandingMode
  onHud: (h: LandingHud) => void
}) {
  const { THREE, soundless, onHud } = { THREE: opts.THREE, soundless: false, onHud: opts.onHud }
  const sound = createSoundPlayer(opts.apiForAudio, sfxUrls)
  let saveData = opts.loadSave?.() || {}
  if (typeof saveData !== 'object' || !saveData) saveData = {}

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xeef4ee)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 160)
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(opts.pixelRatio || 1.5, 2))
  renderer.setSize(opts.width || 375, opts.height || 600, false)
  renderer.setClearColor(0xeef4ee, 1)
  renderer.shadowMap.enabled = false

  const hemi = new THREE.HemisphereLight(0xfff8ea, 0x8ca99f, 1.65)
  const dir = new THREE.DirectionalLight(0xfff1d6, 1.4)
  dir.position.set(8, 16, 11)
  scene.add(hemi, dir)

  const groundGeo = new THREE.PlaneGeometry(120, 120)
  const groundMat = new THREE.MeshLambertMaterial({ color: 0xdbece3 })
  const groundPlane = new THREE.Mesh(groundGeo, groundMat)
  groundPlane.rotation.x = -Math.PI / 2
  groundPlane.position.y = -0.84
  scene.add(groundPlane)

  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const mats = new Map<number, any>()
  function matFor(c: number) {
    if (!mats.has(c)) mats.set(c, new THREE.MeshLambertMaterial({ color: c }))
    return mats.get(c)
  }

  // Particle pool (instanced)
  const pGeo = new THREE.BoxGeometry(1, 1, 1)
  const pMat = new THREE.MeshBasicMaterial({ color: 0xf0a85c })
  const pMesh = new THREE.InstancedMesh(pGeo, pMat, 40)
  pMesh.frustumCulled = false
  scene.add(pMesh)
  const particles = Array.from({ length: 40 }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0.12 }))
  const dummy = new THREE.Object3D()
  function burst(x: number, y: number, z: number) {
    let n = 0
    for (const p of particles) {
      if (p.life > 0) continue
      const a = Math.random() * Math.PI * 2
      p.life = 0.55 + Math.random() * 0.35
      p.x = x; p.y = y; p.z = z
      p.vx = Math.cos(a) * 3.2; p.vz = Math.sin(a) * 3.2; p.vy = 2.4 + Math.random() * 3
      p.s = 0.12 + Math.random() * 0.12
      n++
      if (n >= 16) break
    }
  }

  let m: any = null
  let rootGroup = new THREE.Group()
  let lastBuiltItemCount = -1
  scene.add(rootGroup)
  const itemNodes = new Map<number, any>()
  const pickMeshes: any[] = []

  let mode: LandingMode = opts.initialMode || 'commission'
  let phase: 'playing' | 'won' | 'lost' = 'playing'
  let levelIdx = 0
  let layoutIdx = 0
  let trialLayout = 0
  let score = 0
  let best = 0
  let timeLeft = 30
  let trialStarted = false
  let goalScore = 0
  let liveTicks = 0
  let physAcc = 0
  let clock = 0
  let combo = 0
  let comboTimer = 0
  let lowGravity = false
  let mega = false
  let statusText = '点构件挥锤，看准支撑再下手'
  let outcomeTitle = ''
  let outcomeSub = ''
  let lastHudKey = ''
  let disposed = false
  let running = false
  let lastTs: number | null = null
  let camYaw = 0.66
  let coverFraming = true

  function clearMeshes() {
    scene.remove(rootGroup)
    rootGroup = new THREE.Group()
    scene.add(rootGroup)
    itemNodes.clear()
    pickMeshes.length = 0
  }

  function colorFor(i: any) {
    if (i.deck) return i.f === m.site.floors - 1 ? 0x148c7b : SITE_COLORS.deck
    if (i.wall && i.disguised) return 0xead9bc
    return SITE_COLORS[i.kind] || 0xd7b385
  }

  function buildMeshes() {
    lastBuiltItemCount = m ? m.items.length : -1
    clearMeshes()
    if (!m) return
    for (const i of m.items) {
      if (i.kind === 'ground' || i.kind === 'lamp' || i.kind === 'partition') continue
      const body = m.body(i)
      const t = body.translation()
      if (i.deck && i.deck.rects?.length) {
        const g = new THREE.Group()
        for (const [l, b, r, tp] of i.deck.rects) {
          const child = new THREE.Mesh(unitBox, matFor(colorFor(i)))
          const w = r - l, d = tp - b
          child.scale.set(w, i.h, d)
          child.position.set((l + r) / 2 - t.x, 0, (b + tp) / 2 - t.z)
          child.userData.partId = i.id
          g.add(child)
          if (!i.tile) pickMeshes.push(child)
        }
        g.position.set(t.x, t.y, t.z)
        rootGroup.add(g)
        itemNodes.set(i.id, g)
      } else {
        const mesh = new THREE.Mesh(unitBox, matFor(colorFor(i)))
        mesh.scale.set(Math.max(0.05, i.w), Math.max(0.05, i.h), Math.max(0.05, i.l))
        mesh.position.set(t.x, t.y, t.z)
        mesh.userData.partId = i.id
        rootGroup.add(mesh)
        itemNodes.set(i.id, mesh)
        if (m.parts.includes(i)) pickMeshes.push(mesh)
      }
    }
  }

  function syncMeshes() {
    if (!m) return
    for (const i of m.items) {
      const node = itemNodes.get(i.id)
      if (!node) continue
      const body = m.body(i)
      const pos = body.translation()
      const rot = body.rotation()
      node.position.set(pos.x, pos.y, pos.z)
      node.quaternion.set(rot.x, rot.y, rot.z, rot.w)
      node.visible = body.isEnabled()
    }
    for (let k = 0; k < particles.length; k++) {
      const p = particles[k]
      if (p.life > 0) {
        dummy.position.set(p.x, p.y, p.z)
        dummy.rotation.set(clock * 4, clock * 3, 0)
        dummy.scale.set(p.s, p.s, p.s)
      } else {
        dummy.position.set(0, -40, 0)
        dummy.scale.set(0.001, 0.001, 0.001)
      }
      dummy.updateMatrix()
      pMesh.setMatrixAt(k, dummy.matrix)
    }
    pMesh.instanceMatrix.needsUpdate = true
  }

  function fitCamera() {
    const aspect = Math.max(0.35, camera.aspect || 1)
    const floors = m?.site?.floors || 3
    const aspectFactor = Math.max(1, 1.05 / aspect)
    const dist = (15 + floors * 2.6) * aspectFactor
    const ty = coverFraming ? -0.9 : floors * 1.05
    const distScale = coverFraming ? 1.5 : 1
    camera.position.set(Math.sin(camYaw) * dist * distScale, (floors * 1.05) + dist * 0.56 * distScale, Math.cos(camYaw) * dist * distScale)
    camera.lookAt(0, ty, 0)
  }

  function readBest() {
    if (mode === 'commission') best = Number(saveData[`best_site_${m.index}`] || 0)
    else if (mode === 'survival') best = Number(saveData.best_survival || 0)
    else best = Number(saveData.best_sandbox || 0)
  }

  function recordBest() {
    if (score > best) {
      best = score
      if (mode === 'commission') saveData[`best_site_${m.index}`] = best
      else if (mode === 'survival') saveData.best_survival = best
      else saveData.best_sandbox = best
      try { opts.storeSave?.(saveData) } catch (e) { void e }
    }
  }

  function makeModel() {
    if (m) { try { m.free() } catch (e) { void e } m = null }
    if (mode === 'commission') {
      const site = campaign[levelIdx % campaign.length]
      m = new Model(site, 1, false, false)
      m.allowUndo = true
      goalScore = 0
      timeLeft = 30
    } else if (mode === 'survival') {
      m = new Model(trialLayout, 1, true, false)
      m.allowUndo = false
      goalScore = targetScore(m, 1)
      timeLeft = 30
    } else {
      const layouts = [4, 0, 5, 2]
      const s = layouts[layoutIdx % layouts.length]
      m = new Model(s === 0 ? 0 : s, 1, false, true)
      m.allowUndo = true
      goalScore = 0
      timeLeft = 30
      lowGravity = false
    }
    m.world.gravity.y = -14
    m.advance(2)
    liveTicks = 20
    physAcc = 0
    trialStarted = false
    score = m.score
    combo = 0
    comboTimer = 0
    phase = 'playing'
    outcomeTitle = ''
    outcomeSub = ''
    mega = false
    readBest()
    statusText = mode === 'commission'
      ? '完成左侧两组目标，再点「验收」'
      : mode === 'survival'
        ? '30 秒连拆冲目标分，别被大风晃倒'
        : '自由解压：试试震一下、低重力或大锤'
    buildMeshes()
    fitCamera()
    syncMeshes()
    pushHud(true)
  }

  function pushHud(force = false) {
    const goals = m?.goals || []
    const goalText = mode === 'commission'
      ? goals.map((g: any) => `${g.label} ${g.n}/${g.need}`).join('   ')
      : mode === 'survival'
        ? `目标分 ${goalScore} · ${Math.max(0, timeLeft).toFixed(1)}s`
        : `破坏结构 ${m?.out?.length || 0} · 连击 ${combo}`
    const levelTitle = mode === 'commission'
      ? `${missions[campaign.indexOf(m?.index ?? 0)]?.[0] || '改造委托'} (${levelIdx + 1}/${campaign.length})`
      : mode === 'survival'
        ? '限时生存 · 第 1 波'
        : '破坏沙盒 · 自由实验'
    const key = [mode, phase, levelIdx, score, best, timeLeft.toFixed(1), goalText, statusText, outcomeTitle, lowGravity, mega, combo].join('|')
    if (force || key !== lastHudKey) {
      lastHudKey = key
      onHud({ mode, phase, levelNumber: levelIdx + 1, levelTitle, score, best, timeLeft, goalText, goalTarget: goalScore, statusText, outcomeTitle, outcomeSub, combo, lowGravity, mega, ready: !!m })
    }
  }

  function finishRound(won: boolean, title: string, sub: string) {
    if (phase !== 'playing') return
    phase = won ? 'won' : 'lost'
    recordBest()
    outcomeTitle = title
    outcomeSub = sub
    statusText = title
    sound.play(won ? 'finish' : 'strain', { volume: 0.85 })
    pushHud(true)
  }

  function strikePart(part: any, forcePower = true, fromMega = false) {
    if (!m || phase !== 'playing' || !part || m.out.includes(part.id)) return false
    const b = m.body(part)
    if (!b || !b.isEnabled()) return false
    const pos = b.translation()
    if (!forcePower && mega) {
      // Mega mode breaks nearby structural parts in one shockwave.
      const targets = m.parts.filter((p: any) => {
        if (m.out.includes(p.id)) return false
        const t = m.body(p).translation()
        return Math.hypot(t.x - pos.x, t.z - pos.z, (t.y - pos.y) * 0.7) < 2.5
      })
      let n = 0
      for (const t of targets) {
        m.begin(t); m.strike(true); m.pause()
        const tp = m.body(t).translation()
        burst(tp.x, tp.y, tp.z)
        n++
      }
      combo += Math.max(1, n - 1)
      comboTimer = 3
      mega = false
      statusText = `超级大锤！一次扫飞 ${n} 处`
      sound.play('crash', { volume: 0.95 })
    } else {
      m.begin(part)
      const ok = m.strike(forcePower)
      m.pause()
      if (ok) {
        burst(pos.x, pos.y, pos.z)
        combo += 1
        comboTimer = 3
        sound.play(combo % 3 === 0 ? 'break' : 'hit', { volume: 0.8 })
        let unstable = false
        try { unstable = m.balance(0).margin < 0 } catch (e) { unstable = false }
        statusText = unstable ? '重心失稳，结构开始倾斜！' : (combo >= 3 ? `${combo} 连破！手感来了` : (part.kind === 'post' || part.kind === 'brick' ? '拆掉一根承重构件！' : '已拆除一块构件'))
      } else {
        sound.play('swing', { volume: 0.5 })
      }
    }
    liveTicks = 420
    if (!trialStarted && (mode === 'survival' || mode === 'commission')) trialStarted = true
    score = m.score + (mode !== 'commission' ? combo * 50 : 0)
    if (mode !== 'commission') score = Math.max(score, m.score)
    return true
  }

  function pickAt(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }) {
    if (!m || phase !== 'playing') return false
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1
    const rc = new THREE.Raycaster()
    rc.setFromCamera(new THREE.Vector2(nx, ny), camera)
    const candidates = pickMeshes.filter((mm) => {
      const id = mm.userData.partId
      const it = m.items[id]
      return it && m.parts.includes(it) && m.body(it).isEnabled() && !m.out.includes(id)
    })
    const hits = rc.intersectObjects(candidates, false)
    if (!hits.length) return false
    const item = m.items[hits[0].object.userData.partId]
    return strikePart(item, true)
  }

  function setMode(next: LandingMode) {
    mode = next
    if (next === 'sandbox') layoutIdx = 0
    makeModel()
    renderer.render(scene, camera)
  }

  function tick(ts?: number) {
    if (disposed || !running) return
    const now = typeof ts === 'number' && ts > 0 ? ts : Date.now()
    const dt = lastTs === null ? 1 / 60 : Math.min(0.1, Math.max(0, (now - lastTs) / 1000))
    lastTs = now
    clock += dt

    if (comboTimer > 0) {
      comboTimer -= dt
      if (comboTimer <= 0) combo = 0
    }

    if (phase === 'playing') {
      if (mode === 'survival' && trialStarted) {
        timeLeft = Math.max(0, timeLeft - dt)
        if (timeLeft <= 0) {
          finishRound(score >= goalScore, score >= goalScore ? '极限收工成功！' : '差一点点达标', `本局 ${score} 分 · 目标 ${goalScore} 分`)
        }
      }
      physAcc += dt
      let steps = 0
      while (liveTicks > 0 && physAcc >= PHYS_DT && steps < 9) {
        m.advance(1)
        physAcc -= PHYS_DT
        liveTicks--
        steps++
      }
      if (physAcc > PHYS_DT * 5) physAcc = 0
      if (m.items.length !== lastBuiltItemCount) buildMeshes()
      if (mode !== 'sandbox' && phase === 'playing' && m.out.length > 0 && m.failed()) {
        finishRound(false, '楼塌得太彻底啦', '重心跑出了支撑范围，重来一次更稳')
      }
      score = Math.max(score, m.score + (mode !== 'commission' ? combo * 30 : 0))
    }

    for (const p of particles) {
      if (p.life <= 0) continue
      p.life -= dt
      p.vy -= 12 * dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      if (p.y < -0.7) { p.y = -0.7; p.vy = 0 }
    }

    syncMeshes()
    pushHud(false)
    renderer.render(scene, camera)
  }

  applyViewport(opts.width, opts.height)
  makeModel()
  renderer.render(scene, camera)
  renderer.setAnimationLoop((ts: number) => tick(ts))
  running = true

  function applyViewport(w: number, h: number) {
    if (!(w > 0 && h > 0)) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
  }

  return {
    setMode,
    setCoverFraming(on: boolean) { coverFraming = !!on; fitCamera(); renderer.render(scene, camera) },
    pickAtLocal(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }) {
      return pickAt(clientX, clientY, rect)
    },
    nextLevel() {
      if (mode === 'commission') levelIdx = (levelIdx + 1) % campaign.length
      else if (mode === 'sandbox') layoutIdx++
      else trialLayout = (trialLayout + 1) % 4
      makeModel()
    },
    restart() {
      makeModel()
    },
    strikeRecommended() {
      if (!m || phase !== 'playing') return false
      const alive = m.parts.filter((p: any) => !m.out.includes(p.id) && m.body(p).isEnabled())
      const isBearingKind = (p: any) => p.kind === 'post' || p.kind === 'brick'
      const mission = mode === 'commission' ? missions[campaign.indexOf(m.index)] : null
      let candidates = alive.filter(isBearingKind)
      if (mission) {
        const g0 = m.goals[0], g1 = m.goals[1]
        const firstIncomplete = g0.n < g0.need ? 1 : g1.n < g1.need ? 2 : 0
        if (firstIncomplete) {
          const predicate: any = firstIncomplete === 1 ? mission[3] : mission[6]
          const matching = candidates.filter((p: any) => predicate(p))
          if (matching.length) candidates = matching
        }
      }
      // Prefer ground-floor posts on the camera-facing side so the hole is immediately visible.
      const frontVisible = candidates.filter((p: any) => p.f === 0 && (p.z > 0.5 || Math.abs(p.z) < 0.2))
      const pool = frontVisible.length ? frontVisible : (candidates.filter((p: any) => p.f === 0).length ? candidates.filter((p: any) => p.f === 0) : candidates)
      let target = pool[0]
      let minMargin = Infinity
      try {
        for (const p of pool) {
          const bal = m.balance(p.f, p.id)
          const mg = typeof bal?.margin === 'number' ? bal.margin : 0
          if (mg < minMargin) { minMargin = mg; target = p }
        }
      } catch (e) { target = pool[0] }
      if (!target) { statusText = '没有可拆的承重目标了，点验收试试'; pushHud(true); return false }
      const ok = strikePart(target, true)
      pushHud(true)
      return ok
    },
    verifyCommission() {
      if (!m || mode !== 'commission' || phase !== 'playing') return false
      if (m.failed()) { finishRound(false, '楼体正在倾倒', '等结构稳下来或撤回一步再验收'); return false }
      if (!m.eligible) { statusText = '两组目标还没拆够，看上方进度'; pushHud(true); return false }
      finishRound(true, '改造委托完成！', `得分 ${m.score} · ${levelTitleLabel()}`)
      return true
    },
    undo() {
      if (!m || mode === 'survival' || !m.history.length) { statusText = '当前模式或本局没有可撤回的步骤'; pushHud(true); return false }
      m.undo()
      liveTicks = 60
      score = m.score
      if (phase !== 'playing') { phase = 'playing'; outcomeTitle = ''; outcomeSub = '' }
      statusText = '已撤回上一步拆除'
      buildMeshes()
      pushHud(true)
      return true
    },
    rotateCamera() {
      const yaws = [0.66, -0.72, 2.35, -2.3]
      const idx = yaws.findIndex((y) => Math.abs(y - camYaw) < 0.05)
      camYaw = yaws[(idx + 1) % yaws.length]
      fitCamera()
    },
    quakeNow() {
      if (!m) return
      for (const d of m.decks) {
        const b = m.body(d)
        if (b?.isEnabled() && typeof b.applyImpulse === 'function') b.applyImpulse({ x: (Math.random() - 0.5) * 75, y: 6, z: (Math.random() - 0.5) * 45 }, true)
      }
      liveTicks = 360
      statusText = '地震冲击！楼体正在承受晃动'
      sound.play('crash', { volume: 0.8 })
    },
    toggleGravity() {
      if (!m) return
      lowGravity = !lowGravity
      m.world.gravity.y = lowGravity ? -4.2 : -14
      liveTicks = 300
      statusText = lowGravity ? '低重力开启：碎片慢慢飘' : '恢复正常重力'
      sound.play('swing', { volume: 0.6 })
    },
    toggleMega() {
      mega = !mega
      statusText = mega ? '大锤已装填：点一根柱范围横扫' : '已收起超级大锤'
      sound.play('swing', { volume: 0.6 })
    },
    resize(vp: { width: number; height: number }) {
      applyViewport(vp.width, vp.height)
      fitCamera()
      renderer.render(scene, camera)
    },
    pause() {
      if (!running) return
      running = false
      renderer.setAnimationLoop(null)
      sound.stopAll()
      lastTs = null
      console.log('[landing-game] loop paused on hide')
    },
    resume() {
      if (disposed || running) return
      lastTs = null
      renderer.setAnimationLoop((ts: number) => tick(ts))
      running = true
      console.log('[landing-game] loop resumed on show')
    },
    dispose() {
      if (disposed) return
      disposed = true
      running = false
      renderer.setAnimationLoop(null)
      sound.dispose()
      if (m) { try { m.free() } catch (e) { void e } m = null }
      unitBox.dispose(); groundGeo.dispose(); pGeo.dispose(); pMat.dispose()
      groundMat.dispose(); pMesh.dispose?.()
      for (const mat of mats.values()) mat.dispose()
      mats.clear()
      renderer.dispose()
      if (typeof THREE.dispose === 'function') THREE.dispose()
      console.log('[landing-game] disposed')
    },
    debugStats() {
      return { items: m?.items?.length || 0, out: m?.out?.length || 0, drawCalls: renderer.info?.render?.calls ?? -1, triangles: renderer.info?.render?.triangles ?? -1 }
    },
  }

  function levelTitleLabel() {
    return missions[campaign.indexOf(m.index)]?.[0] || '委托场景'
  }
}
