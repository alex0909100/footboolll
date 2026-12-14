import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Coins, LockKeyhole, ShieldCheck, Trophy } from 'lucide-react'
import { api } from './api'
import type { Game, JsonValue, PlaySession, WorldLeagueConfig } from './types'

const crestFiles = ['real-madrid', 'man-city', 'bayern', 'liverpool', 'barcelona', 'psg', 'arsenal', 'inter', 'ac-milan', 'juventus']
const money = (value: number) => new Intl.NumberFormat('ru-RU').format(value)
const numeric = (value: JsonValue | undefined, fallback = 0) => typeof value === 'number' ? value : fallback
const stringValue = (value: JsonValue | undefined, fallback = '') => typeof value === 'string' ? value : fallback

function Crest({ index, active = false, trophy = false }: { index: number; active?: boolean; trophy?: boolean }) {
  return <span className={`league-crest ${active ? 'active' : ''}`} aria-hidden="true">
    {trophy ? <Trophy className="league-trophy-emblem" size={30} strokeWidth={1.8} /> : <img src={index === 10 ? '/assets/world-league/fc-crest.png' : `/assets/world-league/teams/${crestFiles[index]}.svg`} alt="" />}
  </span>
}

type MatchView = {
  phase: 'preparing' | 'playing' | 'result'
  teamIndex: number
  level: number
  jackpot: boolean
  moment: number
  won?: boolean
  amount?: number
  score?: [number, number]
  multiplier?: number
  jackpotUnlocked?: boolean
  jackpotWon?: boolean
}

