import { CardCollapseSim } from './shared/card-collapse.js'
import sfxUrls from './shared/sfx-urls.json'

type Viewport = { width: number; height: number; left?: number; top?: number }

type CardEngineOptions = {
  THREE: any
  canvasNode: any
  width: number
  height: number
  pixelRatio?: number
  sound: any
  onHud: (snapshot: any) => void
  onMarkers: (markers: Array<{ id: number; label: string; x: number; y: number }>) => void
}

function makeWorkerFigure(THREE: any) {
  const group = new THREE.Group()
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xe86a33 })
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xffd9ad })
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x2d4649 })
  const helmMat = new THREE.MeshLambertMaterial({ color: 0xffbe2e })
  const boxGeo = new THREE.BoxGeometry(1, 1, 1)
  const addBox = (mat: any, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(boxGeo, mat)
    m.scale.set(sx, sy, sz)
    m.position.set(x, y, z)
    group.add(m)
    return m
  }
  addBox(darkMat, 0.16, 0.45, 0.18, -0.12, 0.22, 0)
  addBox(darkMat, 0.16, 0.45, 0.18, 0.12, 0.22, 0)
  addBox(bodyMat, 0.52, 0.55, 0.32, 0, 0.72, 0)
  const headGeo = new THREE.SphereGeometry(0.21, 10, 8)
  const head = new THREE.Mesh(headGeo, skinMat)
  head.position.set(0, 1.16, 0)
  group.add(head)
  const brimGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12)
  const brim = new THREE.Mesh(brimGeo, helmMat)
  brim.position.set(0, 1.31, 0)
  group.add(brim)
  const capGeo = new THREE.SphereGeometry(0.24, 10, 8)
  const cap = new THREE.Mesh(capGeo, helmMat)
  cap.scale.set(1, 0.72, 1)
  cap.position.set(0, 1.34, 0)
  group.add(cap)
  const armL = addBox(skinMat, 0.14, 0.5, 0.14, -0.36, 0.74, 0)
  const armR = addBox(skinMat, 0.14, 0.5, 0.14, 0.36, 0.86, 0)
  armR.rotation.z = -2.2
  return { group, armR, geometries: [boxGeo, headGeo, brimGeo, capGeo], materials: [bodyMat, skinMat, darkMat, helmMat] }
}

