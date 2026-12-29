let stageHost = null
export function setStageHost(h) { stageHost = h }
export function getStageHost() {
  if (!stageHost) throw new Error('stageHost not set')
  return stageHost
}