export function WorldLeagueScreen({ game, balance, busy, latestResult, onPlay, onAction, onBack, history }: {
  game: Game
  balance: number
  busy: boolean
  latestResult: PlaySession | null
  onPlay: (bet: number) => void
  onAction: (action: string, choice?: unknown) => Promise<PlaySession | null>
  onBack: () => void
  history: { game: string; bet: number; payout: number; result: Record<string, unknown>; createdAt: string }[]
}) {
  const [config, setConfig] = useState<WorldLeagueConfig | null>(null)
  const [betInput, setBetInput] = useState(String(Math.max(game.minBet, Math.min(50, game.maxBet))))
  const [match, setMatch] = useState<MatchView | null>(null)
  const bet = Number(betInput)
  const validBet = Number.isInteger(bet) && bet >= game.minBet && bet <= game.maxBet && bet <= balance
  const result = latestResult?.result ?? {}
  const stage = stringValue(result.stage)
  const active = latestResult?.status === 'active'
  const level = numeric(result.level, 1)
  const jackpotReady = stage === 'jackpot-ready'
  const jackpotVisible = jackpotReady || stage === 'jackpot-won' || stage === 'jackpot-loss'
  const accumulated = numeric(result.accumulated)
  const teams = config?.teams ?? []
  const jackpotBank = config?.jackpotBank ?? numeric(result.jackpotBank, 5000)
  const currentTeamIndex = jackpotVisible ? 10 : Math.max(0, Math.min(9, level - 1))
  const terminal = !active || ['cashed-out', 'lost', 'jackpot-won', 'jackpot-loss'].includes(stage)
  const historyRows = useMemo(() => history.filter((row) => row.game === game.title).slice(0, 5), [history, game.title])

  useEffect(() => {
    let mounted = true
    void api.worldLeagueConfig().then((value) => { if (mounted) setConfig(value) }).catch(() => undefined)
    return () => { mounted = false }
  }, [latestResult?.id, latestResult?.status, stage])

  const adjustBet = (delta: number) => setBetInput(String(Math.max(game.minBet, Math.min(Math.min(game.maxBet, balance), (Number(betInput) || game.minBet) + delta))))

  const openPreparation = (jackpot = false) => {
    const teamIndex = jackpot ? 10 : currentTeamIndex
    setMatch({ phase: 'preparing', teamIndex, level: jackpot ? 11 : level, jackpot, moment: 0 })
  }

  const startMatch = async (current: MatchView) => {
    setMatch({ ...current, phase: 'playing', moment: 0 })
    const began = performance.now()
    const phaseTimer = window.setInterval(() => setMatch((view) => view?.phase === 'playing' ? { ...view, moment: Math.min(4, view.moment + 1) } : view), 1120)
    const session = await onAction(current.jackpot ? 'jackpot' : 'play')
    const duration = current.jackpot ? 5700 : 6100
    await new Promise((resolve) => window.setTimeout(resolve, Math.max(0, duration - (performance.now() - began))))
    window.clearInterval(phaseTimer)
    if (!session) { setMatch(null); return }
    const nextStage = stringValue(session.result.stage)
    const won = ['won', 'jackpot-ready', 'jackpot-won'].includes(nextStage)
    const scoreValue = session.result.score
    const score: [number, number] = Array.isArray(scoreValue) && scoreValue.length >= 2
      ? [numeric(scoreValue[0]), numeric(scoreValue[1])]
      : won ? [0, 1] : [1, 0]
    setMatch({
      ...current,
      phase: 'result',
      moment: 4,
      won,
      score,
      amount: nextStage === 'jackpot-won' ? numeric(session.result.jackpotPayout) : numeric(session.result.accumulated),
      multiplier: current.jackpot ? undefined : teams[current.teamIndex]?.multiplier,
      jackpotUnlocked: nextStage === 'jackpot-ready',
      jackpotWon: nextStage === 'jackpot-won',
    })
    void api.worldLeagueConfig().then(setConfig).catch(() => undefined)
  }

  const closeMatch = () => setMatch(null)
  const matchTeam = match?.jackpot ? 'WORLD ALL-STARS' : teams[match?.teamIndex ?? 0]?.name ?? 'FC CHAMPIONS'
  const moments = match?.jackpot
    ? ['ФИНАЛЬНЫЙ МАТЧ', 'СТАДИОН ЗАТИХ', 'ПОСЛЕДНЯЯ АТАКА', 'УДАР ПО ВОРОТАМ', 'РЕШЕНИЕ СУДЬИ']
    : ['КОМАНДЫ ВЫШЛИ НА ПОЛЕ', 'МЯЧ В ЦЕНТРЕ', 'АТАКА РАЗВИВАЕТСЯ', 'УДАР ПО ВОРОТАМ', 'ФИНАЛЬНЫЙ СВИСТОК']

  return <div className="screen world-league-screen">
    <header className="league-header">
      <button className="game-back-button" onClick={onBack} aria-label="Назад"><ArrowLeft size={19} /></button>
      <div><p>FOOTBALL CHAMPIONS</p><h1>ЛИГА МИРА</h1></div>
      <div className="league-balance"><Coins size={15} /><strong>{money(balance)}</strong><small>FC</small></div>
    </header>

    <section className="league-hero">
      <img className="league-hero-image" src="/assets/world-league/hero-stadium.webp" alt="Золотой кубок на футбольном стадионе" />
      <div className="league-hero-shade" />
      <div className="league-hero-title"><span>10 КЛУБОВ · ОДНА ПОБЕДА</span><strong>ЛИГА МИРА</strong><small>Победи чемпионов. Забери общий банк.</small></div>
      <div className="league-jackpot-bank">
        <div className="league-cup"><Trophy size={28} /></div>
        <div><span>ОБЩИЙ БАНК JACKPOT</span><strong>{money(jackpotBank)} <small>FC</small></strong></div>
        <div className="league-jackpot-share"><span>ФИНАЛ</span><strong>50%</strong></div>
      </div>
    </section>

    <section className="league-arena">
      <div className="league-arena-head">
        <div><span>ПУТЬ ЧЕМПИОНА</span><strong>{jackpotVisible ? 'ФИНАЛ · 11' : `УРОВЕНЬ ${String(level).padStart(2, '0')} ИЗ 10`}</strong></div>
        <div className="league-progress-copy"><span>ПРОЙДЕНО</span><strong>{Math.min(10, Math.max(0, level - 1))} / 10</strong></div>
      </div>
      <div className="league-route" aria-label="Десять уровней турнира">
        {teams.map((team, index) => {
          const passed = index + 1 < level
          const current = active && index + 1 === level
          const locked = !passed && !current
          return <div key={team.name} className={`league-route-item ${passed ? 'passed' : ''} ${current ? 'current' : ''} ${locked ? 'locked' : ''}`}>
            <Crest index={index} active={passed || current} />
            {passed && <span className="league-team-check"><Check size={10} /></span>}
            {locked && <span className="league-team-lock"><LockKeyhole size={9} /></span>}
            <div><small>{String(index + 1).padStart(2, '0')}</small><strong>{team.name}</strong><span>×{team.multiplier.toFixed(2)}</span></div>
          </div>
        })}
      </div>

      {active && <div className="league-current-match">
        <Crest index={currentTeamIndex} active trophy={jackpotReady} />
        <div><span>{jackpotReady ? 'ПОСЛЕДНИЙ ШАГ' : 'СЛЕДУЮЩИЙ СОПЕРНИК'}</span><strong>{jackpotReady ? 'SUPER JACKPOT' : teams[currentTeamIndex]?.name}</strong><small>{jackpotReady ? 'Половина общего банка' : `Коэффициент ×${teams[currentTeamIndex]?.multiplier.toFixed(2)}`}</small></div>
        <div className="league-live-tag"><i /> LIVE</div>
      </div>}

      {stage === 'lost' && <div className="league-outcome loss"><span>СЕРИЯ ЗАВЕРШЕНА</span><strong>На этот раз соперник сильнее</strong><p>Начните новую Лигу Мира, чтобы пройти путь снова.</p></div>}
      {stage === 'cashed-out' && <div className="league-outcome win"><span>ВЫИГРЫШ ЗАБРАН</span><strong>{money(accumulated)} FC</strong><p>Виртуальные монеты добавлены на баланс.</p></div>}
      {stage === 'jackpot-won' && <div className="league-outcome jackpot-win"><span>SUPER JACKPOT</span><strong>{money(numeric(result.jackpotPayout))} FC</strong><p>Ваша доля — половина общего банка.</p></div>}
      {stage === 'jackpot-loss' && <div className="league-outcome loss"><span>ФИНАЛЬНЫЙ МАТЧ</span><strong>В этот раз без джекпота</strong><p>Попробуйте пройти Лигу Мира ещё раз.</p></div>}
    </section>

    {terminal ? <div className="league-controls">
      {stage !== 'jackpot-ready' && stage !== 'jackpot-won' && stage !== 'jackpot-loss' && <div className="league-bet">
        <div className="league-bet-input"><label htmlFor="world-league-bet">СТАВКА НА СЕРИЮ</label><div><Coins size={15} /><input id="world-league-bet" type="number" inputMode="numeric" min={game.minBet} max={Math.min(game.maxBet, balance)} step="1" value={betInput} onChange={(event) => setBetInput(event.target.value)} /><small>FC</small></div></div>
        <div className="league-bet-buttons"><button onClick={() => adjustBet(-10)} disabled={bet <= game.minBet || busy}>−10</button><button onClick={() => adjustBet(10)} disabled={bet >= Math.min(game.maxBet, balance) || busy}>+10</button></div>
        <div className="league-possible-win"><span>ПОБЕДА В УРОВНЕ 01</span><strong>{money(Math.round(bet * (teams[0]?.multiplier ?? 1)))} FC</strong></div>
      </div>}
      <button className="league-primary" disabled={busy || (stage !== 'jackpot-ready' && !validBet)} onClick={() => stage === 'jackpot-ready' ? openPreparation(true) : onPlay(bet)}>
        {busy ? 'ПОДГОТОВКА...' : stage === 'won' ? 'ПРОДОЛЖИТЬ ПУТЬ' : stage === 'jackpot-ready' ? 'ИГРАТЬ ФИНАЛ' : 'НАЧАТЬ ЛИГУ МИРА'}
        {stage === 'jackpot-ready' ? <Trophy size={17} /> : <ArrowRight size={17} />}
      </button>
    </div> : <div className="league-controls">
      <div className="league-accumulated"><span>НАКОПЛЕНО В ТУРНИРЕ</span><strong>{money(accumulated)} <small>FC</small></strong></div>
      {jackpotReady
        ? <button className="league-primary jackpot" disabled={busy} onClick={() => openPreparation(true)}>СЫГРАТЬ ЗА JACKPOT <Trophy size={17} /></button>
        : <div className="league-action-row"><button className="league-primary continue" disabled={busy} onClick={() => void startMatch({ phase: 'playing', teamIndex: currentTeamIndex, level, jackpot: false, moment: 0 })}>ИГРАТЬ <ArrowRight size={17} /></button><button className="league-cashout" disabled={busy} onClick={() => void onAction('cashout')}>ЗАБРАТЬ {money(accumulated)} FC</button></div>}
    </div>}

    {historyRows.length > 0 && <section className="league-history">
      <div className="league-history-heading"><span>АРХИВ</span><h2>Последние серии</h2></div>
      {historyRows.map((row, index) => <div key={`${row.createdAt}-${index}`}><span>{new Date(row.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: 'short' })}</span><strong>Ставка {money(row.bet)} FC</strong><b className={row.payout > 0 ? 'positive' : 'negative'}>{row.payout > 0 ? `+${money(row.payout)} FC` : 'ПОРАЖЕНИЕ'}</b></div>)}
    </section>}

    <p className="league-disclaimer"><ShieldCheck size={14} /> Только виртуальные FC · Исход матча определяет сервер</p>

    {match && <div className="league-match-backdrop" role="dialog" aria-modal="true" aria-label="Матч Лиги Мира">
      <section className={`league-match-modal ${match.phase === 'result' ? match.won ? 'won' : 'lost' : ''} ${match.phase}`}>
        <div className="league-match-modal-top"><div><span>FOOTBALL CHAMPIONS</span><strong>{match.jackpot ? 'SUPER FINAL' : `MATCHDAY ${String(match.level).padStart(2, '0')}`}</strong></div><div className={`league-live ${match.phase === 'result' ? match.won ? 'won-tag' : 'lost-tag' : ''}`}><i />{match.phase === 'result' ? 'FULL TIME' : match.phase === 'playing' ? 'LIVE' : 'ПЕРЕД МАТЧЕМ'}</div></div>

        {match.phase === 'preparing' ? <>
          <div className="league-prep-art"><img src="/assets/world-league/pre-match.webp" alt="Игроки выходят на футбольное поле" /><div className="league-prep-vignette"/><span>СТАДИОН ГОТОВ</span></div>
          <div className="league-match-teams prep-teams"><div className="league-match-side"><Crest index={match.teamIndex} active trophy={match.jackpot} /><strong>{matchTeam}</strong></div><div className="league-vs">VS</div><div className="league-match-side home"><Crest index={10} active /><strong>FC CHAMPIONS</strong></div></div>
          <div className="league-prep-stats"><div><span>{match.jackpot ? 'ПРИЗОВОЙ ФОНД' : 'КОЭФФИЦИЕНТ'}</span><strong>{match.jackpot ? `${money(Math.floor(jackpotBank / 2))} FC` : `×${teams[match.teamIndex]?.multiplier.toFixed(2)}`}</strong></div></div>
          <button className="league-primary" disabled={busy} onClick={() => void startMatch(match)}>{busy ? 'ГОТОВИМ МАТЧ…' : match.jackpot ? 'НАЧАТЬ ФИНАЛ' : 'НАЧАТЬ МАТЧ'} <ArrowRight size={18}/></button>
          <p className="league-prep-note"><ShieldCheck size={13}/> Итог матча определяется сервером</p>
        </> : <>
          <div className={`league-match-teams ${match.phase === 'playing' ? 'playing-teams' : ''}`}><div className="league-match-side"><Crest index={match.teamIndex} active trophy={match.jackpot} /><strong>{matchTeam}</strong></div><div className="league-scoreboard"><span>{match.phase === 'result' ? match.score?.[0] ?? 0 : '—'}</span><i>:</i><span>{match.phase === 'result' ? match.score?.[1] ?? 0 : '—'}</span></div><div className="league-match-side home"><Crest index={10} active /><strong>FC CHAMPIONS</strong></div></div>
          <div className={`league-match-scene ${match.phase === 'playing' ? `moment-${match.moment}` : match.won ? 'scene-won' : 'scene-lost'}`}>
            <img src={match.phase === 'result' ? match.won ? '/assets/world-league/victory.webp' : '/assets/world-league/match-save.webp' : '/assets/world-league/match-action.webp'} alt="Футбольный матч на заполненном стадионе" />
            <span className="league-scene-vignette" />
            {match.phase === 'playing' && <><span className="league-scene-flash"/><span className="league-ball-trail"/></>}
            {match.phase === 'result' && <div className={`league-scene-verdict ${match.won ? 'success' : 'failure'}`}>{match.jackpotWon ? 'SUPER JACKPOT!' : match.jackpotUnlocked ? 'ФИНАЛ ОТКРЫТ' : match.won ? 'ГОЛ!' : 'ПОРАЖЕНИЕ'}</div>}
            {match.phase === 'playing' && <div className="league-scene-caption"><i/>{moments[match.moment]}</div>}
          </div>
          {match.phase === 'playing' ? <div className="league-match-event-progress"><span style={{ width: `${((match.moment + 1) / 5) * 100}%` }}/></div> : <div className="league-match-result">
            <span>{match.jackpotWon ? 'SUPER JACKPOT ВЫИГРАН' : match.won ? 'ПОБЕДА В МАТЧЕ' : match.jackpot ? 'ФИНАЛЬНЫЙ МАТЧ ЗАВЕРШЁН' : 'МАТЧ ЗАВЕРШЁН'}</span>
            <strong>{match.jackpotWon ? `${money(match.amount ?? 0)} FC` : match.won ? match.jackpotUnlocked ? 'ФИНАЛЬНАЯ ПОПЫТКА ОТКРЫТА' : `×${match.multiplier?.toFixed(2)} · ${money(match.amount ?? 0)} FC` : 'СЕРИЯ ЗАВЕРШЕНА'}</strong>
            {match.jackpotUnlocked && <small>СЫГРАЙТЕ ЗА 50% БАНКА</small>}
            <button className="league-primary" onClick={closeMatch}>{match.jackpotWon ? 'ЗАБРАТЬ ВЫИГРЫШ' : 'ПРОДОЛЖИТЬ'} <ArrowRight size={17}/></button>
          </div>}
        </>}
      </section>
    </div>}
  </div>
}
