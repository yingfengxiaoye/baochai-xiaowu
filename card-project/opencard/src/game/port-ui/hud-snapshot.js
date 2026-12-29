import baked from '../port/baked-assets-data.js'
import iconVariants from '../port/icon-variants-data.js'
import dialogArt from '../port/dialog-art-data.js'
import { icon } from '../port/icons.js'

export { baked, iconVariants, dialogArt }

export function hashStr(s) {
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h.toString(36)
}

export function iconSvgCell(iconName) {
  const html = icon(iconName)
  const s = html.slice(html.indexOf('<svg'), html.lastIndexOf('</svg>') + 6)
  return baked.iconBySvgHash[hashStr(s)] || null
}

export function keyCell(art, state) {
  const vKey = `key:${art}:${state}`
  if (iconVariants.cells[vKey]) return { cell: iconVariants.cells[vKey], sheet: 'variant' }
  if (iconByArtSafe(art)) return { cell: iconByArtSafe(art), sheet: 'icon' }
  return null
}
function iconByArtSafe(art) { return baked.iconByArt[art] || null }

export function rawSvgCell(rawSvg) {
  if (!rawSvg) return null
  const c = baked.iconBySvgHash[hashStr(rawSvg)]
  return c ? { cell: c, sheet: 'icon' } : null
}

const ICON_NAMES = ['gravity', 'speed', 'jolt', 'replay', 'locate']


function pxNum(str) {
  const n = parseFloat(String(str || '0'))
  return Number.isFinite(n) ? n : 0
}

