import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import WebApp from '@twa-dev/sdk'
import {
  ArrowDownLeft, ArrowLeft, ArrowRight, Award, BadgeCheck, Bell, CalendarDays, Check, ChevronRight,
  CircleHelp, Coins, Flame, Gamepad2, Gift, Goal, HandCoins, History, Home, Menu,
  LockKeyhole, LogOut, Medal, Minus, Plus, Search, Settings, Shield, ShieldCheck, Sparkles,
  Star, Trophy, UserRound, Users, Wallet, RotateCw,
} from 'lucide-react'
import { api } from './api'
import type { Game, PlaySession, Tournament, User, WalletTransaction, WheelStatus } from './types'
import { DivisionBadge, EmptyState, GameCardSkeleton, GameSymbol, PopularGameArtwork } from './components/DesignSystem'
import { ReferenceGameScreen } from './ReferenceGameScreen'
import { WorldLeagueScreen } from './WorldLeagueScreen'
import { ClusterPaysScreen } from './ClusterPaysScreen'
import { CascadingSlotsScreen } from './CascadingSlotsScreen'

type Tab = 'home' | 'games' | 'league' | 'wheel' | 'wallet' | 'profile' | 'tournaments' | 'bonuses'
type Notice = { text: string; type: 'success' | 'error' }

const gameMeta: Record<string, { tone: string; badge: string; description: string }> = {
  'world-league': { tone: 'gold', badge: '10 LEVELS', description: 'Ten teams. One final jackpot.' },
  'luxe-slots': { tone: 'gold', badge: 'SLOTS', description: 'Five reels, football symbols and ten paylines.' },
  'cascading-slots': { tone: 'gold', badge: 'CASCADE SLOTS', description: 'Winning football symbols vanish as new ones fall into place.' },
  'cluster-pays': { tone: 'gold', badge: 'CLUSTER PAYS', description: 'Build connected groups of five or more football symbols.' },
  'egypt-treasures': { tone: 'gold', badge: 'TEMPLE SLOTS', description: 'Ancient symbols, ten paylines and five bonus spins.' },
  crash: { tone: 'blue', badge: 'MULTIPLIER', description: 'Cash out before the multiplier crashes.' },
  blackjack: { tone: 'gold', badge: 'CARD TABLE', description: 'Hit, Stand or Double against the dealer.' },
  mines: { tone: 'lime', badge: 'GRID', description: 'Reveal safe cells and cash out.' },
  dice: { tone: 'blue', badge: 'DICE ARENA', description: 'Roll five dice against bots and compete for a virtual prize.' },
  'rock-paper-scissors': { tone: 'purple', badge: 'DUEL', description: 'Choose a move and challenge the keeper.' },
  'turtle-race': { tone: 'lime', badge: 'RACE', description: 'Pick a footballer in the three-lane finish.' },
  minedrop: { tone: 'gold', badge: 'DROP', description: 'Guide the ball through the demo drop field.' },
  'slon-poker': { tone: 'purple', badge: 'TEXAS HOLD’EM', description: 'Demo poker tables with free virtual coins.' },
}

const catalogArtwork: Record<string, string> = {
  'luxe-slots': '/assets/games/luxe-slots.jpg',
  'cascading-slots': '/assets/games/cascading-slots.png',
  'cluster-pays': '/assets/games/cluster-pays.png',
  'egypt-treasures': '/assets/games/egypt-treasures.jpg',
  crash: '/assets/games/crash-crown.png',
  blackjack: '/assets/games/blackjack.jpg',
  mines: '/assets/games/mines.jpg',
  dice: '/assets/games/dice.jpg',
  'rock-paper-scissors': '/assets/games/rock-paper-scissors.png',
  'turtle-race': '/assets/games/turtle-race.jpg',
  minedrop: '/assets/games/minedrop.jpg',
}

function coins(value: number) {
  return new Intl.NumberFormat('ru-RU').format(value)
}

function resultMessage(slug: string, session: PlaySession) {
  const result = session.result
  const multiplier = typeof result.multiplier === 'number' ? result.multiplier : 0
  switch (slug) {
    case 'luxe-slots':
    case 'egypt-treasures': return multiplier ? `ВЫИГРЫШ · ×${multiplier}` : 'НЕТ ВЫИГРЫШНОЙ ЛИНИИ'
    case 'cluster-pays': return typeof result.clusterCount === 'number' && result.clusterCount > 0
      ? `КЛАСТЕРЫ · +${coins(session.payout)} FC`
      : 'НЕТ ВЫИГРЫШНЫХ КЛАСТЕРОВ'
    case 'cascading-slots': return typeof result.cascadeCount === 'number' && result.cascadeCount > 0
      ? `КАСКАДЫ · +${coins(session.payout)} FC`
      : 'НЕТ ВЫИГРЫШНЫХ ЛИНИЙ'
    case 'crash': return result.stage === 'cashed-out' ? `ЗАБРАЛ ×${multiplier}` : 'МНОЖИТЕЛЬ ОБРУШИЛСЯ'
    case 'blackjack': return String(result.outcome ?? 'РАУНД ЗАВЕРШЁН').toUpperCase()
    case 'mines': return result.stage === 'cashed-out' ? `ВЫИГРЫШ · ×${multiplier}` : 'МИНА · РАУНД ЗАВЕРШЁН'
    case 'dice': return multiplier ? 'КОСТЬ ВЫПОЛНИЛА УСЛОВИЕ' : 'НЕУДАЧНЫЙ БРОСОК'
    case 'rock-paper-scissors': return String(result.outcome ?? 'РАУНД ЗАВЕРШЁН').toUpperCase()
    case 'turtle-race': return result.choice === result.winner ? 'ТВОЙ УЧАСТНИК ПРИШЁЛ ПЕРВЫМ' : 'ПОБЕДИЛ ДРУГОЙ УЧАСТНИК'
    case 'minedrop': return String(result.stage ?? 'РАУНД ЗАВЕРШЁН').toUpperCase()
    case 'slon-poker': return String(result.outcome ?? 'РАУНД ЗАВЕРШЁН').toUpperCase()
    default: return session.net >= 0 ? 'Отличная игра!' : 'Повезёт в следующий раз!'
  }
}

