// Pure lightweight structural-collapse simulation for the card trial (no WASM, no DOM, no host APIs).
// Units are world metres; x right, y up, z toward front camera.

const PALETTE = {
  post: 0xc98b4b,
  postCandidate: 0xf2a93b,
  wall: 0xf3e3c3,
  window: 0x8ecfc5,
  deck: 0xe8d6b2,
  roof: 0x148c7b,
  sign: 0xe86a33,
  desk: 0xb97a44,
  screen: 0x2f4649,
  cup: 0xfff6dc,
  chair: 0xe86a33,
  plant: 0x58a870,
  tank: 0x6aa8b5,
  box: 0xd7a35e,
}

const ROUND_COPY = [
  { min: 68, title: '整栋下班！', lines: ['本周待办被一锤清空', '今天不用加班，直接收工！'] },
  { min: 45, title: '拆出大平层！', lines: ['采光通透，甲方看了沉默', '半层改造成露天工位了'] },
  { min: 16, title: '砸出新窗户！', lines: ['通风效果立竿见影', '这一锤，周一绕道走'] },
  { min: 0, title: '这墙真够硬！', lines: ['墙比需求还难拆', '挠痒痒级别，再瞄准点'] },
]

function partMass(p) {
  if (p.deck) return 30
  if (p.kind === 'post') return 16
  if (p.kind === 'wall') return 14
  if (p.kind === 'sign') return 8
  if (p.kind === 'screen' || p.kind === 'cup') return 1
  return 3
}

function rotateVec(x, y, z, rx, ry, rz) {
  // Euler XYZ rotation matching THREE Euler default order XYZ.
  const cx = Math.cos(rx), sx = Math.sin(rx)
  const cy = Math.cos(ry), sy = Math.sin(ry)
  const cz = Math.cos(rz), sz = Math.sin(rz)
  // apply X then Y then Z to vector
  const y1 = y * cx - z * sx
  const z1 = y * sx + z * cx
  const x2 = x * cy + z1 * sy
  const z2 = -x * sy + z1 * cy
  const x3 = x2 * cz - y1 * sz
  const y3 = x2 * sz + y1 * cz
  return { x: x3, y: y3, z: z2 }
}

export class CardCollapseSim {
  constructor(opts = {}) {
    this.maxHits = opts.maxHits || 3
    this.listeners = []
    this.reset()
  }

  onEvent(fn) {
    this.listeners.push(fn)
    return () => {
      this.listeners = this.listeners.filter((f) => f !== fn)
    }
  }

  emit(type, data = {}) {
    for (const fn of this.listeners) fn(type, data)
  }

  reset() {
    this.parts = []
    this.particles = []
    for (let i = 0; i < 48; i++) this.particles.push({ active: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, size: 0.1, life: 0, rx: 0, ry: 0 })
    this.acc = 0
    this.clock = 0
    this.hits = 0
    this.score = 0
    this.damage = 0
    this.combo = 0
    this.phase = 'ready'
    this.phaseTimer = 0
    this.sinceImpact = 0
    this.roundTime = 0
    this.resultTitle = ''
    this.resultLine = ''
    this.shake = 0
    this.hint = '点发光柱，拆掉这周烦恼'
    this.swing = { active: false, t: 0, x: 0, y: 1.4, z: 1.8, partId: null, impacted: false }
    this.nextId = 1
    this._buildCottage()
    this.totalMass = this.parts.filter((p) => !p.fixed).reduce((s, p) => s + partMass(p), 0)
    this._updateDamage()
  }

  _add(o) {
    const p = {
      id: this.nextId++,
      kind: 'post',
      floor: 0,
      x: 0, y: 0, z: 0,
      w: 0.5, h: 1, l: 0.5,
      color: PALETTE.post,
      rx: 0, ry: 0, rz: 0,
      vx: 0, vy: 0, vz: 0,
      vrx: 0, vry: 0, vrz: 0,
      removed: false, detached: false, counted: false,
      delay: 0,
      parentId: null, lx: 0, ly: 0, lz: 0,
      initialX: 0, initialY: 0, initialZ: 0,
      candidate: false,
      label: '',
      ...o,
    }
    p.initialX = p.x; p.initialY = p.y; p.initialZ = p.z
    this.parts.push(p)
    return p
  }

