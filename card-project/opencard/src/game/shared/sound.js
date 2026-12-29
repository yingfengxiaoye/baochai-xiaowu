// Host-agnostic SFX player backed by InnerAudioContext instances.
// Rule: never set obeyMuteSwitch/volume before a non-empty src is assigned.
export function createSoundPlayer(api, sfxUrls) {
  let muted = false
  const pool = []
  const poolSize = 4
  let cursor = 0
  const lastPlay = new Map()

  function ensurePool() {
    if (pool.length || !api || typeof api.createInnerAudioContext !== 'function') return pool
    for (let i = 0; i < poolSize; i++) {
      try {
        const ctx = api.createInnerAudioContext()
        if (!ctx) continue
        ctx.onError?.((err) => {
          console.warn('[baochai-audio] sfx error', err?.errMsg || err?.message || err)
        })
        pool.push({ ctx, hasSrc: false })
      } catch (err) {
        console.warn('[baochai-audio] create player failed', err?.message || err)
      }
    }
    return pool
  }

  return {
    setMuted(on) {
      muted = !!on
      if (muted) for (const item of pool) {
        if (item.hasSrc) { try { item.ctx.stop() } catch (e) { void e } }
      }
    },
    isMuted() {
      return muted
    },
    play(id, opts = {}) {
      if (muted || !sfxUrls || !sfxUrls[id]) return false
      const now = Date.now()
      const minGap = opts.minGapMs ?? (id === 'crash' ? 480 : id === 'hit' ? 90 : 40)
      if (now - (lastPlay.get(id) || 0) < minGap) return false
      lastPlay.set(id, now)
      const list = ensurePool()
      if (!list.length) return false
      const item = list[cursor % list.length]
      cursor++
      try {
        const p = item.ctx
        // Assign non-empty src FIRST (platform requirement), then non-default properties.
        p.src = sfxUrls[id]
        item.hasSrc = true
        p.obeyMuteSwitch = false
        if (typeof opts.volume === 'number') p.volume = opts.volume
        p.play()
        return true
      } catch (err) {
        console.warn('[baochai-audio] play failed', id, err?.message || err)
        return false
      }
    },
    stopAll() {
      for (const item of pool) {
        if (item.hasSrc) { try { item.ctx.stop() } catch (e) { void e } }
      }
    },
    dispose() {
      for (const item of pool) {
        try {
          if (item.hasSrc) item.ctx.stop()
          item.ctx.destroy()
        } catch (e) { void e }
      }
      pool.length = 0
    },
  }
}
