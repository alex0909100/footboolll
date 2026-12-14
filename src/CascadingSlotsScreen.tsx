import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Coins, Minus, Plus, RotateCw, ShieldCheck, Sparkles, Trophy, Zap } from 'lucide-react'
import { api } from './api'
import type { CascadingSlotsConfig, Game, JsonValue, PlaySession } from './types'
import ballSymbol from './assets/luxe-slots/ball.png'
import cupSymbol from './assets/luxe-slots/cup.png'
import bootSymbol from './assets/luxe-slots/boot.png'
import jerseySymbol from './assets/luxe-slots/jersey.png'
import medalSymbol from './assets/luxe-slots/medal.png'
import gloveSymbol from './assets/luxe-slots/glove.png'
import fcCrestSymbol from './assets/luxe-slots/fc-crest.png'
import stadiumSymbol from './assets/luxe-slots/stadium.png'
import crownSymbol from './assets/luxe-slots/crown.png'
import whistleSymbol from './assets/luxe-slots/whistle.png'

const SYMBOL_ASSETS: Record<string, string> = {
  ball: ballSymbol,
  cup: cupSymbol,
  boot: bootSymbol,
  jersey: jerseySymbol,
  medal: medalSymbol,
  glove: gloveSymbol,
  'fc-crest': fcCrestSymbol,
  stadium: stadiumSymbol,
  crown: crownSymbol,
  whistle: whistleSymbol,
}

const SYMBOL_IDS = Object.keys(SYMBOL_ASSETS)
const PREVIEW_GRID = Array.from({ length: 5 }, (_, row) =>
  Array.from({ length: 5 }, (_, column) => SYMBOL_IDS[(column + row * 3) % SYMBOL_IDS.length]),
)

type LineWin = {
  line: number
  symbol: string
  count: number
  multiplier: number
  payout: number
  cells: number[]
}

type SymbolMove = { fromCell: number; toCell: number; symbol: string }
type SymbolRefill = { toCell: number; symbol: string }
type CascadeStep = {
  number: number
  grid: string[][]
  nextGrid: string[][]
  lineWins: LineWin[]
  winningCells: number[]
  multiplier: number
  payout: number
  cumulativePayout: number
  fallingSymbols: SymbolMove[]
  refillSymbols: SymbolRefill[]
}
type CascadePhase = 'idle' | 'spinning' | 'stopping' | 'winning' | 'clearing' | 'drop-start' | 'dropping' | 'complete' | 'miss'

function objectValue(value: JsonValue | undefined): Record<string, JsonValue> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function numberValue(value: JsonValue | undefined, fallback = 0) {
  return typeof value === 'number' ? value : fallback
}

function stringValue(value: JsonValue | undefined, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function gridValue(value: JsonValue | undefined): string[][] | null {
  if (!Array.isArray(value) || value.length !== 5) return null
  const rows = value.map((row) => Array.isArray(row) ? row.filter((cell): cell is string => typeof cell === 'string') : [])
  return rows.every((row) => row.length === 5) ? rows : null
}

function lineWinsValue(value: JsonValue | undefined): LineWin[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const win = objectValue(item)
    if (!Array.isArray(win.cells)) return []
    const cells = win.cells.filter((cell): cell is number => typeof cell === 'number' && Number.isInteger(cell) && cell >= 0 && cell < 25)
    const line = numberValue(win.line)
    const symbol = stringValue(win.symbol)
    const count = numberValue(win.count)
    if (!line || !symbol || count < 3 || !cells.length) return []
    return [{
      line,
      symbol,
      count,
      multiplier: numberValue(win.multiplier),
      payout: numberValue(win.payout),
      cells,
    }]
  })
}

function movementValues(value: JsonValue | undefined): SymbolMove[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const move = objectValue(item)
    const fromCell = numberValue(move.fromCell, -1)
    const toCell = numberValue(move.toCell, -1)
    const symbol = stringValue(move.symbol)
    return Number.isInteger(fromCell) && fromCell >= 0 && fromCell < 25
      && Number.isInteger(toCell) && toCell >= 0 && toCell < 25 && symbol
      ? [{ fromCell, toCell, symbol }]
      : []
  })
}