  _buildCottage() {
    this._add({ kind: 'base', fixed: true, x: 0, y: -0.24, z: 0, w: 8.8, h: 0.48, l: 7.2, color: 0xd9ceb3 })
    this._add({ kind: 'base', fixed: true, x: 0, y: -0.5, z: 0, w: 30, h: 0.1, l: 30, color: 0xe7dfca })

    // Floor 0: 6 posts in 3 columns x 2 rows.
    const xs = [-2.2, 0, 2.2]
    const zs = [-1.4, 1.4]
    this.post0 = []
    for (const x of xs) {
      for (const z of zs) {
        const isFront = z > 0
        const p = this._add({
          kind: 'post', floor: 0, col: x, row: z,
          x, y: 1.08, z, w: 0.48, h: 2.16, l: 0.48,
          color: isFront ? PALETTE.postCandidate : PALETTE.post,
          candidate: isFront,
          label: isFront ? String(this._frontCount = (this._frontCount || 0) + 1) : '',
          supportSlab: 'deck0',
        })
        this.post0.push(p)
      }
    }
    this._frontCount = 0
    this.post0.filter((p) => p.candidate).forEach((p, i) => { p.label = String(i + 1) })

    // Floor 0 walls (safe targets: breaking a wall gives points without destabilizing slab).
    const wallSpecs = [
      { x: -1.1, z: 1.44, w: 1.5, l: 0.18 },
      { x: 1.1, z: 1.44, w: 1.5, l: 0.18 },
      { x: -1.1, z: -1.44, w: 1.5, l: 0.18 },
      { x: 1.1, z: -1.44, w: 1.5, l: 0.18 },
    ]
    for (const w of wallSpecs) {
      this._add({ kind: 'wall', floor: 0, x: w.x, y: 1.12, z: w.z, w: w.w, h: 1.86, l: w.l, color: PALETTE.wall })
    }
    // Two side windows/walls visible from right side.
    this._add({ kind: 'wall', floor: 0, x: 2.44, y: 1.12, z: 0, w: 0.18, h: 1.86, l: 1.6, color: PALETTE.window })
    this._add({ kind: 'wall', floor: 0, x: -2.44, y: 1.12, z: 0, w: 0.18, h: 1.86, l: 1.6, color: PALETTE.window })

    // Slab 0
    this.deck0 = this._add({ kind: 'deck', deck: true, floor: 0, key: 'deck0', x: 0, y: 2.32, z: 0, w: 5.3, h: 0.32, l: 3.75, color: PALETTE.deck, tiltX: 0, tiltZ: 0 })

    // Floor 1 posts attached to deck0
    const upXs = [-2.0, 2.0], upZs = [-1.2, 1.2]
    for (const x of upXs) {
      for (const z of upZs) {
        this._add({ kind: 'post', floor: 1, parentSlabKey: 'deck0', x, y: 3.52, z, w: 0.44, h: 2.05, l: 0.44, color: PALETTE.post })
      }
    }
    // Floor 1 back & side infill walls (leave front mostly open so interior furniture shows!)
    this._add({ kind: 'wall', floor: 1, x: 0, y: 3.52, z: -1.3, w: 3.6, h: 1.9, l: 0.16, color: PALETTE.wall })
    this._add({ kind: 'wall', floor: 1, x: -2.12, y: 3.52, z: 0, w: 0.16, h: 1.9, l: 2.2, color: PALETTE.window })

    // Roof slab
    this.deck1 = this._add({ kind: 'deck', deck: true, floor: 1, key: 'deck1', x: 0, y: 4.72, z: 0, w: 5.4, h: 0.34, l: 3.85, color: PALETTE.roof })

    // Signboard on roof front + office props (attached to slabs via relative local offsets)
    const attach = (parent, o) => {
      const p = this._add({ ...o, parentId: parent.id })
      p.lx = p.x - parent.x; p.ly = p.y - parent.y; p.lz = p.z - parent.z
      return p
    }
    attach(this.deck1, { kind: 'sign', x: 0, y: 5.42, z: 1.45, w: 2.9, h: 0.78, l: 0.22, color: PALETTE.sign })
    attach(this.deck1, { kind: 'tank', x: -1.65, y: 5.3, z: -0.85, w: 0.95, h: 0.8, l: 0.95, color: PALETTE.tank })
    attach(this.deck1, { kind: 'box', x: 1.65, y: 5.1, z: -0.9, w: 0.85, h: 0.45, l: 0.85, color: PALETTE.box })

    // Office desk + monitor + chair + plant on slab0 (floor-1 office interior)
    attach(this.deck0, { kind: 'desk', x: 0.85, y: 2.78, z: -0.45, w: 1.4, h: 0.58, l: 0.75, color: PALETTE.desk })
    attach(this.deck0, { kind: 'screen', x: 0.85, y: 3.25, z: -0.62, w: 0.56, h: 0.38, l: 0.12, color: PALETTE.screen })
    attach(this.deck0, { kind: 'chair', x: 0.85, y: 2.72, z: 0.55, w: 0.48, h: 0.5, l: 0.48, color: PALETTE.chair })
    attach(this.deck0, { kind: 'plant', x: -0.95, y: 2.78, z: 0.65, w: 0.45, h: 0.55, l: 0.45, color: PALETTE.plant })
    attach(this.deck0, { kind: 'box', x: -1.35, y: 2.72, z: -0.65, w: 0.62, h: 0.44, l: 0.58, color: PALETTE.box })
  }

