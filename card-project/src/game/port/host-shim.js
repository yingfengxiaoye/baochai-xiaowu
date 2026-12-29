// Minimal pure-JS virtual DOM & host adapter for running original main.js state machine verbatim.
// Zero access to browser globals; React renders from this tree via vdom-renderer.
import template from './dom-template-data.js'

let activeHost = null

function kebab(prop) {
  return prop.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())
}
function camel(attr) {
  return attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
}
function decodeEntities(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
}

let idSeq = 1
export class VElem {
  constructor(tag = 'div', text = null) {
    this._uid = idSeq++
    this.tagName = tag.toUpperCase()
    this.tag = tag.toLowerCase()
    this.nodeType = text !== null ? 3 : 1
    this.parentNode = null
    this.childNodes = []
    this.attrs = {}
    this._text = text !== null ? text : ''
    this._rawHtml = ''
    this.rawSvg = null
    this._className = ''
    this._dataset = null
    this.style = { setProperty: (k, v) => { this.style[k] = v }, removeProperty: (k) => { delete this.style[k] }, getPropertyValue: (k) => this.style[k] || '' }
    this.listeners = {}
    this.onclick = null
    this.hidden = false
    this.disabled = false
    this.open = false
    this.title = ''
    this.value = ''
    this.nativeCanvas = null
  }

  get dataset() {
    const attrsRef = this.attrs
    const objRef = () => this._dataObject()
    const keysRef = () => this._dataKeys()
    const hasRef = (p) => this.datasetHasOwn(p)
    return new Proxy({}, {
      get(_, prop) {
        if (typeof prop !== 'string') return undefined
        if (prop === 'toJSON') return objRef
        const v = attrsRef['data-' + kebab(prop)]
        return v === undefined ? undefined : v
      },
      set(_, prop, val) { attrsRef['data-' + kebab(String(prop))] = String(val); return true },
      deleteProperty(_, prop) { delete attrsRef['data-' + kebab(String(prop))]; return true },
      has(_, prop) { return ('data-' + kebab(String(prop))) in attrsRef },
      ownKeys() { return keysRef() },
      getOwnPropertyDescriptor(_, prop) { return hasRef(prop) ? { enumerable: true, configurable: true, value: attrsRef['data-' + kebab(String(prop))] } : undefined },
    })
  }

  _dataKeys() {
    return Object.keys(this.attrs).filter((k) => k.startsWith('data-')).map((k) => camel(k.slice(5)))
  }
  _dataObject() {
    const o = {}
    for (const k of this._dataKeys()) o[k] = this.attrs['data-' + kebab(k)]
    return o
  }
  datasetHasOwn(prop) { return ('data-' + kebab(String(prop))) in this.attrs }

  get id() { return this.attrs.id || '' }
  set id(v) { this.attrs.id = String(v) }
  get className() { return this._className }
  set className(v) { this._className = String(v || '') }

  get classList() {
    const read = () => new Set(this._className.split(/\s+/).filter(Boolean))
    const write = (s) => { this._className = [...s].join(' ') }
    return {
      add: (...names) => { const s = read(); names.forEach((n) => s.add(n)); write(s) },
      remove: (...names) => { const s = read(); names.forEach((n) => s.delete(n)); write(s) },
      toggle: (name, force) => {
        const s = read()
        const on = force === undefined ? !s.has(name) : !!force
        if (on) s.add(name); else s.delete(name)
        write(s)
        return on
      },
      contains: (name) => read().has(name),
    }
  }

