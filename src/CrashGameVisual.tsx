import { useEffect, useRef, useState } from 'react'
import { Coins, Volume2, VolumeX } from 'lucide-react'
import type { PlaySession } from './types'
const ballSymbol = '/assets/games/crash-ball-gold.png'

type CrashGameVisualProps = {
  session: PlaySession | null
  active: boolean
  multiplier: number
  bet: number
  cashoutPending: boolean
  onCashout: () => void
}

const chartLeft = 58
const chartBottom = 278
const chartWidth = 510
const chartHeight = 210

function crashPlot(multiplier: number) {
  const progress = 1 - Math.pow(Math.max(1, multiplier), -0.68)
  const point = {
    x: chartLeft + progress * chartWidth,
    y: chartBottom - Math.pow(progress, 1.35) * chartHeight,
  }
  const sampleCount = Math.max(2, Math.ceil(progress * 64))
  const points = Array.from({ length: sampleCount + 1 }, (_, index) => {
    const position = progress * index / sampleCount
    const x = chartLeft + position * chartWidth
    const y = chartBottom - Math.pow(position, 1.35) * chartHeight
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`
  })
  const path = points.join(' ')

  return {
    ...point,
    path,
    area: `${path} L${point.x.toFixed(2)} ${chartBottom} L${chartLeft} ${chartBottom} Z`,
  }
}

export function CrashGameVisual({ session, active, multiplier, bet, cashoutPending, onCashout }: CrashGameVisualProps) {
  const [soundEnabled, setSoundEnabled] = useState(false)
  const audioContext = useRef<AudioContext | null>(null)
  const lastSoundEvent = useRef('')
  const lastVibration = useRef('')
  const result = session?.result ?? {}
  const stage = typeof result.stage === 'string' ? result.stage : 'waiting'
  const crashed = stage === 'crashed'
  const cashedOut = stage === 'cashed-out'
  const currentMultiplier = active ? multiplier : typeof result.multiplier === 'number' ? result.multiplier : 1
  const plot = crashPlot(currentMultiplier)
  const history = Array.isArray(result.history)
    ? result.history.filter((value): value is number => typeof value === 'number').slice(-8)
    : []
  const statusText = active ? 'РАУНД ИДЁТ' : crashed ? 'КРАШ' : cashedOut ? 'ВЫИГРЫШ ЗАБРАН' : 'ГОТОВ К СТАРТУ'

  useEffect(() => {
    const soundEvent = active ? 'start' : cashedOut ? 'cashout' : crashed ? 'crash' : null
    if (!session || !soundEvent) return
    const eventKey = `${session.id}:${session.status}:${soundEvent}`
    if (lastSoundEvent.current === eventKey) return
    lastSoundEvent.current = eventKey
    if (!soundEnabled) return

    const AudioContextConstructor = window.AudioContext
    if (!AudioContextConstructor) return
    const context = audioContext.current ?? (audioContext.current = new AudioContextConstructor())
    if (context.state === 'suspended') void context.resume()

    const tones = {
      start: { from: 220, to: 440, duration: 0.24, type: 'sine' as OscillatorType },
      cashout: { from: 520, to: 880, duration: 0.28, type: 'sine' as OscillatorType },
      crash: { from: 190, to: 52, duration: 0.42, type: 'triangle' as OscillatorType },
    }
    const tone = tones[soundEvent]
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const now = context.currentTime
    oscillator.type = tone.type
    oscillator.frequency.setValueAtTime(tone.from, now)
    oscillator.frequency.exponentialRampToValueAtTime(tone.to, now + tone.duration)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.duration)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(now)
    oscillator.stop(now + tone.duration)
  }, [active, cashedOut, crashed, session, soundEnabled])

  useEffect(() => {
    if (!crashed || session?.status !== 'completed') return
    const vibrationKey = `${session.id}:crash`
    if (lastVibration.current === vibrationKey) return
    lastVibration.current = vibrationKey
    if (typeof navigator.vibrate === 'function') navigator.vibrate([55, 35, 90])
  }, [crashed, session?.id, session?.status])

  useEffect(() => () => {
    if (audioContext.current && audioContext.current.state !== 'closed') void audioContext.current.close()
  }, [])

  const toggleSound = () => {
    const next = !soundEnabled
    setSoundEnabled(next)
    if (next && window.AudioContext) {
      const context = audioContext.current ?? (audioContext.current = new window.AudioContext())
      if (context.state === 'suspended') void context.resume()
    }
  }

  return <section className={`crash-board ${!session ? 'is-idle' : ''} ${active ? 'is-active' : ''} ${crashed ? 'is-crashed' : ''} ${cashedOut ? 'is-cashed-out' : ''}`}>
    <div className="crash-machine">
      <header className="crash-machine-head">
        <div className="crash-round-label">
          <span className={`crash-status-light ${active ? 'is-live' : crashed ? 'is-red' : cashedOut ? 'is-gold' : ''}`} />
          <span><small>{session ? `РАУНД #${session.id}` : 'FOOTBALL CHAMPIONS'}</small><strong>{statusText}</strong></span>
        </div>
        <button
          className={`crash-sound-toggle ${soundEnabled ? 'is-enabled' : ''}`}
          type="button"
          onClick={toggleSound}
          aria-label={soundEnabled ? 'Выключить звуковые эффекты' : 'Включить звуковые эффекты'}
          title={soundEnabled ? 'Звук включён' : 'Звук выключен'}
        >
          {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          <span>{soundEnabled ? 'ЗВУК ВКЛ' : 'ЗВУК ВЫКЛ'}</span>
        </button>
      </header>

      <div className="crash-chart">
        <img className="crash-stadium-image" src="/assets/games/crash-stadium-v2.png" alt="" />
        <div className="crash-stadium-light" />
        {!session && <div className="crash-idle-hero"><span>FOOTBALL CHAMPIONS</span><strong>CRASH</strong><small>УМНОЖАЙ СТАВКУ<br/>И ЗАБИРАЙ ВЫИГРЫШ ДО КРАША</small></div>}
        <svg className="crash-chart-svg" viewBox="0 0 600 320" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="crash-area-gradient" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#50f7a2" stopOpacity=".32" />
              <stop offset="100%" stopColor="#13c96b" stopOpacity=".015" />
            </linearGradient>
            <linearGradient id="crash-line-gradient" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="#35dc82" />
              <stop offset="58%" stopColor="#8bffc1" />
              <stop offset="100%" stopColor="#f4d36a" />
            </linearGradient>
            <filter id="crash-line-glow" x="-30%" y="-50%" width="160%" height="200%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <g className="crash-chart-grid">
            {[72, 112, 154, 196, 238, chartBottom].map((y) => <line key={`h${y}`} x1={chartLeft} x2="580" y1={y} y2={y} />)}
            {[chartLeft, 160, 262, 364, 466, 568].map((x) => <line key={`v${x}`} x1={x} x2={x} y1="44" y2={chartBottom} />)}
          </g>
          {[1, 1.5, 2, 3, 5, 10].map((value) => <text className="crash-axis-label" key={value} x="49" y={crashPlot(value).y + 3} textAnchor="end">{value.toFixed(2)}x</text>)}
          {!active && !crashed && !cashedOut && <path className="crash-guide-line" d="M58 278 C168 274 210 253 282 221 C370 181 426 114 568 67" />}
          <path className="crash-chart-area" d={plot.area} />
          <path className={`crash-chart-line ${crashed ? 'is-red' : ''}`} d={plot.path} filter="url(#crash-line-glow)" />
          <circle className={`crash-chart-point ${crashed ? 'is-red' : ''}`} cx={plot.x} cy={plot.y} r="5" />
        </svg>

        <div className={`crash-live-readout ${active ? 'is-live' : ''} ${crashed ? 'is-red' : ''}`} aria-live="polite">
          <strong>{currentMultiplier.toFixed(2)}<i>x</i></strong>
          <span>{active ? 'ТЕКУЩИЙ КОЭФФИЦИЕНТ' : crashed ? 'ФИНАЛЬНЫЙ КОЭФФИЦИЕНТ' : cashedOut ? 'ПОДТВЕРЖДЕНО СЕРВЕРОМ' : 'СТАРТ РАУНДА'}</span>
        </div>

        <div className="crash-ball-position" style={{ left: `${plot.x / 600 * 100}%`, top: `${plot.y / 320 * 100}%` }}>
          {active && <span className="crash-ball-speed-ring" />}
          <img className="crash-ball" src={ballSymbol} alt="" />
          {active && <span className="crash-speed-particles" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <i key={index} />)}</span>}
          {crashed && <span className="crash-explosion-particles" aria-hidden="true">{Array.from({ length: 8 }, (_, index) => <i key={index} />)}</span>}
        </div>

        {cashedOut && <div className="crash-coin-burst" aria-hidden="true">
          {Array.from({ length: 7 }, (_, index) => <span key={index}><Coins size={20} /></span>)}
        </div>}
      </div>

      {active && <div className="crash-potential-win">
        <span><small>ВОЗМОЖНЫЙ ВЫИГРЫШ</small><strong>+{Math.floor(bet * currentMultiplier).toLocaleString('ru-RU')} <i>FC</i></strong></span>
        <span className="crash-live-tag"><i /> РАУНД В ИГРЕ</span>
      </div>}
      {active && <button className="crash-reference-cashout" type="button" disabled={cashoutPending} onClick={onCashout}>{cashoutPending ? 'ПОДТВЕРЖДАЕМ…' : <>ЗАБРАТЬ {Math.floor(bet * currentMultiplier).toLocaleString('ru-RU')} FC</>}</button>}
      {cashedOut && <div className="crash-result-banner is-win">
        <span className="crash-result-icon"><Coins size={21} /></span>
        <span><small>ВЫИГРЫШ ЗАБРАН · СЕРВЕР ПОДТВЕРДИЛ</small><strong>+{session?.payout.toLocaleString('ru-RU') ?? '0'} FC</strong></span>
      </div>}
      {crashed && <div className="crash-result-banner is-loss">
        <span className="crash-result-icon">!</span>
        <span><small>РАУНД ЗАВЕРШЁН</small><strong>КРАШ НА {currentMultiplier.toFixed(2)}x</strong></span>
      </div>}

      <div className="crash-history" aria-label="Последние коэффициенты Crash">
        <span className="crash-history-title">ПОСЛЕДНИЕ РАУНДЫ</span>
        {history.length > 0
          ? history.slice(-5).map((value, index) => <span className={value >= 2 ? 'is-hot' : ''} key={`${value}-${index}`}>{value.toFixed(2)}x</span>)
          : <span className="crash-history-empty">ИСТОРИЯ ПОЯВИТСЯ ПОСЛЕ РАУНДА</span>}
      </div>
    </div>
  </section>
}