  partById(id) {
    return this.parts.find((p) => p.id === id)
  }

  getCandidates() {
    const alivePosts0 = this.parts.filter((p) => p.kind === 'post' && p.floor === 0 && !p.removed && !p.detached)
    const front = alivePosts0.filter((p) => p.z > 0).sort((a, b) => a.x - b.x)
    if (front.length >= 2) return front.slice(0, 3)
    // Building partly damaged: offer remaining spread ground posts
    const pool = alivePosts0.sort((a, b) => a.x - b.x || b.z - a.z)
    return pool.slice(0, 3)
  }

  get partCountTotal() {
    return this.parts.filter((p) => !p.fixed).length
  }

  canStrike() {
    return this.phase === 'ready'
  }

  // Returns { ok, reason, partId }
  strike(partId) {
    if (this.phase === 'result') return { ok: false, reason: 'finished' }
    if (this.phase !== 'ready') return { ok: false, reason: 'busy' }
    const part = this.partById(partId)
    if (!part || part.removed || part.detached) return { ok: false, reason: 'gone' }
    if (part.kind !== 'post' && part.kind !== 'wall') {
      this.hint = '砸柱子或墙试试，这儿是家具'
      this.emit('hint', { text: this.hint })
      return { ok: false, reason: 'not-target' }
    }

    this.hits += 1
    this.combo = 0
    this.phase = 'swinging'
    this.swing = { active: true, t: 0, x: part.x, y: part.y, z: part.z, partId: part.id, impacted: false }
    this.pendingTargetId = part.id
    this.hint = '一锤下去——'
    this.emit('swing', { partId: part.id })
    return { ok: true }
  }

  _applyImpact(part) {
    if (!part || part.removed) return
    part.removed = true
    part.counted = true
    const cx = part.x, cy = part.y, cz = part.z
    // Knock the struck part outward from the cottage center so it visibly flies away.
    const dirX = Math.sign(part.x) || 0.35
    part.detached = true
    part.vx = dirX * (3.4 + Math.random() * 1.2)
    part.vy = 2.4 + Math.random() * 1.4
    part.vz = 2.2 + Math.random() * 1.6
    part.vrx = (Math.random() - 0.5) * 7
    part.vrz = dirX * (4 + Math.random() * 3)
    part.color = part.kind === 'wall' ? PALETTE.wall : PALETTE.post
    this._burst(cx, cy, cz, part.kind === 'wall' ? 12 : 10, part.kind === 'wall' ? 0xe9dcc0 : 0xe2a457)
    this.shake = part.kind === 'post' ? 0.22 : 0.14
    this.combo = 1

    if (part.kind === 'wall') {
      // Walls give guaranteed crisp local feedback without collapsing the house.
      this.score += Math.round(320 * (1 + this.hits * 0.15))
      this.hint = '墙面拆除，安全加分！'
      this.emit('hit', { kind: 'wall', x: cx, y: cy, z: cz })
      this._scoreNearbyAttachments(part, false)
    } else {
      this.score += Math.round(520 * (1 + this.hits * 0.2))
      this.emit('hit', { kind: 'post', x: cx, y: cy, z: cz })
      this._evaluateSupportAfterPostRemoval(part)
    }
    this.sinceImpact = 0
    this.phase = 'settling'
    this.phaseTimer = 0
    this._updateDamage()
  }