export function readHudSnapshot(host, mainState) {
  const doc = host.document
  const $ = (id) => doc.getElementById(id)
  const body = doc.body
  const screen = body.dataset.screen || mainState?.bodyScreen || 'home'

  const titleEl = $('title'), tagEl = $('tag')
  const goalsEl = $('goals')
  const goals = []
  if (goalsEl) {
    for (const gid of ICON_NAMES) {
      const btn = goalsEl.querySelector('#' + gid)
      if (btn) {
        const multEl = btn.querySelector('.multiplier')
        goals.push({
          id: gid,
          art: btn.dataset.art || (gid === 'jolt' ? 'shake' : gid),
          mult: multEl ? multEl.textContent.trim() : '',
          disabled: !!btn.disabled,
          hidden: !!btn.hidden,
        })
      }
    }
  }

  const comboEl = $('combo')
  let combo = { hidden: true, hot: false, smashResult: false, charge: 0, counterHidden: true, counterText: '', bText: '', scaleX: 0 }
  if (comboEl) {
    const counter = comboEl.querySelector('strong')
    const b = comboEl.querySelector('b')
    const bar = comboEl.querySelector('span i') || comboEl.querySelector('i')
    const sc = bar ? (/scaleX\(([\d.]+)\)/.exec(bar.style.transform || '') || [])[1] : '0'
    combo = {
      hidden: !!comboEl.hidden,
      hot: comboEl.classList.contains('hot'),
      smashResult: comboEl.classList.contains('smashResult'),
      charge: Number(comboEl.dataset.charge || 0),
      counterHidden: counter ? !!counter.hidden : true,
      counterText: counter ? counter.textContent : '',
      bText: b ? b.textContent : '',
      scaleX: Math.max(0, Math.min(1, parseFloat(sc || '0') || 0)),
    }
  }

  const scoreEl = $('score')
  let scoreVal = String(mainState?.count || 0), percentText = '0%'
  if (scoreEl) {
    const st = scoreEl.querySelector('strong')
    if (st) scoreVal = st.textContent
    const small = scoreEl.querySelector('small')
    if (small) {
      const m = small.textContent.replace(/\s+/g, '').match(/([\d.]+%)$/)
      if (m) percentText = m[1]
    }
  }

  const btnInfo = (id) => {
    const el = $(id)
    return el ? { id, art: el.dataset.art || '', hidden: !!el.hidden, disabled: !!el.disabled, pressed: el.getAttribute('aria-pressed') === 'true', cls: el.className } : { id, hidden: true, disabled: false, art: '', pressed: false }
  }

  const promptEl = $('prompt')
  const promptChild = promptEl ? promptEl.children[0] : null
  const prompt = promptEl ? {
    hidden: !!promptEl.hidden,
    text: promptChild ? promptChild.textContent : '',
    color: promptChild && promptChild.style.color ? promptChild.style.color : '#23363d',
    left: pxNum(promptEl.style.left),
    top: pxNum(promptEl.style.top),
  } : { hidden: true }

  // Parse original overlay hit-counter pill from #diagram innerHTML
  let pill = null
  const diagramHtml = $('diagram') ? $('diagram').innerHTML : ''
  const gMatch = /<g transform="translate\(([-\d.]+),([-\d.]+)\)"><rect width="([\d.]+)" height="12"/.exec(diagramHtml)
  if (gMatch) {
    const after = diagramHtml.slice(gMatch.index)
    const gEnd = after.indexOf('</g>')
    const slice = gEnd >= 0 ? after.slice(0, gEnd) : after
    const segs = [...slice.matchAll(/fill="(#[0-9a-fA-F]+)"/g)].map((m) => m[1]).slice(1)
    pill = { left: parseFloat(gMatch[1]), top: parseFloat(gMatch[2]), width: parseFloat(gMatch[3]), segs }
  }

  const plusEl = $('plus')
  let plus = { hidden: true, text: '', left: 0, top: 0, opacity: 0, wall: false }
  if (plusEl) {
    const txt = plusEl.textContent || ''
    const age = Math.max(0, Date.now() - (plusEl.shownAt || 0))
    const vis = !plusEl.hidden && txt && age < 1150
    plus = { hidden: !vis, text: txt, left: pxNum(plusEl.style.left), top: pxNum(plusEl.style.top), opacity: Math.max(0, Math.min(1, 1.15 - age / 1050)), wall: plusEl.classList.contains('wall-result'), tick: vis ? Math.floor(age / 90) : 0 }
  }

  const introEl = $('intro'), pauseEl = $('pauseMenu'), modalEl = $('modal'), resultEl = $('result')
  const infoEl = $('info')
  const sites = []
  if (modalEl && modalEl.open && infoEl) {
    for (const s of infoEl.querySelectorAll('.site')) {
      const nameEl = s.querySelector('.siteName')
      sites.push({
        key: s.dataset.lab !== undefined ? 'lab:' + s.dataset.lab : 'idx:' + (s.dataset.idx || ''),
        lab: s.dataset.lab !== undefined ? Number(s.dataset.lab) : undefined,
        idx: s.dataset.idx !== undefined ? Number(s.dataset.idx) : undefined,
        name: nameEl ? nameEl.textContent : s.textContent,
        active: s.getAttribute('aria-current') === 'true',
      })
    }
  }

  const choices = []
  if (resultEl && !resultEl.hidden) {
    const box = $('choices')
    for (const b of box ? box.children : []) choices.push({ text: b.textContent, primary: b.classList.contains('primary') })
  }
  const rewardText = $('rewardValue') ? $('rewardValue').textContent : ''
  const reasonText = $('reason') ? $('reason').textContent : ''

  const liftEl = $('lift'), useEl = $('use'), cycleEl = $('cycle')
  const controlsEl = $('controls')

  const commission = mainState ? {
    levelNumber: mainState.levelNumber || 1,
    totalLevels: mainState.totalLevels || 8,
    siteIndex: mainState.siteIndex ?? mainState.site ?? 0,
    levelTitle: mainState.levelTitle || (titleEl ? titleEl.textContent : ''),
    buildingSign: mainState.buildingSign || 'CAFÉ',
    missionTip: mainState.missionTip || '',
    goals: (mainState.commissionGoals || []).map((g) => ({
      ...g,
      iconCell: iconSvgCell(g.icon),
      doneCell: iconSvgCell('done'),
    })),
    upperCounts: mainState.upperCounts || null,
    eligible: !!mainState.eligible,
    canVerify: !!mainState.canVerify,
    hasHistory: !!mainState.hasHistory,
    bestScore: mainState.bestScore || 0,
    score: mainState.score || 0,
    nextLevelTitle: mainState.nextLevelTitle || '',
    campaignList: mainState.campaignList || [],
    stability: mainState.stability || { hidden: true, label: '', state: 'ok' },
    xrayInfo: mainState.xrayInfo || { active: false, floor: 0, floors: 2, floorName: '', balanceText: '', balanceColor: '#00806f' },
    activeTarget: mainState.activeTarget || null,
    endingActive: !!mainState.endingActive,
    coinIconCell: iconSvgCell('coin'),
    prizeIconCell: iconSvgCell('prize'),
    checkIconCell: iconSvgCell('check'),
    lockIconCell: iconSvgCell('lock'),
  } : null

  return {
    screen,
    phase: body.dataset.phase || mainState?.phase || 'idle',
    bodyClass: body.className || '',
    walkActive: !!(mainState && mainState.walkActive),
    xray: !!(mainState && mainState.xray),
    title: titleEl ? titleEl.textContent : '',
    tag: tagEl ? tagEl.textContent : '',
    goals,
    goalsSmall: (() => { const s = goalsEl ? goalsEl.querySelector('small') : null; return s ? s.textContent : '' })(),
    combo,
    scoreVal: mainState && mainState.site !== 4 && mainState.site !== -2 ? Number(mainState.score || 0).toLocaleString('en-US') : scoreVal,
    percentText,
    scoreMeterPct: parseFloat(percentText) || 0,
    scoreTallyIconCell: iconSvgCell('rubble'),
    levelIconCell: iconSvgCell('atlas'),
    commission,
    buttons: {
      undo: btnInfo('undo'),
      restart: btnInfo('restart'),
      overview: btnInfo('overview'),
      follow: btnInfo('follow'),
      view: btnInfo('view'),
      finish: btnInfo('finish'),
      pause: btnInfo('pause'),
      mega: btnInfo('mega'),
      level: btnInfo('level'),
    },
    prompt,
    pill,
    plus,
    intro: introEl ? { open: !!introEl.open, title: $('introTitle')?.textContent || '破坏沙盒', goal: $('introGoal')?.textContent || '', tip: $('introTip')?.textContent || '' } : { open: false },
    pause: pauseEl ? { open: !!pauseEl.open, heading: $('pausedHeading')?.textContent || '游戏暂停', resumeText: $('resume')?.textContent || '继续游戏', retryText: $('retry')?.textContent || '重新开始', soundOn: $('sound')?.getAttribute('aria-pressed') !== 'false' } : { open: false },
    modal: modalEl ? { open: !!modalEl.open, title: $('pickerTitle')?.textContent || '选择建筑', sites, note: infoEl ? (infoEl.querySelector('.switchNote')?.textContent || '') : '' } : { open: false, sites: [] },
    result: resultEl ? { hidden: !!resultEl.hidden, outcome: $('outcome')?.textContent || '', rewardText, reason: reasonText, missed: resultEl.classList.contains('missed'), choices } : { hidden: true, choices: [] },
    walk: {
      controlsHidden: controlsEl ? !!controlsEl.hidden : true,
      lift: liftEl ? { hidden: !!liftEl.hidden, disabled: !!liftEl.disabled, text: liftEl.textContent || '' } : { hidden: true },
      use: useEl ? { hidden: !!useEl.hidden, disabled: !!useEl.disabled, hot: useEl.classList.contains('hot'), text: useEl.textContent || '' } : { hidden: true },
      cycle: cycleEl ? { hidden: cycleEl.hidden, disabled: !!cycleEl.disabled } : { hidden: true },
    },
    sitesSpriteUrl: baked.sitesUrl,
  }
}
