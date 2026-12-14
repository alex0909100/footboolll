import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, Coins, Minus, Plus, RotateCw, ShieldCheck, Trophy } from 'lucide-react'
import type { Game, JsonValue, PlaySession } from './types'
import { CrashGameVisual } from './CrashGameVisual'
import ballSymbol from './assets/luxe-slots/ball.png'
import cupSymbol from './assets/luxe-slots/cup.png'
import bootSymbol from './assets/luxe-slots/boot.png'
import jerseySymbol from './assets/luxe-slots/jersey.png'
import medalSymbol from './assets/luxe-slots/medal.png'
import gloveSymbol from './assets/luxe-slots/glove.png'
import crownSymbol from './assets/luxe-slots/crown.png'
import stadiumSymbol from './assets/luxe-slots/stadium.png'
import fcCrestSymbol from './assets/luxe-slots/fc-crest.png'
import whistleSymbol from './assets/luxe-slots/whistle.png'
import egyptScarab from './assets/egypt-treasures/scarab.png'
import egyptAnkh from './assets/egypt-treasures/ankh.png'
import egyptPharaoh from './assets/egypt-treasures/pharaoh.png'
import egyptEye from './assets/egypt-treasures/eye.png'
import egyptGem from './assets/egypt-treasures/gem.png'
import egyptPyramid from './assets/egypt-treasures/pyramid.png'
import egyptSunScarab from './assets/egypt-treasures/sun-scarab.png'