  _scoreNearbyAttachments(origin, bonus) {
    // Smashable walls nearby crack lightly (visual score bonus only).
    if (bonus) this.score += 150
  }

  _evaluateSupportAfterPostRemoval(removedPost) {
    const f = removedPost.floor
    if (f === 0) {
      // Crumble local wall / window adjacent to the removed post for immediate feedback on hit #1.
      for (const w of this.parts) {
        if (w.kind !== 'wall' || w.floor !== 0 || w.detached || w.removed) continue
        const dx = w.x - removedPost.x
        const dz = (w.z - removedPost.z) * 0.55
        if (Math.hypot(dx, dz) < 1.75) {
          this._detachPart(w, (w.x - removedPost.x) * 1.2, 0.9, 1.6, 0.16)
        }
      }
      const alive0 = this.parts.filter((p) => p.kind === 'post' && p.floor === 0 && !p.removed && !p.detached)
      const missingLeft = 3 - alive0.filter((p) => p.x < -0.5).length // left col originally 2? compute cleanly below
      const cols = [-2.2, 0, 2.2]
      const missingPerCol = cols.map((cx) => 2 - alive0.filter((p) => Math.abs(p.x - cx) < 0.2).length)
      const totalMissing = missingPerCol.reduce((a, b) => a + b, 0)
      const leftMissing = missingPerCol[0] + missingPerCol[1] * 0.5
      const rightMissing = missingPerCol[2] + missingPerCol[1] * 0.5
      const imbalance = (rightMissing - leftMissing) / 3 // negative leans left, positive leans right

      // Same column bay loses both front & back -> severe bay failure; or >=3 posts removed -> deck fails.
      const bayCollapsed = missingPerCol.some((n) => n >= 2) || totalMissing >= 3
      this.deck0.tiltZTarget = imbalance * (bayCollapsed ? 1.15 : 0.46)
      this.deck0.tiltXTarget = (this.post0.filter((p) => p.removed && p.z > 0).length - this.post0.filter((p) => p.removed && p.z < 0).length) * -0.11
      this.wobble = 1

      if (bayCollapsed) {
        this._detachPart(this.deck0, imbalance * 3.2, -0.6, 0.6, 0.26)
        // Upper floor posts, walls, roof and props collapse in a staggered chain.
        let delay = 0.12
        for (const p of this.parts) {
          if (p.fixed || p.removed || p.detached) continue
          if (p.floor === 1 || p.parentId === this.deck1.id) {
            this._scheduleDetach(p, delay, imbalance * 2.4)
            delay += p.kind === 'post' ? 0.09 : 0.045
          }
        }
        this.hint = '要塌了——整层连锁失稳！'
        this.emit('collapse', { big: true })
      } else if (totalMissing >= 2) {
        this.hint = '危险倾斜！再拆一根试试'
        this.emit('strain', { level: 2 })
        // Slide toppled furniture off the tilted slab after a short moment.
        for (const child of this.parts) {
          if (child.parentId === this.deck0.id && child.kind !== 'wall') {
            this._scheduleDetach(child, 0.35 + (child.id % 3) * 0.1, imbalance * 3.5)
          }
        }
      } else {
        this.hint = '稳住了一点，但楼在晃！'
        this.emit('strain', { level: 1 })
      }
    } else if (f === 1) {
      // Removing a roof-supporting post damages roof stability.
      const alive1 = this.parts.filter((p) => p.kind === 'post' && p.floor === 1 && !p.removed && !p.detached).length
      if (alive1 <= 2 && !this.deck1.detached) {
        this._detachPart(this.deck1, (Math.random() - 0.5) * 3, -0.5, 1.2, 0.18)
        for (const child of this.parts) {
          if (child.parentId === this.deck1.id) this._scheduleDetach(child, 0.12, (child.x > 0 ? 2 : -2))
        }
        this.hint = '屋顶撑不住啦！'
        this.emit('collapse', { big: true })
      }
    }
  }

  _scheduleDetach(part, delay, pushX) {
    part.pendingDetach = { delay, pushX }
  }

