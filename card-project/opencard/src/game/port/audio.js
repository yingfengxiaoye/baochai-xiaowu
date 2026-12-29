let soundOn = true, musicOn = true, modeNow = 0
let player = null, musicSetter = null
const MAP = {
  wood: 'hit', woodBreak: 'break', stone: 'hit', stoneBreak: 'break', glass: 'hit', glassBreak: 'break',
  metal: 'hit', metalBreak: 'break', clay: 'hit', clayBreak: 'break', paper: 'hit', paperBreak: 'break',
  swing: 'swing', air: 'swing', finish: 'finish', power: 'finish', strain: 'strain', crash: 'crash',
  quake: 'crash', wind: 'strain', megaSwing: 'swing', megaWood: 'break', megaStone: 'crash', megaGlass: 'break',
}
export function configureAudio(p, onMusicChange) { player = p; musicSetter = onMusicChange }
export function enable(on) { soundOn = on !== false; if (!soundOn) stopAllNow() }
export function mix(mode, on) { modeNow = mode; musicOn = on !== false; if (musicSetter) musicSetter(modeNow, musicOn) }
function stopAllNow() { if (player) player.stopAll() }
export function stopShort() {}
export function playShort(name, elapsed) {}
export function cue(name, level = 1, delay = 0) {
  if (!soundOn || !player) return
  const id = MAP[name] || 'hit'
  const run = () => player.play(id, { volume: Math.min(1, Math.max(0.15, level)), minGapMs: name === 'crash' ? 350 : 45 })
  if (delay > 0) setTimeout(run, Math.round(delay * 1000))
  else run()
}
export function crash(level = 0.8) { if (soundOn && player) player.play('crash', { volume: Math.max(0.3, level), minGapMs: 280 }) }
export function knock(kind, broken, heavy) {
  if (!soundOn || !player) return
  player.play(broken ? 'break' : 'hit', { volume: heavy ? 0.95 : 0.75, minGapMs: 60 })
}
export function strain(critical, brick) { if (soundOn && player) player.play('strain', { volume: critical ? 0.85 : 0.55, minGapMs: 300 }) }