function App() {
  const isAdminRoute = window.location.pathname === '/admin'
  const [user, setUser] = useState<User | null>(null)
  const [games, setGames] = useState<Game[]>([])
  const [contentLoading, setContentLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('home')
  const [tournamentView, setTournamentView] = useState<'current' | 'soon' | 'completed' | 'divisions'>('current')
  const [profilePanel, setProfilePanel] = useState<'menu' | 'profile' | 'history' | 'achievements' | 'settings'>('menu')
  const [selectedGame, setSelectedGame] = useState<Game | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [reduceMotion, setReduceMotion] = useState(false)
  const [latestResult, setLatestResult] = useState<PlaySession | null>(null)
  const [tournaments, setTournaments] = useState<Tournament[]>([])
  const [tasks, setTasks] = useState<{ id: number; title: string; description: string; reward: number; requiredGames: number; progress: number; canClaim: boolean; completed: boolean }[]>([])
  const [history, setHistory] = useState<{ game: string; bet: number; payout: number; result: Record<string, unknown>; createdAt: string }[]>([])

  const refreshUser = useCallback(async () => setUser(await api.me()), [])

  useEffect(() => {
    if (isAdminRoute) return
    WebApp.ready()
    WebApp.expand()
    WebApp.setHeaderColor('#101510')
    WebApp.setBackgroundColor('#101510')
    const startParam = WebApp.initDataUnsafe?.start_param ?? ''
    const devMode = import.meta.env.DEV && !WebApp.initData
    api.login(WebApp.initData, startParam, devMode)
      .then(async () => {
        await refreshUser()
        const [gameList, tournamentList, taskList, matchHistory, activeSessions] = await Promise.all([
          api.games(), api.tournaments(), api.tasks(), api.history(), api.activeGames(),
        ])
        setGames(gameList)
        setTournaments(tournamentList)
        setTasks(taskList)
        setHistory(matchHistory)
        const activeSession = activeSessions[0] ? await api.gameSession(activeSessions[0].id) : null
        if (activeSession) {
          const activeGame = gameList.find((game) => game.slug === activeSession.game)
          if (activeGame && activeSession.status === 'active') {
            setSelectedGame(activeGame)
            setLatestResult(activeSession)
          } else if (activeSession.status === 'completed') {
            await refreshUser()
            setHistory(await api.history())
          }
        }
      })
      .catch((error: Error) => setNotice({ text: error.message, type: 'error' }))
      .finally(() => setContentLoading(false))
  }, [isAdminRoute, refreshUser])

  useEffect(() => {
    if (isAdminRoute) return
    const back = () => {
      if (selectedGame) setSelectedGame(null)
      else if (tab === 'tournaments' && tournamentView !== 'current') setTournamentView('current')
      else if (tab === 'profile' && profilePanel !== 'menu') setProfilePanel('menu')
      else setTab('home')
    }
    if (selectedGame) {
      WebApp.BackButton.show()
      WebApp.BackButton.onClick(back)
    } else WebApp.BackButton.hide()
    return () => { WebApp.BackButton.offClick(back) }
  }, [isAdminRoute, selectedGame, tab, tournamentView, profilePanel])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(null), 3600)
    return () => window.clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    if (selectedGame?.slug !== 'crash' || latestResult?.status !== 'active') return
    let timer = 0
    let cancelled = false
    let failedPolls = 0
    let reconnectNoticeShown = false
    let completionCounted = false
    const poll = async () => {
      try {
        const session = await api.gameSession(latestResult.id)
        if (cancelled) return
        failedPolls = 0
        const recoveredConnection = reconnectNoticeShown
        const countCompletion = session.status === 'completed' && !completionCounted
        if (countCompletion) completionCounted = true
        setLatestResult(session)
        setUser((previous) => previous ? {
          ...previous,
          balance: session.balance,
          gamesPlayed: previous.gamesPlayed + (countCompletion ? 1 : 0),
        } : previous)
        if (session.status === 'completed') {
          await refreshGameData()
        } else {
          timer = window.setTimeout(poll, 350)
        }
        if (recoveredConnection) {
          setNotice({ text: 'Связь с раундом Crash восстановлена.', type: 'success' })
          reconnectNoticeShown = false
        }
      } catch (error) {
        if (cancelled) return
        if (!reconnectNoticeShown) {
          setNotice({ text: 'Связь с раундом Crash прервана. Восстанавливаем состояние раунда…', type: 'error' })
          reconnectNoticeShown = true
        }
        failedPolls += 1
        timer = window.setTimeout(poll, Math.min(4000, 350 * 2 ** Math.min(failedPolls - 1, 4)))
      }
    }
    timer = window.setTimeout(poll, 350)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [selectedGame?.slug, latestResult?.id, latestResult?.status])

  useEffect(() => {
    if (selectedGame?.slug !== 'crash' || busy || latestResult?.game === 'crash') return
    let cancelled = false
    let timer = 0
    let failedPolls = 0
    let reconnectNoticeShown = false
    const recoverCrashSession = async () => {
      try {
        const sessions = await api.activeGames()
        const activeCrash = sessions.find((session) => session.game === 'crash')
        if (!activeCrash) {
          if (reconnectNoticeShown) setNotice({ text: 'Связь восстановлена. Активного раунда Crash нет.', type: 'success' })
          return
        }
        const session = await api.gameSession(activeCrash.id)
        if (cancelled) return
        const recoveredConnection = reconnectNoticeShown
        setLatestResult(session)
        setUser((previous) => previous ? { ...previous, balance: session.balance } : previous)
        if (session.status === 'completed') await refreshGameData()
        if (recoveredConnection) {
          setNotice({ text: 'Связь с раундом Crash восстановлена.', type: 'success' })
          reconnectNoticeShown = false
        }
      } catch (error) {
        if (cancelled) return
        if (!reconnectNoticeShown) {
          setNotice({
            text: error instanceof Error ? error.message : 'Не удалось восстановить активный раунд Crash.',
            type: 'error',
          })
          reconnectNoticeShown = true
        }
        failedPolls += 1
        timer = window.setTimeout(recoverCrashSession, Math.min(4000, 350 * 2 ** Math.min(failedPolls - 1, 4)))
      }
    }
    void recoverCrashSession()
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [selectedGame?.slug, busy, latestResult?.game, latestResult?.id, latestResult?.status])

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduceMotion)
    return () => document.documentElement.classList.remove('reduce-motion')
  }, [reduceMotion])

  const act = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true)
    try {
      await action()
      await refreshUser()
      if (success) setNotice({ text: success, type: 'success' })
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : 'Произошла ошибка. Попробуйте ещё раз.', type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const play = async (bet: number, choice?: unknown): Promise<PlaySession | null> => {
    if (!selectedGame) return null
    setBusy(true)
    setLatestResult(null)
    try {
      const stateful = ['crash', 'blackjack', 'mines', 'minedrop', 'slon-poker', 'world-league'].includes(selectedGame.slug)
      const result = stateful
        ? await api.startGame(selectedGame.slug, bet, choice)
        : await api.play(selectedGame.slug, bet, choice)
      setLatestResult(result)
      setUser((previous) => previous ? { ...previous, balance: result.balance, gamesPlayed: previous.gamesPlayed + (result.status === 'completed' ? 1 : 0) } : previous)
      if (result.status === 'completed') await refreshGameData()
      return result
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : 'Could not play this round', type: 'error' })
      return null
    } finally {
      setBusy(false)
    }
  }

  const gameAction = async (action: string, choice?: unknown): Promise<PlaySession | null> => {
    if (!latestResult) return null
    const wasActive = latestResult.status === 'active'
    setBusy(true)
    try {
      const result = await api.gameAction(latestResult.id, action, choice)
      setLatestResult(result)
      setUser((previous) => previous ? { ...previous, balance: result.balance, gamesPlayed: previous.gamesPlayed + (wasActive && result.status === 'completed' ? 1 : 0) } : previous)
      if (wasActive && result.status === 'completed') await refreshGameData()
      return result
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : 'Could not complete this action', type: 'error' })
      return null
    } finally {
      setBusy(false)
    }
  }

  const refreshGameData = async () => {
    const [matchHistory, standings, updatedTasks] = await Promise.all([api.history(), api.tournaments(), api.tasks()])
    setHistory(matchHistory)
    setTournaments(standings)
    setTasks(updatedTasks)
  }

  const openGame = (game: Game) => {
    setTab('games')
    setSelectedGame(game)
    setLatestResult(null)
  }

  const navigateToTab = (next: Tab) => {
    if (next === 'league') {
      if (selectedGame?.slug === 'world-league') return
      const leagueGame = games.find((game) => game.slug === 'world-league')
      if (leagueGame) {
        openGame(leagueGame)
        return
      }
      setSelectedGame(null)
      setTab('games')
      return
    }
    setSelectedGame(null)
    setTab(next)
    if (next === 'tournaments') setTournamentView('current')
    if (next === 'profile') setProfilePanel('menu')
  }

  const content = useMemo(() => {
    if (selectedGame?.slug === 'cascading-slots') return (
      <CascadingSlotsScreen
        key={selectedGame.slug}
        game={selectedGame}
        balance={user?.balance ?? 0}
        busy={busy}
        latestResult={latestResult}
        onPlay={play}
        onBack={() => { setSelectedGame(null); setLatestResult(null) }}
        history={history}
      />
    )
    if (selectedGame?.slug === 'cluster-pays') return (
      <ClusterPaysScreen
        key={selectedGame.slug}
        game={selectedGame}
        balance={user?.balance ?? 0}
        busy={busy}
        latestResult={latestResult}
        onPlay={play}
        onBack={() => { setSelectedGame(null); setLatestResult(null) }}
        history={history}
      />
    )
    if (selectedGame?.slug === 'world-league') return (
      <WorldLeagueScreen
        key={selectedGame.slug}
        game={selectedGame}
        balance={user?.balance ?? 0}
        busy={busy}
        latestResult={latestResult}
        onPlay={play}
        onAction={gameAction}
        onBack={() => { setSelectedGame(null); setLatestResult(null) }}
        history={history}
      />
    )
    if (selectedGame && !gameMeta[selectedGame.slug]) return (
      <GameScreen key={selectedGame.slug} game={selectedGame} balance={user?.balance ?? 0} busy={busy} latestResult={latestResult} onPlay={play} onResetResult={() => setLatestResult(null)} onBack={() => { setSelectedGame(null); setLatestResult(null) }} history={history} />
    )
    if (selectedGame) return (
      <ReferenceGameScreen key={selectedGame.slug} game={selectedGame} balance={user?.balance ?? 0} busy={busy} latestResult={latestResult} onPlay={play} onAction={gameAction} onBack={() => { setSelectedGame(null); setLatestResult(null) }} onOpenTournaments={() => navigateToTab('tournaments')} history={history} />
    )
    if (!user) return <LoadingScreen error={notice?.type === 'error' ? notice.text : undefined} onRetry={() => window.location.reload()} />
    switch (tab) {
      case 'games': return <GamesScreen games={games} loading={contentLoading} onSelect={openGame} />
      case 'league': {
        const leagueGame = games.find((game) => game.slug === 'world-league')
        return leagueGame
          ? <WorldLeagueScreen key={leagueGame.slug} game={leagueGame} balance={user.balance} busy={busy} latestResult={latestResult} onPlay={play} onAction={gameAction} onBack={() => navigateToTab('home')} history={history} />
          : <LoadingScreen onRetry={() => window.location.reload()} />
      }
      case 'wheel': return <WheelScreen onBalance={(balance) => setUser((previous) => previous ? { ...previous, balance } : previous)} />
      case 'wallet': return <WalletScreen balance={user.balance} />
      case 'tournaments': return <TournamentsScreen tournaments={tournaments} busy={busy} view={tournamentView} onViewChange={setTournamentView} onJoin={(slug) => act(async () => {
        await api.joinTournament(slug)
        setTournaments(await api.tournaments())
      }, 'Вы в турнире! Удачи, чемпион.')} />
      case 'bonuses': return <BonusesScreen user={user} tasks={tasks} busy={busy} onInvite={() => copyReferral(user.telegramId, setNotice)} onDaily={() => act(async () => {
        const result = await api.dailyBonus()
        setUser({ ...user, balance: result.balance, streak: result.streak, dailyClaimed: true })
      }, 'Монеты зачислены на баланс!')} onPromo={(code) => act(async () => {
        const result = await api.activatePromo(code)
        setUser({ ...user, balance: result.balance })
      }, 'Промонаграда зачислена!')} onTask={(id) => act(async () => {
        const result = await api.claimTask(id)
        setTasks(await api.tasks())
        setUser({ ...user, balance: result.balance })
      }, 'Награда за задание получена!')} onWheel={() => { setSelectedGame(null); setTab('wheel') }} />
      case 'profile': return <ProfileScreen user={user} panel={profilePanel} onPanelChange={setProfilePanel} reduceMotion={reduceMotion} onToggleReduceMotion={() => setReduceMotion((value) => !value)} onCopy={() => copyReferral(user.telegramId, setNotice)} />
      default: return <HomeScreen user={user} games={games} busy={busy} contentLoading={contentLoading} onDaily={() => act(async () => {
        const result = await api.dailyBonus()
        setUser({ ...user, balance: result.balance, streak: result.streak, dailyClaimed: true })
      }, 'Монеты зачислены на баланс!')} onSelect={openGame} onTab={navigateToTab} />
    }
  }, [selectedGame, user, tab, games, tournaments, busy, latestResult, history, tasks, notice, contentLoading, reduceMotion, tournamentView, profilePanel])

  if (isAdminRoute) return <AdminApp />
  return (
    <div className={`app-shell ${!selectedGame && tab === 'home' ? 'home-route' : ''}`}>
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <header className={`topbar ${selectedGame ? 'game-topbar' : tab === 'home' ? 'home-topbar' : 'section-topbar'}`}>
        {!selectedGame && tab === 'home' && <>
          <button className="home-header-control" onClick={() => navigateToTab('games')} aria-label="Открыть игры"><Menu size={23} /></button>
          <button className="brand-lockup home-brand-lockup" onClick={() => { setSelectedGame(null); setTab('home') }} aria-label="Football Champions home">
            <img src="/assets/home/logo.png" alt="Football Champions" />
          </button>
          <button className="home-header-control home-notifications" onClick={() => navigateToTab('bonuses')} aria-label="Открыть бонусы"><Bell size={22} /><i /></button>
        </>}
        {!selectedGame && tab === 'games' && <>
          <button className="home-header-control" onClick={() => navigateToTab('home')} aria-label="Главная"><Menu size={22}/></button>
          <button className="brand-lockup home-brand-lockup" onClick={() => navigateToTab('home')} aria-label="Football Champions"><img src="/assets/home/logo.png" alt="Football Champions"/></button>
          <button className="home-header-control home-notifications" onClick={() => navigateToTab('bonuses')} aria-label="Уведомления"><Bell size={21}/><i/></button>
        </>}
        {!selectedGame && tab !== 'home' && tab !== 'games' && <>
          {(tab === 'tournaments' || tab === 'bonuses' || tab === 'wallet' || tab === 'wheel') && <button className="section-back" onClick={() => {
            if (tab === 'tournaments' && tournamentView !== 'current') setTournamentView('current')
            else navigateToTab('home')
          }} aria-label={tab === 'tournaments' && tournamentView !== 'current' ? 'Назад к турнирам' : 'На главную'}><ArrowLeft size={20} /></button>}
          <strong className="section-topbar-title">{tab === 'tournaments' && tournamentView === 'divisions' ? 'Дивизионы' : tab === 'profile' && profilePanel === 'settings' ? 'Настройки' : ({ league: 'Лига Мира', wheel: 'Колесо удачи', wallet: 'Кошелёк', tournaments: 'Турниры', bonuses: 'Бонусы', profile: 'Профиль', home: 'Главная' })[tab]}</strong>
          {tab === 'profile' && <button className="profile-settings-button" onClick={() => setProfilePanel(profilePanel === 'settings' ? 'menu' : 'settings')} aria-label={profilePanel === 'settings' ? 'Закрыть настройки' : 'Настройки'}><Settings size={19} /></button>}
        </>}
      </header>
      <main className="main-content">{content}</main>
      {user && <BottomNav tab={selectedGame ? selectedGame.slug === 'world-league' ? 'league' : 'games' : tab} onChange={navigateToTab} />}
      {notice && <div className={`toast ${notice.type}`}><span>{notice.type === 'success' ? <Check size={17} /> : <CircleHelp size={17} />}</span>{notice.text}</div>}
    </div>
  )

  async function copyReferral(id: string, notify: (value: Notice) => void) {
    const link = `https://t.me/${import.meta.env.VITE_BOT_USERNAME ?? 'your_football_bot'}?startapp=ref_${id}`
    try {
      await navigator.clipboard.writeText(link)
      notify({ text: 'Ссылка-приглашение скопирована!', type: 'success' })
    } catch {
      notify({ text: link, type: 'success' })
    }
  }
}

