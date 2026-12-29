import { useEffect, useRef, useState } from 'react'
import { View, Text, Image } from '@tarojs/components'
import { baked, iconVariants, keyCell } from './hud-snapshot'

type Cell = { x: number; y: number; w: number; h: number } | null | undefined

function IconCrop(props: { cell: Cell; sheet?: 'icon' | 'variant'; boxW: number; boxH: number }) {
  const { cell, sheet = 'icon', boxW, boxH } = props
  if (!cell) return <View style={{ width: `${boxW}px`, height: `${boxH}px` }} />
  const scale = boxW / cell.w
  const url = sheet === 'variant' ? iconVariants.iconVariantUrl : baked.iconUrl
  const sw = (sheet === 'variant' ? iconVariants.w : baked.iconW) * scale
  const sh = (sheet === 'variant' ? iconVariants.h : baked.iconH) * scale
  const topOff = -cell.y * scale - Math.max(0, (cell.h * scale - boxH) / 2)
  return (
    <View style={{ position: 'relative', width: `${boxW}px`, height: `${boxH}px`, overflow: 'hidden', flexShrink: 0 }}>
      <Image
        src={url}
        style={{ position: 'absolute', width: `${sw}px`, height: `${sh}px`, left: `${-cell.x * scale}px`, top: `${topOff}px` }}
      />
    </View>
  )
}

function KeyIcon(props: { art: string; state: 'normal' | 'pressed' | 'orange'; size: number; disabled?: boolean }) {
  const { art, state, size, disabled } = props
  const kc = (keyCell(art, disabled ? 'disabled' : state) || keyCell(art, state)) as any
  const h = Math.round(size * 0.91)
  return (
    <View style={{ width: `${size}px`, height: `${h}px`, flexShrink: 0, opacity: disabled ? 0.72 : 1 }}>
      {kc ? <IconCrop cell={kc.cell} sheet={kc.sheet} boxW={size} boxH={h} /> : null}
    </View>
  )
}

const TEAL_GRAD = 'linear-gradient(180deg, #279d89, #12786f)'
const ORANGE_GRAD = 'linear-gradient(180deg, #ffa43b, #f05f22)'
const CREAM_CARD = 'linear-gradient(180deg, #fffdf4, #fff2d6)'

