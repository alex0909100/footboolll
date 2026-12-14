import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Coins, Minus, Plus, RotateCw, ShieldCheck, Sparkles, Trophy } from 'lucide-react'
import { api } from './api'
import type { ClusterPaysConfig, Game, JsonValue, PlaySession } from './types'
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

type ClusterWin = {
  symbol: string
  count: number
  cells: number[]
  multiplier: number
  payout: number
}

type Connector = { from: number; to: number; key: string }
type SpinPhase = 'idle' | 'spinning' | 'drop-start' | 'dropping' | 'won' | 'vanished' | 'settle-start' | 'settling' | 'settled'
type SettledBoard = { grid: (string | null)[][]; sourceByTarget: Map<number, number> }

function objectValue(value: JsonValue | undefined): Record<string, JsonValue> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function numberValue(value: JsonValue | undefined, fallback = 0) {
  return typeof value === 'number' ? value : fallback
}

function stringValue(value: JsonValue | undefined, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function clusterWins(value: JsonValue | undefined): ClusterWin[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const cluster = objectValue(item)
    if (!Array.isArray(cluster.cells)) return []
    const cells = cluster.cells.filter((cell): cell is number => typeof cell === 'number' && Number.isInteger(cell) && cell >= 0 && cell < 25)
    const symbol = stringValue(cluster.symbol)
    const count = numberValue(cluster.count)
    if (!symbol || count < 1 || !cells.length) return []
    return [{
      symbol,
      count,
      cells,
      multiplier: numberValue(cluster.multiplier),
      payout: numberValue(cluster.payout),
    }]
  })
}

function gridValue(value: JsonValue | undefined): string[][] | null {
  if (!Array.isArray(value) || value.length !== 5) return null
  const rows = value.map((row) => Array.isArray(row) ? row.filter((cell): cell is string => typeof cell === 'string') : [])
  return rows.every((row) => row.length === 5) ? rows : null
}

function clusterConnectors(clusters: ClusterWin[]): Connector[] {
  const connectors: Connector[] = []
  clusters.forEach((cluster, clusterIndex) => {
    const cells = new Set(cluster.cells)
    cluster.cells.forEach((cell) => {
      if (cell % 5 < 4 && cells.has(cell + 1)) {
        connectors.push({ from: cell, to: cell + 1, key: `${clusterIndex}-${cell}-${cell + 1}` })
      }
      if (cell < 20 && cells.has(cell + 5)) {
        connectors.push({ from: cell, to: cell + 5, key: `${clusterIndex}-${cell}-${cell + 5}` })
      }
    })
  })
  return connectors
}

function settleClusterSymbols(grid: string[][], winningCells: Set<number>): SettledBoard {
  const settledGrid: (string | null)[][] = Array.from({ length: 5 }, () => Array<string | null>(5).fill(null))
  const sourceByTarget = new Map<number, number>()
  for (let column = 0; column < 5; column += 1) {
    let targetRow = 4
    for (let sourceRow = 4; sourceRow >= 0; sourceRow -= 1) {
      const sourceCell = sourceRow * 5 + column
      if (winningCells.has(sourceCell)) continue
      const targetCell = targetRow * 5 + column
      settledGrid[targetRow][column] = grid[sourceRow][column]
      if (sourceRow !== targetRow) sourceByTarget.set(targetCell, sourceCell)
      targetRow -= 1
    }
  }
  return { grid: settledGrid, sourceByTarget }
}

function coins(value: number) {
  return new Intl.NumberFormat('ru-RU').format(value)
}