function Avatar({ user, size = 'normal' }: { user: User; size?: 'normal' | 'large' }) {
  return user.photoUrl
    ? <img className={`avatar ${size}`} src={user.photoUrl} alt="" />
    : <img className={`avatar avatar-fallback ${size}`} src="/assets/home/avatar-champion.png" alt="" />
}

function HomeScreen({ user, games, busy, contentLoading, onDaily, onSelect, onTab }: {
  user: User; games: Game[]; busy: boolean; contentLoading: boolean; onDaily: () => void
  onSelect: (game: Game) => void; onTab: (tab: Tab) => void
}) {
  const popularGames = [
    { slug: 'luxe-slots', artwork: '/assets/home/popular-slots.png' },
    { slug: 'crash', artwork: '/assets/games/crash-crown.png' },
    { slug: 'mines', artwork: '/assets/home/popular-mines.png' },
    { slug: 'blackjack', artwork: '/assets/home/popular-blackjack.png' },
  ].flatMap(({ slug, artwork }) => {
    const game = games.find((item) => item.slug === slug)
    return game ? [{ game, artwork }] : []
  })

  return <div className="screen home-screen">
    <section className="home-player-stage" aria-label="Football Champions stadium">
      <img className="home-player-art" src="/assets/home/stadium-player.png" alt="" />
      <div className="home-player-shade" />
      <div className="home-profile-row">
        <div className="home-user">
          <div className="home-avatar">
            {user.photoUrl ? <Avatar user={user} /> : <img src="/assets/home/avatar-champion.png" alt="" />}
          </div>
          <div className="home-user-copy">
            <strong>{user.firstName}{user.lastName ? ` ${user.lastName}` : ''}<BadgeCheck size={16} /></strong>
            <span>ID: {user.telegramId}</span>
          </div>
        </div>
        <button className="home-wallet-pill" onClick={() => onTab('wallet')} aria-label={`Баланс ${coins(user.balance)} монет. Открыть кошелёк`}>
          <img src="/assets/home/coin.png" alt="" /><strong>{coins(user.balance)}</strong><i><Plus size={20} /></i>
        </button>
      </div>
    </section>

    <div className="home-bonus-row">
      <button className={`home-bonus-tile home-daily-tile ${user.dailyClaimed ? 'claimed' : ''}`} onClick={onDaily} disabled={busy || user.dailyClaimed} aria-label={user.dailyClaimed ? 'Ежедневный бонус получен' : 'Забрать ежедневный бонус'}>
        <img src="/assets/home/bonus-gift.png" alt="" />
        <span><b>Ежедневный бонус</b><strong>{user.dailyClaimed ? 'Получен сегодня' : 'Забрать сейчас'}</strong></span>
        <ChevronRight size={20} />
      </button>
      <div className="home-bonus-tile home-streak-tile">
        <img className="streak-calendar-art" src="/assets/home/bonus-calendar.png" alt="" />
        <span><b>Серия входов</b><strong>День {Math.min(user.streak, 7)} из 7 <img src="/assets/home/bonus-fire.png" alt="" /></strong></span>
      </div>
    </div>

    <button className="home-feature-banner home-champions-banner" onClick={() => onTab('tournaments')} aria-label="Открыть Лигу чемпионов">
      <span className="champions-banner-copy"><small>СЕЗОН 01 · СЕЙЧАС</small><strong>ЛИГА<br/>ЧЕМПИОНОВ</strong><span>Главный турнир сезона</span><b>УЧАСТВОВАТЬ <ArrowRight size={14}/></b></span>
      <span className="champions-banner-trophy"><TrophyIllustration/><FootballBall/></span>
    </button>
    <div className="home-banner-pagination" aria-hidden="true"><i className="active" /><i /><i /><i /></div>

    <section className="home-mode-links" aria-label="Игровые разделы">
      <button onClick={() => onTab('league')}>
        <img src="/assets/home/quick-cash-games.png" alt="" />
        <strong>Лига Мира</strong><span>10 матчей до джекпота</span>
      </button>
      <button onClick={() => onTab('tournaments')}>
        <img src="/assets/home/quick-tournaments.png" alt="" />
        <strong>Турниры</strong><span>Участвуй и побеждай</span>
      </button>
      <button onClick={() => onTab('wheel')}>
        <img src="/assets/home/quick-spin-go.png" alt="" />
        <strong>Колесо удачи</strong><span>Ежедневный приз</span>
      </button>
    </section>

    <div className="home-reference-heading">
      <h2><img src="/assets/home/bonus-fire.png" alt="" /> Популярные игры</h2>
      <button className="text-button" onClick={() => onTab('games')}>Все игры <ArrowRight size={16} /></button>
    </div>
    <div className="home-popular-grid">{contentLoading && games.length === 0
      ? Array.from({ length: 4 }, (_, index) => <GameCardSkeleton key={index} />)
      : popularGames.map(({ game, artwork }) => <PopularGameCard key={game.slug} game={game} artwork={artwork} onClick={() => onSelect(game)} />)}</div>
  </div>
}

function GameCard({ game, onClick }: { game: Game; onClick: () => void }) {
  const meta = gameMeta[game.slug] ?? gameMeta['football-slots']
  return <button className={`game-card catalog-game-card ${meta.tone} catalog-${game.slug}`} onClick={onClick} aria-label={`Открыть игру ${game.title}`}>
    {catalogArtwork[game.slug]
      ? <img className="catalog-game-art" src={catalogArtwork[game.slug]} alt="" />
      : <PopularGameArtwork slug={game.slug} />}
    <span className="catalog-game-shade" />
    {['luxe-slots', 'cascading-slots', 'cluster-pays', 'crash'].includes(game.slug) && <span className="catalog-game-badge">{game.slug === 'crash' ? 'HOT' : 'NEW'}</span>}
    <span className="catalog-game-copy"><strong>{game.title}</strong><small>ИГРАТЬ <ArrowRight size={12} /></small></span>
  </button>
}

function PopularGameCard({ game, artwork, onClick }: { game: Game; artwork: string; onClick: () => void }) {
  return <button className={`popular-game-card home-popular-card popular-${game.slug}`} onClick={onClick} aria-label={`Играть: ${game.title}`}>
    <img className="home-popular-art" src={artwork} alt="" />
    <span className="popular-game-shine" />
    <strong>{game.title}</strong>
  </button>
}

function TrophyIllustration() {
  const gradientId = useId()
  return <svg className="trophy-illustration" viewBox="0 0 100 120" aria-hidden="true">
    <defs>
      <linearGradient id={gradientId} x1="20" y1="20" x2="81" y2="100" gradientUnits="userSpaceOnUse">
        <stop stopColor="#fff59a" /><stop offset=".26" stopColor="#f4cf4d" /><stop offset=".57" stopColor="#a9690e" /><stop offset=".76" stopColor="#ffe06b" /><stop offset="1" stopColor="#bf8418" />
      </linearGradient>
    </defs>
    <path d="M27 20h46v27c0 19-9 32-23 32S27 66 27 47z" fill={`url(#${gradientId})`} stroke="#fff0a0" strokeWidth="2" />
    <path d="M27 29H14v13c0 16 11 23 25 24m34-37h13v13c0 16-11 23-25 24" fill="none" stroke={`url(#${gradientId})`} strokeWidth="8" strokeLinecap="round" />
    <path d="m50 29 5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" fill="#fff5bb" stroke="#d7a82a" strokeWidth="1.5" />
    <path d="M43 79h14v18H43z" fill="#c38b1e" stroke="#ffe477" strokeWidth="2" />
    <rect x="34" y="96" width="32" height="8" rx="3" fill={`url(#${gradientId})`} stroke="#ffe477" strokeWidth="2" />
    <rect x="30" y="105" width="40" height="8" rx="3" fill="#d39a20" stroke="#ffe477" strokeWidth="2" />
    <path d="M36 25v21m29-21v21" stroke="#fff6bb" strokeOpacity=".65" strokeWidth="2" />
  </svg>
}

function FootballBall() {
  return <svg className="football-ball-illustration" viewBox="0 0 100 100" aria-hidden="true">
    <defs><radialGradient id="ball-shine" cx="0" cy="0" r="1" gradientTransform="matrix(35 48 -46 34 31 23)" gradientUnits="userSpaceOnUse"><stop stopColor="#fff" /><stop offset=".68" stopColor="#dce4dc" /><stop offset="1" stopColor="#77857a" /></radialGradient></defs>
    <circle cx="50" cy="50" r="44" fill="url(#ball-shine)" stroke="#fff" strokeWidth="3" />
    <path d="m50 34 13 9-5 15H42l-5-15z" fill="#17231c" />
    <path d="m50 34-1-19m14 28 17-8m-22 23 8 19m-24-19-9 19m-1-34-18-8" fill="none" stroke="#26352b" strokeWidth="4" />
    <path d="M49 15c-10-1-20 1-27 7m-9 17c-5 9-6 19-3 28m20 23c9 5 20 7 30 4m25-15c5-9 7-20 4-30m-20-24c-7-6-16-9-25-10" fill="none" stroke="#536358" strokeWidth="2" />
  </svg>
}

function ChoicePicker({ label, values, choice, onChoose }: {
  label: string; values: string[]; choice: string; onChoose: (choice: string) => void
}) {
  const labels: Record<string, string> = {
    left: 'ЛЕВО', center: 'ЦЕНТР', right: 'ПРАВО',
    home: 'ДОМА', draw: 'НИЧЬЯ', away: 'ГОСТИ',
    'first-half': '1-Й ТАЙМ', 'second-half': '2-Й ТАЙМ', 'stoppage-time': 'ДОБАВЛЕННОЕ',
    placement: 'ТОЧНОСТЬ', power: 'СИЛА', swerve: 'ВИРАЖ',
  }
  return <div className="choice-picker">
    <span>{label}</span>
    <div>{values.map((value) => <button key={value} className={choice === value ? 'selected' : ''} onClick={() => onChoose(value)}>{labels[value] ?? value}</button>)}</div>
  </div>
}

