import { View, Text, Image } from '@tarojs/components'
import { baked, iconVariants, dialogArt, keyCell } from './hud-snapshot'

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
    <View style={{ position: 'relative', width: `${boxW}px`, height: `${boxH}px`, overflow: 'hidden' }}>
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
  const h = size * 0.91
  return (
    <View style={{ width: `${size}px`, height: `${h}px`, opacity: disabled ? 0.88 : 1 }}>
      {kc ? <IconCrop cell={kc.cell} sheet={kc.sheet} boxW={size} boxH={h} /> : null}
    </View>
  )
}

function Canopy(props: { width: number }) {
  const segH = Math.round(props.width * 0.098)
  const items = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  return (
    <View style={{ display: 'flex', flexDirection: 'row', width: '100%', height: `${segH}px`, overflow: 'hidden' }}>
      {items.map((i) => (
        <View
          key={i}
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: '0px',
            minWidth: 0,
            height: `${segH}px`,
            background: i % 2 === 0 ? 'linear-gradient(180deg, #fa8f6c, #ed6134 48%, #cc4823 49%, #f76e40 76%, #df552c)' : 'linear-gradient(180deg, #fff2c8, #ffedbd 48%, #e1bb80 49%, #fff1c7 76%, #efcf9e)',
            borderBottomLeftRadius: `${segH * 0.5}px`,
            borderBottomRightRadius: `${segH * 0.5}px`,
          }}
        />
      ))}
    </View>
  )
}

function SwitchButton(props: { text: string; onClick: () => void; size: 'lg' | 'md' }) {
  const { text, onClick, size } = props
  const h = size === 'lg' ? 59 : 52
  const btnW = size === 'lg' ? '74.75%' : '100%'
  return (
    <View
      onClick={onClick}
      style={{ position: 'relative', width: btnW, height: `${h}px`, marginLeft: size === 'lg' ? 'auto' : undefined, marginRight: size === 'lg' ? 'auto' : undefined }}
    >
      <Image src={dialogArt.switchBgUrl} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} mode="scaleToFill" />
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Text className={`${size === 'lg' ? 'text-xl' : 'text-lg'} font-extrabold`} style={{ color: '#fffbea', fontSize: size === 'lg' ? '23px' : '18px', textShadow: '0 2px #b94816' }}>
          {text}
        </Text>
      </View>
    </View>
  )
}

const ENAMEL_BG = 'linear-gradient(180deg, #269b89, #12786f)'

