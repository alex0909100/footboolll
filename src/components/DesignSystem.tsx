import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { ArrowRight, CircleDot, Coins, Flame, Gift, Goal, Hand, Medal, Shirt, Target, Trophy, Wind, Zap } from 'lucide-react'

export function PrimaryButton({ className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`primary-button ${className}`.trim()} {...props}>{children}</button>
}

export function SectionHeader({ eyebrow, title, actionLabel, onAction, className }: {
  eyebrow: string
  title: string
  actionLabel?: string
  onAction?: () => void
  className?: string
}) {
  return <div className={`section-heading ${className ?? ''}`.trim()}>
    <div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div>
    {actionLabel && onAction && <button className="text-button" onClick={onAction}>{actionLabel}<ArrowRight size={16} /></button>}
  </div>
}

export function BalanceCard({ balance, onGetCoins }: { balance: number; onGetCoins: () => void }) {
  return <section className="balance-card" aria-label="Баланс виртуальных монет">
    <div className="balance-card-icon"><Coins size={22} /></div>
    <div className="balance-card-copy"><span>БАЛАНС ВИРТУАЛЬНЫХ МОНЕТ</span><strong>{new Intl.NumberFormat('ru-RU').format(balance)} <small>FC</small></strong></div>
    <PrimaryButton className="balance-action" onClick={onGetCoins}><Gift size={16} /> БОНУС</PrimaryButton>
  </section>
}

export function DailyBonusCard({ claimed, reward, busy, onClaim }: {
  claimed: boolean
  reward: number
  busy: boolean
  onClaim: () => void
}) {
  return <section className={`daily-bonus-card ${claimed ? 'claimed' : ''}`}>
    <div className="bonus-card-icon"><Gift size={19} /></div>
    <div className="bonus-card-copy"><span>ЕЖЕДНЕВНЫЙ БОНУС</span><strong>{claimed ? 'Получен' : `+${reward} монет`}</strong></div>
    <PrimaryButton className="bonus-card-action" onClick={onClaim} disabled={busy || claimed} aria-label={claimed ? 'Ежедневный бонус уже получен' : 'Получить ежедневный бонус'}>
      {claimed ? 'ГОТОВО' : 'ЗАБРАТЬ'}
    </PrimaryButton>
  </section>
}

export function StreakCard({ days }: { days: number }) {
  return <section className="streak-card">
    <div className="streak-card-icon"><Flame size={19} /></div>
    <div className="bonus-card-copy"><span>СЕРИЯ ВХОДОВ</span><strong>День {Math.min(days, 7)} из 7</strong></div>
    <div className="streak-dots" aria-hidden="true">{Array.from({ length: 7 }, (_, index) => <i className={index < days ? 'complete' : ''} key={index} />)}</div>
  </section>
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="empty-state"><span className="empty-state-mark"><Coins size={20} /></span><strong>{title}</strong><p>{description}</p></div>
}

export function GameCardSkeleton() {
  return <div className="game-card-skeleton" role="status" aria-label="Загрузка игры">
    <span className="skeleton-line short" /><span className="skeleton-art" /><span className="skeleton-line" />
  </div>
}

export function TournamentCardSkeleton() {
  return <div className="tournament-skeleton" role="status" aria-label="Загрузка турнира">
    <span className="skeleton-art" /><span className="skeleton-line" /><span className="skeleton-line short" />
  </div>
}

export function DivisionBadge({ division }: { division: string }) {
  const labels: Record<string, string> = {
    Bronze: 'Бронза',
    Silver: 'Серебро',
    Gold: 'Золото',
    Elite: 'Элита',
    'Champions League': 'Лига чемпионов',
  }
  return <span className={`division-badge ${division.toLowerCase().replace(/\s+/g, '-')}`}>{labels[division] ?? division}</span>
}