function GoldenCupStage({ cups, busy }: { cups?: string[]; busy: boolean }) {
  return <div className="cup-stage">
    {(cups ?? ['🏆', '⚽', '🥇']).map((item, index) => <div key={`${item}-${index}`} className={`cup-tile ${busy ? 'jiggle' : ''}`}><GameSymbol symbol={item} size={44} /></div>)}
  </div>
}

function LuckyBallStage({ multiplier, busy }: { multiplier?: number; busy: boolean }) {
  return <div className="lucky-game-stage">
    <div className="lucky-orbit orbit-outer" /><div className="lucky-orbit orbit-inner" />
    <div className={`lucky-wheel ${busy ? 'rolling' : ''}`} aria-hidden="true"><i /><i /><i /><i /><i /><i /><span>{multiplier === undefined ? <GameSymbol symbol="⚽" size={60} /> : `×${multiplier}`}</span></div>
    <span className="lucky-stage-label">{multiplier === undefined ? 'ПОЙМАЙ МНОЖИТЕЛЬ' : 'МЯЧ ОСТАНОВИЛСЯ'}</span>
  </div>
}

function MatchPredictorStage({ choice, onChoose, result }: {
  choice: string; onChoose: (choice: string) => void; result?: PlaySession['result']
}) {
  const score = typeof result?.score === 'string' ? result.score : '1–0'
  const outcome = typeof result?.outcome === 'string' ? result.outcome : null
  const outcomeLabels: Record<string, string> = { home: 'ПОБЕДА ДОМА', draw: 'НИЧЬЯ', away: 'ПОБЕДА ГОСТЕЙ' }
  const teams = [
    { key: 'home', title: 'ДОМА', name: 'ЗЕЛЁНЫЕ ФК', crest: 'ЗФК' },
    { key: 'draw', title: 'НИЧЬЯ', name: 'РАВНЫЙ СЧЁТ', crest: 'X' },
    { key: 'away', title: 'ГОСТИ', name: 'ЗОЛОТОЙ ФК', crest: 'ЗФК' },
  ]
  return <div className="predictor-stage">
    <div className="predictor-match"><span>МАТЧ ТУРНИРА · ФИНАЛЬНЫЙ СВИСТОК</span><div className="scoreboard">
      {teams.filter((team) => team.key !== 'draw').map((team, index) => <div className="score-team" key={team.key}><span>{team.name.split(' ').map((part) => part[0]).join('')}</span><strong>{team.name}</strong><b>{score.split('–')[index]}</b></div>)}
      <i>:</i>
    </div><span className="predictor-divider">VS</span></div>
    <span className="stage-callout">{outcome ? `РЕЗУЛЬТАТ · ${outcomeLabels[outcome] ?? outcome}` : 'КТО ЗАБЕРЁТ ОЧКИ?'}</span>
    <div className="predictor-choices">    {teams.map((team) => <button key={team.key} className={`${choice === team.key ? 'chosen' : ''} ${outcome === team.key ? 'result-choice' : ''}`} onClick={() => onChoose(team.key)}><span>{team.crest}</span><strong>{team.title}</strong></button>)}</div>
  </div>
}

function GoldenGoalStage({ choice, onChoose, result }: {
  choice: string; onChoose: (choice: string) => void; result?: PlaySession['result']
}) {
  const minute = typeof result?.minute === 'number' ? result.minute : null
  return <div className="golden-stage">
    <div className="golden-stage-head"><span>ПОСЛЕДНИЕ МИНУТЫ</span><strong>{minute === null ? '90:00' : `${minute}:00`}</strong></div>
    <div className="match-timeline"><div className="timeline-progress" /><span className="timeline-pin pin-one">45'</span><span className="timeline-pin pin-two">80'</span><span className="timeline-pin pin-three">90'</span>{minute !== null && <i className="goal-marker" style={{ left: `${Math.min(minute, 90) / 90 * 100}%` }}><GameSymbol symbol="⚽" size={18} /></i>}</div>
    <div className="golden-ball">{result?.goalScored ? <GameSymbol symbol="⚽" size={34} /> : '✦'}</div>
    <div className="golden-windows">{[['first-half', '1-Й ТАЙМ'], ['second-half', '2-Й ТАЙМ'], ['stoppage-time', 'ДОБАВЛЕННОЕ']].map(([value, label]) => <button key={value} className={choice === value ? 'selected' : ''} onClick={() => onChoose(value)}>{label}</button>)}</div>
    <span className="golden-instruction">{minute === null ? 'УГАДАЙ ВРЕМЯ ЗОЛОТОГО ГОЛА' : result?.goalScored ? `ГОЛ НА ${minute}'` : `БЕЗ ГОЛА · ${minute}'`}</span>
  </div>
}

function FootballCardsStage({ choice, onChoose, result }: {
  choice: number[]; onChoose: (choice: number[]) => void; result?: PlaySession['result']
}) {
  const board = Array.isArray(result?.board) ? result.board.filter((item): item is string => typeof item === 'string') : null
  const matched = result?.matched === true
  const toggle = (index: number) => {
    if (choice.includes(index)) onChoose(choice.filter((item) => item !== index))
    else if (choice.length < 2) onChoose([...choice, index])
    else onChoose([choice[1], index])
  }
  return <div className="cards-stage">
    <div className="cards-stage-head"><span>НАЙДИ ПАРУ</span><strong>{choice.length}/2 КАРТЫ</strong></div>
    <div className="football-card-grid">{Array.from({ length: 6 }, (_, index) => {
      const faceUp = choice.includes(index)
      const revealed = Boolean(board && faceUp)
      return <button key={index} className={`football-card ${faceUp ? 'picked' : ''} ${revealed ? 'revealed' : ''} ${matched && revealed ? 'matched' : ''}`} onClick={() => toggle(index)} aria-label={`Выбрать карту ${index + 1}`}>
        <span className="card-card-back">{revealed && board ? <GameSymbol symbol={board[index]} size={28} /> : 'FC'}</span>
        <small>{String(index + 1).padStart(2, '0')}</small>
      </button>
    })}</div>
    <span className="cards-stage-hint">{matched ? 'ПАРА НАЙДЕНА · БОНУС!' : result ? 'НЕ ПАРА · НОВЫЕ КАРТЫ В СЛЕДУЮЩЕМ РАУНДЕ' : 'ВЫБЕРИ ДВЕ КАРТЫ'}</span>
  </div>
}

function SuperStrikerStage({ choice, onChoose, result, busy }: {
  choice: string; onChoose: (choice: string) => void; result?: PlaySession['result']; busy: boolean
}) {
  const keeper = typeof result?.keeperRead === 'string' ? result.keeperRead : null
  const goal = result?.goal === true
  return <div className={`striker-stage ${busy ? 'charging' : ''} ${goal ? 'striker-goal' : ''}`}>
    <div className="striker-stadium-lights" />
    <div className="striker-goal"><i /><i /><i /><i /><i /><i /><span>{goal ? 'ГОЛ!' : keeper ? 'ВРАТАРЬ ОТБИЛ!' : 'ВРАТАРЬ ГОТОВ'}</span></div>
    <div className="striker-keeper">{keeper ? ({ left: '←', center: '↑', right: '→' }[keeper] ?? <GameSymbol symbol="🧤" size={38} />) : <GameSymbol symbol="🧤" size={38} />}</div>
    <div className="striker-ball"><GameSymbol symbol={goal ? '💥' : '⚽'} size={34} /></div>
    <div className="shot-trail" />
    <div className="striker-shot-picker">{[['placement', '🎯', 'ТОЧНОСТЬ'], ['power', '💥', 'СИЛА'], ['swerve', '🌀', 'ВИРАЖ']].map(([value, icon, label]) => <button key={value} className={choice === value ? 'selected' : ''} onClick={() => onChoose(value)}><span><GameSymbol symbol={icon} size={20} /></span><small>{label}</small></button>)}</div>
  </div>
}

function GamesScreen({ games, loading, onSelect }: { games: Game[]; loading: boolean; onSelect: (game: Game) => void }) {
  const [category, setCategory] = useState<'all'|'slots'|'quick'|'cards'>('all')
  const [query, setQuery] = useState('')
  const categories = [['all','Все'],['slots','Слоты'],['quick','Быстрые'],['cards','Карточные']] as const
  const catalog = games.filter(game => game.slug !== 'slon-poker')
  const filtered = catalog.filter(game => {
    const slots = ['luxe-slots','cascading-slots','cluster-pays','egypt-treasures'].includes(game.slug)
    const cards = game.slug === 'blackjack'
    return (category === 'all' || category === 'slots' && slots || category === 'cards' && cards || category === 'quick' && !slots && !cards) && game.title.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'))
  })
  return <div className="screen games-catalog-screen">
    <h1 className="games-screen-title">Игры</h1>
    <div className="catalog-filters" role="tablist" aria-label="Категории игр">{categories.map(([key,label])=><button key={key} role="tab" aria-selected={category===key} className={category===key?'active':''} onClick={()=>setCategory(key)}>{label}</button>)}</div>
    <label className="catalog-search"><Search size={20}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск игры" aria-label="Поиск игр"/>{query&&<button onClick={()=>setQuery('')} aria-label="Очистить">×</button>}</label>
    {loading && games.length === 0
      ? <div className="game-grid">{Array.from({ length: 8 }, (_, index) => <GameCardSkeleton key={index} />)}</div>
      : filtered.length > 0
      ? <div className="game-grid">{filtered.map((game) => <GameCard key={game.slug} game={game} onClick={() => onSelect(game)} />)}</div>
      : <EmptyState title="Игры недоступны" description="Не удалось загрузить каталог. Попробуйте позже." />}
    <div className="fair-play-note"><ShieldCheck size={18} /><div><strong>Честная игра</strong><span>Результаты рассчитываются на сервере. Используются только бесплатные виртуальные монеты.</span></div></div>
  </div>
}