function objectValue(value: JsonValue | undefined): Record<string, JsonValue> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function text(value: JsonValue | undefined, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function number(value: JsonValue | undefined, fallback = 0) {
  return typeof value === 'number' ? value : fallback
}

function stringArray(value: JsonValue | undefined) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function gridValue(value: JsonValue | undefined) {
  return Array.isArray(value)
    ? value.map((row) => Array.isArray(row) ? row.map((cell) => typeof cell === 'string' ? cell : '⚽') : [])
    : null
}

function firstMinesMultiplier(mineCount: number) {
  const safeCells = 25 - mineCount
  const numerator = 97 * 25
  const cents = Math.floor(numerator / safeCells)
  const remainder = numerator % safeCells
  const roundUp = remainder * 2 > safeCells || (remainder * 2 === safeCells && cents % 2 === 1)
  return ((cents + Number(roundUp)) / 100).toFixed(2)
}

const LUXE_SYMBOL_ASSETS: Record<string, string> = {
  '⚽': ballSymbol,
  '👟': bootSymbol,
  '🏆': cupSymbol,
  '🧤': gloveSymbol,
  '🥇': medalSymbol,
  '👕': jerseySymbol,
  '⭐': crownSymbol,
  CROWN: crownSymbol,
  FC_CROWN: fcCrestSymbol,
  STADIUM: stadiumSymbol,
  WHISTLE: whistleSymbol,
}

function SlotSymbol({ symbol, size = 34 }: { symbol: string; size?: number }) {
  const asset = LUXE_SYMBOL_ASSETS[symbol] ?? ballSymbol
  return <img
    className={`luxe-symbol luxe-symbol-${symbol === '🏆' ? 'cup' : 'icon'}`}
    src={asset}
    width={size}
    height={size}
    alt=""
    aria-hidden="true"
    draggable={false}
  />
}

const EGYPT_SYMBOL_ASSETS: Record<string, { src: string; label: string }> = {
  '⚽': { src: egyptScarab, label: 'СКАРАБЕЙ' },
  '👟': { src: egyptAnkh, label: 'АНХ' },
  '🏆': { src: egyptPharaoh, label: 'ФАРАОН' },
  '🧤': { src: egyptEye, label: 'ОКО ГОРА' },
  '🥇': { src: egyptGem, label: 'САМОЦВЕТ' },
  '👕': { src: egyptPyramid, label: 'ПИРАМИДА' },
  '⭐': { src: egyptSunScarab, label: 'СКАРАБЕЙ РА · SCATTER' },
}

function EgyptSymbol({ symbol, size = 40 }: { symbol: string; size?: number }) {
  const asset = EGYPT_SYMBOL_ASSETS[symbol] ?? EGYPT_SYMBOL_ASSETS['⚽']
  return <img className={`egypt-symbol egypt-symbol-${symbol === '⭐' ? 'scatter' : 'regular'}`} src={asset.src} width={size} height={size} alt="" aria-hidden="true" draggable={false} />
}

const LUXE_PAYLINES = [
  [0, 0, 0, 0, 0], [1, 1, 1, 1, 1], [2, 2, 2, 2, 2], [3, 3, 3, 3, 3],
  [0, 1, 2, 1, 0], [3, 2, 1, 2, 3], [0, 0, 1, 0, 0], [3, 3, 2, 3, 3],
  [1, 0, 1, 0, 1], [2, 3, 2, 3, 2],
]

const LUXE_PREVIEW_SYMBOLS = ['⚽', '👟', '🏆', '🧤', '🥇', '👕', 'FC_CROWN', 'STADIUM', 'CROWN', 'WHISTLE']

function multiplierText(result: Record<string, JsonValue>) {
  const multiplier = number(result.multiplier)
  return `${multiplier.toFixed(2)}x`
}

function RpsHand({ move }: { move: string }) {
  const shape = move === 'paper'
    ? 'M30 77V43c0-5 8-5 8 0V29c0-6 9-6 9 0v13-18c0-6 9-6 9 0v19-13c0-6 9-6 9 0v20l4-8c3-6 11-2 8 4L65 77c-3 7-8 11-16 11h-5c-8 0-14-4-14-11Z'
    : move === 'scissors'
      ? 'M43 48 30 25c-3-6 5-11 9-5l15 22-8-27c-2-7 7-10 10-3l10 31 6-10c4-6 12-1 8 5L66 75c-3 7-8 11-16 11h-5c-8 0-14-5-14-12 0-6 5-10 12-10h11L43 48Z'
      : 'M30 48c0-7 6-11 13-8l4 2V30c0-7 10-7 10 0v8l4-3c6-4 12 3 8 8l-3 4c8-1 12 7 7 12l-5 6c-1 12-8 20-20 20h-5c-11 0-17-8-17-19V48Z'
  return <svg className={`rps-hand rps-hand-${move}`} viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id={`hand-${move}`} x1="25" y1="15" x2="70" y2="90" gradientUnits="userSpaceOnUse"><stop stopColor="#fff2c4"/><stop offset=".42" stopColor="#d8ac5d"/><stop offset="1" stopColor="#805018"/></linearGradient></defs><path d={shape} fill={`url(#hand-${move})`} stroke="#fff0aa" strokeWidth="3" strokeLinejoin="round"/><path d="M34 68h31" stroke="#fff5d1" strokeOpacity=".55" strokeWidth="3" strokeLinecap="round"/></svg>
}

export function ReferenceGameScreen({ game, balance, busy, latestResult, history, onPlay, onAction, onBack, onOpenTournaments }: {
  game: Game
  balance: number
  busy: boolean
  latestResult: PlaySession | null
  history: { game: string; bet: number; payout: number; result: Record<string, unknown>; createdAt: string }[]
  onPlay: (bet: number, choice?: unknown) => Promise<PlaySession | null>
  onAction: (action: string, choice?: unknown) => Promise<PlaySession | null> | void
  onBack: () => void
  onOpenTournaments: () => void
}) {
  const [bet, setBet] = useState(Math.max(game.minBet, Math.min(50, game.maxBet)))
  const [dicePlayers, setDicePlayers] = useState(2)
  const [move, setMove] = useState('rock')
  const [racer, setRacer] = useState('red')
  const [mines, setMines] = useState(5)
  const [pokerMode, setPokerMode] = useState<'cash-games' | 'tournaments' | 'spin-go' | 'cash-tables'>('cash-games')
  const [clock, setClock] = useState(() => performance.now())
  const [serverCrashSample, setServerCrashSample] = useState({ sessionId: 0, multiplier: 1, receivedAt: performance.now() })
  const [crashCashoutPending, setCrashCashoutPending] = useState(false)
  const [slotSpinning, setSlotSpinning] = useState(false)
  const [stoppedReels, setStoppedReels] = useState<number[]>([])
  const [displaySlotGrid, setDisplaySlotGrid] = useState<string[][] | null>(null)
  const slotSpinLock = useRef(false)
  const crashCashoutLock = useRef(false)
  const result = latestResult?.result ?? {}
  const active = latestResult?.status === 'active'
  const serverCrashMultiplier = number(result.multiplier, 1)
  const gameHistory = useMemo(() => history.filter((round) => round.game === game.title).slice(0, 4), [history, game.title])
  const adjustBet = (amount: number) => setBet((current) => Math.min(game.maxBet, Math.max(game.minBet, current + amount)))

  useEffect(() => {
    if (!active || game.slug !== 'crash') return
    const timer = window.setInterval(() => setClock(performance.now()), 50)
    return () => window.clearInterval(timer)
  }, [active, game.slug])

  useEffect(() => {
    if (!active || game.slug !== 'crash' || !latestResult) return
    setServerCrashSample({
      sessionId: latestResult.id,
      multiplier: serverCrashMultiplier,
      receivedAt: performance.now(),
    })
  }, [active, game.slug, latestResult?.id, serverCrashMultiplier])

  useEffect(() => {
    if (game.slug !== 'luxe-slots' || slotSpinning) return
    setDisplaySlotGrid(gridValue(result.grid))
  }, [game.slug, latestResult, slotSpinning])

  const playSlotSpin = async () => {
    if (slotSpinLock.current || busy || balance < bet) return
    slotSpinLock.current = true
    const startedAt = performance.now()
    setSlotSpinning(true)
    setStoppedReels([])
    try {
      const session = await onPlay(bet, currentChoice)
      const resultGrid = session ? gridValue(session.result.grid) : null
      if (resultGrid) setDisplaySlotGrid(resultGrid)
      await new Promise((resolve) => window.setTimeout(resolve, Math.max(0, 900 - (performance.now() - startedAt))))
      for (let reel = 0; reel < 5; reel += 1) {
        if (reel > 0) await new Promise((resolve) => window.setTimeout(resolve, 170))
        setStoppedReels((current) => [...current, reel])
      }
      await new Promise((resolve) => window.setTimeout(resolve, 850))
      setSlotSpinning(false)
    } finally {
      setSlotSpinning(false)
      slotSpinLock.current = false
    }
  }

  const crashMultiplier = active
    ? Math.max(
      serverCrashMultiplier,
      serverCrashSample.sessionId === latestResult?.id
        ? serverCrashSample.multiplier + Math.min(1000, Math.max(0, clock - serverCrashSample.receivedAt)) * 0.00035
        : serverCrashMultiplier,
    )
    : serverCrashMultiplier
  const resolvedSlotGrid = gridValue(result.grid) ?? (game.slug === 'luxe-slots'
    ? Array.from({ length: 5 }, (_, row) => ['⚽', '👟', row === 2 ? '🏆' : '🧤', '🥇', '👕'])
    : Array.from({ length: 3 }, () => ['👕', '⚽', '⭐', '🏆', '🧤']))
  const slotGrid = game.slug === 'luxe-slots' ? displaySlotGrid ?? resolvedSlotGrid : resolvedSlotGrid
  const slotLineWins = Array.isArray(result.lineWins)
    ? result.lineWins.map(objectValue).map((win) => ({
      line: number(win.line),
      count: number(win.count),
      symbol: text(win.symbol),
    })).filter((win) => win.line >= 1 && win.line <= LUXE_PAYLINES.length && win.count >= 3)
    : []
  const slotWinningCells = new Set(slotLineWins.flatMap((win) => LUXE_PAYLINES[win.line - 1]
    .slice(0, win.count)
    .map((row, column) => row * 5 + column)))
  const cashOutCrash = async () => {
    if (crashCashoutLock.current || busy || !active) return
    crashCashoutLock.current = true
    setCrashCashoutPending(true)
    try {
      await onAction('cashout')
    } finally {
      crashCashoutLock.current = false
      setCrashCashoutPending(false)
    }
  }
  const showSlotWin = game.slug === 'luxe-slots'
    && latestResult?.status === 'completed'
    && !slotSpinning
    && number(result.multiplier) > 0
  const mineGrid = Array.isArray(result.grid)
    ? result.grid.map((cell) => active && cell === 'mine' ? 'covered' : typeof cell === 'string' ? cell : 'covered')
    : Array.from({ length: 25 }, () => 'covered')
  const diceMatchPlayers = Array.isArray(result.players) ? result.players.map(objectValue) : []
  const dicePrizePool = number(result.prizePool, Math.floor(bet * dicePlayers * 0.97))
  const currentRow = number(result.row)
  const path = result.path
  const currentChoice = game.slug === 'mines' ? { mines } : game.slug === 'dice' ? { players: dicePlayers } : game.slug === 'rock-paper-scissors' ? move : game.slug === 'turtle-race' ? racer : undefined
  const racers = [
    { color: 'red', number: 7, label: 'FC RED' },
    { color: 'blue', number: 10, label: 'FC BLUE' },
    { color: 'yellow', number: 9, label: 'FC GOLD' },
  ]

  return <div className={`screen game-screen reference-game ${game.slug}`}>
    <div className={`game-screen-heading ${game.slug === 'luxe-slots' ? 'luxe-game-heading' : game.slug === 'egypt-treasures' ? 'egypt-game-heading' : ''}`}>
      <button className="game-back-button" onClick={onBack} aria-label="Назад ко всем играм"><ArrowLeft size={19} /></button>
      <div className={`game-screen-title ${game.slug === 'luxe-slots' ? 'luxe-game-title' : game.slug === 'egypt-treasures' ? 'egypt-game-title' : ''}`}>
        <p className="eyebrow">{game.slug === 'luxe-slots' ? 'FOOTBALL CHAMPIONS · ELITE SERIES' : game.slug === 'egypt-treasures' ? 'ANCIENT TEMPLE · BONUS REELS' : 'FOOTBALL CHAMPIONS · ВИРТУАЛЬНАЯ ИГРА'}</p>
        <h1>{game.slug === 'luxe-slots' ? <>THE <em>LUXE</em> SLOTS</> : game.title}</h1>
        <span>{game.slug === 'luxe-slots' ? 'PREMIUM FOOTBALL REELS · 10 PAYLINES' : game.slug === 'egypt-treasures' ? 'TREASURES OF THE PHARAOH · 10 PAYLINES' : game.description}</span>
      </div>
      <div className="game-balance-pill" aria-label={`Баланс ${balance} виртуальных монет`}><Coins size={17} /><strong>{balance.toLocaleString('ru-RU')}</strong><small>FC</small></div>
    </div>

    {game.slug === 'slon-poker' && <nav className="poker-lobby-tabs" aria-label="Poker lobby">
      {([['cash-games', 'Cash Games'], ['tournaments', 'Tournaments'], ['spin-go', 'Spin & Go'], ['cash-tables', 'Cash Tables']] as const).map(([key, label]) => <button key={key} className={pokerMode === key ? 'active' : ''} onClick={() => setPokerMode(key)}>{label}</button>)}
    </nav>}

    {game.slug === 'slon-poker' && pokerMode === 'tournaments' && !active
      ? <div className="poker-tournament-panel"><Trophy size={30} /><strong>Виртуальные турниры Football Champions</strong><span>Только демонстрационные монеты и бесплатное участие.</span><button className="primary-button" onClick={onOpenTournaments}>ОТКРЫТЬ ТУРНИРЫ <ArrowRight size={15} /></button></div>
      : game.slug === 'slon-poker' && !active && <div className="poker-lobby-table-list">
        <p>{pokerMode === 'spin-go' ? 'SPIN & GO · ДЕМО-СТОЛ ПРОТИВ БОТА' : pokerMode === 'cash-tables' ? 'ВЫБЕРИ ВИРТУАЛЬНЫЙ ЛИМИТ' : 'CASH GAMES · ВИРТУАЛЬНЫЕ СТОЛЫ'}</p>
        {[
          { title: 'NL2 · Training Table', stake: 10 },
          { title: 'NL5 · Champions Table', stake: 25 },
          { title: 'NL10 · Final Table', stake: 50 },
        ].map((table) => <button key={table.title} className={bet === table.stake ? 'selected' : ''} onClick={() => setBet(table.stake)}><span><b>{table.title}</b><small>Virtual buy-in · {table.stake} FC</small></span><ChevronRight size={16} /></button>)}
        <small>{pokerMode === 'spin-go' ? 'Одна демо-раздача против серверного бота; без турнирной сетки.' : 'Демо-противник управляется сервером. Реальных денег и денежных столов нет.'}</small>
      </div>}

    {!(game.slug === 'slon-poker' && pokerMode === 'tournaments' && !active) && <div className={`reference-stage ${active ? 'is-active' : ''} ${busy || slotSpinning ? 'is-busy' : ''}`}>
      {game.slug === 'luxe-slots' ? <>
        <div className="luxe-machine-marquee">
          <span className="luxe-machine-crest"><Trophy size={22} /></span>
          <span className="luxe-marquee-copy"><small>КОМБИНАЦИЯ ИЗ 5 КУБКОВ</small><strong>JACKPOT</strong></span>
          <span className="luxe-marquee-lines"><b>5×</b><small>CUP</small></span>
        </div>
        <div className="slot-jackpot-strip">
          {['MINI', 'MAJOR', 'MEGA', 'MAXWIN'].map((tier, index) => <span className={`luxe-tier tier-${tier.toLowerCase()}`} key={tier}>{tier}<b>×{[25, 100, 500, 1000][index]}</b></span>)}
          <span className="luxe-tier tier-jackpot">JACKPOT<b>{text(result.jackpot, '5× CUP')}</b></span>
        </div>
        <div className={`luxe-slot-grid ${slotSpinning ? 'is-spinning' : ''}`} role="img" aria-label="Барабаны The Luxe Slots: пять на пять">
          {Array.from({ length: 5 }, (_, reelIndex) => {
            const finalSymbols = Array.from({ length: 5 }, (_, rowIndex) => slotGrid[rowIndex]?.[reelIndex] ?? '⚽')
            const previewSymbols = Array.from({ length: 5 }, (_, rowIndex) => LUXE_PREVIEW_SYMBOLS[(rowIndex * 2 + reelIndex) % LUXE_PREVIEW_SYMBOLS.length])
            const reelState = slotSpinning
              ? stoppedReels.includes(reelIndex) ? 'is-stopping' : 'is-rolling'
              : 'is-stopped'
            return <div className={`luxe-reel reel-${reelIndex}`} key={reelIndex}>
              <div className={`luxe-reel-track ${reelState}`} style={{ animationDuration: `${0.44 + reelIndex * 0.035}s` }}>
                {[...previewSymbols, ...previewSymbols, ...finalSymbols].map((symbol, cellIndex) => {
                  const group = Math.floor(cellIndex / 5)
                  const rowIndex = cellIndex % 5
                  const isFinalCell = group === 2
                  const isCenter = rowIndex === 2 && reelIndex === 2
                  const isWinningCell = isFinalCell && slotWinningCells.has(rowIndex * 5 + reelIndex)
                  return <div
                    className={`luxe-slot-cell ${isCenter ? 'is-center' : ''} ${isCenter && symbol === '🏆' ? 'center-cup' : ''} ${isWinningCell ? 'is-winning' : ''}`}
                    data-symbol={symbol}
                    key={`${group}-${rowIndex}`}
                  >
                    {isCenter && <span className="slot-center-watermark"><SlotSymbol symbol="🏆" size={54} /></span>}
                    <span className={`slot-symbol-wrap ${isCenter && symbol !== '🏆' ? 'center-result-symbol' : ''}`}>
                      <SlotSymbol symbol={symbol} size={isCenter ? symbol === '🏆' ? 44 : 15 : 31} />
                    </span>
                  </div>
                })}
              </div>
            </div>
          })}
          {showSlotWin && <svg className="luxe-winning-lines" viewBox="0 0 500 500" preserveAspectRatio="none" aria-hidden="true">
            {slotLineWins.map((win) => <polyline
              key={win.line}
              points={LUXE_PAYLINES[win.line - 1].slice(0, win.count).map((row, column) => `${50 + column * 100},${50 + row * 100}`).join(' ')}
            />)}
          </svg>}
        </div>
        {latestResult?.status === 'completed' && !slotSpinning && number(result.multiplier) > 0 && <div className="luxe-slot-result is-win">
          <div className="slot-coin-burst" aria-hidden="true">{Array.from({ length: 7 }, (_, index) => <span key={index}>FC</span>)}</div>
          <strong>{text(result.jackpot).length > 0 ? 'JACKPOT!' : number(result.multiplier) >= 10 ? 'КРУПНЫЙ ВЫИГРЫШ!' : 'ВЫИГРЫШ!'}</strong>
          <b>+{latestResult.payout.toLocaleString('ru-RU')} FC</b>
          <small>{multiplierText(result)} · {slotLineWins.length} {slotLineWins.length === 1 ? 'ЛИНИЯ' : 'ЛИНИЙ'}</small>
        </div>}
        <div className={`luxe-machine-footnote ${latestResult?.status === 'completed' && number(result.multiplier) === 0 ? 'round-lost' : ''}`}>
          <span><i /> 10 ЛИНИЙ</span>
          <span>{latestResult?.status === 'completed' && number(result.multiplier) === 0 ? 'РАУНД · БЕЗ ВЫИГРЫША' : '3+ СЛЕВА НАПРАВО'}</span>
          <span>{latestResult?.status === 'completed' && number(result.multiplier) === 0 ? 'СЕРВЕР' : 'СЕРВЕРНЫЙ РЕЗУЛЬТАТ'}</span>
        </div>
        {Array.isArray(result.lineWins) && result.lineWins.length > 0 && <div className="result-badges">{result.lineWins.map((raw, index) => { const line = objectValue(raw); return <span key={index}>ЛИНИЯ {number(line.line)} · {text(line.symbol)} ×{number(line.multiplier)}</span> })}</div>}
      </> : game.slug === 'egypt-treasures' ? <>
        <div className="egypt-machine-marquee">
          <span className="egypt-machine-crest"><EgyptSymbol symbol="⭐" size={38} /></span>
          <span className="egypt-marquee-copy"><small>THE VALLEY OF THE KINGS</small><strong>EGYPT <em>TREASURES</em></strong></span>
          <span className="egypt-reel-count"><b>3×5</b><small>REELS</small></span>
        </div>
        <div className="egypt-feature-strip">
          <div className="egypt-feature-card"><small>ACTIVE PAYLINES</small><strong>10 LINES</strong></div>
          <div className="egypt-feature-card egypt-scatter-card">
            <EgyptSymbol symbol="⭐" size={32} />
            <span><small>SCATTER BONUS</small><strong>{number(result.freeSpinsAwarded) ? '5 FREE SPINS AWARDED' : '3+ = 5 FREE SPINS'}</strong></span>
          </div>
        </div>
        <div className={`reference-reel-grid rows-${slotGrid.length} egypt-reel-grid`} role="img" aria-label="Egypt Treasures: три барабана по пять символов">
          {slotGrid.flatMap((row, rowIndex) => row.map((symbol, columnIndex) => <div
            key={`${rowIndex}-${columnIndex}`}
            className={`reference-reel-cell egypt-reel-cell ${symbol === '⭐' ? 'scatter' : ''}`}
            data-symbol={symbol}
          >
            <EgyptSymbol symbol={symbol} size={43} />
            {symbol === '⭐' && <span className="egypt-scatter-tag">SCATTER</span>}
          </div>))}
        </div>
        <div className="egypt-stage-footnote"><span><i /> 10 ACTIVE LINES</span><span>3 SCATTERS UNLOCK 5 BONUS SPINS</span></div>
        {latestResult?.status === 'completed' && <div className={`egypt-round-result ${number(result.multiplier) > 0 ? 'is-win' : 'is-miss'}`}>
          <span className="egypt-result-crest"><EgyptSymbol symbol={number(result.multiplier) > 0 ? '🥇' : '🧤'} size={25} /></span>
          <span className="egypt-result-copy"><small>{number(result.multiplier) > 0 ? 'TREASURE DISCOVERED' : 'THE TOMB REMAINS SEALED'}</small><strong>{number(result.multiplier) > 0 ? `+${latestResult.payout.toLocaleString('ru-RU')} FC` : 'NO WIN THIS SPIN'}</strong></span>
          {number(result.multiplier) > 0 && <b className="egypt-result-multiplier">×{number(result.multiplier)}</b>}
        </div>}
        {Array.isArray(result.lineWins) && result.lineWins.length > 0 && <div className="result-badges">{result.lineWins.map((raw, index) => {
          const line = objectValue(raw)
          const symbol = text(line.symbol)
          return <span key={index}>LINE {number(line.line)} · {EGYPT_SYMBOL_ASSETS[symbol]?.label ?? 'TREASURE'} ×{number(line.multiplier)}</span>
        })}</div>}
        {Array.isArray(result.bonusRounds) && result.bonusRounds.length > 0 && <div className="bonus-spin-results">{result.bonusRounds.map((round, index) => <span key={index}>FS {index + 1} · ×{number(objectValue(round).multiplier)}</span>)}</div>}
      </> : null}

      {game.slug === 'crash' && <CrashGameVisual session={latestResult} active={active} multiplier={crashMultiplier} bet={bet} cashoutPending={crashCashoutPending} onCashout={() => void cashOutCrash()} />}

      {game.slug === 'blackjack' && <div className="blackjack-table">
        <div className="blackjack-hand"><span>ДИЛЕР · {number(result.dealerValue) || '—'}</span><div>{stringArray(result.dealerCards).map((card, index) => <i key={index} className={card === '🂠' ? 'hidden-card' : ''}>{card}</i>)}</div></div>
        <div className="blackjack-pot"><span>VIRTUAL TABLE</span><b>BLACKJACK</b></div>
        <div className="blackjack-hand player"><span>ТЫ · {number(result.playerValue) || '—'}</span><div>{stringArray(result.playerCards).map((card, index) => <i key={index}>{card}</i>)}</div></div>
        {!active && latestResult && <strong className="stage-caption">{text(result.outcome).toUpperCase()} {number(result.multiplier) ? `· ×${number(result.multiplier)}` : ''}</strong>}
      </div>}

      {game.slug === 'mines' && <div className="mines-field">
        <div className="mines-status"><span>ОТКРЫТО <b>{Array.isArray(result.revealed) ? result.revealed.length : 0}</b></span><span>МНОЖИТЕЛЬ <b>{multiplierText(result)}</b></span></div>
        <div className="mines-grid">{mineGrid.map((cell, index) => <button key={index} className={`mine-cell ${cell}`} disabled={!active || busy || cell !== 'covered'} onClick={() => onAction('reveal', index)} aria-label={`Ячейка ${index + 1}`}>{cell === 'covered' ? '⚽' : cell === 'mine' ? '💣' : '✦'}</button>)}</div>
      </div>}

      {game.slug === 'dice' && <div className="dice-arena">
        <div className="dice-arena-heading">
          <span>{diceMatchPlayers.length ? `${number(result.playerCount, diceMatchPlayers.length)} УЧАСТНИКА` : '5 КОСТЕЙ КАЖДОМУ'}</span>
          <strong>ПРИЗ · {dicePrizePool.toLocaleString('ru-RU')} FC</strong>
        </div>
        <div className="dice-contestants">
          {Array.from({ length: diceMatchPlayers.length || dicePlayers }, (_, index) => {
            const player = diceMatchPlayers[index]
            const dice = Array.isArray(player?.dice)
              ? player.dice.filter((value): value is number => typeof value === 'number')
              : []
            return <div
              key={index}
              className={`dice-contestant ${index === 0 ? 'is-player' : ''} ${player?.winner === true ? 'is-winner' : ''}`}
            >
              <div className="dice-contestant-heading">
                <strong>{index === 0 ? 'ТЫ' : `БОТ ${index}`}</strong>
                <b>{player ? `Σ ${number(player.score)}` : 'Σ —'}</b>
              </div>
              <div className="dice-cube-row">
                {Array.from({ length: 5 }, (_, dieIndex) => <span className={`dice-cube ${player ? '' : 'pending'}`} key={dieIndex}>{dice[dieIndex] ?? '·'}</span>)}
              </div>
            </div>
          })}
        </div>
        {diceMatchPlayers.length > 0 && <div className={`dice-match-result ${result.playerWon === true ? 'is-win' : 'is-loss'}`}>
          <strong>{text(result.outcome) === 'draw' ? 'НИЧЬЯ · ПРИЗ РАЗДЕЛЁН' : result.playerWon === true ? 'ТЫ ПОБЕДИЛ' : 'ПОБЕДИЛ БОТ'}</strong>
          <span>ВЫПЛАТА · {number(result.payout).toLocaleString('ru-RU')} FC</span>
        </div>}
      </div>}

      {game.slug === 'rock-paper-scissors' && <div className="rps-board"><span className="stage-caption">ТЫ <b>VS</b> ВРАТАРЬ</span><div className="rps-duel"><strong><RpsHand move={text(result.choice, move)} /></strong><span>VS</span><strong><RpsHand move={text(result.opponent, 'rock')} /></strong></div><b>{text(result.outcome, 'CHOOSE A MOVE').toUpperCase()}</b></div>}

      {game.slug === 'turtle-race' && <div className="race-board">{racers.map(({ color, number: shirtNumber, label }, index) => {
        const order = Array.isArray(result.raceOrder) ? result.raceOrder.filter((item): item is string => typeof item === 'string') : []
        const position = order.indexOf(color)
        const progress = position < 0 ? 8 + index * 6 : [78, 56, 32][position]
        return <div className={`race-lane ${color}`} key={color}><span>{label}</span><i style={{ left: `${progress}%` }}><b>{shirtNumber}</b></i><b>{color === text(result.winner) ? '🏁' : ''}</b></div>
      })}<strong className="stage-caption">{result.winner ? `${text(result.winner).toUpperCase()} WINS · ×3` : '3 RACERS · 3x'}</strong></div>}

      {game.slug === 'minedrop' && <div className="drop-board"><div className="drop-score">ROW {currentRow}/5 <b>{multiplierText(result)}</b></div><div className="drop-field">{Array.from({ length: 5 }, (_, row) => <div className="drop-row" key={row}>{Array.from({ length: 3 }, (_, lane) => <span key={lane} className={Array.isArray(path) && path[row] === lane ? 'path-hit' : ''}>{Array.isArray(path) && path[row] === lane ? '⚽' : '◆'}</span>)}</div>)}</div></div>}

      {game.slug === 'slon-poker' && <div className="poker-table"><div className="poker-opponent"><span>СОПЕРНИК · BOT</span><div>{stringArray(result.opponentCards).map((card, index) => <i key={index}>{card}</i>)}</div></div><div className="poker-pot"><span>БАНК</span><b>{number(result.pot, bet * 2)} FC</b><div>{stringArray(result.communityCards).map((card, index) => <i key={index}>{card}</i>)}</div></div><div className="poker-player"><span>ТЫ · {text(result.stage, 'PREFLOP').toUpperCase()}</span><div>{stringArray(result.playerCards).map((card, index) => <i key={index}>{card}</i>)}</div></div>{result.playerHand && <strong className="stage-caption">{text(result.outcome).toUpperCase()} · {text(result.playerHand)}</strong>}</div>}

      {latestResult && latestResult.status === 'completed' && game.slug !== 'blackjack' && game.slug !== 'luxe-slots' && game.slug !== 'egypt-treasures' && game.slug !== 'crash' && <div className={`result-message ${latestResult.net >= 0 ? 'win' : 'loss'}`}>{number(result.multiplier) > 0 ? `РАУНД ЗАВЕРШЁН · ×${number(result.multiplier)}` : text(result.message, 'РАУНД ЗАВЕРШЁН')}</div>}
    </div>}

    {!(game.slug === 'slon-poker' && pokerMode === 'tournaments' && !active) && <div className="play-controls">
      {(!active || game.slug === 'crash') && <>
        <div className="bet-label"><span>ВИРТУАЛЬНАЯ СТАВКА</span><span>МИН. {game.minBet} · МАКС. {game.maxBet}</span></div>
        <div className="bet-stepper"><button type="button" aria-label="Уменьшить ставку" disabled={active || bet <= game.minBet || busy || slotSpinning} onClick={() => adjustBet(-10)}><Minus size={19} /></button><div><span>СТАВКА</span><strong><Coins size={19} /> {bet.toLocaleString('ru-RU')} <small>FC</small></strong></div><button type="button" aria-label="Увеличить ставку" disabled={active || bet >= game.maxBet || busy || slotSpinning} onClick={() => adjustBet(10)}><Plus size={19} /></button></div>
      </>}

      {game.slug === 'dice' && !active && <div className="choice-picker dice-player-picker">
        <span>УЧАСТНИКОВ · ВКЛЮЧАЯ ТЕБЯ</span>
        <div>{[2, 3, 4, 5].map((count) => <button
          type="button"
          key={count}
          className={dicePlayers === count ? 'selected' : ''}
          aria-pressed={dicePlayers === count}
          onClick={() => setDicePlayers(count)}
        >{count}</button>)}</div>
        <small>ВИРТУАЛЬНЫЙ ПРИЗ · {Math.floor(bet * dicePlayers * 0.97).toLocaleString('ru-RU')} FC</small>
      </div>}
      {game.slug === 'rock-paper-scissors' && !active && <div className="choice-picker rps-picker"><span>ТВОЙ ХОД</span><div>{[['rock', 'КАМЕНЬ'], ['paper', 'БУМАГА'], ['scissors', 'НОЖНИЦЫ']].map(([value, label]) => <button key={value} className={move === value ? 'selected' : ''} onClick={() => setMove(value)}><RpsHand move={value}/><small>{label}</small></button>)}</div></div>}
      {game.slug === 'turtle-race' && !active && <div className="choice-picker"><span>ВЫБЕРИ ИГРОКА · 3x</span><div>{racers.map(({ color, number: shirtNumber, label }) => <button key={color} className={racer === color ? 'selected' : ''} onClick={() => setRacer(color)}><span className={`racer-kit ${color}`}>{shirtNumber}</span>{label}</button>)}</div></div>}
      {game.slug === 'mines' && !active && <div className="choice-picker mines-choice-picker">
        <div className="mines-choice-option">
          <span>КОЛИЧЕСТВО МИН</span>
          <div>
            <button disabled={mines <= 1} onClick={() => setMines((value) => Math.max(1, value - 1))}>−</button>
            <b>{mines}</b>
            <button disabled={mines >= 24} onClick={() => setMines((value) => Math.min(24, value + 1))}>+</button>
          </div>
        </div>
        <div className="mines-multiplier-preview" aria-live="polite">
          <span>МНОЖИТЕЛЬ</span>
          <strong>×{firstMinesMultiplier(mines)}</strong>
          <small>за первое безопасное открытие</small>
        </div>
      </div>}

      {active ? <div className="active-game-actions">
        {game.slug === 'blackjack' && <><button className="outline-button" disabled={busy} onClick={() => onAction('hit')}>HIT</button><button className="outline-button" disabled={busy} onClick={() => onAction('stand')}>STAND</button>{(!Array.isArray(result.playerCards) || result.playerCards.length <= 2) && <button className="outline-button" disabled={busy || balance < bet} onClick={() => onAction('double')}>×2</button>}</>}
        {game.slug === 'mines' && <button className="primary-button spin-button" disabled={busy || !Array.isArray(result.revealed) || result.revealed.length === 0} onClick={() => onAction('cashout')}>ЗАБРАТЬ {number(result.payout).toLocaleString('ru-RU')} FC <ArrowRight size={17} /></button>}
        {game.slug === 'minedrop' && <><div className="drop-choices"><span>ВЫБЕРИ ПОЛОСУ</span>{[0, 1, 2].map((lane) => <button key={lane} disabled={busy} onClick={() => onAction('choose', lane)}>{lane + 1}</button>)}</div><button className="outline-button" disabled={busy || currentRow === 0} onClick={() => onAction('cashout')}>ЗАБРАТЬ ×{multiplierText(result)}</button></>}
        {game.slug === 'slon-poker' && <div className="poker-actions"><button className="outline-button" disabled={busy} onClick={() => onAction('fold')}>FOLD</button><button className="outline-button" disabled={busy} onClick={() => onAction('check')}>CHECK / CALL</button><button className="primary-button" disabled={busy || balance < bet} onClick={() => onAction('raise')}>RAISE +{bet} FC</button></div>}
      </div> : <button className="primary-button spin-button" disabled={busy || slotSpinning || balance < bet} onClick={() => game.slug === 'luxe-slots' ? void playSlotSpin() : onPlay(bet, currentChoice)}>{busy || slotSpinning ? <><span className="button-spinner" /> {game.slug === 'luxe-slots' && slotSpinning ? 'БАРАБАНЫ КРУТЯТСЯ...' : 'ИГРАЕМ...'}</> : <>{game.slug === 'crash' ? latestResult?.status === 'completed' ? 'НОВЫЙ РАУНД' : 'СТАРТ РАУНДА' : game.slug === 'blackjack' ? 'РАЗДАТЬ КАРТЫ' : game.slug === 'mines' ? 'НАЧАТЬ РАУНД' : game.slug === 'minedrop' ? 'БРОСИТЬ МЯЧ' : game.slug === 'slon-poker' ? pokerMode === 'spin-go' ? 'НАЧАТЬ SPIN & GO' : 'СЕСТЬ ЗА СТОЛ' : game.slug === 'dice' ? 'БРОСИТЬ КОСТЬ' : game.slug === 'turtle-race' ? 'СТАРТ ГОНКИ' : game.slug === 'rock-paper-scissors' ? 'ИГРАТЬ' : game.slug === 'luxe-slots' ? 'КРУТИТЬ' : 'КРУТИТЬ БАРАБАНЫ'}{game.slug === 'luxe-slots' ? <RotateCw size={17} /> : <ArrowRight size={17} />}</>}</button>}
      <p className="play-disclaimer"><ShieldCheck size={14} /> Только виртуальные FC · Без денежных призов · Результат рассчитывается сервером</p>
    </div>}

    {gameHistory.length > 0 && <section className="recent-rounds"><div className="section-heading"><div><p className="eyebrow">ИСТОРИЯ ИГР</p><h2>Последние раунды</h2></div></div>{gameHistory.map((round, index) => <div className="history-row" key={`${round.createdAt}-${index}`}><span className={`history-ball ${game.slug === 'egypt-treasures' ? 'egypt-history-icon' : ''}`}>{game.slug === 'egypt-treasures' ? <EgyptSymbol symbol="⭐" size={24} /> : '⚽'}</span><div><strong>{game.title}</strong><small>{new Date(round.createdAt).toLocaleDateString('ru-RU')}</small></div><span className="history-stake">−{round.bet} FC</span><b className={round.payout - round.bet >= 0 ? 'positive' : 'negative'}>{round.payout - round.bet >= 0 ? '+' : ''}{round.payout - round.bet} FC</b></div>)}</section>}
  </div>
}