export default function CommissionHud(props: {
  snap: any
  viewW: number
  viewH: number
  stageOffsetTop?: number
  firstVisitGuide?: boolean
  onDismissFirstGuide?: () => void
  onAction: (id: string) => void
  onSelectSite: (siteIndex: number) => void
  onSelectFloor: (floor: number) => void
  onDialogButton: (domId: string) => void
}) {
  const { snap, viewW, viewH, stageOffsetTop = 0, firstVisitGuide = false, onDismissFirstGuide, onAction, onSelectSite, onSelectFloor, onDialogButton } = props
  const [levelsOpen, setLevelsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [tipDismissedSite, setTipDismissedSite] = useState<number | null>(null)
  const [toast, setToast] = useState<{ badge: string; text: string } | null>(null)
  const toastTimerRef = useRef<any>(null)
  const firstToastShownRef = useRef(false)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (firstVisitGuide && snap?.commission && !firstToastShownRef.current) {
      firstToastShownRef.current = true
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
      setToast({ badge: '玩法提示', text: '拆够顶部柱子/墙面即可验收，别把楼拆塌！' })
      toastTimerRef.current = setTimeout(() => {
        toastTimerRef.current = null
        setToast(null)
      }, 6500)
      onDismissFirstGuide?.()
    }
  }, [firstVisitGuide, snap?.commission, onDismissFirstGuide])

  useEffect(() => {
    if (snap?.commission?.hasHistory && toast) {
      if (toastTimerRef.current) { clearTimeout(toastTimerRef.current); toastTimerRef.current = null }
      setToast(null)
    }
  }, [snap?.commission?.hasHistory, toast])

  if (!snap || !snap.commission) return null
  const c = snap.commission
  const phase = snap.phase || 'idle'
  const b = snap.buttons || {}
  const side = viewW <= 390 ? 10 : 12
  const goals = Array.isArray(c.goals) ? c.goals : []
  const remainingGoals = goals.filter((g: any) => !g.complete).length
  const overGoal = goals.some((g: any) => g.over)
  const stab = c.stability || { hidden: true, label: '', state: 'ok' }
  const isStabWarn = !stab.hidden && ['fall', 'danger', 'risk', 'shake'].includes(stab.state)
  const xray = c.xrayInfo || { active: false, floor: 0, floors: 2, floorName: '', balanceText: '', balanceColor: '#00806f' }
  const showTipBanner = !isStabWarn && !xray.active && !c.canVerify && !!c.missionTip && tipDismissedSite !== c.siteIndex && phase === 'idle'
  const showFirstGuide = phase === 'idle' && !c.hasHistory && !xray.active && !levelsOpen && !helpOpen && !snap.pause?.open && snap.result?.hidden !== false && !c.endingActive
  const overlayGeo = { position: 'absolute' as const, left: 0, right: 0, top: `${-stageOffsetTop}px`, height: `${viewH + stageOffsetTop}px` }
  const at = c.activeTarget

  let tagText = ''
  let tagBg = '#148c7b'
  if (at) {
    if (at.isDanger) { tagText = '危险·易塌'; tagBg = '#d9483b' }
    else if (at.matchesGoal) { tagText = '本关目标'; tagBg = '#148c7b' }
    else if (at.isProp) { tagText = '加分+25'; tagBg = '#e07d2b' }
    else if (at.isCaution) { tagText = '承重留意'; tagBg = '#c97812' }
  }

  const levelCardW = Math.floor((Math.min(352, viewW - 24) - 24 - 10) / 2)
  const siteThumbScale = 54
  const floorList: number[] = []
  for (let i = 0; i < (xray.floors || 2); i++) floorList.push(i)

  const handleOpenLevels = () => {
    setHelpOpen(false)
    setLevelsOpen(true)
  }
  const handlePickLevel = (id: number) => {
    setLevelsOpen(false)
    setTipDismissedSite(null)
    onSelectSite(id)
  }
  const handleOpenHelp = () => {
    setLevelsOpen(false)
    setHelpOpen(true)
  }

  return (
    <>
      {phase === 'replay' ? (
        <View
          onClick={() => onDialogButton('choice:1')}
          style={{
            position: 'absolute',
            left: `${side}px`,
            right: `${side}px`,
            top: '12px',
            paddingLeft: '14px',
            paddingRight: '14px',
            paddingTop: '10px',
            paddingBottom: '10px',
            borderRadius: '14px',
            background: 'rgba(28, 53, 50, 0.88)',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Text style={{ color: '#fff8e8', fontSize: '13px', lineHeight: '18px', fontWeight: '700' }}>正在回放塌楼过程 · 点屏幕结束</Text>
        </View>
      ) : null}

      {phase !== 'replay' && !c.endingActive ? (
        <View
          style={{
            position: 'absolute',
            left: `${side}px`,
            right: `${side}px`,
            top: '6px',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
          }}
        >
          {/* Row 1: Compact light top bar (30px) */}
          <View style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
            <View
              onClick={handleOpenLevels}
              style={{
                height: '28px',
                borderRadius: '10px',
                background: 'linear-gradient(180deg, #fffdf6, #fff2d8)',
                borderWidth: '1px',
                borderStyle: 'solid',
                borderColor: '#e6cfa3',
                boxShadow: '0 1.5px #cfa06a',
                paddingLeft: '4px',
                paddingRight: '8px',
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: '5px',
                flexGrow: 0,
                flexShrink: 1,
                flexBasis: 'auto',
                minWidth: 0,
              }}
            >
              <View
                style={{
                  background: TEAL_GRAD,
                  borderRadius: '6px',
                  paddingLeft: '5px',
                  paddingRight: '5px',
                  paddingTop: '1px',
                  paddingBottom: '1px',
                  flexShrink: 0,
                }}
              >
                <Text style={{ color: '#fffbe8', fontSize: '10px', lineHeight: '13px', fontWeight: '800', whiteSpace: 'nowrap' }}>
                  {`${c.levelNumber}/${c.totalLevels}`}
                </Text>
              </View>
              <Text
                style={{
                  color: '#1c3532',
                  fontSize: '12px',
                  lineHeight: '16px',
                  fontWeight: '800',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {c.levelTitle}
              </Text>
              <Text style={{ color: '#148c7b', fontSize: '11px', lineHeight: '14px', fontWeight: '900', flexShrink: 0 }}>▾</Text>
            </View>

            <View style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
              <View
                style={{
                  height: '28px',
                  borderRadius: '9px',
                  background: 'rgba(255, 252, 242, 0.92)',
                  borderWidth: '1px',
                  borderStyle: 'solid',
                  borderColor: '#e6cfa3',
                  boxShadow: '0 1px #cfa06a',
                  paddingLeft: '4px',
                  paddingRight: '7px',
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: '3px',
                }}
              >
                <IconCrop cell={c.coinIconCell} sheet="icon" boxW={17} boxH={17} />
                <Text style={{ color: '#473018', fontSize: '12px', lineHeight: '15px', fontWeight: '800', whiteSpace: 'nowrap' }}>
                  {snap.scoreVal}
                </Text>
              </View>

              <View
                onClick={handleOpenHelp}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '9px',
                  background: 'rgba(255, 252, 242, 0.92)',
                  borderWidth: '1px',
                  borderStyle: 'solid',
                  borderColor: '#e6cfa3',
                  boxShadow: '0 1px #cfa06a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#145c55', fontSize: '14px', lineHeight: '17px', fontWeight: '800' }}>?</Text>
              </View>

              <View
                onClick={() => onAction('pause')}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '9px',
                  background: TEAL_GRAD,
                  boxShadow: 'inset 0 1px #79cfb6, 0 1px #0a554e',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <IconCrop cell={iconVariants.cells['line:pause-cream']} sheet="variant" boxW={14} boxH={14} />
              </View>
            </View>
          </View>

          {/* Row 2: Mini auto-width goal pills (24px, no full-width bar, no progress track) */}
          {goals.length > 0 ? (
            <View style={{ display: 'flex', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: '6px' }}>
              {goals.map((g: any, idx: number) => {
                const countLabel = g.leaveOne
                  ? `剩${Math.max(0, g.need + 1 - g.n)}`
                  : `${Math.min(g.n, g.need)}/${g.need}`
                const shortLabel = g.leaveOne ? '一楼留1根' : String(g.label || '').replace(/^拆/, '')
                const bg = g.over
                  ? '#fde6e2'
                  : g.complete
                    ? '#daf5e9'
                    : 'rgba(255, 252, 242, 0.9)'
                const borderColor = g.over ? '#e06753' : g.complete ? '#26a07e' : '#e6cfa3'
                return (
                  <View
                    key={idx}
                    style={{
                      height: '24px',
                      borderRadius: '12px',
                      background: bg,
                      borderWidth: '1px',
                      borderStyle: 'solid',
                      borderColor,
                      paddingLeft: '6px',
                      paddingRight: '8px',
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <IconCrop cell={g.complete && !g.over ? g.doneCell : g.iconCell} sheet="icon" boxW={15} boxH={15} />
                    <Text
                      style={{
                        color: g.over ? '#a42f1e' : g.complete ? '#0f6a52' : '#263a37',
                        fontSize: '11px',
                        lineHeight: '14px',
                        fontWeight: '700',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {shortLabel}
                    </Text>
                    <Text
                      style={{
                        color: g.over ? '#b82e1c' : g.complete ? '#0c765a' : '#7b491c',
                        fontSize: '11px',
                        lineHeight: '14px',
                        fontWeight: '800',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {countLabel}
                    </Text>
                  </View>
                )
              })}
            </View>
          ) : null}

          {/* Level 8 upper-floor breakdown chips (compact 20px) */}
          {Array.isArray(c.upperCounts) && c.upperCounts.length > 0 ? (
            <View style={{ display: 'flex', flexDirection: 'row', gap: '5px', justifyContent: 'center' }}>
              {c.upperCounts.map((cnt: number, i: number) => {
                const f = i + 1
                const active = xray.active && xray.floor === f
                const done = cnt >= 5
                return (
                  <View
                    key={f}
                    onClick={() => onSelectFloor(f)}
                    style={{
                      height: '20px',
                      borderRadius: '10px',
                      paddingLeft: '7px',
                      paddingRight: '7px',
                      background: active ? '#148c7b' : done ? '#d7f4e7' : 'rgba(255, 250, 236, 0.9)',
                      borderWidth: '1px',
                      borderStyle: 'solid',
                      borderColor: active ? '#0e6659' : done ? '#2aa381' : '#e4cca0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ color: active ? '#fffbe4' : done ? '#0d684f' : '#574128', fontSize: '10px', lineHeight: '13px', fontWeight: '800', whiteSpace: 'nowrap' }}>
                      {`${f + 1}F ${Math.min(cnt, 5)}/5`}
                    </Text>
                  </View>
                )
              })}
            </View>
          ) : null}

          {/* Only urgent stability warnings pop at top */}
          {isStabWarn ? (
            <View
              style={{
                alignSelf: 'center',
                paddingLeft: '11px',
                paddingRight: '11px',
                paddingTop: '4px',
                paddingBottom: '4px',
                borderRadius: '10px',
                background: stab.state === 'fall' || stab.state === 'danger' ? 'rgba(217, 72, 59, 0.94)' : 'rgba(222, 128, 22, 0.94)',
                boxShadow: '0 2px 6px rgba(0,0,0,0.16)',
              }}
            >
              <Text style={{ color: '#fffdf2', fontSize: '11px', lineHeight: '15px', fontWeight: '800', whiteSpace: 'nowrap' }}>
                {`⚠ ${stab.label}`}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Lightweight first-visit UI-styled Toast with gesture pictograms */}
      {toast && phase !== 'replay' && !c.endingActive && !isStabWarn && !levelsOpen && !helpOpen && !snap.pause?.open && snap.result?.hidden !== false ? (
        <View
          style={{
            position: 'absolute',
            left: '14px',
            right: '14px',
            top: Array.isArray(c.upperCounts) && c.upperCounts.length > 0 ? '98px' : '74px',
            display: 'flex',
            flexDirection: 'row',
            justifyContent: 'center',
          }}
        >
          <View
            onClick={() => setToast(null)}
            style={{
              maxWidth: '344px',
              borderRadius: '13px',
              background: 'linear-gradient(180deg, #fffdf7, #fff4dc)',
              borderWidth: '1.5px',
              borderStyle: 'solid',
              borderColor: '#2aa381',
              boxShadow: '0 4px 14px rgba(18, 56, 48, 0.16)',
              paddingLeft: '10px',
              paddingRight: '10px',
              paddingTop: '7px',
              paddingBottom: '7px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              gap: '6px',
            }}
          >
            <View style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '7px' }}>
              <View
                style={{
                  background: TEAL_GRAD,
                  borderRadius: '7px',
                  paddingLeft: '6px',
                  paddingRight: '6px',
                  paddingTop: '2px',
                  paddingBottom: '2px',
                  flexShrink: 0,
                }}
              >
                <Text style={{ color: '#fffbe8', fontSize: '10px', lineHeight: '13px', fontWeight: '800', whiteSpace: 'nowrap' }}>
                  {toast.badge}
                </Text>
              </View>
              <Text
                style={{
                  flexGrow: 1,
                  flexShrink: 1,
                  flexBasis: '0px',
                  minWidth: 0,
                  color: '#1c3532',
                  fontSize: '11.5px',
                  lineHeight: '16px',
                  fontWeight: '700',
                }}
              >
                {toast.text}
              </Text>
            </View>
            <View
              style={{
                borderTopWidth: '1px',
                borderTopStyle: 'solid',
                borderTopColor: '#efe0bf',
                paddingTop: '6px',
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: '6px',
              }}
            >
                <View
                  style={{
                    flexGrow: 1,
                    flexShrink: 1,
                    flexBasis: '0px',
                    minWidth: 0,
                    background: '#f8eed6',
                    borderWidth: '1px',
                    borderStyle: 'solid',
                    borderColor: '#e7d2a8',
                    borderRadius: '8px',
                    paddingLeft: '6px',
                    paddingRight: '6px',
                    paddingTop: '3px',
                    paddingBottom: '3px',
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px',
                  }}
                >
                  <View
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '5px',
                      background: '#d9f2e9',
                      position: 'relative',
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <View
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '99px',
                        borderWidth: '1.5px',
                        borderStyle: 'solid',
                        borderColor: '#148c7b',
                        borderRightColor: 'transparent',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <View style={{ width: '3px', height: '3px', borderRadius: '99px', background: '#f05f22' }} />
                    </View>
                  </View>
                  <Text style={{ color: '#1d3935', fontSize: '10.5px', lineHeight: '14px', fontWeight: '800', whiteSpace: 'nowrap' }}>
                    拖动旋转视角
                  </Text>
                </View>

                <View
                  style={{
                    flexGrow: 1,
                    flexShrink: 1,
                    flexBasis: '0px',
                    minWidth: 0,
                    background: '#f8eed6',
                    borderWidth: '1px',
                    borderStyle: 'solid',
                    borderColor: '#e7d2a8',
                    borderRadius: '8px',
                    paddingLeft: '6px',
                    paddingRight: '6px',
                    paddingTop: '3px',
                    paddingBottom: '3px',
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px',
                  }}
                >
                  <View
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '5px',
                      background: '#d9f2e9',
                      position: 'relative',
                      flexShrink: 0,
                    }}
                  >
                    <View
                      style={{
                        position: 'absolute',
                        left: '3px',
                        top: '3px',
                        width: '5px',
                        height: '5px',
                        borderTopWidth: '1.5px',
                        borderLeftWidth: '1.5px',
                        borderTopStyle: 'solid',
                        borderLeftStyle: 'solid',
                        borderTopColor: '#148c7b',
                        borderLeftColor: '#148c7b',
                      }}
                    />
                    <View
                      style={{
                        position: 'absolute',
                        right: '3px',
                        bottom: '3px',
                        width: '5px',
                        height: '5px',
                        borderBottomWidth: '1.5px',
                        borderRightWidth: '1.5px',
                        borderBottomStyle: 'solid',
                        borderRightStyle: 'solid',
                        borderBottomColor: '#148c7b',
                        borderRightColor: '#148c7b',
                      }}
                    />
                    <View
                      style={{
                        position: 'absolute',
                        left: '7px',
                        top: '7px',
                        width: '4px',
                        height: '4px',
                        borderRadius: '99px',
                        background: '#f05f22',
                      }}
                    />
                  </View>
                  <Text style={{ color: '#1d3935', fontSize: '10.5px', lineHeight: '14px', fontWeight: '800', whiteSpace: 'nowrap' }}>
                    双指捏合放大
                  </Text>
                </View>
              </View>
          </View>
        </View>
      ) : null}

      {/* Target bubble with plain-language role tag */}
      {phase !== 'replay' && !c.endingActive && snap.prompt && !snap.prompt.hidden ? (
        <View
          style={{
            position: 'absolute',
            left: `${Math.max(76, Math.min(viewW - 76, snap.prompt.left))}px`,
            top: `${Math.max(80, Math.min(viewH - 112, snap.prompt.top))}px`,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <View
            style={{
              position: 'relative',
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: '5px',
              paddingLeft: '9px',
              paddingRight: '9px',
              paddingTop: '5px',
              paddingBottom: '5px',
              borderRadius: '11px',
              background: '#fffcf4',
              boxShadow: '0 2px 8px rgba(45, 34, 20, 0.16)',
            }}
          >
            <Text style={{ color: snap.prompt.color || '#1c3532', fontSize: '12px', lineHeight: '16px', fontWeight: '800', whiteSpace: 'nowrap' }}>
              {snap.prompt.text}
            </Text>
            {tagText ? (
              <View style={{ background: tagBg, borderRadius: '6px', paddingLeft: '5px', paddingRight: '5px', paddingTop: '1px', paddingBottom: '1px', flexShrink: 0 }}>
                <Text style={{ color: '#fffdf5', fontSize: '10px', lineHeight: '14px', fontWeight: '800', whiteSpace: 'nowrap' }}>
                  {tagText}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Hit durability pill */}
      {phase !== 'replay' && !c.endingActive && snap.pill ? (
        <View style={{ position: 'absolute', left: `${snap.pill.left}px`, top: `${snap.pill.top}px`, width: `${snap.pill.width}px`, height: '12px', borderRadius: '6px', background: '#213138' }}>
          {snap.pill.segs.map((fill: string, i: number) => (
            <View key={i} style={{ position: 'absolute', left: `${i * 26 + 3}px`, top: '3px', width: '21px', height: '6px', borderRadius: '3px', background: fill }} />
          ))}
        </View>
      ) : null}

      {/* Floating score text */}
      {phase !== 'replay' && !c.endingActive && snap.plus && !snap.plus.hidden ? (
        <View style={{ position: 'absolute', left: `${snap.plus.left}px`, top: `${snap.plus.top}px`, transform: 'translate(-50%, -100%)', opacity: snap.plus.opacity }}>
          <Text style={{ color: snap.plus.wall ? '#c84220' : '#0f7d6e', fontSize: snap.plus.wall ? '14px' : '24px', lineHeight: snap.plus.wall ? '18px' : '28px', fontWeight: '900' }}>
            {snap.plus.text}
          </Text>
        </View>
      ) : null}

      {/* Unified single strip right above bottom buttons (bottom: 68px) */}
      {phase !== 'replay' && !c.endingActive ? (
        <View
          style={{
            position: 'absolute',
            left: `${side}px`,
            right: `${side}px`,
            bottom: '68px',
            display: 'flex',
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          {xray.active ? (
            <View
              style={{
                width: '100%',
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                paddingLeft: '7px',
                paddingRight: '10px',
                paddingTop: '4px',
                paddingBottom: '4px',
                borderRadius: '11px',
                background: 'rgba(255, 252, 240, 0.95)',
                borderWidth: '1px',
                borderStyle: 'solid',
                borderColor: '#cde6dc',
              }}
            >
              <View style={{ display: 'flex', flexDirection: 'row', gap: '4px', flexShrink: 0 }}>
                {floorList.map((f) => {
                  const sel = xray.floor === f
                  return (
                    <View
                      key={f}
                      onClick={() => onSelectFloor(f)}
                      style={{
                        paddingLeft: '7px',
                        paddingRight: '7px',
                        paddingTop: '2px',
                        paddingBottom: '2px',
                        borderRadius: '7px',
                        background: sel ? '#148c7b' : '#ebe4d2',
                      }}
                    >
                      <Text style={{ color: sel ? '#fffbe4' : '#3a4c48', fontSize: '11px', lineHeight: '14px', fontWeight: '800' }}>
                        {`${f + 1}F`}
                      </Text>
                    </View>
                  )
                })}
              </View>
              <Text
                style={{
                  flexGrow: 1,
                  flexShrink: 1,
                  flexBasis: '0px',
                  minWidth: 0,
                  textAlign: 'right',
                  color: xray.balanceColor || '#00806f',
                  fontSize: '11px',
                  lineHeight: '15px',
                  fontWeight: '800',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {xray.balanceText || '重心在支撑范围内'}
              </Text>
            </View>
          ) : c.canVerify ? (
            <View
              style={{
                paddingLeft: '12px',
                paddingRight: '12px',
                paddingTop: '5px',
                paddingBottom: '5px',
                borderRadius: '11px',
                background: 'rgba(20, 140, 123, 0.94)',
                boxShadow: '0 2px 6px rgba(10, 85, 78, 0.22)',
              }}
            >
              <Text style={{ color: '#fffbe8', fontSize: '12px', lineHeight: '15px', fontWeight: '800', whiteSpace: 'nowrap' }}>
                ✓ 目标达成！点右下角「验收过关」
              </Text>
            </View>
          ) : showTipBanner ? (
            <View
              onClick={() => setTipDismissedSite(c.siteIndex)}
              style={{
                width: '100%',
                minHeight: '28px',
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: '6px',
                paddingLeft: '10px',
                paddingRight: '9px',
                paddingTop: '4px',
                paddingBottom: '4px',
                borderRadius: '10px',
                background: 'rgba(255, 251, 236, 0.94)',
                borderWidth: '1px',
                borderStyle: 'solid',
                borderColor: '#e8d2a6',
              }}
            >
              <Text
                style={{
                  flexGrow: 1,
                  flexShrink: 1,
                  flexBasis: '0px',
                  minWidth: 0,
                  color: '#5a4326',
                  fontSize: '11px',
                  lineHeight: '15px',
                  fontWeight: '600',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {`提示：${c.missionTip}`}
              </Text>
              <Text style={{ color: '#9c7e54', fontSize: '14px', lineHeight: '15px', fontWeight: '700', flexShrink: 0 }}>×</Text>
            </View>
          ) : showFirstGuide ? (
            <View
              style={{
                background: 'rgba(20, 74, 67, 0.86)',
                borderRadius: '999px',
                paddingLeft: '13px',
                paddingRight: '13px',
                paddingTop: '5px',
                paddingBottom: '5px',
              }}
            >
              <Text style={{ color: '#fffbe8', fontSize: '11px', lineHeight: '15px', fontWeight: '700', whiteSpace: 'nowrap' }}>
                点按柱子或墙体开拆 · 拖动空白转视角
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Bottom single-hand thumb bar: 4 compact labeled actions (50px) */}
      {phase !== 'replay' && !c.endingActive ? (
        <View
          style={{
            position: 'absolute',
            left: `${side}px`,
            right: `${side}px`,
            bottom: '12px',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: '7px',
          }}
        >
          {/* Undo */}
          <View
            onClick={() => { if (!b.undo?.disabled) onAction('undo') }}
            style={{
              width: '52px',
              height: '50px',
              borderRadius: '13px',
              background: b.undo?.disabled ? 'rgba(244, 236, 217, 0.82)' : CREAM_CARD,
              borderWidth: '1px',
              borderStyle: 'solid',
              borderColor: b.undo?.disabled ? '#ded2b8' : '#e8cf9d',
              boxShadow: b.undo?.disabled ? '0 1px #c8b89b' : '0 2px #c9945a',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              opacity: b.undo?.disabled ? 0.65 : 1,
            }}
          >
            <KeyIcon art="undo" state="normal" size={28} disabled={b.undo?.disabled} />
            <Text style={{ color: b.undo?.disabled ? '#7d7362' : '#2f4540', fontSize: '10px', lineHeight: '13px', fontWeight: '800', marginTop: '1px' }}>
              撤回
            </Text>
          </View>

          {/* X-ray */}
          <View
            onClick={() => { if (!b.view?.disabled) onAction('view') }}
            style={{
              width: '52px',
              height: '50px',
              borderRadius: '13px',
              background: xray.active ? TEAL_GRAD : CREAM_CARD,
              borderWidth: '1px',
              borderStyle: 'solid',
              borderColor: xray.active ? '#0d6659' : '#e8cf9d',
              boxShadow: xray.active ? '0 2px #094e45' : '0 2px #c9945a',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              opacity: b.view?.disabled ? 0.65 : 1,
            }}
          >
            <KeyIcon art="view" state={xray.active ? 'pressed' : 'normal'} size={28} disabled={b.view?.disabled} />
            <Text style={{ color: xray.active ? '#fffbe4' : '#2f4540', fontSize: '10px', lineHeight: '13px', fontWeight: '800', marginTop: '1px' }}>
              透视
            </Text>
          </View>

          {/* Restart */}
          <View
            onClick={() => onAction('restart')}
            style={{
              width: '52px',
              height: '50px',
              borderRadius: '13px',
              background: CREAM_CARD,
              borderWidth: '1px',
              borderStyle: 'solid',
              borderColor: '#e8cf9d',
              boxShadow: '0 2px #c9945a',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <KeyIcon art="restart" state="normal" size={28} />
            <Text style={{ color: '#2f4540', fontSize: '10px', lineHeight: '13px', fontWeight: '800', marginTop: '1px' }}>
              重来
            </Text>
          </View>

          {/* Dynamic verify CTA */}
          <View
            onClick={() => { if (c.canVerify) onAction('finish') }}
            style={{
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: '0px',
              minWidth: 0,
              height: '50px',
              borderRadius: '14px',
              background: c.canVerify ? ORANGE_GRAD : 'linear-gradient(180deg, #efe6cf, #e2d5b8)',
              borderWidth: '1px',
              borderStyle: 'solid',
              borderColor: c.canVerify ? '#d24d18' : '#d5c6a5',
              boxShadow: c.canVerify ? 'inset 0 2px #ffc874, 0 2px #ae3e13' : '0 2px #c2b190',
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
            }}
          >
            {c.canVerify ? (
              <Text style={{ color: '#fffbe8', fontSize: '15px', lineHeight: '19px', fontWeight: '900' }}>✓</Text>
            ) : (
              <IconCrop cell={c.lockIconCell} sheet="icon" boxW={16} boxH={16} />
            )}
            <Text
              style={{
                color: c.canVerify ? '#fffbe8' : '#6f614a',
                fontSize: '15px',
                lineHeight: '19px',
                fontWeight: '900',
                whiteSpace: 'nowrap',
              }}
            >
              {c.canVerify
                ? '验收过关'
                : overGoal
                  ? '请先撤回'
                  : remainingGoals > 0
                    ? `还差 ${remainingGoals} 项`
                    : '等待稳固'}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Modal 1: 8-Level Selector */}
      {levelsOpen ? (
        <View style={{ ...overlayGeo, background: 'rgba(20, 38, 35, 0.44)', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingLeft: '12px', paddingRight: '12px' }}>
          <View
            style={{
              width: `${Math.min(352, viewW - 24)}px`,
              borderRadius: '22px',
              background: 'linear-gradient(180deg, #fffdf4, #ffefd0)',
              boxShadow: '0 6px #9d6338, 0 18px 36px rgba(0,0,0,0.22)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <View
              style={{
                height: '52px',
                background: TEAL_GRAD,
                paddingLeft: '16px',
                paddingRight: '10px',
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text style={{ color: '#fffbe4', fontSize: '18px', lineHeight: '22px', fontWeight: '900' }}>选择闯关（共 8 关）</Text>
              <View
                onClick={() => setLevelsOpen(false)}
                style={{ width: '34px', height: '34px', borderRadius: '11px', background: ORANGE_GRAD, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <IconCrop cell={iconVariants.cells['line:close-cream']} sheet="variant" boxW={18} boxH={18} />
              </View>
            </View>
            <View style={{ padding: '12px', display: 'flex', flexDirection: 'row', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between' }}>
              {(c.campaignList || []).map((lv: any) => {
                const col = lv.id % 5
                const row = Math.floor(lv.id / 5)
                return (
                  <View
                    key={lv.id}
                    onClick={() => handlePickLevel(lv.id)}
                    style={{
                      boxSizing: 'border-box',
                      width: `${levelCardW}px`,
                      borderRadius: '14px',
                      background: lv.active ? '#dff7ef' : '#fff8e7',
                      borderWidth: lv.active ? '2px' : '1px',
                      borderStyle: 'solid',
                      borderColor: lv.active ? '#148c7b' : '#ead4a6',
                      paddingLeft: '6px',
                      paddingRight: '8px',
                      paddingTop: '6px',
                      paddingBottom: '6px',
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <View style={{ width: `${siteThumbScale}px`, height: `${siteThumbScale}px`, overflow: 'hidden', position: 'relative', flexShrink: 0, borderRadius: '10px', background: '#f5ebd3' }}>
                      <Image
                        src={baked.sitesUrl}
                        style={{ position: 'absolute', width: `${siteThumbScale * 5}px`, height: `${siteThumbScale * 4}px`, left: `${-col * siteThumbScale}px`, top: `${-row * siteThumbScale}px` }}
                        mode="scaleToFill"
                      />
                    </View>
                    <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <Text style={{ color: '#0f6c60', fontSize: '11px', lineHeight: '14px', fontWeight: '800' }}>{`第 ${lv.num} 关 · ${lv.floors} 层`}</Text>
                      <Text style={{ color: '#213632', fontSize: '13px', lineHeight: '17px', fontWeight: '800', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {lv.name}
                      </Text>
                      <Text style={{ color: lv.best > 0 ? '#b66918' : '#8f7d63', fontSize: '11px', lineHeight: '14px', fontWeight: '700' }}>
                        {lv.best > 0 ? `最高 ${lv.best}` : lv.active ? '当前关卡' : '待挑战'}
                      </Text>
                    </View>
                  </View>
                )
              })}
            </View>
          </View>
        </View>
      ) : null}

      {/* Modal 2: Help & Rules */}
      {helpOpen ? (
        <View style={{ ...overlayGeo, background: 'rgba(20, 38, 35, 0.44)', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingLeft: '14px', paddingRight: '14px' }}>
          <View
            style={{
              width: `${Math.min(344, viewW - 28)}px`,
              borderRadius: '22px',
              background: 'linear-gradient(180deg, #fffdf4, #ffefd0)',
              boxShadow: '0 6px #9d6338, 0 18px 36px rgba(0,0,0,0.22)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <View
              style={{
                height: '50px',
                background: TEAL_GRAD,
                paddingLeft: '16px',
                paddingRight: '10px',
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text style={{ color: '#fffbe4', fontSize: '17px', lineHeight: '22px', fontWeight: '900' }}>过关提示 · 砸砸看</Text>
              <View
                onClick={() => setHelpOpen(false)}
                style={{ width: '32px', height: '32px', borderRadius: '10px', background: ORANGE_GRAD, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <IconCrop cell={iconVariants.cells['line:close-cream']} sheet="variant" boxW={16} boxH={16} />
              </View>
            </View>
            <View style={{ padding: '14px 16px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <View style={{ padding: '10px 12px', borderRadius: '12px', background: '#e3f7f0', borderWidth: '1px', borderStyle: 'solid', borderColor: '#a6dfc9' }}>
                <Text style={{ color: '#0d6054', fontSize: '13px', lineHeight: '19px', fontWeight: '800' }}>{`本关（${c.levelTitle}）：${c.missionTip || '达成双目标并保持楼体稳固'}`}</Text>
              </View>
              <Text style={{ color: '#2b3e3a', fontSize: '13px', lineHeight: '20px', fontWeight: '600' }}>1. 拆够顶部两个目标并保持楼体不塌，右下角亮起后点「验收过关」。</Text>
              <Text style={{ color: '#2b3e3a', fontSize: '13px', lineHeight: '20px', fontWeight: '600' }}>2. 敲击次数：承重砖墙、窗墙、隔墙与木柱均为 2 锤拆除；桌椅、水箱等其余物品 1 锤即碎（额外 +25 分）。</Text>
              <Text style={{ color: '#2b3e3a', fontSize: '13px', lineHeight: '20px', fontWeight: '600' }}>3. 手势：点按砸一锤、长按连砸；拖动空白处转视角、双指缩放、双击空白回正。</Text>
              <Text style={{ color: '#2b3e3a', fontSize: '13px', lineHeight: '20px', fontWeight: '600' }}>4. 拆前点底部「透视」，看重心圆点是否留在彩色支撑区内。</Text>
              <View
                onClick={() => { setTipDismissedSite(null); setHelpOpen(false) }}
                style={{
                  marginTop: '4px',
                  height: '44px',
                  borderRadius: '13px',
                  background: ORANGE_GRAD,
                  boxShadow: '0 3px #b04114',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#fffbe8', fontSize: '15px', lineHeight: '20px', fontWeight: '900' }}>我知道了</Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {/* Modal 3: Pause (No frozen modes, no home menu) */}
      {snap.pause?.open && !levelsOpen && !helpOpen ? (
        <View style={{ ...overlayGeo, background: 'rgba(20, 38, 35, 0.44)', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingLeft: '16px', paddingRight: '16px' }}>
          <View
            style={{
              width: `${Math.min(316, viewW - 44)}px`,
              borderRadius: '22px',
              background: 'linear-gradient(180deg, #fffdf4, #ffefd0)',
              boxShadow: '0 6px #9d6338, 0 18px 36px rgba(0,0,0,0.22)',
              overflow: 'hidden',
              paddingBottom: '18px',
            }}
          >
            <View style={{ height: '48px', background: TEAL_GRAD, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fffbe4', fontSize: '18px', lineHeight: '22px', fontWeight: '900' }}>游戏暂停</Text>
            </View>
            <View style={{ paddingLeft: '20px', paddingRight: '20px', paddingTop: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <View
                onClick={() => onDialogButton('resume')}
                style={{ height: '48px', borderRadius: '14px', background: ORANGE_GRAD, boxShadow: '0 3px #b04114', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: '#fffbe8', fontSize: '16px', lineHeight: '20px', fontWeight: '900' }}>继续闯关</Text>
              </View>
              <View style={{ display: 'flex', flexDirection: 'row', gap: '10px' }}>
                <View
                  onClick={() => onDialogButton('retry')}
                  style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: 0, height: '44px', borderRadius: '13px', background: '#ffe7b3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text style={{ color: '#7a401d', fontSize: '14px', lineHeight: '18px', fontWeight: '800' }}>重开本关</Text>
                </View>
                <View
                  onClick={() => onDialogButton('sound')}
                  style={{ width: '92px', height: '44px', borderRadius: '13px', background: snap.pause.soundOn ? '#d5f2e6' : '#e8e2d5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text style={{ color: '#145c53', fontSize: '14px', lineHeight: '18px', fontWeight: '800' }}>{snap.pause.soundOn ? '音效：开' : '音效：关'}</Text>
                </View>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {/* Modal 4: Result (Win / Collapse) */}
      {snap.result && !snap.result.hidden && !levelsOpen && !helpOpen && !snap.pause?.open ? (
        <View style={{ ...overlayGeo, background: 'rgba(20, 38, 35, 0.36)', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingLeft: '16px', paddingRight: '16px' }}>
          <View
            style={{
              width: `${Math.min(326, viewW - 36)}px`,
              borderRadius: '22px',
              background: 'linear-gradient(180deg, #fffdf4, #ffefd0)',
              boxShadow: '0 6px #9d6338, 0 18px 36px rgba(0,0,0,0.22)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              paddingBottom: '18px',
            }}
          >
            <View
              style={{
                width: '100%',
                height: '54px',
                background: snap.result.missed ? 'linear-gradient(180deg, #e25a47, #b93827)' : TEAL_GRAD,
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <IconCrop cell={snap.result.missed ? snap.scoreTallyIconCell : c.prizeIconCell} sheet="icon" boxW={28} boxH={28} />
              <Text style={{ color: '#fffbe8', fontSize: '20px', lineHeight: '24px', fontWeight: '900' }}>
                {snap.result.missed ? '楼塌了！' : '验收成功！'}
              </Text>
            </View>

            <View style={{ paddingLeft: '18px', paddingRight: '18px', paddingTop: '14px', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
              {!snap.result.missed ? (
                <View style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '6px' }}>
                  <IconCrop cell={c.coinIconCell} sheet="icon" boxW={28} boxH={28} />
                  <Text style={{ color: '#b55618', fontSize: '26px', lineHeight: '30px', fontWeight: '900' }}>
                    {`+${snap.result.rewardText || snap.scoreVal}`}
                  </Text>
                </View>
              ) : null}
              <Text style={{ color: '#5c462b', fontSize: '13px', lineHeight: '19px', fontWeight: '700', textAlign: 'center' }}>
                {snap.result.missed ? '缺少承重支撑，楼体失稳了。可以直接撤回一步再试！' : `第 ${c.levelNumber} 关「${c.levelTitle}」稳稳过关`}
              </Text>

              {snap.result.missed ? (
                <View style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '9px', marginTop: '6px' }}>
                  <View
                    onClick={() => onDialogButton('choice:1')}
                    style={{ height: '48px', borderRadius: '14px', background: ORANGE_GRAD, boxShadow: '0 3px #b04114', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: '#fffbe8', fontSize: '16px', lineHeight: '20px', fontWeight: '900' }}>撤回一步继续拆</Text>
                  </View>
                  <View style={{ display: 'flex', flexDirection: 'row', gap: '9px' }}>
                    <View
                      onClick={() => onDialogButton('choice:0')}
                      style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: 0, height: '42px', borderRadius: '12px', background: '#ffe7b3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text style={{ color: '#7a401d', fontSize: '14px', lineHeight: '18px', fontWeight: '800' }}>看塌楼回放</Text>
                    </View>
                    <View
                      onClick={() => onAction('restart')}
                      style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: 0, height: '42px', borderRadius: '12px', background: '#e8e2d5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text style={{ color: '#2b403c', fontSize: '14px', lineHeight: '18px', fontWeight: '800' }}>重开本关</Text>
                    </View>
                  </View>
                </View>
              ) : (
                <View style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '9px', marginTop: '6px' }}>
                  <View
                    onClick={() => onDialogButton('choice:1')}
                    style={{ height: '48px', borderRadius: '14px', background: ORANGE_GRAD, boxShadow: '0 3px #b04114', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: '#fffbe8', fontSize: '16px', lineHeight: '20px', fontWeight: '900' }}>
                      {c.nextLevelTitle ? `下一关 · ${c.nextLevelTitle}` : '重玩第 1 关'}
                    </Text>
                  </View>
                  <View
                    onClick={() => onDialogButton('choice:0')}
                    style={{ height: '42px', borderRadius: '12px', background: '#ffe7b3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: '#7a401d', fontSize: '14px', lineHeight: '18px', fontWeight: '800' }}>再玩一次</Text>
                  </View>
                </View>
              )}
            </View>
          </View>
        </View>
      ) : null}
    </>
  )
}