function GameScreen({ game, balance, busy, latestResult, onPlay, onResetResult, onBack, history }: {
  game: Game; balance: number; busy: boolean; latestResult: PlaySession | null; onPlay: (bet: number, choice?: string | number[]) => void
  onResetResult: () => void
  onBack: () => void; history: { game: string; bet: number; payout: number; result: Record<string, unknown>; createdAt: string }[]
}) {
  const [bet, setBet] = useState(Math.max(game.minBet, Math.min(50, game.maxBet)))
  const [choice, setChoice] = useState('center')
  const [selectedCards, setSelectedCards] = useState<number[]>([])
  const meta = gameMeta[game.slug] ?? gameMeta['football-slots']
  const playText: Record<string, string> = {
    'football-slots': 'КРУТИТЬ БАРАБАНЫ',
    'penalty-shootout': 'ПРОБИТЬ ПЕНАЛЬТИ',
    'lucky-ball': 'ЗАПУСТИТЬ МЯЧ',
    'golden-cup': 'ОТКРЫТЬ КУБКИ',
    'match-predictor': 'ПОДТВЕРДИТЬ ПРОГНОЗ',
    'golden-goal': 'ВЫБРАТЬ ТАЙМ',
    'football-cards': 'ОТКРЫТЬ ПАРУ',
    'super-striker': 'ПРОБИТЬ ПО ВОРОТАМ',
  }
  const adjustBet = (amount: number) => setBet((current) => Math.min(game.maxBet, Math.max(game.minBet, current + amount)))
  const resultIcons = latestResult?.result.reels ?? latestResult?.result.cups
  const canPlay = game.slug !== 'football-cards' || selectedCards.length === 2
  const playChoice = game.slug === 'football-cards' ? selectedCards : choice
  return <div className="screen game-screen">
    <div className="game-screen-heading">
      <button className="game-back-button" onClick={onBack} aria-label="Назад ко всем играм"><ArrowLeft size={19} /></button>
      <div className="game-screen-title"><p className="eyebrow">{meta.badge} · ВИРТУАЛЬНАЯ ИГРА</p><h1>{game.title}</h1><span>{meta.description}</span></div>
      <div className="game-balance-pill" aria-label={`Баланс ${coins(balance)} виртуальных монет`}><Coins size={17} /><strong>{coins(balance)}</strong><small>FC</small></div>
    </div>
    <div className={`game-stage ${game.slug}`}>
      <div className="stage-spark stage-spark-a" /><div className="stage-spark stage-spark-b" />
      {game.slug === 'penalty-shootout' ? <PenaltyStage choice={choice} busy={busy} latestResult={latestResult} /> :
        game.slug === 'football-slots' ? <div className={`reels ${busy ? 'spinning' : ''}`}>{((resultIcons as string[] | undefined) ?? ['⚽', '🏆', '🥇']).map((icon, index) => <div key={`${icon}-${index}`} className="reel"><GameSymbol symbol={icon} size={44} /></div>)}</div> :
          game.slug === 'golden-cup' ? <GoldenCupStage cups={resultIcons as string[] | undefined} busy={busy} /> :
            game.slug === 'lucky-ball' ? <LuckyBallStage multiplier={latestResult?.result.multiplier as number | undefined} busy={busy} /> :
              game.slug === 'match-predictor' ? <MatchPredictorStage choice={choice} onChoose={setChoice} result={latestResult?.result} /> :
                game.slug === 'golden-goal' ? <GoldenGoalStage choice={choice} onChoose={setChoice} result={latestResult?.result} /> :
                  game.slug === 'football-cards' ? <FootballCardsStage choice={selectedCards} onChoose={(indices) => { setSelectedCards(indices); onResetResult() }} result={latestResult?.result} /> :
                    <SuperStrikerStage choice={choice} onChoose={setChoice} result={latestResult?.result} busy={busy} />}
      {latestResult && <div className={`result-message ${latestResult.net >= 0 ? 'win' : 'loss'}`}>{resultMessage(game.slug, latestResult)}</div>}
    </div>
    <div className="play-controls">
      <div className="bet-label"><span>ВИРТУАЛЬНАЯ СТАВКА</span><span>МИН. {game.minBet} · МАКС. {game.maxBet}</span></div>
      <div className="bet-stepper"><button type="button" aria-label="Уменьшить ставку" disabled={bet <= game.minBet || busy} onClick={() => adjustBet(-10)}><Minus size={19} /></button><div><span>СТАВКА</span><strong><Coins size={19} /> {coins(bet)} <small>FC</small></strong></div><button type="button" aria-label="Увеличить ставку" disabled={bet >= game.maxBet || busy} onClick={() => adjustBet(10)}><Plus size={19} /></button></div>
      {game.slug === 'penalty-shootout' && <ChoicePicker label="ВЫБЕРИ УГОЛ УДАРА" values={['left', 'center', 'right']} choice={choice} onChoose={setChoice} />}
      <button className="primary-button spin-button" disabled={busy || balance < bet || !canPlay} onClick={() => onPlay(bet, playChoice)}>{busy ? <><span className="button-spinner" /> ИГРАЕМ...</> : <>{playText[game.slug]}<ArrowRight size={17} /></>}</button>
      <p className="play-disclaimer">Только виртуальные монеты · Без денежных призов · Результат рассчитывается сервером</p>
    </div>
    {history.length > 0 && <section className="recent-rounds"><div className="section-heading"><div><p className="eyebrow">ИСТОРИЯ ИГР</p><h2>Последние раунды</h2></div></div>
      {history.filter((round) => round.game === game.title).slice(0, 4).map((round, index) => <div className="history-row" key={`${round.createdAt}-${index}`}><span className="history-ball"><GameSymbol symbol="⚽" size={17} /></span><div><strong>{round.game}</strong><small>{new Date(round.createdAt).toLocaleDateString('ru-RU')}</small></div><span className="history-stake">−{round.bet} FC</span><b className={round.payout - round.bet >= 0 ? 'positive' : 'negative'}>{round.payout - round.bet >= 0 ? '+' : ''}{round.payout - round.bet} FC</b></div>)}
    </section>}
  </div>
}

function PenaltyStage({ choice, busy, latestResult }: { choice: string; busy: boolean; latestResult: PlaySession | null }) {
  const keeper = latestResult?.result.keeper
  const scored = latestResult?.result.scored
  const directions: Record<string, string> = { left: 'ЛЕВО', center: 'ЦЕНТР', right: 'ПРАВО' }
  return <div className={`penalty-pitch ${busy ? 'shot' : ''} ${scored ? 'scored' : ''}`}>
    <div className="goal-net"><i /><i /><i /><i /><i /><i /></div><div className="keeper"><GameSymbol symbol="🧤" size={35} /></div><PenaltyPlayer /><div className="penalty-ball"><GameSymbol symbol="⚽" size={27} /></div>
    <span className="shot-indicator">{latestResult ? (scored ? 'ГОЛ!' : `ОТБИТО · ${directions[String(keeper)] ?? 'ВРАТАРЬ'}`) : `УДАР: ${directions[choice] ?? 'ЦЕНТР'}`}</span>
  </div>
}

function PenaltyPlayer() {
  return <svg className="penalty-player" viewBox="0 0 90 125" aria-hidden="true">
    <defs><linearGradient id="player-kit" x1="20" y1="20" x2="70" y2="100"><stop stopColor="#f8f6df" /><stop offset="1" stopColor="#94c2a0" /></linearGradient></defs>
    <circle cx="45" cy="17" r="12" fill="#d9b48c" />
    <path d="M37 31h16l12 29-8 7-5-15 4 25H34l4-25-6 15-8-7z" fill="url(#player-kit)" stroke="#eff9ef" strokeWidth="2" strokeLinejoin="round" />
    <path d="m38 75-6 29 9 2 9-27 4 27 9-2-4-29" fill="#26372c" stroke="#9fb4a3" strokeWidth="2" strokeLinejoin="round" />
    <path d="m32 104-6 9h17l2-7m15-2 2 9h16l-7-10" fill="#f3cf53" stroke="#fff1a0" strokeWidth="2" strokeLinejoin="round" />
    <path d="m29 40-12 21m44-20 14 18" fill="none" stroke="#d9b48c" strokeWidth="7" strokeLinecap="round" />
  </svg>
}

function TournamentsScreen({ tournaments, busy, view, onViewChange, onJoin }: {
  tournaments: Tournament[]
  busy: boolean
  view: 'current' | 'soon' | 'completed' | 'divisions'
  onViewChange: (view: 'current' | 'soon' | 'completed' | 'divisions') => void
  onJoin: (slug: string) => void
}) {
  const [activeTournamentSlug, setActiveTournamentSlug] = useState<string | null>(null)
  const activeTournament = tournaments.find((item) => item.slug === activeTournamentSlug)
  const divisions = [
    { name: 'Bronze', description: 'Начни свой путь и используй каждый шанс.' },
    { name: 'Silver', description: 'Стабильная игра ведёт к новым вершинам.' },
    { name: 'Gold', description: 'Соревнуйся с сильнейшими игроками.' },
    { name: 'Elite', description: 'Для лучших по итогам сезона.' },
    { name: 'Champions League', description: 'Высшая лига футбольной арены.' },
  ]
  const tabs = [['current', 'Текущие'], ['soon', 'Скоро'], ['completed', 'Завершённые']] as const
  return <div className="screen tournament-screen">
    {view !== 'divisions' && <div className="tournament-tabs" role="tablist" aria-label="Турниры">
      {tabs.map(([key, label]) =>
        <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? 'active' : ''} onClick={() => { onViewChange(key); setActiveTournamentSlug(null) }}>{label}</button>)}
    </div>}
    {view === 'divisions' ? <div className="division-list">
      {divisions.map((division, index) =>
        <article className={`division-row division-row-${index + 1}`} key={division.name}>
          <DivisionBadge division={division.name} />
          <span><strong>{division.name === 'Champions League' ? 'Лига чемпионов' : `Лига ${division.name}`}</strong><small>{division.description}</small></span>
          <ChevronRight size={19} />
        </article>)}
    </div> : view === 'soon' ? <EmptyState title="Новых турниров пока нет" description="Анонсы появятся здесь после публикации организаторами." />
      : view === 'completed' ? <EmptyState title="Завершённых турниров пока нет" description="Архив завершённых соревнований появится здесь после первого сезона." />
        : activeTournament ? <TournamentDetail tournament={activeTournament} busy={busy} onBack={() => setActiveTournamentSlug(null)} onJoin={onJoin} />
          : <>
            <section className="tournament-feature">
              <div className="tournament-feature-art" aria-hidden="true"><TrophyIllustration /><FootballBall /></div>
              <div className="tournament-feature-copy">
                <span className="eyebrow">ТУРНИРЫ FOOTBALL CHAMPIONS</span>
                <h2>{tournaments[0]?.title ?? 'Новый сезон скоро'}</h2>
                <p>{tournaments[0]?.description ?? 'Следи за расписанием соревнований и готовься к старту.'}</p>
                {tournaments[0] && <button className="primary-button" onClick={() => setActiveTournamentSlug(tournaments[0].slug)}>СМОТРЕТЬ ТУРНИР <ArrowRight size={16} /></button>}
              </div>
              <div className="tournament-feature-meta">
                {tournaments[0] && <><span><Users size={15} /> {tournaments[0].participants} игроков</span><strong><Coins size={16} /> {coins(tournaments[0].prize)} FC</strong></>}
                <button className="division-link-button" onClick={() => onViewChange('divisions')}>ДИВИЗИОНЫ <ArrowRight size={14} /></button>
              </div>
            </section>
            <div className="section-heading"><div><p className="eyebrow">ОТКРЫТЫЕ СОРЕВНОВАНИЯ</p><h2>Текущие турниры</h2></div><span className="small-count">{tournaments.length} ОТКРЫТО</span></div>
            {tournaments.length ? <div className="tournament-list">{tournaments.map((item) =>
              <div className="tournament-full-card" key={item.slug}>
                <div className="tournament-banner"><TrophyIllustration /><span className="event-live"><i /> ИДЁТ</span></div>
                <div className="tournament-full-body"><span className="eyebrow">ДЛЯ ВСЕХ · ВХОД БЕСПЛАТНЫЙ</span><h3>{item.title}</h3><p>{item.description}</p>
                  <div className="tournament-metrics"><span><Users size={14} /> {item.participants} участн.</span><span><CalendarDays size={14} /> До {new Date(item.endsAt).toLocaleDateString('ru-RU')}</span><strong><Coins size={14} /> {coins(item.prize)} FC</strong></div>
                  <button className="tournament-details-button" onClick={() => setActiveTournamentSlug(item.slug)}>ПОДРОБНЕЕ <ArrowRight size={15} /></button>
                  <button className={`primary-button tournament-join ${item.joined ? 'secondary-button' : ''}`} onClick={() => onJoin(item.slug)} disabled={busy || item.joined}>{item.joined ? <>ВЫ УЧАСТВУЕТЕ <Check size={16} /></> : <>УЧАСТВОВАТЬ <ArrowRight size={16} /></>}</button>
                  <div className="leaderboard"><span>ТАБЛИЦА ЛИДЕРОВ</span>{item.leaderboard.length ? item.leaderboard.map((player) =>
                    <div className={player.isYou ? 'you' : ''} key={`${item.slug}-${player.rank}`}><b>{String(player.rank).padStart(2, '0')}</b><strong>{player.firstName}{player.isYou ? ' · ВЫ' : ''}</strong><span>{player.score} ИГР</span></div>)
                    : <small>Пока нет результатов. Присоединяйся и сыграй, чтобы попасть в таблицу.</small>}</div>
                </div>
              </div>)}</div> : <EmptyState title="Нет открытых турниров" description="Новые соревнования появятся здесь, когда будут доступны." />}
            <div className="fair-play-note"><Trophy size={17} /><div><strong>Только виртуальные призы</strong><span>Участие бесплатное. Призовой фонд состоит из демонстрационных монет без денежной стоимости.</span></div></div>
          </>}
  </div>
}