  get children() { return this.childNodes.filter((c) => c.nodeType === 1) }
  get childElementCount() { return this.children.length }
  get firstChild() { return this.childNodes[0] || null }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null }
  get firstElementChild() { return this.children[0] || null }
  get lastElementChild() { const c = this.children; return c[c.length - 1] || null }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null }
  get offsetWidth() { return this.attrs.width ? Number(this.attrs.width) : 120 }

  get textContent() {
    if (this.nodeType === 3) return this._text
    if (this.tag === 'svg') return ''
    let t = this._text || ''
    for (const c of this.childNodes) t += c.textContent
    return t
  }
  set textContent(v) {
    if (this.id === "plus") this.shownAt = Date.now()
    this.childNodes = []
    this._rawHtml = ''
    this._text = v === undefined || v === null ? '' : String(v)
  }

  get innerHTML() { return this._rawHtml }
  set innerHTML(v) {
    const s = String(v ?? '')
    this._rawHtml = s
    this._text = ''
    this.childNodes = parseHtmlFragment(s)
    for (const c of this.childNodes) c.parentNode = this
  }

  setAttribute(name, value) {
    const v = String(value)
    this.attrs[name] = v
    if (name === 'id') this.attrs.id = v
    if (name === 'class') this._className = v
    if (name === 'disabled') this.disabled = true
    if (name === 'hidden') this.hidden = true
    if (name === 'style') applyStyleAttr(this, v)
  }
  getAttribute(name) {
    if (name === 'class') return this._className || null
    return this.attrs[name] === undefined ? null : this.attrs[name]
  }
  hasAttribute(name) { return name === 'class' ? !!this._className : this.attrs[name] !== undefined }
  removeAttribute(name) {
    delete this.attrs[name]
    if (name === 'disabled') this.disabled = false
    if (name === 'class') this._className = ''
  }

  append(...items) { for (const it of items) this.appendChild(toNode(it)) }
  appendChild(node) {
    if (!node) return node
    if (node.parentNode) node.parentNode.removeChild(node)
    node.parentNode = this
    this.childNodes.push(node)
    this._rawHtml = ''
    return node
  }
  removeChild(node) {
    const idx = this.childNodes.indexOf(node)
    if (idx >= 0) this.childNodes.splice(idx, 1)
    node.parentNode = null
    return node
  }
  replaceChildren(...items) {
    for (const c of this.childNodes) c.parentNode = null
    this.childNodes = []
    this._text = ''
    this._rawHtml = ''
    this.append(...items)
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this) }
  insertAdjacentHTML(pos, html) {
    const kids = parseHtmlFragment(String(html ?? ''))
    for (const k of kids) k.parentNode = this
    this._rawHtml = ''
    if (pos === 'afterbegin') this.childNodes = [...kids, ...this.childNodes]
    else this.childNodes.push(...kids)
  }
  cloneNode(deep = true) {
    const c = new VElem(this.tag)
    c.attrs = { ...this.attrs }
    c._className = this._className
    c._text = this._text
    c.rawSvg = this.rawSvg
    c._rawHtml = this._rawHtml
    c.hidden = this.hidden
    c.disabled = this.disabled
    c.style = Object.assign(Object.create(Object.getPrototypeOf(this.style)), this.style)
    if (deep) for (const ch of this.childNodes) c.appendChild(ch.cloneNode(true))
    return c
  }

  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = []
    this.listeners[type].push(fn)
  }
  removeEventListener(type, fn) {
    if (this.listeners[type]) this.listeners[type] = this.listeners[type].filter((f) => f !== fn)
  }
  __dispatch(type, extra = {}, targetOverride = null) {
    const start = targetOverride || this
    const ev = Object.assign({ type, defaultPrevented: false, __stopped: false }, extra, {
      target: start,
      preventDefault() { ev.defaultPrevented = true },
      stopPropagation() { ev.__stopped = true },
      stopImmediatePropagation() { ev.__stopped = true },
    })
    let cur = start
    while (cur) {
      ev.currentTarget = cur
      const fn = cur['on' + type]
      if (typeof fn === 'function') fn.call(cur, ev)
      for (const l of (cur.listeners[type] || []).slice()) l.call(cur, ev)
      if (ev.__stopped) break
      cur = cur.parentNode
    }
    return ev
  }
  __fireClick(extra = {}) { return this.__dispatch('click', extra, extra.target || this) }
  __dispatchClickOn(targetEl) { return this.__dispatch('click', {}, targetEl) }

  showModal() { this.open = true; this.hidden = false }
  close() { this.open = false }
  focus() {}
  blur() {}
  scrollIntoView() {}
  setPointerCapture() {}
  releasePointerCapture() {}
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, width: 96, height: 96, right: 96, bottom: 96 } }
  animate() { return { finished: Promise.resolve(), cancel() {}, pause() {}, play() {} } }

  querySelector(sel) { return queryAll(this, sel, true)[0] || null }
  querySelectorAll(sel) { return queryAll(this, sel, false) }
  closest(sel) {
    const parts = String(sel).split(',').map((s) => s.trim())
    const walkUp = (node) => {
      if (!node || node.nodeType !== 1) return null
      if (parts.some((p) => matchesCompound(node, p))) return node
      return walkUp(node.parentNode)
    }
    return walkUp(this)
  }
}

function toNode(x) {
  if (x instanceof VElem) return x
  if (x && typeof x === 'object' && x.nodeType) return x
  return new VElem('#text', String(x ?? ''))
}