export function GameSymbol({ symbol, size = 42 }: { symbol: string; size?: number }) {
  const iconProps = { size, strokeWidth: 1.8 }
  switch (symbol) {
    case '⚽': return <CircleDot className="game-symbol" {...iconProps} />
    case '🏆': return <Trophy className="game-symbol gold" {...iconProps} />
    case '🥇':
    case '🏅': return <Medal className="game-symbol gold" {...iconProps} />
    case '🥅': return <Goal className="game-symbol" {...iconProps} />
    case '🧤': return <Hand className="game-symbol" {...iconProps} />
    case '👕': return <Shirt className="game-symbol" {...iconProps} />
    case '💥': return <Zap className="game-symbol gold" {...iconProps} />
    case '🎯': return <Target className="game-symbol" {...iconProps} />
    case '🌀': return <Wind className="game-symbol" {...iconProps} />
    default: return <span className="game-symbol-text">{symbol}</span>
  }
}

export function GameArtwork({ slug, variant = 'card' }: { slug: string; variant?: 'card' | 'hero' }) {
  const gradientId = useId()
  const gameArt = (() => {
    switch (slug) {
      case 'football-slots':
        return <g><rect x="61" y="40" width="118" height="82" rx="12" /><path d="M101 41v80m39-80v80" /><circle cx="81" cy="80" r="13" /><path d="m81 72 5 4-2 7h-6l-2-7zm39 0 5 4-2 7h-6l-2-7zm39 0 5 4-2 7h-6l-2-7z" /></g>
      case 'penalty-shootout':
        return <g><path d="M58 111V52h124v59M58 71h124M89 52v59m31-59v59m31-59v59M58 91h124" /><circle cx="119" cy="124" r="12" /><path d="M119 112c-17-24 13-38 28-49" /></g>
      case 'lucky-ball':
        return <g><ellipse cx="120" cy="80" rx="82" ry="31" transform="rotate(-24 120 80)" /><ellipse cx="120" cy="80" rx="64" ry="23" transform="rotate(32 120 80)" /><circle cx="120" cy="80" r="26" /><path d="m120 69 10 7-4 12h-12l-4-12z" /><circle cx="181" cy="51" r="5" /></g>
      case 'golden-cup':
        return <g className="gold-art"><path d="M83 47h74v23c0 25-16 42-37 42S83 95 83 70zM83 58H64v10c0 19 10 29 27 30m66-40h19v10c0 19-10 29-27 30m-29 14v16m-20 0h40" /><path d="m120 57 4 8 9 1-7 6 2 9-8-4-8 4 2-9-7-6 9-1z" /></g>
      case 'match-predictor':
        return <g><rect x="52" y="45" width="136" height="70" rx="12" /><circle cx="78" cy="80" r="13" /><circle cx="162" cy="80" r="13" /><path d="M78 75v10m-5-5h10m74 0h10m-5-5v10M105 67h30m-30 13h20m-20 13h30" /><path d="M120 45v70" strokeDasharray="4 6" /></g>
      case 'golden-goal':
        return <g className="gold-art"><path d="M49 78h142m-142 0h15m17 0h13m19 0h13m19 0h13m19 0h13m17 0h15" strokeDasharray="4 7" /><circle cx="150" cy="77" r="25" /><path d="m150 67 9 6-3 11h-12l-3-11z" /><path d="M73 105V51m94 54V51" /></g>
      case 'football-cards':
        return <g><g transform="rotate(-13 92 81)"><rect x="65" y="39" width="52" height="80" rx="8" /><path d="m91 65 4 7 8 1-6 5 2 8-8-4-7 4 1-8-6-5 8-1z" /></g><g transform="rotate(13 146 81)"><rect x="123" y="39" width="52" height="80" rx="8" /><circle cx="149" cy="78" r="14" /><path d="m149 68 8 6-3 9h-10l-3-9z" /></g></g>
      case 'super-striker':
        return <g><circle cx="152" cy="69" r="44" /><circle cx="152" cy="69" r="29" /><circle cx="152" cy="69" r="12" className="gold-art" /><circle cx="81" cy="112" r="13" /><path d="M92 104 119 83m-10 0 10 0v10" /><path d="M48 128h143" strokeDasharray="4 7" /></g>
      default:
        return <g><circle cx="120" cy="80" r="40" /><path d="m120 64 14 10-5 17h-18l-5-17z" /></g>
    }
  })()

  return <svg className={`game-artwork ${variant}`} viewBox="0 0 240 160" fill="none" aria-hidden="true">
    <defs><radialGradient id={gradientId}><stop stopColor="#20D66B" stopOpacity=".2" /><stop offset="1" stopColor="#20D66B" stopOpacity="0" /></radialGradient></defs>
    <ellipse className="art-glow" cx="120" cy="80" rx="100" ry="72" fill={`url(#${gradientId})`} />
    <g className="art-lines" strokeLinecap="round" strokeLinejoin="round">{gameArt}</g>
    <path className="art-ground" d="M37 139h166" strokeLinecap="round" />
  </svg>
}