  _detachPart(part, pushX, pushY, pushZ, vRot) {
    if (part.detached || part.removed) return
    part.detached = true
    part.vx = pushX + (part.x || 0.6) * 0.72 + (Math.random() - 0.5) * 2.4
    part.vy = pushY + 0.9 + Math.random() * 1.4
    part.vz = pushZ + (part.z || 0.5) * 0.6 + (Math.random() - 0.5) * 2.4
    part.vrx = (Math.random() - 0.5) * 4.2
    part.vry = (Math.random() - 0.5) * 2.5
    part.vrz = -pushX * 0.7 + (Math.random() - 0.5) * vRot * 8
    part.parentId = null // free from parent once detached
    this.combo += 1
    this.score += Math.round(90 * Math.min(8, this.combo))
    if (part.kind !== 'cup' && part.kind !== 'screen') {
      this._burst(part.x, part.y, part.z, part.kind === 'deck' ? 8 : 3, part.color)
    }
    this.shake = Math.min(0.42, this.shake + (part.kind === 'deck' ? 0.26 : 0.08))
    this._burstCounter = (this._burstCounter || 0) + 1
    if (part.kind === 'deck' || (this._burstCounter % 3 === 0)) this.emit('debris-impact', { heavy: part.kind === 'deck' })
  }

  _burst(x, y, z, count, color) {
    let spawned = 0
    for (const pt of this.particles) {
      if (pt.active) continue
      const a = (spawned / count) * Math.PI * 2 + Math.random() * 0.6
      const sp = 1.6 + Math.random() * 3.2
      pt.active = true
      pt.x = x + (Math.random() - 0.5) * 0.4
      pt.y = y + (Math.random() - 0.5) * 0.4
      pt.z = z + (Math.random() - 0.5) * 0.4
      pt.vx = Math.cos(a) * sp
      pt.vz = Math.sin(a) * sp
      pt.vy = 2.0 + Math.random() * 4.0
      pt.size = 0.1 + Math.random() * 0.16
      pt.life = 0.75 + Math.random() * 0.55
      pt.rx = Math.random() * 6
      pt.ry = Math.random() * 6
      spawned++
      if (spawned >= count) break
    }
  }

  update(dtRaw) {
    const dtClamped = Math.min(0.12, Math.max(0, dtRaw || 0))
    this.acc += dtClamped
    const step = 1 / 60
    let steps = 0
    while (this.acc >= step && steps < 7) {
      this._step(step)
      this.acc -= step
      steps++
    }
    if (steps >= 7) this.acc = 0 // drop backlog after long frame, no spiral
    return this.getHud()
  }