export function ClusterPaysScreen({ game, balance, busy, latestResult, history, onPlay, onBack }: {
  game: Game
  balance: number
  busy: boolean
  latestResult: PlaySession | null
  history: { game: string; bet: number; payout: number; result: Record<string, unknown>; createdAt: string }[]
  onPlay: (bet: number, choice?: unknown) => Promise<PlaySession | null>
  onBack: () => void
}) {
  const [config, setConfig] = useState<ClusterPaysConfig | null>(null)
  const [configError, setConfigError] = useState('')
  const [bet, setBet] = useState(Math.max(game.minBet, Math.min(50, game.maxBet)))
  const [round, setRound] = useState<PlaySession | null>(latestResult?.game === game.slug ? latestResult : null)
  const [phase, setPhase] = useState<SpinPhase>('idle')
  const requestLock = useRef(false)
  const animationToken = useRef(0)

  useEffect(() => { window.scrollTo(0, 0) }, [])

  useEffect(() => {
    let cancelled = false
    api.clusterPaysConfig()
      .then((result) => {
        if (!cancelled) setConfig(result)
      })
      .catch((error: Error) => {
        if (!cancelled) setConfigError(error.message)
      })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (latestResult?.game === game.slug) setRound(latestResult)
  }, [game.slug, latestResult])

  useEffect(() => () => { animationToken.current += 1 }, [])

  const wins = useMemo(() => clusterWins(round?.result.clusters), [round])
  const grid = useMemo(() => gridValue(round?.result.grid) ?? PREVIEW_GRID, [round])
  const winningCells = useMemo(() => new Set(wins.flatMap((cluster) => cluster.cells)), [wins])
  const connectors = useMemo(() => clusterConnectors(wins), [wins])
  const settledBoard = useMemo(() => settleClusterSymbols(grid, winningCells), [grid, winningCells])
  const isAnimating = phase === 'spinning' || phase === 'won' || phase === 'vanished'
    || phase === 'drop-start' || phase === 'dropping' || phase === 'settle-start' || phase === 'settling'
  const displayGrid: (string | null)[][] = phase === 'settle-start' || phase === 'settling' || phase === 'settled'
    ? settledBoard.grid
    : grid
  const recentRounds = history.filter((entry) => entry.game === game.title).slice(0, 4)

  const adjustBet = (amount: number) => setBet((current) => Math.min(game.maxBet, Math.max(game.minBet, current + amount)))

  const spin = async () => {
    if (requestLock.current || busy || isAnimating || balance < bet || !config) return
    requestLock.current = true
    const token = ++animationToken.current
    setPhase('spinning')
    setRound(null)
    try {
      const session = await onPlay(bet)
      if (animationToken.current !== token) return
      if (!session) {
        setPhase('idle')
        return
      }
      setRound(session)
      const resultClusters = clusterWins(session.result.clusters)
      setPhase('drop-start')
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
      if (animationToken.current !== token) return
      setPhase('dropping')
      await new Promise<void>((resolve) => window.setTimeout(resolve, 760))
      if (animationToken.current !== token) return
      if (resultClusters.length) {
        setPhase('won')
        await new Promise<void>((resolve) => window.setTimeout(resolve, 900))
        if (animationToken.current !== token) return
        setPhase('vanished')
        await new Promise<void>((resolve) => window.setTimeout(resolve, 450))
        if (animationToken.current !== token) return
        setPhase('settle-start')
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
        if (animationToken.current !== token) return
        setPhase('settling')
        await new Promise<void>((resolve) => window.setTimeout(resolve, 650))
        if (animationToken.current !== token) return
        setPhase('settled')
      } else {
        setPhase('idle')
      }
    } finally {
      requestLock.current = false
    }
  }

  const resultPayout = round ? round.payout : 0
  const payoutTiers = [5, 6, 8, 10, 15, 20, 25]
  const spinLabel = phase === 'spinning' || busy
    ? 'РАУНД...'
    : phase === 'won'
      ? 'КЛАСТЕР НАЙДЕН'
      : phase === 'vanished'
        ? 'СИМВОЛЫ ИСЧЕЗАЮТ'
        : phase === 'settle-start' || phase === 'settling'
          ? 'БЛОКИ ЗАПОЛНЯЮТ ПУСТОТЫ'
        : phase === 'drop-start' || phase === 'dropping'
          ? 'СИМВОЛЫ ПАДАЮТ'
          : 'КРУТИТЬ'

  return <div className="screen cluster-pays-screen">
    <div className="cluster-pays-layout">
      <section className="cluster-pays-cabinet" aria-label="Cluster Pays 5 на 5">
        <div className="cluster-pays-heading">
          <button className="cluster-back-button" onClick={onBack} aria-label="Назад ко всем играм"><ArrowLeft size={18} /></button>
          <div className="cluster-title">
            <p>FOOTBALL CHAMPIONS</p>
            <h1>CLUSTER PAYS <span>5×5</span></h1>
          </div>
          <div className="cluster-balance" aria-label={`Баланс ${coins(balance)} FC`}>
            <Coins size={14} /><strong>{coins(balance)}</strong><small>FC</small>
          </div>
        </div>

        <div className="cluster-jackpot" aria-label="Виртуальный демонстрационный джекпот">
          <Trophy size={25} aria-hidden="true" />
          <div><span>JACKPOT</span><strong>{config ? coins(config.jackpotDisplay) : '—'} <small>FC</small></strong></div>
          <Sparkles size={18} aria-hidden="true" />
        </div>

        <div className={`cluster-board-wrap${phase === 'dropping' ? ' is-dropping' : ''}${phase === 'settling' ? ' is-settling' : ''}`}>
          <div className="cluster-board" role="img" aria-label="Игровое поле пять на пять">
            {phase === 'won' && <svg className="cluster-connectors" viewBox="0 0 500 500" preserveAspectRatio="none" aria-hidden="true">
              {connectors.map(({ from, to, key }) => {
                const fromX = (from % 5) * 100 + 50
                const fromY = Math.floor(from / 5) * 100 + 50
                const toX = (to % 5) * 100 + 50
                const toY = Math.floor(to / 5) * 100 + 50
                return <line key={key} x1={fromX} y1={fromY} x2={toX} y2={toY} />
              })}
            </svg>}
            {displayGrid.flatMap((row, rowIndex) => row.map((symbol, columnIndex) => {
              const cell = rowIndex * 5 + columnIndex
              const isWinner = winningCells.has(cell)
              const sourceCell = settledBoard.sourceByTarget.get(cell)
              const sourceRow = sourceCell === undefined ? null : Math.floor(sourceCell / 5)
              const stagger = `${rowIndex * 52 + columnIndex * 14}ms`
              const imageStyle = phase === 'drop-start'
                ? { transform: `translateY(-${(rowIndex + 1) * 120}%)`, opacity: 0 }
                : phase === 'dropping'
                  ? { transform: 'translateY(0)', opacity: 1, transitionDelay: `${stagger}, ${stagger}` }
                  : phase === 'settle-start' && sourceRow !== null
                    ? { transform: `translateY(${(sourceRow - rowIndex) * 120}%)` }
                    : phase === 'settling' && sourceRow !== null
                      ? { transform: 'translateY(0)', transitionDelay: `${sourceRow * 35}ms` }
                  : undefined
              return <div
                className={`cluster-cell${symbol === null ? ' is-empty' : ''}${sourceRow !== null && (phase === 'settle-start' || phase === 'settling') ? ' is-settling' : ''}${isWinner && phase === 'won' ? ' is-winner' : ''}${isWinner && phase === 'vanished' ? ' is-vanished' : ''}`}
                key={`${rowIndex}-${columnIndex}`}
              >
                {symbol !== null && <img
                    className={phase === 'drop-start' ? 'is-fall-start' : phase === 'dropping' ? 'is-falling' : sourceRow !== null && phase === 'settle-start' ? 'is-settle-start' : sourceRow !== null && phase === 'settling' ? 'is-settling' : ''}
                    src={SYMBOL_ASSETS[symbol] ?? ballSymbol}
                    alt=""
                    draggable={false}
                    style={imageStyle}
                  />}
              </div>
            }))}
          </div>
          <div className="cluster-board-caption"><span>25 ЯЧЕЕК</span><i /><span>СОЕДИНЯЙ ПО ГОРИЗОНТАЛИ И ВЕРТИКАЛИ</span></div>
        </div>

        {configError && <p className="cluster-config-error" role="alert">Не удалось загрузить таблицу выплат: {configError}</p>}

        <div className="cluster-payout-summary" aria-live="polite">
          {round
            ? wins.length
              ? <><span>ВЫИГРЫШ · {wins.length} {wins.length === 1 ? 'КЛАСТЕР' : 'КЛАСТЕРА'}</span><strong>+{coins(resultPayout)} FC</strong></>
              : <><span>В ЭТОМ РАУНДЕ КЛАСТЕРОВ НЕТ</span><strong>0 FC</strong></>
            : <><span>ОТ 5 ОДИНАКОВЫХ СИМВОЛОВ</span><strong>ИЩИ КЛАСТЕР</strong></>}
        </div>
        {wins.length > 0 && <div className="cluster-win-list">
          {wins.map((win, index) => {
            const label = config?.symbols.find((symbol) => symbol.id === win.symbol)?.label ?? win.symbol
            return <span key={`${win.symbol}-${index}`}>{label} · {win.count} · +{coins(win.payout)} FC</span>
          })}
        </div>}

        <div className="cluster-controls">
          <div className="cluster-bet-stepper">
            <button type="button" aria-label="Уменьшить ставку" disabled={busy || bet <= game.minBet} onClick={() => adjustBet(-10)}><Minus size={17} /></button>
            <div><span>СТАВКА</span><strong><Coins size={16} /> {coins(bet)} <small>FC</small></strong></div>
            <button type="button" aria-label="Увеличить ставку" disabled={busy || bet >= game.maxBet} onClick={() => adjustBet(10)}><Plus size={17} /></button>
          </div>
          <button
            className="cluster-spin-button"
            type="button"
            onClick={spin}
            disabled={busy || isAnimating || balance < bet || !config}
          >
            <span>{spinLabel}</span>
            <RotateCw size={17} className={isAnimating || busy ? 'is-rotating' : ''} />
          </button>
          <p className="cluster-disclaimer"><ShieldCheck size={13} /> Только бесплатные виртуальные FC · Результат рассчитывается сервером</p>
        </div>
      </section>

      <aside className="cluster-pays-info">
        <section className="cluster-info-panel">
          <p className="cluster-panel-kicker">МЕХАНИКА</p>
          <h2>CLUSTER PAYS</h2>
          <p className="cluster-panel-copy">Выигрыш образуют одинаковые символы, соединённые по горизонтали или вертикали. Диагонали не считаются. Несвязанные группы оплачиваются отдельно.</p>
          <div className="cluster-rule-row"><Check size={15} /><span>Минимум {config?.minimumCluster ?? '—'} символов в группе</span></div>
          <div className="cluster-rule-row"><Check size={15} /><span>Выплата за каждый найденный кластер</span></div>
          <div className="cluster-rule-row"><Check size={15} /><span>После выигрыша блоки падают в пустоты; новые символы не появляются</span></div>
        </section>

        <section className="cluster-info-panel">
          <p className="cluster-panel-kicker">ТАБЛИЦА ВЫПЛАТ</p>
          <h2>МНОЖИТЕЛИ СИМВОЛОВ</h2>
          <p className="cluster-panel-copy">Выплата = ставка × множитель символа × множитель размера группы.</p>
          <div className="cluster-symbol-paytable">
            {config?.symbols.map((symbol) => (
              <div className="cluster-pay-symbol" key={symbol.id}>
                <img src={SYMBOL_ASSETS[symbol.id] ?? ballSymbol} alt="" />
                <span>{symbol.label}</span>
                <strong>×{symbol.payoutMultiplier.toFixed(2)}</strong>
              </div>
            ))}
          </div>
          <div className="cluster-size-paytable">
            <span>РАЗМЕР ГРУППЫ</span><span>× КОЭФФИЦИЕНТ</span>
            {payoutTiers.map((count) => {
              const tier = config?.sizeMultipliers.find((item) => item.count === count)
              return tier ? <Fragment key={count}>
                <span>{count} символов</span><strong>×{tier.multiplier.toFixed(2)}</strong>
              </Fragment> : null
            })}
          </div>
        </section>

        <section className="cluster-info-panel cluster-history-panel">
          <p className="cluster-panel-kicker">ИСТОРИЯ</p>
          <h2>ПОСЛЕДНИЕ РАУНДЫ</h2>
          {recentRounds.length
            ? recentRounds.map((entry, index) => {
              const result = entry.result
              const count = typeof result.clusterCount === 'number' ? result.clusterCount : 0
              return <div className="cluster-history-row" key={`${entry.createdAt}-${index}`}>
                <span>{new Date(entry.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
                <span>{count} {count === 1 ? 'кластер' : 'кластеров'}</span>
                <strong className={entry.payout >= entry.bet ? 'is-profit' : ''}>{entry.payout > 0 ? `+${coins(entry.payout)}` : '0'} FC</strong>
              </div>
            })
            : <p className="cluster-panel-copy">История раундов появится после первой игры.</p>}
        </section>

        <p className="cluster-demo-note"><ShieldCheck size={14} /> Только виртуальные монеты FC. Денежных ставок и выплат нет.</p>
      </aside>
    </div>
  </div>
}
