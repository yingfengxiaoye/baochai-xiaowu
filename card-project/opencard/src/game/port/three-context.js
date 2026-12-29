let currentT = null
const extras = {}
export function setThreeContext(t) { currentT = t }
export function registerThreeExtra(name, value) { extras[name] = value }
const proxy = new Proxy({}, {
  get(_, prop) {
    if (prop in extras) return extras[prop]
    if (!currentT) throw new Error('THREE context not initialized')
    return currentT[prop]
  },
  has(_, prop) { return prop in extras || (!!currentT && prop in currentT) },
  ownKeys() { return currentT ? Array.from(new Set([...Reflect.ownKeys(currentT), ...Object.keys(extras)])) : [] },
  getOwnPropertyDescriptor(_, prop) { if (proxyHas(prop)) return { enumerable: true, configurable: true } },
})
function proxyHas(p) { return p in extras || (!!currentT && p in currentT) }
export default proxy