export default function SandboxHud(props: {
  snap: any
  viewW: number
  viewH: number
  compact?: boolean
  stageOffsetTop?: number
  onAction: (id: string) => void
  onPickSite: (site: { lab?: number; idx?: number }) => void
  onDialogButton: (domId: string) => void
}) {
  const { snap, viewW, viewH, compact = false, stageOffsetTop = 0, onAction, onPickSite, onDialogButton } = props
  if (!snap) return null
  const pad = viewW <= 390 ? 9 : 12
  const bottom = 16
  const hudVisible = snap.screen !== 'home'

  const missionW = Math.min(222, Math.max(177, viewW * 0.53))
  const faceH = 41
  const b = snap.buttons
  const toolSize = viewW <= 540 ? Math.min(62, Math.max(44, viewW * 0.134)) : 52
  const toolH = toolSize * 0.91
  const toolGap = Math.max(3, Math.min(12, viewW * 0.011))
  const bottomRowTop = viewH - bottom - toolH

  const leftX = pad
  const overviewX = viewW / 2 - toolSize - 0.95
  const followX = viewW / 2 + 0.95
  const viewX = viewW - pad - 2 * toolSize - toolGap
  const finishX = viewW - pad - toolSize
  const cameraTrayW = 2 * toolSize + 20

  const renderTool = (btn: any, x: number, top: number, orangeOverride?: boolean) => {
    if (!btn || btn.hidden) return null
    const art = btn.art || btn.id
    const state = orangeOverride ? 'orange' : btn.pressed ? 'pressed' : 'normal'
    return (
      <View
        key={btn.id}
        onClick={() => { if (!btn.disabled) onAction(btn.id) }}
        style={{
          position: 'absolute',
          left: `${x}px`,
          top: `${top}px`,
          width: `${toolSize}px`,
          height: `${toolH}px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <KeyIcon art={art} state={state} size={toolSize} disabled={btn.disabled} />
      </View>
    )
  }

  const walking = snap.walkActive
  const toolVisible = hudVisible && !walking
  const showMission = !compact && hudVisible
  const showToolBar = !compact && toolVisible
  const showWalkingBar = walking && !compact && hudVisible
  const meterPct = Math.max(0, Math.min(100, snap.scoreMeterPct))
  const visibleGoals = snap.goals.filter((g: any) => !g.hidden)
  const missionBodyH = Math.round(41 + (visibleGoals.length ? 51 : 0) + (visibleGoals.length > 2 ? 47 : 0) + (!snap.combo.hidden ? 24 : 0) + 14)
  const strongVis = !snap.combo.counterHidden && !snap.combo.hot
  const bVis = snap.combo.hot || snap.combo.smashResult
  const comboTrackVis = !snap.combo.hidden && !snap.combo.counterHidden && !snap.combo.hot
  const modalW = Math.min(366, viewW * 0.94)
  const resultW = Math.min(352, viewW * 0.9)
  const backdropGeo = { left: 0, right: 0, top: `${-stageOffsetTop}px`, height: `${viewH + stageOffsetTop}px` } as const
  const blurOverlay = compact ? {} : ({ backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' } as any)

  return (
    <>
      {hudVisible ? (
        <>
          {!compact && !b.pause.hidden ? (
            <View
              onClick={() => onAction('pause')}
              style={{
                position: 'absolute',
                right: `${pad}px`,
                top: '11px',
                width: '37px',
                height: '36px',
                borderRadius: '12px',
                background: 'linear-gradient(180deg, #279889, #11796b)',
                boxShadow: 'inset 0 2px #73c4ad, 0 3px #0a584e',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <IconCrop cell={iconVariants.cells['line:pause-cream']} sheet="variant" boxW={22} boxH={22} />
            </View>
          ) : null}

          {!walking ? (
            <View
              style={{
                position: 'absolute',
                right: `${pad}px`,
                top: compact ? '11px' : viewW <= 429 ? '60px' : '11px',
                minWidth: '96px',
                borderRadius: '16px',
                background: 'linear-gradient(145deg, #fffcf0, #fff2d6)',
                boxShadow: 'inset 0 -2px #ffdc97, 0 3px #d9995c, 0 5px #ac6e3e',
                paddingBottom: '5px',
              }}
            >
              <View
                style={{
                  height: '32px',
                  marginBottom: '6px',
                  paddingRight: '8px',
                  borderRadius: '15px 15px 9px 9px',
                  background: ENAMEL_BG,
                  boxShadow: 'inset 0 2px #79cfb6, 0 3px #0a554e',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexDirection: 'row',
                }}
              >
                <IconCrop cell={snap.scoreTallyIconCell} sheet="icon" boxW={34} boxH={32} />
                <Text className="text-xl font-extrabold" style={{ color: '#fffbe4', lineHeight: '1.05' }}>
                  {snap.scoreVal}
                </Text>
              </View>
              <View style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', marginLeft: '8px', marginRight: '8px', gap: '5px' }}>
                <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: 0, height: '5px', borderRadius: '4px', background: '#ebd6b0', overflow: 'hidden' }}>
                  <View style={{ width: `${meterPct}%`, minWidth: meterPct ? '2px' : 0, height: '5px', background: 'linear-gradient(180deg, #ffcb48, #ff9034)' }} />
                </View>
                <Text className="text-xs font-bold" style={{ color: '#755331', fontSize: '13px', lineHeight: '16px' }}>
                  {snap.percentText}
                </Text>
              </View>
            </View>
          ) : null}

          {showMission ? (
            <View style={{ position: 'absolute', left: `${pad}px`, top: '11px', width: `${missionW}px` }}>
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: `${missionW}px`,
                  height: `${missionBodyH}px`,
                  borderRadius: '16px',
                  background: 'linear-gradient(145deg, #fffcf0, #fff2d6)',
                  boxShadow: 'inset 0 -2px #ffdc97, 0 3px #d9995c, 0 5px #ac6e3e',
                }}
              />
              <View
                onClick={() => onAction('level')}
                style={{
                  position: 'relative',
                  width: `${missionW}px`,
                  height: `${faceH}px`,
                  borderRadius: '15px 15px 10px 10px',
                  background: ENAMEL_BG,
                  boxShadow: 'inset 0 2px #79cfb6, inset 0 -1px #0b6e62, 0 3px #0a554e',
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingRight: '8px',
                }}
              >
                <IconCrop cell={snap.levelIconCell} sheet="icon" boxW={42} boxH={41} />
                <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                  {snap.tag ? <Text className="text-xs font-bold" style={{ color: '#ffe18a', lineHeight: '1.15' }}>{snap.tag}</Text> : null}
                  <Text className="text-sm font-bold" style={{ color: '#fffbe4', lineHeight: '18px', fontSize: '15px', paddingLeft: '2px', textShadow: '0 2px #085b50' }}>
                    {snap.title}
                  </Text>
                </View>
                <View
                  style={{
                    width: '25px',
                    height: '24px',
                    borderRadius: '9px',
                    background: 'linear-gradient(180deg, #ffdf60, #ffaf28)',
                    boxShadow: 'inset 0 2px #fff19a, 0 2px #c46a25',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <IconCrop cell={iconVariants.cells['line:down-brown']} sheet="variant" boxW={18} boxH={18} />
                </View>
              </View>

              <View style={{ position: 'relative', paddingLeft: '9px', paddingRight: '9px', paddingTop: '9px', paddingBottom: '9px' }}>
                {snap.goals.length > 0 ? (
                  <View style={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: '10px', rowGap: '0px' }}>
                    {visibleGoals.map((g: any) => {
                      if (g.hidden) return null
                      return (
                        <View
                          key={g.id}
                          onClick={() => onAction(g.id)}
                          style={{ position: 'relative', width: visibleGoals.length > 2 ? '45%' : '52px', height: '47px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          <KeyIcon art={g.art} state="normal" size={52} disabled={g.disabled} />
                          {g.mult ? (
                            <View
                              style={{
                                position: 'absolute',
                                bottom: '-1px',
                                right: '-3px',
                                background: 'linear-gradient(180deg, #238d7f, #105e57)',
                                borderRadius: '8px',
                                paddingLeft: '5px',
                                paddingRight: '5px',
                                paddingTop: '2px',
                                paddingBottom: '2px',
                              }}
                            >
                              <Text className="text-xs font-extrabold" style={{ color: '#fff9dc', lineHeight: '1.1' }}>
                                {g.mult.replace(/^\s+/, '')}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      )
                    })}
                  </View>
                ) : null}
                {snap.goalsSmall ? (
                  <Text className="text-xs font-bold block text-center" style={{ color: '#17695f' }}>
                    {snap.goalsSmall}
                  </Text>
                ) : null}

                {!snap.combo.hidden ? (
                  <View style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '4px', marginTop: '7px', height: '17px' }}>
                    <Text className="text-xs" style={{ color: '#f39a1d' }}>⚡</Text>
                    <View style={{ flex: '1 1 0', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '3px' }}>
                      {[0, 1, 2].map((i) => {
                        const lit = snap.combo.hot || (i === 0 && snap.combo.charge !== 0) || (i === 1 && snap.combo.charge === 2)
                        return (
                          <View
                            key={i}
                            style={{
                              flexGrow: 1,
                              flexShrink: 1,
                              flexBasis: '0px',
                              minWidth: 0,
                              height: '9px',
                              borderRadius: '3px', transform: 'skewX(-14deg)', boxShadow: 'inset 0 2px #0001',
                              background: lit ? 'linear-gradient(180deg, #ffd955, #ff9524)' : '#ebd6b0',
                            }}
                          />
                        )
                      })}
                    </View>
                    {!strongVis && !bVis ? <View style={{ width: "17px", height: "6px", background: "#27746e", transform: "rotate(32deg)", borderBottom: "3px solid #153a40" }}><View style={{ width: "4px", height: "10px", marginLeft: "6px", marginTop: "6px", background: "#97512b" }} /></View> : null}
                    {strongVis ? (
                      <Text className="text-xs font-extrabold" style={{ color: '#107e70', whiteSpace: 'nowrap' }}>{snap.combo.counterText}</Text>
                    ) : null}
                    {bVis ? (
                      <Text className="text-xs font-bold" style={{ color: snap.combo.hot ? '#c14313' : '#107e70' }}>{snap.combo.bText}</Text>
                    ) : null}
                  </View>
                ) : null}
                {comboTrackVis ? (
                  <View style={{ marginTop: '3px', height: '4px', borderRadius: '3px', background: '#ebd6b0', overflow: 'hidden' }}>
                    <View style={{ width: `${snap.combo.scaleX * 100}%`, height: '4px', background: 'linear-gradient(90deg, #54cbb2, #14a184)' }} />
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {compact ? (
            <View style={{ position: 'absolute', left: '10px', top: '11px', display: 'flex', flexDirection: 'row', gap: '8px' }}>
              {snap.goals.filter((g: any) => g.id === 'gravity' || g.id === 'speed').map((g: any) => (
                <View key={g.id} onClick={() => onAction(g.id)} style={{ position: 'relative', width: '44px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <KeyIcon art={g.art} state="normal" size={44} disabled={g.disabled} />
                  {g.mult ? (
                    <View style={{ position: 'absolute', bottom: '-2px', right: '-3px', background: '#105e57', borderRadius: '6px', paddingLeft: '4px', paddingRight: '4px' }}>
                      <Text className="text-xs font-bold" style={{ color: '#fff9dc' }}>{g.mult.replace(/^\s+/, '')}</Text>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}

          {!b.mega.hidden ? (
            <View
              onClick={() => onAction('mega')}
              style={{
                position: 'absolute',
                right: `${pad}px`,
                top: viewW <= 429 ? '143px' : '105px',
                width: '64px',
                height: '58px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <KeyIcon art={b.mega.art || 'mega'} state={b.mega.pressed ? 'pressed' : 'orange'} size={64} disabled={b.mega.disabled} />
            </View>
          ) : null}

          {showToolBar ? (
            <>
              {renderTool(b.undo, leftX, bottomRowTop)}
              {renderTool(b.restart, leftX + toolSize + toolGap, bottomRowTop)}
              <View
                style={{
                  position: 'absolute',
                  left: `${viewW / 2 - cameraTrayW / 2}px`,
                  top: `${bottomRowTop + toolH * 0.22}px`,
                  width: `${cameraTrayW}px`,
                  height: `${toolH * 0.72}px`,
                  borderRadius: '30px',
                  background: 'linear-gradient(180deg, #ddc496, #d4b686 75%, #ad8152)',
                }}
              />
              {renderTool(b.overview, overviewX, bottomRowTop)}
              {renderTool(b.follow, followX, bottomRowTop)}
              {renderTool(b.view, viewX, bottomRowTop)}
              {renderTool(b.finish, finishX, bottomRowTop, true)}
            </>
          ) : null}

          {showWalkingBar && !snap.walk.lift.hidden ? (
            <View
              onClick={() => onAction('lift')}
              style={{
                position: 'absolute',
                right: `${pad}px`,
                top: '77px',
                height: '36px',
                paddingLeft: '11px',
                paddingRight: '11px',
                borderRadius: '12px',
                background: '#fffaf0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text className="text-xs font-bold" style={{ color: '#23363d' }}>{snap.walk.lift.text}</Text>
            </View>
          ) : null}
        </>
      ) : null}

      {hudVisible && !snap.prompt.hidden ? (
        <View style={{ position: 'absolute', left: `${snap.prompt.left}px`, top: `${snap.prompt.top}px`, transform: 'translate(-50%, -100%)' }}>
          <View style={{ position: 'relative', paddingLeft: '9px', paddingRight: '9px', paddingTop: '5px', paddingBottom: '5px', borderRadius: '12px', background: '#fffcf4' }}>
            <Text className="text-xs font-bold" style={{ color: snap.prompt.color || '#23363d', fontSize: '13px', lineHeight: '18px', whiteSpace: 'nowrap' }}>
              {snap.prompt.text}
            </Text>
            <View
              style={{
                position: 'absolute',
                bottom: '-5px',
                left: '50%',
                marginLeft: '-6px',
                width: 0,
                height: 0,
                borderLeftWidth: '6px',
                borderRightWidth: '6px',
                borderTopWidth: '7px',
                borderLeftColor: 'transparent',
                borderRightColor: 'transparent',
                borderTopColor: '#fffcf4',
                borderLeftStyle: 'solid',
                borderRightStyle: 'solid',
                borderTopStyle: 'solid',
              }}
            />
          </View>
        </View>
      ) : null}

      {hudVisible && snap.pill ? (
        <View style={{ position: 'absolute', left: `${snap.pill.left}px`, top: `${snap.pill.top}px`, width: `${snap.pill.width}px`, height: '12px', borderRadius: '6px', background: '#213138' }}>
          {snap.pill.segs.map((fill: string, i: number) => (
            <View key={i} style={{ position: 'absolute', left: `${i * 26 + 3}px`, top: '3px', width: '21px', height: '6px', borderRadius: '3px', background: fill }} />
          ))}
        </View>
      ) : null}

      {hudVisible && !snap.plus.hidden ? (
        <View style={{ position: 'absolute', left: `${snap.plus.left}px`, top: `${snap.plus.top}px`, transform: 'translate(-50%, -100%)', opacity: snap.plus.opacity }}>
          <Text className={snap.plus.wall ? 'text-sm font-extrabold' : 'text-3xl font-extrabold'} style={{ color: snap.plus.wall ? '#164f48' : '#107e70' }}>
            {snap.plus.text}
          </Text>
        </View>
      ) : null}

      {snap.intro.open ? (
        <View style={{ position: 'absolute', ...backdropGeo, background: 'rgba(32,50,50,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', ...blurOverlay }}>
          <View
            style={{
              width: `${Math.min(374, viewW - 36)}px`,
              borderRadius: '26px',
              background: 'linear-gradient(115deg, #fffdf2, #ffefcc)',
              boxShadow: 'inset 0 -3px #ffda92, 0 4px #da9554, 0 7px #975a35, 0 18px 35px rgba(69,46,22,0.22)',
              overflow: 'hidden',
              paddingBottom: '20px',
            }}
          >
            <Canopy width={Math.min(374, viewW - 36)} />
            <View style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: '10px', marginTop: '12px', marginBottom: '9px', height: '56px', paddingLeft: '16px', paddingRight: '16px' }}>
              <View style={{ width: '68px', height: '50px', overflow: 'hidden' }}>
                <Image src={dialogArt.introEmblemUrl} style={{ width: '68px', height: '53px' }} mode="aspectFit" />
              </View>
              <Text className="text-3xl font-extrabold" style={{ color: '#145c55', fontSize: '28.35px', lineHeight: '35px', letterSpacing: '1px', textShadow: '0 2px #ffda92' }}>
                {snap.intro.title}
              </Text>
            </View>
            <Text className="text-base font-bold block text-center" style={{ color: '#23363d', fontSize: '17.17px', lineHeight: '26px' }}>
              {snap.intro.goal}
            </Text>
            <Text className="text-sm font-bold block text-center" style={{ color: '#776042', fontSize: '15.44px', lineHeight: '23px', marginTop: '6px', marginBottom: '18px' }}>
              {snap.intro.tip || '点按砸一锤，长按连续砸。'}
            </Text>
            <SwitchButton text="确定" size="lg" onClick={() => onDialogButton('confirmIntro')} />
          </View>
        </View>
      ) : null}

      {snap.pause.open ? (
        <View style={{ position: 'absolute', ...backdropGeo, background: 'rgba(32,50,50,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', ...blurOverlay }}>
          <View
            style={{
              width: `${Math.min(374, viewW * 0.91)}px`,
              borderRadius: '26px',
              background: 'linear-gradient(115deg, #fffdf2, #ffefcc)',
              boxShadow: 'inset 0 -3px #ffda92, 0 4px #da9554, 0 7px #975a35',
              overflow: 'hidden',
              paddingBottom: '22px',
            }}
          >
            <Canopy width={Math.min(374, viewW * 0.91)} />
            <View style={{ marginTop: '18px', marginBottom: '16px' }} className="text-center">
              <Text className="text-3xl font-extrabold" style={{ color: '#145c55' }}>{snap.pause.heading}</Text>
            </View>
            <SwitchButton text={snap.pause.resumeText} size="lg" onClick={() => onDialogButton('resume')} />
            <View style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', gap: '12px', paddingLeft: '22px', paddingRight: '22px', marginTop: '16px' }}>
              <View onClick={() => onDialogButton('retry')} style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: 0, height: '46px', borderRadius: '14px', background: '#ffe8b5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Text className="text-base font-bold" style={{ color: '#834522' }}>{snap.pause.retryText}</Text>
              </View>
              <View onClick={() => onDialogButton('sound')} style={{ width: '80px', height: '46px', borderRadius: '14px', background: snap.pause.soundOn ? '#d8f2e8' : '#ede8dc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Text className="text-sm font-bold" style={{ color: '#135c53' }}>{snap.pause.soundOn ? '音效开' : '音效关'}</Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {snap.modal.open ? (
        <View style={{ position: 'absolute', ...backdropGeo, background: 'rgba(32,50,50,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', ...blurOverlay }}>
          <View style={{ width: `${modalW}px`, maxHeight: `${Math.round(viewH * 0.86)}px`, borderRadius: '24px', background: 'linear-gradient(120deg, #fff9e4, #ffebc0)', overflow: 'hidden', position: 'relative' }}>
            <View style={{ height: '60px', background: 'linear-gradient(180deg, #279d89, #13776d)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Text className="text-2xl font-extrabold" style={{ color: '#fff8db' }}>{snap.modal.title}</Text>
            </View>
            <View
              onClick={() => onDialogButton('close')}
              style={{
                position: 'absolute',
                right: '12px',
                top: '9px',
                width: '42px',
                height: '42px',
                borderRadius: '15px',
                background: 'linear-gradient(180deg, #ffa846, #fc622c 70%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <IconCrop cell={iconVariants.cells['line:close-cream']} sheet="variant" boxW={24} boxH={24} />
            </View>
            <View style={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', padding: '14px 12px', gap: '10px', justifyContent: 'center' }}>
              {snap.modal.sites.map((s: any) => {
                const id = s.lab !== undefined ? s.lab : (s.idx || 0)
                const col = id % 5
                const row = Math.floor(id / 5) + 2
                const cellS = 56
                return (
                  <View
                    key={s.key}
                    onClick={() => onPickSite(s)}
                    style={{
                      width: '62px',
                      borderRadius: '15px',
                      background: s.active ? '#44b9a3' : '#ffecc0',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                    }}
                  >
                    <View style={{ width: '62px', height: '58px', overflow: 'hidden', position: 'relative' }}>
                      <Image
                        src={snap.sitesSpriteUrl}
                        style={{ position: 'absolute', width: `${cellS * 5}px`, height: `${cellS * 4}px`, left: `${-col * cellS}px`, top: `${-row * cellS}px` }}
                        mode="scaleToFill"
                      />
                    </View>
                    <View style={{ width: '58px', marginBottom: '3px', borderRadius: '12px', background: s.active ? '#249d89' : '#ffefc5', paddingTop: '4px', paddingBottom: '4px' }}>
                      <Text className="text-xs font-bold block text-center" style={{ color: s.active ? '#fff9dc' : '#654329' }}>
                        {s.name}
                      </Text>
                    </View>
                  </View>
                )
              })}
            </View>
            {snap.modal.note ? <Text className="text-xs block text-center pb-3" style={{ color: '#80674c' }}>{snap.modal.note}</Text> : null}
          </View>
        </View>
      ) : null}

      {!snap.result.hidden ? (
        <View
          style={{
            position: 'absolute',
            left: '50%',
            top: '48%',
            transform: 'translate(-50%, -50%)',
            width: `${resultW}px`,
            borderRadius: '24px',
            background: 'linear-gradient(120deg, #fffdf2, #ffefcc)',
            padding: '22px 20px 20px',
            alignItems: 'center',
          }}
        >
          <View style={{ background: snap.result.missed ? '#b84a28' : '#127e70', borderRadius: '16px', paddingLeft: '24px', paddingRight: '24px', paddingTop: '8px', paddingBottom: '8px', marginBottom: '14px' }}>
            <Text className="text-2xl font-extrabold" style={{ color: '#fff8db' }}>{snap.result.outcome}</Text>
          </View>
          {snap.result.rewardText ? <Text className="text-xl font-bold block text-center" style={{ color: '#b54a1c' }}>{snap.result.rewardText}</Text> : null}
          {snap.result.reason ? <Text className="text-sm block text-center mt-2" style={{ color: '#654329' }}>{snap.result.reason}</Text> : null}
          <View style={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', gap: '10px', marginTop: '18px', justifyContent: 'center' }}>
            {snap.result.choices.map((c: any, i: number) => (
              <View
                key={i}
                onClick={() => onDialogButton('choice:' + i)}
                style={{
                  flexGrow: 1,
                  flexShrink: 1,
                  flexBasis: '0px',
                  minWidth: '92px',
                  height: '48px',
                  borderRadius: '14px',
                  background: c.primary ? 'linear-gradient(180deg,#ffac35,#f35c1d)' : 'linear-gradient(180deg,#fff7da,#ffe09b)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text className="text-sm font-extrabold" style={{ color: c.primary ? '#fffde5' : '#80421d' }}>{c.text}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </>
  )
}