export function createCardEngine(opts: CardEngineOptions) {
  const { THREE, canvasNode, sound, onHud, onMarkers } = opts
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xeef4ee)

  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 120)
  camera.position.set(10.5, 9.2, 12.5)
  camera.lookAt(0, 2.55, 0)

  const renderer = new THREE.WebGLRenderer({ antialias: false })
  renderer.setPixelRatio(Math.min(opts.pixelRatio || 1.5, 1.5))
  renderer.setSize(opts.width, opts.height, false)
  renderer.setClearColor(0xeef4ee, 1)
  renderer.shadowMap.enabled = false

  const hemi = new THREE.HemisphereLight(0xfff8e8, 0x8bb0a2, 1.65)
  const dir = new THREE.DirectionalLight(0xfff4dc, 1.35)
  dir.position.set(6, 14, 9)
  scene.add(hemi, dir)

  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const materials = new Map()
  function matFor(color: number) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }))
    return materials.get(color)
  }

  // Decorative low-poly trees and side lift platform (static scene dressing).
  const decorGroup = new THREE.Group()
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x9a6a42 })
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x67ad7d })
  const leafGeo = new THREE.SphereGeometry(0.58, 8, 6)
  for (const [tx, tz] of [[-5.4, -2.6], [-5.8, 2.4], [5.6, -3.0], [5.9, 3.4]]) {
    const trunk = new THREE.Mesh(unitBox, trunkMat)
    trunk.scale.set(0.24, 0.9, 0.24)
    trunk.position.set(tx, 0.45, tz)
    const crown = new THREE.Mesh(leafGeo, leafMat)
    crown.position.set(tx, 1.25, tz)
    decorGroup.add(trunk, crown)
  }
  const platformMat = new THREE.MeshLambertMaterial({ color: 0x3d8f85 })
  const lift = new THREE.Mesh(unitBox, platformMat)
  lift.scale.set(1.5, 0.16, 1.5)
  lift.position.set(4.2, 1.1, 1.5)
  decorGroup.add(lift)
  scene.add(decorGroup)

  const worker = makeWorkerFigure(THREE)
  worker.group.position.set(4.2, 1.2, 1.5)
  scene.add(worker.group)

  // Hammer group
  const hammer = new THREE.Group()
  const handle = new THREE.Mesh(unitBox, new THREE.MeshLambertMaterial({ color: 0x9a6238 }))
  handle.scale.set(0.14, 1.5, 0.14)
  handle.position.y = 0.55
  const hammerHeadMat = new THREE.MeshLambertMaterial({ color: 0x334f52 })
  const head = new THREE.Mesh(unitBox, hammerHeadMat)
  head.scale.set(1.05, 0.5, 0.52)
  head.position.y = 1.32
  hammer.add(handle, head)
  hammer.visible = false
  scene.add(hammer)

  // Candidate glow rings (shared geometry/material)
  const ringGeo = new THREE.TorusGeometry(0.52, 0.06, 6, 20)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffbe2e })
  const rings = [0, 1, 2].map(() => {
    const r = new THREE.Mesh(ringGeo, ringMat)
    r.rotation.x = Math.PI / 2
    r.visible = false
    scene.add(r)
    return r
  })

  // Instanced particle cubes
  const particleGeo = new THREE.BoxGeometry(1, 1, 1)
  const particleMat = new THREE.MeshLambertMaterial({ color: 0xe8b066 })
  const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, 48)
  particleMesh.frustumCulled = false
  scene.add(particleMesh)
  const dummy = new THREE.Object3D()

  const model: any = new CardCollapseSim({ maxHits: 3 })
  const partMeshes = new Map<number, any>()
  const pickMeshes: any[] = []

  function buildPartMeshes() {
    for (const m of partMeshes.values()) scene.remove(m)
    partMeshes.clear()
    pickMeshes.length = 0
    for (const p of model.parts) {
      const mesh = new THREE.Mesh(unitBox, matFor(p.color))
      mesh.scale.set(p.w, p.h, p.l)
      mesh.position.set(p.x, p.y, p.z)
      mesh.userData.partId = p.id
      scene.add(mesh)
      partMeshes.set(p.id, mesh)
      if (p.kind === 'post' || p.kind === 'wall') pickMeshes.push(mesh)
    }
  }
  buildPartMeshes()

  let width = opts.width || 343
  let height = opts.height || 380
  let disposed = false
  let running = false
  let lastTs: number | null = null
  let clock = 0
  let lastHudKey = ''
  let lastMarkersKey = ''
  const camBase = { x: 10.5, y: 9.2, z: 12.5 }
  const lookTarget = new THREE.Vector3(0, 2.45, 0)
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const proj = new THREE.Vector3()

  function applyViewport(w: number, h: number) {
    if (!(w > 0 && h > 0)) return
    width = w; height = h
    const aspect = w / h
    const minHalfH = 3.55
    const minHalfW = 4.55
    let halfH = minHalfW / aspect
    if (halfH < minHalfH) halfH = minHalfH
    const halfW = halfH * aspect
    camera.left = -halfW; camera.right = halfW
    camera.top = halfH; camera.bottom = -halfH
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
  }
  applyViewport(width, height)

  function pushHud(force = false) {
    const hud = model.getHud()
    const key = `${hud.phase}|${hud.damage}|${hud.score}|${hud.hits}|${hud.hint}|${hud.resultTitle}`
    if (force || key !== lastHudKey) {
      lastHudKey = key
      onHud(hud)
    }
  }

  function syncParts(dt: number) {
    for (const p of model.parts) {
      const mesh = partMeshes.get(p.id)
      if (!mesh) continue
      mesh.position.set(p.x, p.y, p.z)
      mesh.rotation.set(p.rx, p.ry || 0, p.rz)
      if (p.removed && !p.detached) mesh.visible = false
      else mesh.visible = true
      if (p.candidate && model.phase === 'ready' && !p.detached && !p.removed) {
        const pulse = 1 + Math.sin(clock * 6 + p.id) * 0.07
        mesh.scale.set(p.w * pulse, p.h, p.l * pulse)
      } else {
        mesh.scale.set(p.w, p.h, p.l)
      }
    }

    const hud = model.getHud()
    // Rings over active candidates
    for (let i = 0; i < 3; i++) {
      const c = hud.candidates[i]
      const ring = rings[i]
      if (c) {
        ring.visible = true
        ring.position.set(c.x, c.y - 0.35 + Math.sin(clock * 4 + i) * 0.12, c.z)
      } else ring.visible = false
    }

    // Markers projected to screen (throttled by movement key)
    const markers: Array<{ id: number; label: string; x: number; y: number }> = []
    camera.updateMatrixWorld()
    for (const c of hud.candidates.slice(0, 3)) {
      proj.set(c.x, c.y + 0.25, c.z).project(camera)
      const sx = (proj.x * 0.5 + 0.5) * width
      const sy = (-proj.y * 0.5 + 0.5) * height
      markers.push({ id: c.id, label: c.label, x: Math.round(sx), y: Math.round(sy) })
    }
    const mkKey = JSON.stringify(markers)
    if (mkKey !== lastMarkersKey) {
      lastMarkersKey = mkKey
      onMarkers(markers)
    }

    // Hammer pose
    if (model.swing.active) {
      const t = model.swing.t
      hammer.visible = true
      const swingDown = Math.min(1, t / 0.13)
      const back = t > 0.16 ? Math.min(1, (t - 0.16) / 0.18) : 0
      const angle = -0.9 + swingDown * 1.45 - back * 0.75
      hammer.position.set(model.swing.x + 1.15, model.swing.y + 0.55, model.swing.z + 1.05)
      hammer.rotation.set(0, 0.6, angle)
    } else hammer.visible = false

    // Particles via InstancedMesh
    for (let i = 0; i < model.particles.length; i++) {
      const pt = model.particles[i]
      if (pt.active) {
        dummy.position.set(pt.x, pt.y, pt.z)
        dummy.rotation.set(pt.rx, pt.ry, 0)
        dummy.scale.set(pt.size, pt.size, pt.size)
      } else {
        dummy.position.set(0, -50, 0)
        dummy.scale.set(0.001, 0.001, 0.001)
      }
      dummy.updateMatrix()
      particleMesh.setMatrixAt(i, dummy.matrix)
    }
    particleMesh.instanceMatrix.needsUpdate = true

    // Camera shake & worker wave
    const sh = model.shake
    camera.position.set(
      camBase.x + Math.sin(clock * 57) * sh,
      camBase.y + Math.cos(clock * 49) * sh * 0.6,
      camBase.z + Math.cos(clock * 53) * sh,
    )
    camera.lookAt(lookTarget)
    worker.armR.rotation.z = -2.2 + Math.sin(clock * 3.2) * 0.25
  }

  // Sim sound bindings (all derived from real simulation events)
  const offSimEvent = model.onEvent((ev, data) => {
    if (ev === 'swing') sound?.play('swing', { volume: 0.65 })
    if (ev === 'hit') {
      sound?.play('hit', { volume: 0.8 })
      if (data.kind === 'wall') sound?.play('break', { volume: 0.65 })
    }
    if (ev === 'strain') sound?.play('strain', { volume: 0.6 })
    if (ev === 'collapse') sound?.play('break', { volume: 0.85 })
    if (ev === 'debris-impact') sound?.play(data.heavy ? 'crash' : 'break', { minGapMs: data.heavy ? 420 : 160, volume: data.heavy ? 0.85 : 0.5 })
    if (ev === 'round-end') sound?.play(data.win ? 'finish' : 'strain', { minGapMs: 200, volume: 0.8 })
  })

  function tick(ts?: number) {
    if (disposed || !running) return
    const now = typeof ts === 'number' && ts > 0 ? ts : Date.now()
    const dt = lastTs === null ? 1 / 60 : Math.min(0.1, Math.max(0, (now - lastTs) / 1000))
    lastTs = now
    clock += dt
    model.update(dt)
    syncParts(dt)
    pushHud(false)
    renderer.render(scene, camera)
  }

  // Draw first playable frame before loop starts
  syncParts(0)
  pushHud(true)
  renderer.render(scene, camera)
  renderer.setAnimationLoop((ts: number) => tick(ts))
  running = true

  return {
    strikeById(id: number) {
      if (disposed) return { ok: false, reason: 'disposed' }
      const r = model.strike(id)
      syncParts(0)
      pushHud(true)
      return r
    },
    pickAtLocal(lx: number, ly: number) {
      if (disposed) return { ok: false, reason: 'disposed' }
      ndc.set((lx / width) * 2 - 1, -(ly / height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const aliveMeshes = pickMeshes.filter((m) => {
        const p = model.partById(m.userData.partId)
        return p && !p.removed && !p.detached
      })
      const hits = raycaster.intersectObjects(aliveMeshes, false)
      if (hits.length) {
        const id = hits[0].object.userData.partId
        return this.strikeById(id)
      }
      // Screen-space nearest candidate fallback for small touch targets
      let best: { id: number; d: number } | null = null
      for (const c of model.getCandidates()) {
        proj.set(c.x, c.y - 0.3, c.z).project(camera)
        const sx = (proj.x * 0.5 + 0.5) * width
        const sy = (-proj.y * 0.5 + 0.5) * height
        const d = Math.hypot(sx - lx, sy - ly)
        if (d < 46 && (!best || d < best.d)) best = { id: c.id, d }
      }
      if (best) return this.strikeById(best.id)
      return { ok: false, reason: 'empty' }
    },
    reset() {
      if (disposed) return
      model.reset()
      buildPartMeshes()
      lastMarkersKey = ''
      lastHudKey = ''
      syncParts(0)
      pushHud(true)
    },
    resize(vp: Viewport) {
      if (disposed) return
      applyViewport(vp.width, vp.height)
      syncParts(0)
      renderer.render(scene, camera)
    },
    pause() {
      if (!running) return
      running = false
      renderer.setAnimationLoop(null)
      sound?.stopAll?.()
      lastTs = null
      console.log('[card-game] loop paused on hide')
    },
    resume() {
      if (disposed || running) return
      lastTs = null
      renderer.setAnimationLoop((ts: number) => tick(ts))
      running = true
      console.log('[card-game] loop resumed on show')
    },
    dispose() {
      if (disposed) return
      disposed = true
      running = false
      renderer.setAnimationLoop(null)
      offSimEvent()
      sound?.stopAll?.()
      for (const m of partMeshes.values()) scene.remove(m)
      partMeshes.clear()
      unitBox.dispose()
      ringGeo.dispose()
      ringMat.dispose()
      particleGeo.dispose()
      particleMat.dispose()
      particleMesh.dispose?.()
      leafGeo.dispose()
      trunkMat.dispose()
      leafMat.dispose()
      platformMat.dispose()
      hammerHeadMat.dispose()
      worker.materials.forEach((m: any) => m.dispose())
      worker.geometries.forEach((g: any) => g.dispose())
      for (const m of materials.values()) m.dispose()
      materials.clear()
      renderer.dispose()
      if (typeof THREE.dispose === 'function') THREE.dispose()
      console.log('[card-game] disposed')
    },
    // Expose safe diagnostics for automated QA verification via console
    debugStats() {
      return { parts: model.parts.length, drawCalls: renderer.info?.render?.calls ?? -1, triangles: renderer.info?.render?.triangles ?? -1 }
    },
  }
}
