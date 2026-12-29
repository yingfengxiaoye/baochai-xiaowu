export const english = false
export const bindLanguage = () => (lang) => 'zh-CN'
export const choose = (zh, enVal) => zh
export const en = (v) => (typeof v === 'string' ? v : v?.zh || '')
export const t = (v) => (typeof v === 'string' ? v : v?.zh || '')
export const englishHelp = () => ''