function TournamentDetail({ tournament, busy, onBack, onJoin }: {
  tournament: Tournament
  busy: boolean
  onBack: () => void
  onJoin: (slug: string) => void
}) {
  const [detailTab, setDetailTab] = useState<'ranking' | 'rules' | 'rewards'>('ranking')
  return <section className="tournament-detail">
    <button className="back-link" onClick={onBack}><ArrowLeft size={16} /> К ТУРНИРАМ</button>
    <div className="tournament-detail-hero"><div className="trophy-orb"><Trophy size={48} /></div><div><span className="eyebrow">ВИРТУАЛЬНЫЙ ТУРНИР</span><h2>{tournament.title}</h2><p>{tournament.description}</p></div></div>
    <div className="tournament-detail-metrics"><span><Users size={16} /> {tournament.participants} участн.</span><span><CalendarDays size={16} /> До {new Date(tournament.endsAt).toLocaleDateString('ru-RU')}</span><strong><Coins size={16} /> {coins(tournament.prize)} FC</strong></div>
    <div className="detail-tabs" role="tablist" aria-label="Информация о турнире">
      {([['ranking', 'Рейтинг'], ['rules', 'Правила'], ['rewards', 'Награды']] as const).map(([key, label]) =>
        <button key={key} type="button" role="tab" aria-selected={detailTab === key} className={detailTab === key ? 'active' : ''} onClick={() => setDetailTab(key)}>{label}</button>)}
    </div>
    {detailTab === 'ranking' ? <div className="detail-leaderboard">
      {tournament.leaderboard.length ? tournament.leaderboard.map((player) =>
        <div className={player.isYou ? 'you' : ''} key={player.rank}><b>{String(player.rank).padStart(2, '0')}</b><strong>{player.firstName}{player.isYou ? ' · ВЫ' : ''}</strong><span>{player.score} игр</span></div>)
        : <EmptyState title="Результатов пока нет" description="Присоединяйся к турниру и сыграй в любую игру, чтобы попасть в рейтинг." />}
    </div> : detailTab === 'rules' ? <div className="tournament-detail-panel">
      <h3>Как попасть в рейтинг</h3><p>Участвуй бесплатно и играй в любую игру во время турнира. Позиция зависит от результатов матчей.</p><p>{tournament.description}</p>
    </div> : <div className="tournament-detail-panel rewards-panel">
      <div className="reward-trophy"><Trophy size={28} /></div><div><span>ВИРТУАЛЬНЫЙ ПРИЗОВОЙ ФОНД</span><strong>{coins(tournament.prize)} FC</strong><p>Только демонстрационные монеты. Не имеют денежной стоимости.</p></div>
    </div>}
    <button className={`primary-button tournament-join ${tournament.joined ? 'secondary-button' : ''}`} onClick={() => onJoin(tournament.slug)} disabled={busy || tournament.joined}>{tournament.joined ? <>ВЫ УЧАСТВУЕТЕ <Check size={16} /></> : <>УЧАСТВОВАТЬ <ArrowRight size={16} /></>}</button>
  </section>
}

function WheelScreen({ onBalance }: { onBalance: (balance: number) => void }) {
  const [wheel, setWheel] = useState<WheelStatus | null>(null)
  const [reward, setReward] = useState<{ segment: string; reward: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [rotation, setRotation] = useState(0)
  useEffect(() => { api.wheel().then(setWheel).catch((reason: Error) => setError(reason.message)) }, [])
  const spin = async () => {
    if (!wheel?.available || busy) return
    setBusy(true)
    setError('')
    setRotation((value) => value + 1800 + Math.floor(Math.random() * 720))
    try {
      const result = await api.spinWheel()
      setReward({ segment: result.segment, reward: result.reward })
      onBalance(result.balance)
      setWheel((current) => current ? { ...current, available: false, lastSpin: { segment: result.segment, reward: result.reward } } : current)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Колесо временно недоступно.')
    } finally {
      setBusy(false)
    }
  }
  return <div className="screen wheel-screen">
    <div className="section-heading"><div><p className="eyebrow">ЕЖЕДНЕВНАЯ НАГРАДА</p><h2>Football Wheel</h2></div><span className="small-count">ДЕМО FC</span></div>
    <p className="wheel-intro">Один бесплатный виртуальный спин в день. Результат выбирает сервер.</p>
    <div className={`wheel-visual ${busy ? 'spinning' : ''}`} style={{ transform: `rotate(${rotation}deg)` }}><div className="wheel-segments">{(wheel?.segments ?? []).map((segment, index) => <span key={segment.id} style={{ transform: `rotate(${index * 60}deg)` }}>{segment.reward ? `${segment.reward} FC` : 'ЕЩЁ РАЗ'}</span>)}</div>    <div className="wheel-center"><FootballBall /></div></div>
    <div className="wheel-pointer">▼</div>
    <button className="primary-button spin-button" onClick={spin} disabled={busy || !wheel?.available}>{busy ? 'КОЛЕСО КРУТИТСЯ…' : wheel?.available ? <><RotateCw size={17} /> КРУТИТЬ БЕСПЛАТНО</> : 'СЕГОДНЯШНИЙ СПИН ИСПОЛЬЗОВАН'}</button>
    {reward && <div className={`wheel-result ${reward.reward ? 'win' : ''}`}>{reward.reward ? `ВЫПАЛО ${reward.reward} FC` : 'В ЭТОТ РАЗ БЕЗ НАГРАДЫ'}</div>}
    {error && <div className="form-error">{error}</div>}
    <div className="fair-play-note"><ShieldCheck size={18} /><div><strong>Только виртуальные монеты</strong><span>Один серверный розыгрыш в день. Без депозитов, денежных призов или вывода средств.</span></div></div>
  </div>
}

function WalletScreen({ balance }: { balance: number }) {
  const [transactions, setTransactions] = useState<WalletTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    api.wallet().then((data) => setTransactions(data.transactions)).catch((reason: Error) => setError(reason.message)).finally(() => setLoading(false))
  }, [])
  return <div className="screen wallet-screen">
    <section className="wallet-balance-card"><span>ДЕМО-БАЛАНС</span><strong><img src="/assets/home/coin.png" alt="" /> {coins(balance)} <small>FC</small></strong><p>Бесплатные виртуальные монеты без денежной стоимости.</p></section>
    <div className="section-heading"><div><p className="eyebrow">ПРОЗРАЧНЫЙ LEDGER</p><h2>История операций</h2></div><span className="small-count">{transactions.length} ЗАПИСЕЙ</span></div>
    {loading ? <div className="empty-note">Загружаем транзакции…</div> : error ? <EmptyState title="Кошелёк недоступен" description={error} /> : transactions.length ? <div className="wallet-transactions">{transactions.map((item, index) => <div className="activity-row" key={`${item.createdAt}-${index}`}><div className={`activity-icon ${item.amount >= 0 ? 'earned' : 'spent'}`}>{item.amount >= 0 ? <ArrowDownLeft size={16} /> : <Goal size={16} />}</div><div><strong>{item.description}</strong><small>{new Date(item.createdAt).toLocaleString('ru-RU')}</small></div><b className={item.amount >= 0 ? 'positive' : 'negative'}>{item.amount > 0 ? '+' : ''}{coins(item.amount)} FC</b></div>)}</div> : <EmptyState title="Операций пока нет" description="Игровые ставки, награды и бонусы появятся в этой истории." />}
  </div>
}

function BonusGiftArtwork() {
  const gradientId = useId()
  return <svg className="bonus-gift-artwork" viewBox="0 0 180 170" aria-hidden="true">
    <defs><linearGradient id={gradientId} x1="38" y1="24" x2="138" y2="144"><stop stopColor="#fff09a" /><stop offset=".45" stopColor="#f5c542" /><stop offset="1" stopColor="#b47912" /></linearGradient></defs>
    <path d="M38 70h104v76H38z" fill="#d31d37" stroke="#ffd969" strokeWidth="5" />
    <path d="M29 56h122v25H29z" fill={`url(#${gradientId})`} stroke="#fff0a0" strokeWidth="4" />
    <path d="M82 57h18v89H82z" fill="#fff1a4" />
    <path d="M90 56C45 56 48 18 67 18c15 0 23 19 23 38Zm0 0c45 0 42-38 23-38-15 0-23 19-23 38Z" fill="#27c85c" stroke="#b5f87c" strokeWidth="4" />
    <path d="m37 94 103 47M48 146l86-76" stroke="#ff5468" strokeOpacity=".65" strokeWidth="4" />
    <circle cx="30" cy="38" r="4" fill="#fff09a" /><circle cx="151" cy="26" r="3" fill="#fff09a" /><path d="m150 102 3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#fff09a" />
  </svg>
}

