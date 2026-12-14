import type { Activity, CascadingSlotsConfig, ClusterPaysConfig, Game, PlaySession, Tournament, User, WalletTransaction, WheelStatus, WorldLeagueConfig } from './types'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:5000'

type ApiOptions = {
  method?: string
  body?: unknown
}

async function request<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const data = (await response.json()) as T & { error?: string }
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong')
  return data
}

export const api = {
  login: (initData: string, startParam: string, devMode: boolean) =>
    request('/api/auth/telegram', {
      method: 'POST',
      body: {
        initData,
        startParam,
        ...(devMode ? { devUser: { id: '10001', first_name: 'Alex', username: 'captain' } } : {}),
      },
    }),
  me: async () => (await request<{ user: User }>('/api/me')).user,
  games: async () => (await request<{ games: Game[] }>('/api/games')).games,
  clusterPaysConfig: async () =>
    (await request<{ clusterPays: ClusterPaysConfig }>('/api/games/cluster-pays/config')).clusterPays,
  cascadingSlotsConfig: async () =>
    (await request<{ cascadingSlots: CascadingSlotsConfig }>('/api/games/cascading-slots/config')).cascadingSlots,
  worldLeagueConfig: async () =>
    (await request<{ worldLeague: WorldLeagueConfig }>('/api/games/world-league/config')).worldLeague,
  play: async (slug: string, bet: number, choice?: unknown) =>
    (await request<{ session: PlaySession }>(`/api/games/${slug}/play`, {
      method: 'POST',
      body: { bet, choice, idempotencyKey: crypto.randomUUID() },
    })).session,
  startGame: async (slug: string, bet: number, choice?: unknown) =>
    (await request<{ session: PlaySession }>(`/api/games/${slug}/start`, {
      method: 'POST',
      body: { bet, choice, idempotencyKey: crypto.randomUUID() },
    })).session,
  gameAction: async (sessionId: number, action: string, choice?: unknown) =>
    (await request<{ session: PlaySession }>(`/api/game-sessions/${sessionId}/action`, {
      method: 'POST',
      body: { action, choice, actionKey: crypto.randomUUID() },
    })).session,
  gameSession: async (sessionId: number) =>
    (await request<{ session: PlaySession }>(`/api/game-sessions/${sessionId}`)).session,
  activeGames: async () =>
    (await request<{ sessions: PlaySession[] }>('/api/games/active')).sessions,
  wallet: async () => request<{ balance: number; transactions: WalletTransaction[] }>('/api/wallet'),
  wheel: async () => request<WheelStatus>('/api/wheel'),
  spinWheel: () => request<{ segment: string; reward: number; balance: number }>('/api/wheel/spin', { method: 'POST', body: {} }),
  history: async () => (await request<{ history: { game: string; bet: number; payout: number; result: Record<string, unknown>; createdAt: string }[] }>('/api/games/history')).history,
  dailyBonus: () => request<{ award: number; balance: number; streak: number }>('/api/bonus/daily', { method: 'POST', body: {} }),
  activatePromo: (code: string) => request<{ award: number; balance: number }>('/api/promos/activate', { method: 'POST', body: { code } }),
  tasks: async () => (await request<{ tasks: { id: number; title: string; description: string; reward: number; requiredGames: number; progress: number; canClaim: boolean; completed: boolean }[] }>('/api/tasks')).tasks,
  claimTask: (id: number) => request<{ award: number; balance: number }>(`/api/tasks/${id}/claim`, { method: 'POST', body: {} }),
  referrals: () => request<{ count: number; rewarded: number; rewardPerInvite: number; referralCode: string }>('/api/referrals'),
  tournaments: async () => (await request<{ tournaments: Tournament[] }>('/api/tournaments')).tournaments,
  joinTournament: (slug: string) => request<{ joined: boolean }>(`/api/tournaments/${slug}/join`, { method: 'POST', body: {} }),
  adminLogin: (username: string, password: string) => request('/api/admin/login', { method: 'POST', body: { username, password } }),
  adminLogout: () => request('/api/admin/logout', { method: 'POST', body: {} }),
  adminOverview: () => request<{ users: number; games: number; transactions: number; coins: number; projectBalance: number }>('/api/admin/overview'),
  adminUsers: (telegramId: string) => request<{ users: { id: number; telegramId: string; firstName: string; balance: number; gamesPlayed: number; blocked: boolean }[] }>(`/api/admin/users?telegramId=${encodeURIComponent(telegramId)}`),
  adminBlock: (id: number) => request<{ blocked: boolean }>(`/api/admin/users/${id}/block`, { method: 'POST', body: {} }),
  adminPromos: () => request<{ promos: { code: string; reward: number; uses: number; maxUses: number; active: boolean }[] }>('/api/admin/promos'),
  adminCreatePromo: (code: string, reward: number, maxUses: number) => request('/api/admin/promos', { method: 'POST', body: { code, reward, maxUses } }),
  adminTransactions: () => request<{ transactions: (Activity & { telegramId: string })[] }>('/api/admin/transactions'),
  adminBonus: (amount: number) => request('/api/admin/settings/daily-bonus', { method: 'PUT', body: { amount } }),
  adminCreateTask: (title: string, description: string, reward: number, requiredGames: number) => request('/api/admin/tasks', { method: 'POST', body: { title, description, reward, requiredGames } }),
  adminReferrals: () => request<{ referrals: number; rewarded: number }>('/api/admin/referrals'),
}