function matchesCompound(el, sel) {
  const s = sel.trim()
  if (!s) return false
  if (s.includes(':not(')) {
    const idx = s.indexOf(':not(')
    const inner = s.slice(idx + 5, -1)
    const base = s.slice(0, idx) || '*'
    return matchesCompound(el, base) && !matchesCompound(el, inner)
  }
  // tokenize by #, ., [
  const re = /(^[a-zA-Z*][a-zA-Z0-9-]*|#[^.#\x5b]+|\.[^.#\x5b]+|\x5b[^\]]+\])/g
  const tokens = s.match(re)
  if (!tokens) return false
  for (const t of tokens) {
    if (t[0] === '#') { if (el.id !== t.slice(1)) return false }
    else if (t[0] === '.') { if (!el.classList.contains(t.slice(1))) return false }
    else if (t[0] === '[') {
      const inner = t.slice(1, -1)
      const eq = inner.indexOf('=')
      if (eq < 0) { if (!el.hasAttribute(inner.trim())) return false }
      else {
        const attr = inner.slice(0, eq).trim()
        let val = inner.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '')
        if (attr === 'class') { if (el.className !== val) return false }
        else if (el.getAttribute(attr) !== val) return false
      }
    } else if (t !== '*') {
      if (el.tag !== t.toLowerCase()) return false
    }
  }
  return true
}

function matchesSelector(el, selector) {
  // handle comma-separated selectors and descendant chain
  const list = String(selector).split(',').map((s) => s.trim()).filter(Boolean)
  for (const full of list) {
    if (matchesOneChain(el, full)) return true
  }
  return false
}
function matchesOneChain(el, chainStr) {
  const parts = chainStr.split(/\s+/).filter(Boolean)
  if (!parts.length) return false
  if (!matchesCompound(el, parts[parts.length - 1])) return false
  let pi = parts.length - 2
  let cur = el.parentNode
  while (cur && pi >= 0) {
    if (cur.nodeType === 1 && matchesCompound(cur, parts[pi])) pi--
    cur = cur.parentNode
  }
  return pi < 0
}
function collectAll(root, includeSelf, out) {
  if (includeSelf && root.nodeType === 1) out.push(root)
  for (const c of root.childNodes || []) if (c.nodeType === 1) { out.push(c); collectAll(c, false, out) }
}
function queryAll(root, sel, firstOnly) {
  const all = []
  collectAll(root, false, all)
  const matched = all.filter((el) => matchesSelector(el, sel))
  return firstOnly ? matched.slice(0, 1) : matched
}

const VOID_TAGS = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'])
function parseAttrs(raw) {
  const attrs = {}
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
  let m
  while ((m = re.exec(raw || ''))) {
    const name = m[1]
    const val = m[3] ?? m[4] ?? m[5] ?? ''
    attrs[name] = decodeEntities(val)
  }
  return attrs
}

export function parseHtmlFragment(html) {
  const root = new VElem('div')
  const stack = [root]
  let i = 0
  const n = html.length
  while (i < n) {
    if (html[i] !== '<') {
      const next = html.indexOf('<', i)
      const end = next < 0 ? n : next
      const txt = decodeEntities(html.slice(i, end))
      if (txt.trim()) stack[stack.length - 1].childNodes.push(makeText(txt))
      i = end
      continue
    }
    if (html.startsWith('<!--', i)) {
      const cEnd = html.indexOf('-->', i + 4)
      i = cEnd < 0 ? n : cEnd + 3
      continue
    }
    if (html.startsWith('<!', i)) {
      const gt = html.indexOf('>', i)
      i = gt < 0 ? n : gt + 1
      continue
    }
    if (html[i + 1] === '/') {
      const gt = html.indexOf('>', i)
      if (stack.length > 1) stack.pop()
      i = gt < 0 ? n : gt + 1
      continue
    }
    // open tag
    let j = i + 1
    while (j < n && /[a-zA-Z0-9-]/.test(html[j])) j++
    if (j === i + 1) { i++; continue }
    const tag = html.slice(i + 1, j).toLowerCase()
    // find closing > respecting quotes
    let k = j, quote = null
    while (k < n) {
      const ch = html[k]
      if (quote) { if (ch === quote) quote = null }
      else if (ch === '"' || ch === "'") quote = ch
      else if (ch === '>') break
      k++
    }
    const rawInner = html.slice(j, k)
    const selfClose = /\/\s*$/.test(rawInner) || VOID_TAGS.has(tag)
    const cleanAttrs = selfClose ? rawInner.replace(/\/\s*$/, '') : rawInner
    const el = new VElem(tag)
    el.attrs = parseAttrs(cleanAttrs)
    if (el.attrs.class) el._className = el.attrs.class
    if (el.attrs.disabled !== undefined) el.disabled = true
    if (el.attrs.hidden !== undefined) el.hidden = true
    if (el.attrs.title !== undefined) el.title = el.attrs.title
    if (el.attrs.style) applyStyleAttr(el, el.attrs.style)
    if (tag === 'svg') {
      // skip entire svg subtree and store exact raw slice for icon hashing
      const closeIdx = html.indexOf('</svg>', k)
      const endSvg = closeIdx < 0 ? k + 1 : closeIdx + 6
      el.rawSvg = html.slice(i, endSvg)
      el._rawHtml = el.rawSvg
      stack[stack.length - 1].childNodes.push(el)
      el.parentNode = stack[stack.length - 1]
      i = endSvg
      continue
    }
    stack[stack.length - 1].childNodes.push(el)
    el.parentNode = stack[stack.length - 1]
    if (!selfClose) stack.push(el)
    i = k + 1
  }
  return root.childNodes
}
function makeText(t) { return new VElem('#text', t) }
function applyStyleAttr(el, str) {
  if (!str) return
  for (const part of String(str).split(';')) {
    const c = part.indexOf(':')
    if (c < 0) continue
    const k = part.slice(0, c).trim()
    const v = part.slice(c + 1).trim()
    if (k) el.style[camel(k)] = v
  }
}