function BonusesScreen({ user, tasks, busy, onInvite, onDaily, onPromo, onTask, onWheel }: {
  user: User; tasks: { id: number; title: string; description: string; reward: number; requiredGames: number; progress: number; canClaim: boolean; completed: boolean }[]; busy: boolean
  onInvite: () => void; onDaily: () => void; onPromo: (code: string) => void; onTask: (id: number) => void; onWheel: () => void
}) {
  const [code, setCode] = useState('')
  const [view, setView] = useState<'bonuses' | 'achievements' | 'streak'>('bonuses')
  return <div className="screen bonuses-screen">
    <div className="bonus-tabs" role="tablist" aria-label="Разделы бонусов">
      {([['bonuses', 'Бонусы'], ['achievements', 'Достижения'], ['streak', 'Серия']] as const).map(([key, label]) =>
        <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? 'active' : ''} onClick={() => setView(key)}>{label}</button>)}
    </div>
    {view === 'bonuses' ? <>
      <div className="bonus-feature"><div className="bonus-feature-art"><div className="bonus-ring"><BonusGiftArtwork /></div><Sparkles className="sparkle sparkle-one" size={18} /><Sparkles className="sparkle sparkle-two" size={14} /></div><div className="bonus-feature-info"><span className="eyebrow">ЕЖЕДНЕВНЫЙ БОНУС</span><h2>{user.dailyClaimed ? 'Бонус получен!' : 'Заходи каждый день'}</h2><p>{user.dailyClaimed ? 'Следующая награда будет доступна завтра.' : 'Возвращайся ежедневно и увеличивай серию.'}</p><div className="streak-progress">{[1, 2, 3, 4, 5, 6, 7].map((day) => <span className={day <= user.streak ? 'done' : ''} key={day}>{day <= user.streak ? '✓' : day}</span>)}</div><button className={`primary-button ${user.dailyClaimed ? 'secondary-button' : ''}`} onClick={onDaily} disabled={busy || user.dailyClaimed}>{user.dailyClaimed ? 'ПОЛУЧЕНО СЕГОДНЯ' : 'ЗАБРАТЬ БОНУС'} {user.dailyClaimed ? <Check size={15} /> : <Gift size={15} />}</button></div></div>
      <div className="section-heading"><div><p className="eyebrow">ДОПОЛНИТЕЛЬНЫЕ НАГРАДЫ</p><h2>Другие способы</h2></div></div>
      <div className="promo-box"><div className="promo-icon"><Award size={20} /></div><div className="promo-content"><strong>Есть промокод?</strong><span>Активируй код и получи виртуальные монеты.</span><div className="promo-input"><input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="ВВЕДИ КОД" maxLength={32} /><button disabled={!code.trim() || busy} onClick={() => onPromo(code.trim())}>ПОЛУЧИТЬ <ArrowRight size={14} /></button></div></div></div>
      <button className="bonus-wheel-link" onClick={onWheel}>
        <span className="bonus-wheel-art"><img src="/assets/home/coin.png" alt="" /><RotateCw size={17} /></span>
        <span><small>ЕЖЕДНЕВНАЯ НАГРАДА</small><strong>Колесо удачи</strong><small>Испытай удачу в бесплатном спине</small></span>
        <ChevronRight size={19} />
      </button>
      <div className="section-heading"><div><p className="eyebrow">АКТИВНОСТЬ</p><h2>Задания</h2></div></div>
      <div className="task-list">{tasks.length === 0 && <div className="empty-note">Новые задания скоро появятся. Загляни сюда после следующего матча.</div>}{tasks.map((task) => <div className="task-row" key={task.id}><div className="task-medal"><Star size={18} /></div><div className="task-copy"><strong>{task.title}</strong><span>{task.description} · {task.progress}/{task.requiredGames} игр</span></div><div className="task-reward"><span><Coins size={13} /> {task.reward}</span><button disabled={task.completed || !task.canClaim || busy} onClick={() => onTask(task.id)}>{task.completed ? <Check size={16} /> : task.canClaim ? 'ЗАБРАТЬ' : 'ИГРАТЬ'}</button></div></div>)}</div>
      <div className="referral-card"><div className="referral-icon"><Users size={20} /></div><div><span className="eyebrow">ПРИГЛАСИ КОМАНДУ</span><h3>Позови друга</h3><p>Бонус начисляется по правилам программы после первой игры приглашённого.</p></div><button onClick={onInvite}>ПРИГЛАСИТЬ <ArrowRight size={14} /></button></div>
    </> : view === 'achievements' ? <section className="bonus-achievements">
      <div className="section-heading"><div><p className="eyebrow">ТВОИ НАГРАДЫ</p><h2>Достижения</h2></div><span className="small-count">{user.achievements.length} ПОЛУЧЕНО</span></div>
      <AchievementList achievements={user.achievements} />
    </section> : <section className="streak-detail">
      <div className="streak-detail-hero"><div className="streak-detail-icon"><Flame size={36} /></div><span className="eyebrow">ЕЖЕДНЕВНАЯ СЕРИЯ</span><strong>{user.streak} <small>дней</small></strong><p>{user.dailyClaimed ? 'Ты уже получил бонус сегодня. Возвращайся завтра!' : 'Забирай бонус каждый день, чтобы продолжить серию.'}</p></div>
      <div className="streak-progress streak-detail-progress">{[1, 2, 3, 4, 5, 6, 7].map((day) => <span className={day <= user.streak ? 'done' : ''} key={day}>{day <= user.streak ? '✓' : day}</span>)}</div>
      <button className={`primary-button ${user.dailyClaimed ? 'secondary-button' : ''}`} onClick={onDaily} disabled={busy || user.dailyClaimed}>{user.dailyClaimed ? 'БОНУС ПОЛУЧЕН' : 'ЗАБРАТЬ ЕЖЕДНЕВНЫЙ БОНУС'} <Gift size={15} /></button>
    </section>}
  </div>
}

