export type Game = {
  slug: string
  title: string
  description: string
  minBet: number
  maxBet: number
}

export type Activity = {
  amount: number
  kind: string
  description: string
  createdAt: string
}

export type User = {
  telegramId: string
  firstName: string
  lastName: string
  username: string | null
  photoUrl: string | null
  balance: number
  gamesPlayed: number
  streak: number
  createdAt: string
  dailyClaimed: boolean
  referralCode: string
  referralCount: number
  achievements: { title: string; description: string }[]
  activity: Activity[]
}

export type PlaySession = {
  id: number
  game: string
  bet: number
  payout: number
  net: number
  result: Record<string, JsonValue>
  balance: number
  status: 'active' | 'completed'
}

export type ClusterPaysConfig = {
  rows: number
  columns: number
  minimumCluster: number
  jackpotDisplay: number
  symbols: { id: string; label: string; payoutMultiplier: number }[]
  sizeMultipliers: { count: number; multiplier: number }[]
}

export type CascadingSlotsConfig = {
  rows: number
  columns: number
  jackpotDisplay: number
  maxCascades: number
  maxMultiplier: number
  paylines: number[][]
  symbols: {
    id: string
    label: string
    payouts: { count: number; multiplier: number }[]
  }[]
}

export type WorldLeagueConfig = {
  jackpotChance: number
  jackpotBank: number
  teams: { name: string; winChance: number; multiplier: number }[]
}

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

export type WalletTransaction = {
  amount: number
  kind: string
  description: string
  createdAt: string
}

export type WheelStatus = {
  available: boolean
  lastSpin: { segment: string; reward: number } | null
  segments: { id: string; label: string; reward: number }[]
}

export type Tournament = {
  slug: string
  title: string
  description: string
  prize: number
  endsAt: string
  joined: boolean
  participants: number
  position: number | null
  leaderboard: { rank: number; firstName: string; score: number; isYou: boolean }[]
}