class MiniDocument {
  constructor(storageApi) {
    this._storageApi = storageApi
    this.body = new VElem('body')
    this.body.dataset.screen = 'home'
    this.documentElement = new VElem('html')
    this.documentElement.lang = 'zh-CN'
    this.hidden = false
    this.listeners = {}
    for (const node of template) {
      const built = this._fromTemplate(node)
      if (built) this.body.appendChild(built)
    }
    // Expose canvas stub so stage host knows native canvas separately
    // Ensure IDs inside collapsed inline <svg> (e.g. <use id="introArt">) still exist for main.js
    for (const extraId of ['introArt', 'diagram']) {
      if (!this.getElementById(extraId)) { const e = new VElem('use'); e.id = extraId; this.body.appendChild(e) }
    }
    this._byId = new Map()
    this._indexIds()
  }
  _fromTemplate(spec) {
    if (spec.text !== undefined) return makeText(spec.text)
    const el = new VElem(spec.tag || 'div')
    el.attrs = { ...(spec.attrs || {}) }
    if (el.attrs.class) el._className = el.attrs.class
    if (el.attrs.disabled !== undefined) el.disabled = true
    if (el.attrs.hidden !== undefined) el.hidden = true
    if (el.attrs.title !== undefined) el.title = el.attrs.title
    if (el.attrs.style) applyStyleAttr(el, el.attrs.style)
    for (const c of spec.children || []) {
      const k = this._fromTemplate(c)
      if (k) { k.parentNode = el; el.childNodes.push(k) }
    }
    return el
  }
  _indexIds() {
    this._byId.clear()
    const walk = (el) => { if (el.id) this._byId.set(el.id, el); for (const c of el.childNodes) if (c.nodeType === 1) walk(c) }
    walk(this.body)
  }
  getElementById(id) {
    return findById(this.body, id)
  }
  createElement(tag) { return new VElem(tag) }
  createTextNode(t) { return makeText(String(t)) }
  querySelector(sel) { return queryAll(this.body, sel, true)[0] || null }
  querySelectorAll(sel) { return queryAll(this.body, sel, false) }
  addEventListener(type, fn) { if (!this.listeners[type]) this.listeners[type] = []; this.listeners[type].push(fn) }
  removeEventListener(type, fn) { if (this.listeners[type]) this.listeners[type] = this.listeners[type].filter((f) => f !== fn) }
  __setVisibility(hidden) {
    this.hidden = hidden
    if (hidden) for (const fn of this.listeners.visibilitychange || []) fn({ type: 'visibilitychange' })
  }
}
function findById(root, id) {
  if (root.id === id) return root
  for (const c of root.childNodes) if (c.nodeType === 1) { const r = findById(c, id); if (r) return r }
  return null
}

class StorageShim {
  constructor(api) { this.api = api; this.mem = new Map() }
  getItem(key) {
    try {
      if (this.api?.getStorageSync) {
        const v = this.api.getStorageSync('wreck-port-' + key)
        if (v !== undefined && v !== null && v !== '') return typeof v === 'string' ? v : JSON.stringify(v)
      }
    } catch (e) { void e }
    return this.mem.has(key) ? this.mem.get(key) : null
  }
  setItem(key, value) {
    const s = String(value)
    this.mem.set(key, s)
    try { this.api?.setStorageSync?.('wreck-port-' + key, s) } catch (e) { void e }
  }
  removeItem(key) { this.mem.delete(key) }
}

function monotonicNow() {
  return Date.now() - monotonicNow.t0
}
monotonicNow.t0 = Date.now()