function refillValues(value: JsonValue | undefined): SymbolRefill[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const refill = objectValue(item)
    const toCell = numberValue(refill.toCell, -1)
    const symbol = stringValue(refill.symbol)
    return Number.isInteger(toCell) && toCell >= 0 && toCell < 25 && symbol
      ? [{ toCell, symbol }]
      : []
  })
}

function cascadesValue(value: JsonValue | undefined): CascadeStep[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const cascade = objectValue(item)
    const grid = gridValue(cascade.grid)
    const nextGrid = gridValue(cascade.nextGrid)
    const lineWins = lineWinsValue(cascade.lineWins)
    if (!grid || !nextGrid || !lineWins.length) return []
    const winningCells = Array.isArray(cascade.winningCells)
      ? cascade.winningCells.filter((cell): cell is number => typeof cell === 'number' && Number.isInteger(cell) && cell >= 0 && cell < 25)
      : lineWins.flatMap((win) => win.cells)
    return [{
      number: numberValue(cascade.number),
      grid,
      nextGrid,
      lineWins,
      winningCells,
      multiplier: numberValue(cascade.multiplier),
      payout: numberValue(cascade.payout),
      cumulativePayout: numberValue(cascade.cumulativePayout),
      fallingSymbols: movementValues(cascade.fallingSymbols),
      refillSymbols: refillValues(cascade.refillSymbols),
    }]
  })
}

function coins(value: number) {
  return new Intl.NumberFormat('ru-RU').format(value)
}

function sleep(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds))
}