function ProfileScreen({ user, panel, onPanelChange, reduceMotion, onToggleReduceMotion, onCopy }: {
  user: User
  panel: 'menu' | 'profile' | 'history' | 'achievements' | 'settings'
  onPanelChange: (panel: 'menu' | 'profile' | 'history' | 'achievements' | 'settings') => void
  reduceMotion: boolean
  onToggleReduceMotion: () => void
  onCopy: () => void
}) {
  const [referrals, setReferrals] = useState<{ count: number; rewarded: number; rewardPerInvite: number } | null>(null)
  const [referralError, setReferralError] = useState(false)
  useEffect(() => { api.referrals().then(setReferrals).catch(() => setReferralError(true)) }, [])
  const menuEntries: { key: 'profile' | 'history' | 'achievements' | 'settings'; label: string; detail: string; icon: typeof UserRound }[] = [
    { key: 'profile', label: 'Мой профиль', detail: 'Данные игрока и приглашения', icon: UserRound },
    { key: 'history', label: 'История активности', detail: 'Игры и операции с монетами', icon: History },
    { key: 'achievements', label: 'Достижения', detail: `${user.achievements.length} получено`, icon: Medal },
    { key: 'settings', label: 'Настройки', detail: 'Параметры приложения', icon: Settings },
  ]
  return <div className="screen profile-screen">
    <div className="profile-card"><div className="profile-cover"><div className="cover-lines" /><span className="cover-badge"><ShieldCheck size={15} /> ИГРОК FC</span></div><div className="profile-person"><Avatar user={user} size="large" /><div><h2>{user.firstName} {user.lastName}</h2><span>@{user.username ?? 'football_fan'}</span><small>В КОМАНДЕ С {new Date(user.createdAt).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</small></div></div>
      <div className="profile-stat-grid"><div><Wallet size={16} /><strong>{coins(user.balance)}</strong><span>БАЛАНС FC</span></div><div><Goal size={16} /><strong>{user.gamesPlayed}</strong><span>СЫГРАНО ИГР</span></div><div><Trophy size={16} /><strong>{user.achievements.length}</strong><span>НАГРАД</span></div></div>
    </div>
    {panel === 'menu' ? <>
      <div className="profile-menu">{menuEntries.map(({ key, label, detail, icon: Icon }) => <button className="profile-menu-row" key={key} onClick={() => onPanelChange(key)}><span className="profile-menu-icon"><Icon size={19} /></span><span className="profile-menu-copy"><strong>{label}</strong><small>{detail}</small></span><ChevronRight size={18} /></button>)}</div>
      <div className="profile-referral"><div><span className="eyebrow">РЕФЕРАЛЬНАЯ ПРОГРАММА</span><strong>Собери свою команду</strong><span>{referralError ? 'Статистика приглашений временно недоступна.' : referrals ? `Приглашено: ${referrals.count} · наград: ${referrals.rewarded}` : 'Загружаем статистику приглашений…'}</span></div><button onClick={onCopy}><Users size={15} /> ПРИГЛАСИТЬ</button></div>
    </> : <section className="profile-detail-panel">
      <button className="back-link" onClick={() => onPanelChange('menu')}><ArrowLeft size={16} /> В ПРОФИЛЬ</button>
      {panel === 'profile' && <>
        <div className="section-heading"><div><p className="eyebrow">ДАННЫЕ ИГРОКА</p><h2>Мой профиль</h2></div></div>
        <div className="telegram-id"><span>TELEGRAM ID</span><strong>{user.telegramId}</strong></div>
        <div className="telegram-id"><span>ДАТА РЕГИСТРАЦИИ</span><strong>{new Date(user.createdAt).toLocaleDateString('ru-RU')}</strong></div>
        <div className="profile-referral"><div><span className="eyebrow">ТВОЯ РЕФЕРАЛЬНАЯ ССЫЛКА</span><strong>Приглашай друзей</strong><span>{referralError ? 'Статистика приглашений временно недоступна.' : referrals ? `${referrals.rewarded} наград · +${referrals.rewardPerInvite} FC за приглашение` : 'Загружаем статистику приглашений…'}</span></div><button onClick={onCopy}><Users size={15} /> КОПИРОВАТЬ</button></div>
      </>}
      {panel === 'history' && <><div className="section-heading"><div><p className="eyebrow">ПОСЛЕДНИЕ СОБЫТИЯ</p><h2>История активности</h2></div></div><ActivityList activity={user.activity} /></>}
      {panel === 'achievements' && <><div className="section-heading"><div><p className="eyebrow">ТВОИ НАГРАДЫ</p><h2>Достижения</h2></div><span className="small-count">{user.achievements.length} ПОЛУЧЕНО</span></div><AchievementList achievements={user.achievements} /></>}
      {panel === 'settings' && <><div className="section-heading"><div><p className="eyebrow">ПЕРСОНАЛИЗАЦИЯ</p><h2>Настройки</h2></div></div><button className="settings-toggle-row" role="switch" aria-checked={reduceMotion} onClick={onToggleReduceMotion}><span><strong>Уменьшить анимации</strong><small>Отключить декоративные движения в интерфейсе</small></span><i className={reduceMotion ? 'enabled' : ''} /></button><div className="fair-play-note"><ShieldCheck size={18} /><div><strong>Защищённый профиль</strong><span>Вход подтверждается Telegram. Игровые результаты и виртуальный баланс обрабатываются сервером.</span></div></div></>}
    </section>}
  </div>
}

function AchievementList({ achievements }: { achievements: User['achievements'] }) {
  return <div className="achievement-list">{achievements.length ? achievements.map((item) => <div className="achievement-row" key={item.title}><div><Medal size={19} /></div><span><strong>{item.title}</strong><small>{item.description}</small></span><BadgeCheck size={17} /></div>) : <div className="empty-note">Пока нет достижений. Сыграй матч, чтобы получить первую награду.</div>}</div>
}

function ActivityList({ activity }: { activity: User['activity'] }) {
  if (!activity.length) return <div className="empty-note">Активность появится здесь после первой игры.</div>
  return <div className="activity-list">{activity.slice(0, 8).map((item, index) => <div className="activity-row" key={`${item.createdAt}-${index}`}><div className={`activity-icon ${item.amount >= 0 ? 'earned' : 'spent'}`}>{item.amount >= 0 ? <ArrowDownLeft size={16} /> : <Goal size={16} />}</div><div><strong>{item.description}</strong><small>{new Date(item.createdAt).toLocaleString('ru-RU')}</small></div><b className={item.amount >= 0 ? 'positive' : 'negative'}>{item.amount > 0 ? '+' : ''}{coins(item.amount)} FC</b></div>)}</div>
}

function BottomNav({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  const entries: { key: Tab; label: string; icon: typeof Home }[] = [
    { key: 'home', label: 'Главная', icon: Home }, { key: 'games', label: 'Игры', icon: Gamepad2 },
    { key: 'league', label: 'Лига Мира', icon: Trophy }, { key: 'bonuses', label: 'Бонусы', icon: Gift },
    { key: 'profile', label: 'Профиль', icon: UserRound },
  ]
  return <nav className="bottom-nav">{entries.map(({ key, label, icon: Icon }) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => onChange(key)}><span><Icon size={19} strokeWidth={tab === key ? 2.3 : 1.8} /></span><small>{label}</small>{tab === key && <i />}</button>)}</nav>
}

function LoadingScreen({ error, onRetry }: { error?: string; onRetry: () => void }) {
  return <div className="loading-screen"><div className="loading-ball"><GameSymbol symbol="⚽" size={40} /></div><div className="loading-brand">FOOTBALL <b>CHAMPIONS</b></div><p>{error ?? 'Готовим футбольное поле...'}</p>{error && <button className="primary-button" onClick={onRetry}>ПОВТОРИТЬ <ArrowRight size={15} /></button>}</div>
}

function AdminApp() {
  const [authenticated, setAuthenticated] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [data, setData] = useState<{ users: number; games: number; transactions: number; coins: number; projectBalance: number } | null>(null)
  const [users, setUsers] = useState<{ id: number; telegramId: string; firstName: string; balance: number; gamesPlayed: number; blocked: boolean }[]>([])
  const [promos, setPromos] = useState<{ code: string; reward: number; uses: number; maxUses: number; active: boolean }[]>([])
  const [transactions, setTransactions] = useState<{ telegramId: string; amount: number; kind: string; description: string; createdAt: string }[]>([])
  const [referrals, setReferrals] = useState<{ referrals: number; rewarded: number } | null>(null)
  const [promoForm, setPromoForm] = useState({ code: '', reward: '100', maxUses: '100' })
  const [taskForm, setTaskForm] = useState({ title: '', description: '', reward: '50', requiredGames: '1' })
  const [bonus, setBonus] = useState('100')
  const [message, setMessage] = useState('')
  const reload = useCallback(async () => {
    try {
      const [overview, promoList, transactionList, referralStats, userList] = await Promise.all([
        api.adminOverview(), api.adminPromos(), api.adminTransactions(), api.adminReferrals(), api.adminUsers(query),
      ])
      setData(overview); setPromos(promoList.promos); setTransactions(transactionList.transactions); setReferrals(referralStats); setUsers(userList.users)
      setAuthenticated(true)
      setError('')
    } catch (reason) {
      setAuthenticated(false)
      setError(reason instanceof Error ? reason.message : 'Could not load admin data')
    }
  }, [query])
  useEffect(() => { if (authenticated) void reload() }, [authenticated, reload])
  const notify = (text: string) => { setMessage(text); window.setTimeout(() => setMessage(''), 3000) }
  const login = async (event: React.FormEvent) => {
    event.preventDefault()
    try { await api.adminLogin(username, password); setAuthenticated(true); setError('') }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Sign in failed') }
  }
  if (!authenticated) return <main className="admin-login"><div className="admin-login-card"><div className="admin-lock"><LockKeyhole size={21} /></div><p className="eyebrow">FOOTBALL CHAMPIONS</p><h1>Admin sign in</h1><p>Authorized administrators only.</p><form onSubmit={login}><label>Username<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required /></label><label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label>{error && <span className="form-error">{error}</span>}<button className="primary-button">SIGN IN <ArrowRight size={16} /></button></form></div></main>
  const createPromo = async (event: React.FormEvent) => {
    event.preventDefault()
    try { await api.adminCreatePromo(promoForm.code, Number(promoForm.reward), Number(promoForm.maxUses)); setPromoForm({ code: '', reward: '100', maxUses: '100' }); notify('Promo code created'); await reload() }
    catch (reason) { notify(reason instanceof Error ? reason.message : 'Could not create promo') }
  }
  return <div className="admin-shell"><aside className="admin-sidebar"><div className="admin-brand"><div className="brand-mark"><span>FC</span><i /></div><span>FC <b>ADMIN</b></span></div><div className="admin-side-label">WORKSPACE</div><a className="current"><Shield size={16} /> Overview</a><a href="#users"><Users size={16} /> Players</a><a href="#promos"><Gift size={16} /> Promos & tasks</a><a href="#transactions"><Wallet size={16} /> Transactions</a><a href="#refs"><Trophy size={16} /> Referrals</a><div className="admin-side-bottom"><ShieldCheck size={15} /><span>Secure admin session</span></div></aside><main className="admin-main"><header className="admin-header"><div><span className="eyebrow">CONTROL ROOM</span><h1>Dashboard</h1></div><button className="admin-logout" onClick={async () => { try { await api.adminLogout(); setAuthenticated(false) } catch (reason) { notify(reason instanceof Error ? reason.message : 'Sign out failed') } }}><LogOut size={15} /> SIGN OUT</button></header>
    {data && <div className="admin-kpis"><AdminKpi icon={<Users size={18} />} label="TOTAL PLAYERS" value={coins(data.users)} /><AdminKpi icon={<Goal size={18} />} label="GAMES PLAYED" value={coins(data.games)} /><AdminKpi icon={<Wallet size={18} />} label="VIRTUAL COINS" value={coins(data.coins)} /><AdminKpi icon={<HandCoins size={18} />} label="TRANSACTIONS" value={coins(data.transactions)} /><AdminKpi icon={<Coins size={18} />} label="PROJECT BALANCE" value={`${coins(data.projectBalance)} FC`} /></div>}
    <section className="admin-panel" id="users"><div className="admin-panel-heading"><div><span className="eyebrow">PLAYER DIRECTORY</span><h2>Players</h2></div><div className="admin-search"><Search size={16} /><input placeholder="Search Telegram ID" value={query} onChange={(event) => setQuery(event.target.value)} /></div></div><div className="admin-table"><div className="admin-table-head"><span>PLAYER</span><span>TELEGRAM ID</span><span>BALANCE</span><span>GAMES</span><span>STATUS</span><span>ACTION</span></div>{users.map((item) => <div className="admin-table-row" key={item.id}><strong>{item.firstName}</strong><span>{item.telegramId}</span><span>{coins(item.balance)} FC</span><span>{item.gamesPlayed}</span><span className={item.blocked ? 'blocked' : 'status-active'}>{item.blocked ? 'Blocked' : 'Active'}</span><button onClick={async () => { try { await api.adminBlock(item.id); await reload() } catch (reason) { notify(reason instanceof Error ? reason.message : 'Could not update player') } }}>{item.blocked ? 'UNBLOCK' : 'BLOCK'}</button></div>)}</div></section>
    <div className="admin-two-col"><section className="admin-panel" id="promos"><div className="admin-panel-heading"><div><span className="eyebrow">REWARDS</span><h2>Promo codes</h2></div></div><form className="admin-inline-form" onSubmit={createPromo}><input placeholder="CODE" value={promoForm.code} onChange={(event) => setPromoForm({ ...promoForm, code: event.target.value })} required /><input type="number" min="1" placeholder="Coins" value={promoForm.reward} onChange={(event) => setPromoForm({ ...promoForm, reward: event.target.value })} required /><input type="number" min="1" placeholder="Uses" value={promoForm.maxUses} onChange={(event) => setPromoForm({ ...promoForm, maxUses: event.target.value })} required /><button className="primary-button"><Plus size={15} /> ADD</button></form><div className="admin-simple-list">{promos.map((promo) => <div key={promo.code}><strong>{promo.code}</strong><span>{promo.reward} FC</span><small>{promo.uses}/{promo.maxUses} uses</small></div>)}</div><form className="admin-settings-form" onSubmit={async (event) => { event.preventDefault(); try { await api.adminBonus(Number(bonus)); notify('Daily bonus updated') } catch (reason) { notify(reason instanceof Error ? reason.message : 'Could not update') } }}><label>Daily bonus amount</label><input type="number" min="1" value={bonus} onChange={(event) => setBonus(event.target.value)} /><button className="outline-button">SAVE</button></form></section>
    <section className="admin-panel"><div className="admin-panel-heading"><div><span className="eyebrow">ENGAGEMENT</span><h2>Create a task</h2></div></div><form className="admin-task-form" onSubmit={async (event) => { event.preventDefault(); try { await api.adminCreateTask(taskForm.title, taskForm.description, Number(taskForm.reward), Number(taskForm.requiredGames)); setTaskForm({ title: '', description: '', reward: '50', requiredGames: '1' }); notify('Task created') } catch (reason) { notify(reason instanceof Error ? reason.message : 'Could not create task') } }}><label>Task title<input value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} required /></label><label>Description<input value={taskForm.description} onChange={(event) => setTaskForm({ ...taskForm, description: event.target.value })} required /></label><label>Coin reward<input type="number" min="1" value={taskForm.reward} onChange={(event) => setTaskForm({ ...taskForm, reward: event.target.value })} required /></label><label>Required matches<input type="number" min="1" max="1000" value={taskForm.requiredGames} onChange={(event) => setTaskForm({ ...taskForm, requiredGames: event.target.value })} required /></label><button className="primary-button">CREATE TASK <ArrowRight size={15} /></button></form></section></div>
    <section className="admin-panel" id="transactions"><div className="admin-panel-heading"><div><span className="eyebrow">LEDGER</span><h2>Recent transactions</h2></div></div><div className="admin-simple-list">{transactions.slice(0, 12).map((item, index) => <div key={`${item.createdAt}-${index}`}><strong>{item.telegramId}</strong><span>{item.description}</span><small className={item.amount >= 0 ? 'positive' : 'negative'}>{item.amount > 0 ? '+' : ''}{item.amount} FC</small></div>)}</div></section>
    <section className="admin-panel referral-admin" id="refs"><div className="admin-panel-heading"><div><span className="eyebrow">GROWTH</span><h2>Referral performance</h2></div></div><p>{referrals?.referrals ?? 0} invitations · {referrals?.rewarded ?? 0} rewards paid</p></section>
    {message && <div className="toast success">{message}</div>}</main></div>
}

function AdminKpi({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="admin-kpi"><div>{icon}</div><span>{label}</span><strong>{value}</strong></div>
}

export default App