export function PopularGameArtwork({ slug }: { slug: string }) {
  const id = useId()
  const gold = `gold-${id}`
  const glass = `glass-${id}`
  const ball = `ball-${id}`
  let artwork: ReactNode

  switch (slug) {
    case 'luxe-slots':
      artwork = <g className="slots-art">
        <rect x="28" y="34" width="124" height="87" rx="12" fill={`url(#${glass})`} stroke={`url(#${gold})`} strokeWidth="5" />
        <path d="M52 35v85m25-85v85m25-85v85m25-85v85M29 63h122M29 92h122" stroke="#d7ae43" strokeWidth="2" />
        <circle cx="40" cy="49" r="5" fill="#f3f4e7" /><circle cx="65" cy="77" r="8" fill="#f3f4e7" />
        <path d="m89 68 8 8-8 9-8-9z" fill="#f5c542" /><path d="M115 69h16v16h-16z" fill="#2fbc60" />
        <path d="m40 97 5 9h-10z" fill="#f5c542" /><circle cx="90" cy="105" r="6" fill="#f3f4e7" />
      </g>
      break
    case 'egypt-treasures':
      artwork = <g className="egypt-slots-art">
        <rect x="25" y="35" width="132" height="86" rx="11" fill="#13241a" stroke={`url(#${gold})`} strokeWidth="4" />
        <path d="M51 36v83m26-83v83m26-83v83m26-83v83M26 63h130M26 92h130" stroke="#cda33d" strokeWidth="2" />
        <circle cx="39" cy="49" r="7" fill={`url(#${ball})`} /><path d="m64 44 8 10H56z" fill="#f5c542" />
        <path d="m90 43 9 10-9 10-9-10z" fill="#f5f4e8" /><path d="M111 45h18v15h-18z" fill="#31c56a" />
        <path d="m143 45 4 5 6 1-5 4 1 6-6-3-5 3 1-6-5-4 6-1z" fill="#ffe36b" />
        <path d="m40 72 8 9-8 9-8-9z" fill="#f5c542" /><circle cx="65" cy="81" r="7" fill="#eff3e9" />
        <path d="M82 73h17v16H82z" fill="#31c56a" /><path d="m117 72 8 9-8 9-8-9z" fill="#f5c542" />
      </g>
      break
    case 'crash':
      artwork = <g className="crash-art">
        <path d="M35 113h128M41 109V82h31V67h30V50h29V37h27" fill="none" stroke="#47df7c" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="m130 43 28-14 3 30" fill="none" stroke="#f5c542" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="103" cy="66" r="14" fill={`url(#${ball})`} stroke="#fff" strokeWidth="2" /><path d="m103 59 6 5-2 7h-8l-2-7z" fill="#14231a" />
      </g>
      break
    case 'blackjack':
      artwork = <g className="blackjack-art">
        <g transform="rotate(-13 78 80)"><rect x="48" y="34" width="63" height="91" rx="9" fill="#f6f1dc" stroke="#e0c250" strokeWidth="3" /><text x="58" y="59" fill="#16341f" fontSize="18" fontWeight="800">A</text><circle cx="80" cy="83" r="14" fill="#1b9a4f" /></g>
        <g transform="rotate(12 128 78)"><rect x="99" y="29" width="63" height="91" rx="9" fill="#f6f1dc" stroke="#e0c250" strokeWidth="3" /><text x="110" y="54" fill="#16341f" fontSize="18" fontWeight="800">K</text><path d="m130 65 15 13-15 13-15-13z" fill="#d64a42" /></g>
      </g>
      break
    case 'mines':
      artwork = <g className="mines-art">
        <rect x="40" y="28" width="105" height="105" rx="11" fill="#111a13" stroke="#4cd676" strokeWidth="3" />
        {Array.from({ length: 25 }, (_, index) => {
          const x = 47 + index % 5 * 19
          const y = 35 + Math.floor(index / 5) * 19
          return <g key={index}><rect x={x} y={y} width="15" height="15" rx="3" fill={index === 7 || index === 18 ? '#a92b26' : '#263c2c'} stroke={index === 7 || index === 18 ? '#f5c542' : '#4d7657'} strokeWidth="1.5" />{(index === 7 || index === 18) && <circle cx={x + 7.5} cy={y + 7.5} r="3" fill="#ffe36b" />}</g>
        })}
      </g>
      break
    case 'dice':
      artwork = <g className="dice-art">
        <g transform="rotate(-12 94 78)"><rect x="44" y="29" width="101" height="101" rx="20" fill={`url(#${glass})`} stroke={`url(#${gold})`} strokeWidth="5" />
          {[0, 1, 2, 3, 4].map((index) => <circle key={index} cx={index < 3 ? 70 + index * 24 : index === 3 ? 70 : 118} cy={index === 0 || index === 2 ? 55 : index === 1 ? 80 : 105} r="7" fill="#f5f3df" />)}
        </g><path d="M155 45h24m-12-12v24" stroke="#46d76e" strokeWidth="4" strokeLinecap="round" />
      </g>
      break
    case 'rock-paper-scissors':
      artwork = <g className="rps-art">
        <circle cx="88" cy="78" r="42" fill="#f2f2e7" stroke="#e3c453" strokeWidth="4" /><path d="m88 60 14 10-5 17H79l-5-17z" fill="#16241a" />
        <path d="M127 53c15-15 34-7 32 7l-6 39c-2 11-13 18-25 16l-22-3 5-26 13-33z" fill="#d2a878" stroke="#fff1d2" strokeWidth="3" />
        <path d="m137 72 4-23m8 25 8-21m-23 42 17 2" stroke="#f8dfbf" strokeWidth="6" strokeLinecap="round" />
      </g>
      break
    case 'turtle-race':
      artwork = <g className="race-art">
        <path d="M35 45h126M35 77h126M35 109h126" stroke="#88a68b" strokeOpacity=".7" strokeWidth="2" strokeDasharray="5 6" />
        <path d="M145 35v89m8-89v89" stroke="#f5c542" strokeWidth="4" />
        <circle cx="63" cy="45" r="12" fill="#e24f42" stroke="#ffe0a6" strokeWidth="3" /><circle cx="95" cy="77" r="12" fill="#378bd1" stroke="#e2f1ff" strokeWidth="3" />
        <circle cx="124" cy="109" r="12" fill="#f2c743" stroke="#fff1b1" strokeWidth="3" /><path d="m60 42 6 3-2 7h-7l-2-7z" fill="#17231a" />
      </g>
      break
    case 'minedrop':
      artwork = <g className="drop-art">
        <path d="M90 27v18m-36 12 36 18 36-18M43 91l47 23 47-23" fill="none" stroke="#8cc69a" strokeWidth="3" strokeDasharray="4 5" />
        <path d="m90 43 9 11H81zM54 55l8 9H46zM126 55l8 9h-16zM43 91l8 9H35zM90 91l8 9H82zM137 91l8 9h-18z" fill="#f5c542" />
        <circle cx="90" cy="75" r="10" fill={`url(#${ball})`} stroke="#fff" strokeWidth="2" /><path d="M43 124h94" stroke="#41d56e" strokeWidth="5" strokeLinecap="round" />
      </g>
      break
    case 'slon-poker':
      artwork = <g className="poker-art">
        <ellipse cx="93" cy="83" rx="68" ry="43" fill="#123d29" stroke="#e1c04d" strokeWidth="5" />
        <ellipse cx="93" cy="83" rx="55" ry="31" fill="none" stroke="#58b976" strokeWidth="2" strokeDasharray="5 4" />
        <g transform="rotate(-12 76 73)"><rect x="59" y="52" width="36" height="49" rx="5" fill="#f5f0d9" /><text x="68" y="73" fill="#164326" fontSize="15" fontWeight="800">A</text></g>
        <g transform="rotate(12 106 73)"><rect x="91" y="52" width="36" height="49" rx="5" fill="#f5f0d9" /><text x="99" y="73" fill="#b63a33" fontSize="15" fontWeight="800">K</text></g>
        <circle cx="149" cy="39" r="15" fill="#d9483e" stroke="#ffd875" strokeWidth="3" /><circle cx="149" cy="39" r="8" fill="none" stroke="#fff1b0" strokeWidth="2" />
      </g>
      break
    case 'football-slots':
      artwork = <g className="slots-art">
        <path d="M58 48 90 27l32 21" fill="none" stroke={`url(#${gold})`} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="34" y="47" width="112" height="76" rx="12" fill={`url(#${glass})`} stroke={`url(#${gold})`} strokeWidth="5" />
        <rect x="44" y="57" width="92" height="54" rx="7" fill="#06150d" stroke="#f6d553" strokeWidth="2" />
        <path d="M74 58v52m32-52v52" stroke="#d4aa38" strokeWidth="2" />
        <circle cx="59" cy="83" r="13" fill="#f3f4e7" stroke="#fff4b7" strokeWidth="2" />
        <path d="m59 75 7 5-3 9h-8l-3-9z" fill="#15241a" />
        <circle cx="90" cy="83" r="13" fill="#f3f4e7" stroke="#fff4b7" strokeWidth="2" />
        <path d="m90 75 7 5-3 9h-8l-3-9z" fill="#15241a" />
        <circle cx="121" cy="83" r="13" fill="#f3f4e7" stroke="#fff4b7" strokeWidth="2" />
        <path d="m121 75 7 5-3 9h-8l-3-9z" fill="#15241a" />
        <path d="M74 124h32" stroke="#ffe46b" strokeWidth="5" strokeLinecap="round" />
        <path d="m90 20 4 7 8 1-6 5 2 8-8-4-7 4 2-8-6-5 8-1z" fill="#ffe36b" />
      </g>
      break
    case 'penalty-shootout':
      artwork = <g className="penalty-art">
        <path d="M43 32v63h94V32" fill="#102c31" fillOpacity=".42" stroke="#eef8f0" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M43 52h94M66 33v61m24-61v61m24-61v61M44 74h92" stroke="#c1dfdf" strokeOpacity=".58" strokeWidth="1.5" />
        <path d="M81 86c8-20 21-27 38-25" fill="none" stroke="#bce3e4" strokeDasharray="3 5" strokeWidth="2" />
        <circle cx="122" cy="61" r="7" fill="#f9faf5" stroke="#fff" strokeWidth="2" />
        <path d="M72 109c-6-12-5-25 2-32 5-5 13-5 17 1 4 5 2 12-1 18l12 9-5 7-20-4z" fill="#eaf4ef" stroke="#fff" strokeWidth="1.5" />
        <path d="m76 78-8 9m18-9 9 8" stroke="#f0c845" strokeWidth="5" strokeLinecap="round" />
        <circle cx="127" cy="112" r="10" fill={`url(#${ball})`} stroke="#fff" strokeWidth="1.5" />
        <path d="m127 107 4 3-2 5h-5l-2-5z" fill="#15241a" />
      </g>
      break
    case 'lucky-ball':
      artwork = <g className="roulette-art">
        <circle cx="90" cy="76" r="54" fill="#110d08" stroke={`url(#${gold})`} strokeWidth="6" />
        <circle cx="90" cy="76" r="46" fill="#162019" stroke="#d6aa39" strokeWidth="2" />
        <circle cx="90" cy="76" r="37" fill="none" stroke="#41d955" strokeWidth="8" strokeDasharray="8 3" />
        <circle cx="90" cy="76" r="27" fill="#a92a18" stroke="#f0bb42" strokeWidth="2" />
        <circle cx="90" cy="76" r="17" fill="#f3ce55" stroke="#fff2a1" strokeWidth="2" />
        <circle cx="90" cy="76" r="9" fill="#eef0df" stroke="#1b2418" strokeWidth="2" />
        <path d="m90 70 5 4-2 7h-6l-2-7z" fill="#15241a" />
        <path d="m142 29 5 10 11 2-8 7 2 11-10-5-9 5 2-11-8-7 11-2z" fill="#ffe16b" />
        <circle cx="49" cy="43" r="3" fill="#fff3a7" /><circle cx="135" cy="108" r="3" fill="#fff3a7" />
      </g>
      break
    case 'golden-cup':
      artwork = <g className="cup-art">
        <path d="M55 35h70v27c0 24-14 40-35 40S55 86 55 62z" fill={`url(#${gold})`} stroke="#fff0a0" strokeWidth="3" />
        <path d="M55 44H38v12c0 17 9 26 24 27m63-39h17v12c0 17-9 26-24 27" fill="none" stroke="#f3cf53" strokeWidth="8" strokeLinecap="round" />
        <path d="m90 43 5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" fill="#fff4b4" />
        <path d="M82 102h16v13H82z" fill="#dcae35" /><rect x="69" y="114" width="42" height="9" rx="4" fill={`url(#${gold})`} />
        <path d="M45 121c-13-15-13-30-4-42m14 42c-11-14-10-26-3-37m97 37c13-15 13-30 4-42m-14 42c11-14 10-26 3-37" fill="none" stroke="#e6c448" strokeWidth="3" strokeLinecap="round" />
        <path d="m35 92 8 2 2 8m16 0 7 2 1 8m48-10 7-2 1-8m10 18 2-8 8-2" fill="none" stroke="#f4d45a" strokeWidth="2" />
      </g>
      break
    case 'match-predictor':
      artwork = <g className="predictor-art">
        <path d="M37 44h43l13 12-10 14v45H45V70L35 56z" fill="#153f2a" stroke="#65de87" strokeWidth="3" strokeLinejoin="round" />
        <path d="M137 44h43l13 12-10 14v45h-38V70l-10-14z" fill="#443617" stroke="#f1ca4e" strokeWidth="3" strokeLinejoin="round" />
        <path d="m54 45 14 12 14-12m55 0 14 12 14-12" fill="none" stroke="#c6f4ce" strokeWidth="3" />
        <circle cx="68" cy="82" r="13" fill="#f3ce55" /><path d="M66 74v16m-7-8h18" stroke="#1b271c" strokeWidth="3" />
        <circle cx="168" cy="82" r="13" fill="#eef1e8" /><path d="m168 75 6 4-2 7h-8l-2-7z" fill="#1b271c" />
        <path d="M103 74h24m-19 10h14m-9 10h4" stroke="#fff1a7" strokeWidth="3" strokeLinecap="round" />
      </g>
      break
    case 'golden-goal':
      artwork = <g className="golden-goal-art">
        <path d="M103 52h63v51h-63z" fill="#0b1c12" stroke="#e9e9d8" strokeWidth="4" />
        <path d="M119 53v49m16-49v49m16-49v49m-47-33h63m-63 17h63" stroke="#b8d5be" strokeOpacity=".6" strokeWidth="1.5" />
        <circle cx="75" cy="78" r="31" fill="#18241a" stroke={`url(#${gold})`} strokeWidth="5" />
        <path d="M75 58v20l14 9" fill="none" stroke="#fff0a0" strokeWidth="4" strokeLinecap="round" />
        <path d="M66 57a22 22 0 0 1 18 0" fill="none" stroke="#f3cd4e" strokeWidth="4" strokeLinecap="round" />
        <circle cx="147" cy="117" r="13" fill={`url(#${ball})`} stroke="#fff" strokeWidth="2" />
        <path d="m147 111 5 4-2 7h-6l-2-7z" fill="#15241a" />
      </g>
      break
    case 'football-cards':
      artwork = <g className="cards-art">
        <g transform="rotate(-16 67 83)"><rect x="43" y="37" width="48" height="82" rx="8" fill="#1b3c2b" stroke="#6fe48e" strokeWidth="3" /><path d="m67 61 5 9 10 2-7 7 2 10-10-5-9 5 2-10-7-7 10-2z" fill="#f2cc4d" /></g>
        <g transform="rotate(1 116 78)"><rect x="92" y="29" width="48" height="84" rx="8" fill="#252c21" stroke="#f0cf51" strokeWidth="3" /><circle cx="116" cy="70" r="13" fill={`url(#${ball})`} /><path d="m116 63 6 4-2 7h-8l-2-7z" fill="#15241a" /><path d="M103 94h26" stroke="#8fe79f" strokeWidth="3" strokeLinecap="round" /></g>
        <g transform="rotate(15 164 83)"><rect x="140" y="37" width="48" height="82" rx="8" fill="#223339" stroke="#82c7ee" strokeWidth="3" /><path d="m164 60 5 10 10 1-7 7 2 10-10-5-9 5 2-10-7-7 10-1z" fill="#c4e7f4" /></g>
      </g>
      break
    case 'super-striker':
      artwork = <g className="striker-art">
        <path d="M48 33v73h117V33" fill="#102c31" fillOpacity=".42" stroke="#f2f4e9" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M48 56h117M77 34v71m29-71v71m29-71v71M49 81h115" stroke="#c1dfdf" strokeOpacity=".58" strokeWidth="1.5" />
        <circle cx="137" cy="52" r="19" fill="none" stroke="#f3cc4e" strokeWidth="4" /><circle cx="137" cy="52" r="8" fill="#f3cc4e" />
        <path d="m83 121 23-19 16-14" fill="none" stroke="#ffe46b" strokeWidth="4" strokeDasharray="4 5" strokeLinecap="round" />
        <circle cx="74" cy="119" r="14" fill={`url(#${ball})`} stroke="#fff" strokeWidth="2" />
        <path d="m74 112 6 4-2 8h-8l-2-8z" fill="#15241a" />
      </g>
      break
    default:
      artwork = <g><circle cx="90" cy="76" r="42" fill={`url(#${ball})`} stroke="#fff" strokeWidth="3" /><path d="m90 62 12 9-5 15H83l-5-15z" fill="#15241a" /></g>
  }

  return <svg className="popular-game-art" viewBox="0 0 180 140" aria-hidden="true">
    <defs>
      <linearGradient id={gold} x1="25" y1="30" x2="150" y2="125" gradientUnits="userSpaceOnUse"><stop stopColor="#fff27b" /><stop offset=".35" stopColor="#f4c432" /><stop offset=".68" stopColor="#b87810" /><stop offset="1" stopColor="#ffe979" /></linearGradient>
      <linearGradient id={glass} x1="40" y1="50" x2="140" y2="120" gradientUnits="userSpaceOnUse"><stop stopColor="#285d32" /><stop offset="1" stopColor="#06160c" /></linearGradient>
      <radialGradient id={ball} cx="0" cy="0" r="1" gradientTransform="matrix(22 29 -29 22 80 67)" gradientUnits="userSpaceOnUse"><stop stopColor="#fff" /><stop offset=".68" stopColor="#d7dfd4" /><stop offset="1" stopColor="#637367" /></radialGradient>
      <radialGradient id={`${id}-glow`} cx="0" cy="0" r="1" gradientTransform="matrix(0 60 -75 0 90 70)" gradientUnits="userSpaceOnUse"><stop stopColor="#34e44e" stopOpacity=".28" /><stop offset="1" stopColor="#34e44e" stopOpacity="0" /></radialGradient>
    </defs>
    <ellipse cx="90" cy="74" rx="78" ry="61" fill={`url(#${id}-glow)`} />
    {artwork}
  </svg>
}