  _step(dt) {
    this.clock += dt
    this.shake = Math.max(0, this.shake - dt * 1.4)

    // Swing animation timing
    if (this.swing.active) {
      this.swing.t += dt
      if (!this.swing.impacted && this.swing.t >= 0.13) {
        this.swing.impacted = true
        this._applyImpact(this.partById(this.swing.partId))
      }
      if (this.swing.t >= 0.34) this.swing.active = false
    }

    // Scheduled chain detachments
    for (const p of this.parts) {
      if (p.pendingDetach && !p.detached && !p.removed) {
        p.pendingDetach.delay -= dt
        if (p.pendingDetach.delay <= 0) {
          const push = p.pendingDetach.pushX
          p.pendingDetach = null
          this._detachPart(p, push, 0.6, 0.8, 0.3)
        }
      }
    }

    // Slab tilt spring & attached parts follow parent
    this.wobble = Math.max(0, (this.wobble || 0) - dt * 0.8)
    for (const slab of [this.deck0, this.deck1]) {
      if (slab && !slab.detached && !slab.removed) {
        const targetZ = slab.tiltZTarget || 0
        const targetX = slab.tiltXTarget || 0
        const osc = this.wobble > 0 ? Math.sin(this.clock * 18) * 0.035 * this.wobble : 0
        slab.rz += (targetZ + osc - slab.rz) * Math.min(1, dt * 5)
        slab.rx += (targetX - slab.rx) * Math.min(1, dt * 5)
        slab.y = slab.initialY - Math.abs(slab.rz) * 0.35
      }
    }

    for (const p of this.parts) {
      if (p.fixed || p.removed && !p.detached) continue
      if (p.detached) {
        p.vy -= 14 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        p.rx += p.vrx * dt
        p.ry += p.vry * dt
        p.rz += p.vrz * dt
        const ux = rotateVec(1, 0, 0, p.rx, p.ry || 0, p.rz)
        const uy = rotateVec(0, 1, 0, p.rx, p.ry || 0, p.rz)
        const uz = rotateVec(0, 0, 1, p.rx, p.ry || 0, p.rz)
        const halfY = Math.max(0.14, (Math.abs(ux.y) * p.w + Math.abs(uy.y) * p.h + Math.abs(uz.y) * p.l) * 0.5)
        const floorY = halfY
        if (p.y < floorY) {
          p.y = floorY
          if (p.vy < -2.2) {
            p.vy = -p.vy * 0.22
            p.vx *= 0.68
            p.vz *= 0.68
            p.vrx *= 0.6
            p.vrz *= 0.6
          } else {
            p.vy = 0
            p.vx *= 0.78
            p.vz *= 0.78
            p.vrx *= 0.65
            p.vry *= 0.65
            p.vrz *= 0.65
          }
        }
      } else if (p.parentId) {
        const parent = this.partById(p.parentId)
        if (parent && !parent.detached) {
          const r = rotateVec(p.lx, p.ly, p.lz, parent.rx, parent.ry || 0, parent.rz)
          p.x = parent.x + r.x
          p.y = parent.y + r.y
          p.z = parent.z + r.z
          p.rx = parent.rx; p.ry = parent.ry || 0; p.rz = parent.rz
        }
      }
    }

    // Particles
    for (const pt of this.particles) {
      if (!pt.active) continue
      pt.life -= dt
      if (pt.life <= 0) { pt.active = false; continue }
      pt.vy -= 13 * dt
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt
      if (pt.y < 0.06) { pt.y = 0.06; pt.vy = Math.abs(pt.vy) * 0.25; pt.vx *= 0.7; pt.vz *= 0.7 }
      pt.rx += dt * 5; pt.ry += dt * 4
    }

    // Phase timing & round end
    if (this.phase === 'swinging') {
      if (!this.swing.active && this.swing.impacted) {
        // stays settling (set in _applyImpact)
      }
    } else if (this.phase === 'settling') {
      this.sinceImpact += dt
      const settleDone = this.sinceImpact >= 1.35
      const roundOver = this.hits >= this.maxHits || this.damage >= 70
      if (settleDone) {
        if (roundOver) {
          this.phase = 'result'
          const tier = ROUND_COPY.find((t) => this.damage >= t.min) || ROUND_COPY[3]
          this.resultTitle = tier.title
          this.resultLine = tier.lines[Math.floor(Math.random() * tier.lines.length)]
          this.hint = tier.title
          this.emit('round-end', { win: this.damage >= 45, damage: this.damage })
        } else {
          this.phase = 'ready'
          this.hint = this.damage >= 40 ? '快塌了，再拆根关键柱！' : '再选一根柱子试试'
        }
      }
    }
    this._updateDamage()
  }

  _updateDamage() {
    let lost = 0
    for (const p of this.parts) {
      if (p.fixed || p.kind === 'cup' || p.kind === 'screen') continue
      if (p.removed || p.detached) {
        lost += partMass(p)
      } else if (p.parentId) {
        const par = this.partById(p.parentId)
        if (par && Math.abs(par.rz) > 0.5) lost += partMass(p) * 0.5
      }
    }
    const pct = (lost / (this.totalMass || 1)) * 100
    this.damage = Math.max(this.damage, Math.min(100, Math.round(pct)))
  }

  getHud() {
    const candidates = this.phase === 'ready' ? this.getCandidates().map((p, i) => ({ id: p.id, label: String(i + 1), x: p.x, y: p.y + p.h / 2 + 0.55, z: p.z })) : []
    return {
      phase: this.phase,
      canStrike: this.canStrike(),
      hits: this.hits,
      maxHits: this.maxHits,
      damage: this.damage,
      score: this.score,
      combo: this.combo,
      hint: this.hint,
      resultTitle: this.resultTitle,
      resultLine: this.resultLine,
      candidates,
      swing: this.swing,
    }
  }
}

export { PALETTE }