export function CascadingSlotsScreen({ game, balance, busy, latestResult, history, onPlay, onBack }: {
  game: Game
  balance: number
  busy: boolean
  latestResult: PlaySession | null
  history: { game: string; bet: number; payout: number; result: Record<string, unknown>; createdAt: string }[]
  onPlay: (bet: number, choice?: unknown) => Promise<PlaySession | null>
  onBack: () => void
}) {
  const [config, setConfig] = useState<CascadingSlotsConfig | null>(null)
  const [configError, setConfigError] = useState('')
  const [playbackError, setPlaybackError] = useState('')
  const [bet, setBet] = useState(Math.max(game.minBet, Math.min(50, game.maxBet)))
  const [round, setRound] = useState<PlaySession | null>(() => latestResult?.game === game.slug ? latestResult : null)
  const [displayGrid, setDisplayGrid] = useState(() =>
    gridValue(latestResult?.result.finalGrid) ?? PREVIEW_GRID,
  )
  const [phase, setPhase] = useState<CascadePhase>('idle')
  const [stoppedReels, setStoppedReels] = useState<number[]>([])
  const [activeCascadeIndex, setActiveCascadeIndex] = useState(-1)
  const [autoRunning, setAutoRunning] = useState(false)
  const [fallingSymbols, setFallingSymbols] = useState<SymbolMove[]>([])
  const [refillSymbols, setRefillSymbols] = useState<SymbolRefill[]>([])
  const requestLock = useRef(false)
  const animationToken = useRef(0)
  const autoRunToken = useRef(0)
  const autoRunLock = useRef(false)

  useEffect(() => { window.scrollTo(0, 0) }, [])

  useEffect(() => {
    let cancelled = false
    api.cascadingSlotsConfig()
      .then((result) => {
        if (!cancelled) setConfig(result)
      })
      .catch((error: Error) => {
        if (!cancelled) setConfigError(error.message)
      })
    return () => { cancelled = true }
  }, [])

  useEffect(() => () => {
    animationToken.current += 1
    autoRunToken.current += 1
  }, [])

  const cascades = useMemo(() => cascadesValue(round?.result.cascades), [round])
  const activeCascade = cascades[activeCascadeIndex] ?? null
  const winningCells = useMemo(
    () => new Set(activeCascade?.winningCells ?? []),
    [activeCascade],
  )
  const moveFromByTarget = useMemo(
    () => new Map(fallingSymbols.map((move) => [move.toCell, move.fromCell])),
    [fallingSymbols],
  )
  const refillTargets = useMemo(
    () => new Set(refillSymbols.map((refill) => refill.toCell)),
    [refillSymbols],
  )
  const recentRounds = history.filter((entry) => entry.game === game.title).slice(0, 4)
  const isAnimating = phase === 'spinning' || phase === 'stopping' || phase === 'winning'
    || phase === 'clearing' || phase === 'drop-start' || phase === 'dropping'
  const roundPayout = phase === 'complete' || phase === 'miss'
    ? round?.payout ?? 0
    : activeCascade?.cumulativePayout ?? 0
  const cascadeCountLabel = cascades.length === 1 ? 'КАСКАД' : cascades.length < 5 ? 'КАСКАДА' : 'КАСКАДОВ'
  const completionLabel = round?.result.limitReached === true
    ? `ДОСТИГНУТ ЛИМИТ · ${cascades.length} ${cascadeCountLabel}`
    : `РАУНД ЗАВЕРШЁН · ${cascades.length} ${cascadeCountLabel}`
  const multiplierSteps = config
    ? [
      ...Array.from({ length: Math.min(4, config.maxMultiplier) }, (_, index) => index + 1),
      ...(config.maxMultiplier > 4 ? [config.maxMultiplier] : []),
    ]
    : [1, 2, 3, 4, 5]

  const adjustBet = (amount: number) => setBet((current) => Math.min(game.maxBet, Math.max(game.minBet, current + amount)))

  const spin = async (): Promise<PlaySession | null> => {
    if (requestLock.current || busy || isAnimating || balance < bet || !config) return null
    requestLock.current = true
    const token = ++animationToken.current
    const isCurrent = () => animationToken.current === token
    setPlaybackError('')
    setRound(null)
    setPhase('spinning')
    setStoppedReels([])
    setActiveCascadeIndex(-1)
    setFallingSymbols([])
    setRefillSymbols([])
    try {
      const session = await onPlay(bet)
      if (!isCurrent()) return null
      if (!session) {
        setPhase('idle')
        return null
      }

      const initialGrid = gridValue(session.result.initialGrid)
      const finalGrid = gridValue(session.result.finalGrid)
      const serverCascades = cascadesValue(session.result.cascades)
      if (!initialGrid || !finalGrid) {
        setPlaybackError('Сервер вернул неполное поле раунда. Повторите попытку.')
        setPhase('idle')
        return null
      }
      setRound(session)
      setDisplayGrid(initialGrid)
      await sleep(420)
      if (!isCurrent()) return null

      setPhase('stopping')
      for (let reel = 0; reel < 5; reel += 1) {
        if (reel > 0) {
          await sleep(135)
          if (!isCurrent()) return null
        }
        setStoppedReels((current) => [...current, reel])
      }
      await sleep(180)
      if (!isCurrent()) return null

      if (!serverCascades.length) {
        setDisplayGrid(finalGrid)
        setPhase('miss')
        return session
      }

      for (let index = 0; index < serverCascades.length; index += 1) {
        const cascade = serverCascades[index]
        setDisplayGrid(cascade.grid)
        setActiveCascadeIndex(index)
        setPhase('winning')
        await sleep(680)
        if (!isCurrent()) return null

        setPhase('clearing')
        await sleep(320)
        if (!isCurrent()) return null

        setDisplayGrid(cascade.nextGrid)
        setFallingSymbols(cascade.fallingSymbols)
        setRefillSymbols(cascade.refillSymbols)
        setPhase('drop-start')
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
        if (!isCurrent()) return null
        setPhase('dropping')
        await sleep(520)
        if (!isCurrent()) return null
        setFallingSymbols([])
        setRefillSymbols([])
      }
      setDisplayGrid(finalGrid)
      setPhase('complete')
      return session
    } finally {
      requestLock.current = false
    }
  }

  const startAuto = async () => {
    if (autoRunLock.current || busy || isAnimating || balance < bet || !config) return
    autoRunLock.current = true
    const token = ++autoRunToken.current
    let availableBalance = balance
    setAutoRunning(true)
    try {
      while (autoRunToken.current === token && availableBalance >= bet) {
        const session = await spin()
        if (!session || autoRunToken.current !== token) break
        availableBalance = session.balance
        await sleep(250)
      }
    } finally {
      autoRunLock.current = false
      if (autoRunToken.current === token) {
        setAutoRunning(false)
      }
    }
  }

  const stopAuto = () => {
    autoRunToken.current += 1
    setAutoRunning(false)
  }

  const reelRolling = (column: number) =>
    (phase === 'spinning' || phase === 'stopping') && !stoppedReels.includes(column)
  const winLines = activeCascade?.lineWins ?? []

  return <div className="screen cascading-slots-screen">
    <div className="cascading-slots-layout">
      <section className="cascading-cabinet" aria-label="Cascading Slots 5 на 5">
        <div className="cascading-heading">
          <button className="cascading-back-button" onClick={onBack} aria-label="Назад ко всем играм"><ArrowLeft size={18} /></button>
          <div className="cascading-title">
            <p>FOOTBALL CHAMPIONS · CASCADE SERIES</p>
            <h1>CASCADING <span>SLOTS</span></h1>
          </div>
          <div className="cascading-balance" aria-label={`Баланс ${coins(balance)} виртуальных FC`}>
            <Coins size={14} /><strong>{coins(balance)}</strong><small>FC</small>
          </div>
        </div>

        <div className="cascading-jackpot" aria-label="Виртуальный демонстрационный джекпот">
          <Trophy size={24} aria-hidden="true" />
          <div><span>ВИРТУАЛЬНЫЙ JACKPOT</span><strong>{config ? coins(config.jackpotDisplay) : '—'} <small>FC</small></strong></div>
          <Sparkles size={18} aria-hidden="true" />
        </div>

        <div className="cascading-status" aria-live="polite">
          <div className={isAnimating ? 'is-active' : ''}>
            <span>{activeCascade ? `КАСКАД ${activeCascade.number} / ${config?.maxCascades ?? '—'}` : 'СЕРИЯ КАСКАДОВ'}</span>
            <strong>{activeCascade ? `×${activeCascade.multiplier}` : '×1'}</strong>
          </div>
          <div className={isAnimating && activeCascade ? 'is-active' : ''}>
            <span>ВЫИГРЫШ РАУНДА</span>
            <strong>{coins(roundPayout)} <small>FC</small></strong>
          </div>
        </div>

        <div className={`cascading-board-wrap ${isAnimating ? 'is-animating' : ''}`}>
          <div className="cascading-board" role="img" aria-label="Пять футбольных барабанов по пять символов">
            {Array.from({ length: 5 }, (_, column) => {
              const finalSymbols = Array.from({ length: 5 }, (_, row) => displayGrid[row]?.[column] ?? 'ball')
              const previewSymbols = PREVIEW_GRID.map((row) => row[column])
              const rolling = reelRolling(column)
              const symbols = rolling ? [...previewSymbols, ...previewSymbols, ...finalSymbols] : finalSymbols
              return <div className="cascading-reel" key={column}>
                <div
                  className={`cascading-reel-track${rolling ? ' is-rolling' : ''}`}
                  style={rolling ? { animationDuration: `${0.42 + column * 0.035}s` } : undefined}
                >
                  {symbols.map((symbol, slotIndex) => {
                    const row = rolling ? slotIndex % 5 : slotIndex
                    const cell = row * 5 + column
                    const sourceCell = moveFromByTarget.get(cell)
                    const sourceRow = sourceCell === undefined ? null : Math.floor(sourceCell / 5)
                    const isRefill = refillTargets.has(cell)
                    const initialOffset = sourceRow !== null
                      ? `${(sourceRow - row) * 100}%`
                      : isRefill ? '-140%' : undefined
                    const style = phase === 'drop-start' && initialOffset
                      ? { transform: `translateY(${initialOffset})` }
                      : phase === 'dropping' && initialOffset
                        ? { transform: 'translateY(0)' }
                        : undefined
                    const isWinner = !rolling && winningCells.has(cell)
                    const hasFallOffset = sourceRow !== null || isRefill
                    return <div
                      className={[
                        'cascading-cell',
                        isWinner && phase === 'winning' ? 'is-winning' : '',
                        isWinner && phase === 'clearing' ? 'is-clearing' : '',
                        hasFallOffset && phase === 'drop-start' ? 'is-drop-start' : '',
                        hasFallOffset && phase === 'dropping' ? 'is-dropping' : '',
                      ].filter(Boolean).join(' ')}
                      key={`${column}-${slotIndex}`}
                      style={style}
                    >
                      <img src={SYMBOL_ASSETS[symbol] ?? ballSymbol} alt="" draggable={false} />
                    </div>
                  })}
                </div>
              </div>
            })}
            {(phase === 'winning' || phase === 'clearing') && <svg className="cascading-winning-lines" viewBox="0 0 500 500" preserveAspectRatio="none" aria-hidden="true">
              {winLines.map((win) => <polyline
                key={`${activeCascade?.number}-${win.line}`}
                points={win.cells.map((cell) => `${50 + (cell % 5) * 100},${50 + Math.floor(cell / 5) * 100}`).join(' ')}
              />)}
            </svg>}
          </div>
          <div className="cascading-board-caption"><span>5 × 5</span><i /><span>10 ИГРОВЫХ ЛИНИЙ</span><i /><span>3+ СЛЕВА НАПРАВО</span></div>
        </div>

        {(configError || playbackError) && <p className="cascading-error" role="alert">{configError ? `Не удалось загрузить параметры игры: ${configError}` : playbackError}</p>}

        <div className={`cascading-round-result ${phase === 'complete' ? 'is-win' : phase === 'miss' ? 'is-miss' : ''}`} aria-live="polite">
          {isAnimating
            ? <><span>{phase === 'winning' || phase === 'clearing' ? `КАСКАД ${activeCascade?.number ?? 0} · ×${activeCascade?.multiplier ?? 1}` : phase === 'dropping' || phase === 'drop-start' ? 'СИМВОЛЫ ПАДАЮТ · СЛЕДУЮЩИЙ КАСКАД' : 'БАРАБАНЫ ВРАЩАЮТСЯ'}</span><strong>{coins(roundPayout)} FC</strong></>
            : phase === 'complete'
              ? <><span>{completionLabel}</span><strong>+{coins(round?.payout ?? 0)} FC</strong></>
              : phase === 'miss'
                ? <><span>В ЭТОМ РАУНДЕ НЕТ ВЫИГРЫШНЫХ ЛИНИЙ</span><strong>0 FC</strong></>
                : <><span>ВЫИГРЫШНЫЕ ЛИНИИ ЗАПУСКАЮТ КАСКАДЫ</span><strong>ПОЙМАЙ СЕРИЮ</strong></>}
        </div>

        <div className="cascading-controls">
          <div className="cascading-bet-stepper">
            <button type="button" aria-label="Уменьшить ставку" disabled={busy || isAnimating || autoRunning || bet <= game.minBet} onClick={() => adjustBet(-10)}><Minus size={17} /></button>
            <div><span>СТАВКА</span><strong><Coins size={16} /> {coins(bet)} <small>FC</small></strong></div>
            <button type="button" aria-label="Увеличить ставку" disabled={busy || isAnimating || autoRunning || bet >= game.maxBet} onClick={() => adjustBet(10)}><Plus size={17} /></button>
          </div>
          <button className="cascading-spin-button" type="button" onClick={() => { void spin() }} disabled={busy || isAnimating || autoRunning || balance < bet || !config}>
            <span>{isAnimating || busy ? 'КАСКАДИРУЕТСЯ...' : 'КРУТИТЬ'}</span>
            <RotateCw size={17} className={isAnimating || busy ? 'is-rotating' : ''} />
          </button>
          <button
            className={`cascading-auto-button${autoRunning ? ' is-active' : ''}`}
            type="button"
            onClick={() => { void (autoRunning ? stopAuto() : startAuto()) }}
            disabled={!autoRunning && (busy || isAnimating || balance < bet || !config)}
          >
            <span>{autoRunning ? 'СТОП АВТО' : 'АВТО'}</span>
            {autoRunning ? <span className="cascading-auto-stop" aria-hidden="true" /> : <RotateCw size={14} />}
          </button>
          <p className="cascading-disclaimer"><ShieldCheck size={13} /> Результат и выплаты рассчитываются сервером · Только виртуальные FC</p>
        </div>
      </section>

      <aside className="cascading-info">
        <section className="cascading-info-panel">
          <p className="cascading-panel-kicker">КАСКАДНАЯ МЕХАНИКА</p>
          <h2>ПАДАЙ. СОБИРАЙ. ВЫИГРЫВАЙ.</h2>
          <p className="cascading-panel-copy">После выигрыша совпавшие символы исчезают. Остальные падают вниз, а новые символы появляются сверху. Сервер проверяет поле после каждого каскада.</p>
          <div className="cascading-rule"><Zap size={15} /><span>Все найденные линии оплачиваются отдельно</span></div>
          <div className="cascading-rule"><Zap size={15} /><span>Каскады продолжаются до поля без выигрыша или лимита</span></div>
          <div className="cascading-rule"><Zap size={15} /><span>Максимум {config?.maxCascades ?? '—'} каскадов за раунд</span></div>
        </section>

        <section className="cascading-info-panel">
          <p className="cascading-panel-kicker">МНОЖИТЕЛЬ КАСКАДА</p>
          <h2>КАЖДЫЙ ШАГ УСИЛИВАЕТ ВЫИГРЫШ</h2>
          <div className="cascading-multiplier-ladder">
            {multiplierSteps.map((multiplier) => (
              <span className={activeCascade?.multiplier === multiplier ? 'is-current' : ''} key={multiplier}>
                <small>{config && multiplier === config.maxMultiplier && multiplier > 4 ? 'КАСКАД 5+' : `КАСКАД ${multiplier}`}</small><strong>×{multiplier}</strong>
              </span>
            ))}
          </div>
          <p className="cascading-panel-copy">С пятого и каждого следующего каскада действует максимальный множитель ×{config?.maxMultiplier ?? 5}.</p>
        </section>

        <section className="cascading-info-panel">
          <p className="cascading-panel-kicker">ТАБЛИЦА ВЫПЛАТ</p>
          <h2>КОМБИНАЦИИ СЛЕВА НАПРАВО</h2>
          <p className="cascading-panel-copy">Множитель за линию применяется к ставке и множителю текущего каскада.</p>
          <div className="cascading-paytable">
            <span>СИМВОЛ</span><span>3</span><span>4</span><span>5</span>
            {config?.symbols.map((symbol) => {
              const payout = (count: number) => symbol.payouts.find((entry) => entry.count === count)?.multiplier
              return <Fragment key={symbol.id}>
                <span className="cascading-pay-symbol"><img src={SYMBOL_ASSETS[symbol.id] ?? ballSymbol} alt="" />{symbol.label}</span>
                {[3, 4, 5].map((count) => <strong key={count}>×{payout(count)?.toFixed(2) ?? '—'}</strong>)}
              </Fragment>
            })}
          </div>
        </section>

        <section className="cascading-info-panel cascading-history-panel">
          <p className="cascading-panel-kicker">ИСТОРИЯ РАУНДОВ</p>
          <h2>ПОСЛЕДНИЕ ИГРЫ</h2>
          {recentRounds.length
            ? recentRounds.map((entry, index) => {
              const count = typeof entry.result.cascadeCount === 'number' ? entry.result.cascadeCount : 0
              return <div className="cascading-history-row" key={`${entry.createdAt}-${index}`}>
                <span>{new Date(entry.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
                <span>{count} {count === 1 ? 'каскад' : 'каскадов'}</span>
                <strong className={entry.payout >= entry.bet ? 'is-profit' : ''}>{entry.payout > 0 ? `+${coins(entry.payout)}` : '0'} FC</strong>
              </div>
            })
            : <p className="cascading-panel-copy">История появится после первого раунда.</p>}
        </section>
        <p className="cascading-demo-note"><ShieldCheck size={14} /> Только бесплатные виртуальные FC. Денежных ставок и выплат нет.</p>
      </aside>
    </div>
  </div>
}