export function createHost({ storageApi, width = 390, height = 844, pixelRatio = 2, canvasNode = null, onMusicChange = null, frameDelayMs = 42, maxPixelRatio = 2.5, minPixelRatio = 1.5, maxPixels = 2200000 }) {
  const documentShim = new MiniDocument(storageApi)
  const pendingFrames = new Map()
  let rafSeq = 1
  let paused = true
  const suspendedFrames = new Set()

  const host = {
    document: documentShim,
    localStorage: new StorageShim(storageApi),
    matchMedia: () => ({ matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    innerWidth: width,
    innerHeight: height,
    pixelRatio,
    canvasNode,
    performance: { now: monotonicNow },
    location: { hash: '', search: '', replace() {}, assign() {} },
    onMusicChange,
    setWeather() {},
    window: null,
    __setSize(w, h, pr) {
      host.innerWidth = w; host.innerHeight = h
      if (pr) host.pixelRatio = pr
      if (onResize) onResize()
    },
    __setCanvasNode(node) { host.canvasNode = node },
    __setPaused(on) {
      lastFrame = fast = slow = 0
      paused = on
      if (paused) {
        for (const [id, cb] of pendingFrames) { clearTimeout(id); suspendedFrames.add(cb) }
        pendingFrames.clear()
      } else {
        for (const cb of suspendedFrames) host.requestAnimationFrame(cb)
        suspendedFrames.clear()
      }
    },
    __destroy() {
      onResize = null
      host.afterFrame = null
      host.__setPaused(true)
      suspendedFrames.clear()
      pendingFrames.clear()
    },
  }
  let onResize = null
  host.window = {
    addEventListener(type, fn) { if (type === 'resize') onResize = fn },
    removeEventListener(type, fn) { if (type === 'resize' && fn === onResize) onResize = null },
    get innerWidth() { return host.innerWidth },
    get innerHeight() { return host.innerHeight },
    get devicePixelRatio() { return host.pixelRatio },
  }
  const isNativeTabHidden = () => {
    try {
      const g = typeof globalThis !== 'undefined' ? globalThis : null
      const d = g && g.document
      return !!(d && d.hidden)
    } catch (e) { void e; return false }
  }
  // Measure actual frame spacing, including GPU stalls. Never change the CSS viewport.
  let lastFrame = 0, fast = 0, slow = 0, locked = false, warmup = 10, downgrades = 0
  host.__sampleQuality = (now) => {
    if (!host.adaptive || locked || !onResize) return
    if (warmup > 0) {
      warmup -= 1
      lastFrame = now
      return
    }
    const gap = lastFrame ? now - lastFrame : 0
    lastFrame = now
    if (gap <= 0) return
    const fastLimit = frameDelayMs + 14
    const slowLimit = frameDelayMs + 34
    const ceiling = Math.min(maxPixelRatio, Math.sqrt(maxPixels / Math.max(1, host.innerWidth * host.innerHeight)))
    fast = gap <= fastLimit ? fast + 1 : 0
    slow = gap >= slowLimit ? slow + 1 : 0
    if (slow >= 8) {
      const next = Math.max(minPixelRatio, Number((host.pixelRatio - 0.5).toFixed(2)))
      if (next >= host.pixelRatio) {
        locked = true
        return
      }
      host.pixelRatio = next
      downgrades += 1
      if (downgrades >= 2 || next <= minPixelRatio) locked = true
    } else if (fast >= 45 && downgrades === 0 && host.pixelRatio < ceiling) {
      host.pixelRatio = Math.min(ceiling, Number((host.pixelRatio + 0.25).toFixed(2)))
    } else return
    fast = slow = 0
    onResize()
  }
  host.requestAnimationFrame = (cb) => {
    if (paused) { suspendedFrames.add(cb); return 0 }
    const delay = isNativeTabHidden() ? 260 : frameDelayMs
    const id = setTimeout(() => {
      pendingFrames.delete(id)
      if (paused) return
      if (isNativeTabHidden()) host.requestAnimationFrame(cb)
      else {
        const now = monotonicNow()
        host.__sampleQuality(now)
        cb(now)
        if (!paused && host.afterFrame) host.afterFrame()
      }
    }, delay)
    pendingFrames.set(id, cb)
    return id
  }
  host.cancelAnimationFrame = (id) => { clearTimeout(id); pendingFrames.delete(id) }
  activeHost = host
  return host
}

export function getHost() {
  if (!activeHost) throw new Error('host not initialized before import')
  return activeHost
}
export function getActiveDocument() {
  if (!activeHost) throw new Error('host not initialized')
  return activeHost.document
}
