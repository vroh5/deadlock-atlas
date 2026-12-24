import type {
  ActiveMatch,
  CounterHintView,
  HintItemView,
  ModeKey,
  OverlayLineupPlayer
} from './types'

export interface HeroLookup {
  (heroId: number): { name: string; image: string } | undefined
}

export interface DeriveDeps {
  myAccountId: number
  nowSec?: number
  heroLookup: HeroLookup
}

export interface DerivedLive {
  matchId: number
  startTime: number
  elapsedS: number
  mode: ModeKey
  modeLabel: string
  region: string
  myHeroId: number
  myHeroName: string
  myHeroImage: string
  myTeam: 0 | 1
  allies: OverlayLineupPlayer[]
  enemies: OverlayLineupPlayer[]
  myTeamSouls: number
  enemyTeamSouls: number
  lead: number
  brawl: { mine: number; theirs: number } | null
  spectators: number | null
}

const REGION_LABELS: Record<string, string> = {
  row: 'Rest of World',
  europe: 'Europe',
  se_asia: 'SE Asia',
  s_america: 'South America',
  russia: 'Russia',
  oceania: 'Oceania'
}

export function regionLabel(match: ActiveMatch): string {
  const raw = (match.region_mode_parsed ?? '').toLowerCase()
  if (!raw) return 'Unknown region'
  return REGION_LABELS[raw] ?? raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function modeFromActive(match: ActiveMatch): ModeKey {
  const game = (match.game_mode_parsed ?? '').toLowerCase()
  if (game.includes('brawl')) return 'brawl'
  const mode = (match.match_mode_parsed ?? '').toLowerCase()
  if (mode.includes('unranked')) return 'unranked'
  if (mode.includes('ranked')) return 'ranked'
  return 'unranked'
}

export function modeLabelFromActive(match: ActiveMatch): string {
  const mode = modeFromActive(match)
  if (mode === 'brawl') return 'Street Brawl'
  const raw = match.match_mode_parsed
  if (!raw) return 'Unranked'
  const label = raw.replace(/([a-z])([A-Z])/g, '$1 $2')
  if (mode === 'ranked' && label.toLowerCase() === 'ranked') return 'Ranked'
  return label
}

function teamOfPlayer(p: ActiveMatch['players'][number]): 0 | 1 | null {
  if (p.team === 0 || p.team === 1) return p.team
  if (p.team_parsed === 'Team0') return 0
  if (p.team_parsed === 'Team1') return 1
  return null
}

function resolveSouls(match: ActiveMatch, team: 0 | 1): number {
  const direct = team === 0 ? match.net_worth_team_0 : match.net_worth_team_1
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct
  const stat = match.team_stats?.find((s) => s.team === team)
  if (stat && typeof stat.net_worth === 'number' && Number.isFinite(stat.net_worth)) return stat.net_worth
  return 0
}

/** Find a tracked player's live match inside the active feed and normalise it for the overlay. */
export function deriveLiveMatch(match: ActiveMatch, deps: DeriveDeps): DerivedLive | null {
  const me = match.players?.find((p) => p.account_id === deps.myAccountId)
  if (!me) return null
  const myTeam = teamOfPlayer(me) ?? 0
  const heroOf = (heroId: number | null | undefined) => {
    if (heroId === null || heroId === undefined) return { name: 'Unknown', image: '' }
    return deps.heroLookup(heroId) ?? { name: `Hero ${heroId}`, image: '' }
  }

  const lineup = (team: 0 | 1): OverlayLineupPlayer[] =>
    (match.players ?? [])
      .filter((p) => teamOfPlayer(p) === team)
      .map((p) => {
        const hero = heroOf(p.hero_id)
        return {
          accountId: p.account_id,
          heroId: p.hero_id ?? 0,
          heroName: hero.name,
          heroImage: hero.image,
          isMe: p.account_id === deps.myAccountId,
          abandoned: Boolean(p.abandoned)
        }
      })
      .sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.accountId - b.accountId)

  const myHero = heroOf(me.hero_id)
  const nowSec = deps.nowSec ?? Math.floor(Date.now() / 1000)
  const elapsedS = Math.max(0, nowSec - match.start_time)
  const myTeamSouls = resolveSouls(match, myTeam)
  const enemyTeamSouls = resolveSouls(match, myTeam === 0 ? 1 : 0)
  const mode = modeFromActive(match)
  const brawlMine = match.team_stats?.find((s) => s.team === myTeam)?.brawl_score
  const brawlTheirs = match.team_stats?.find((s) => s.team === (myTeam === 0 ? 1 : 0))?.brawl_score
  const brawl =
    mode === 'brawl' && (typeof brawlMine === 'number' || typeof brawlTheirs === 'number')
      ? { mine: brawlMine ?? 0, theirs: brawlTheirs ?? 0 }
      : null

  return {
    matchId: match.match_id,
    startTime: match.start_time,
    elapsedS,
    mode,
    modeLabel: modeLabelFromActive(match),
    region: regionLabel(match),
    myHeroId: me.hero_id ?? 0,
    myHeroName: myHero.name,
    myHeroImage: myHero.image,
    myTeam,
    allies: lineup(myTeam),
    enemies: lineup(myTeam === 0 ? 1 : 0),
    myTeamSouls,
    enemyTeamSouls,
    lead: myTeamSouls - enemyTeamSouls,
    brawl,
    spectators: typeof match.spectators === 'number' ? match.spectators : null
  }
}

export function winRate(wins: number, matches: number): number {
  if (!matches || matches <= 0) return 0
  return (wins / matches) * 100
}

export interface RawHintInput {
  enemyHeroId: number
  enemyName: string
  enemyImage: string
  /** Wins / matches of the enemy hero against the player's hero. */
  enemyWins: number | null
  enemyMatches: number
  items: HintItemView[]
}

/**
 * Rank counter hints for the overlay: enemies with the biggest edge against the
 * player's hero come first; an enemy is only kept when it is dangerous or we have
 * concrete item suggestions for it.
 */
export function rankHints(raw: RawHintInput[], limit = 3): CounterHintView[] {
  const scored = raw.map((r) => {
    const wr =
      r.enemyWins !== null && r.enemyMatches > 0 ? (r.enemyWins / r.enemyMatches) * 100 : null
    const threat: CounterHintView['threat'] =
      wr !== null && wr >= 53.5 ? 'high' : wr !== null && wr >= 50.5 ? 'medium' : 'low'
    const items = [...r.items]
      .filter((i) => i.matches >= 20 && i.winRate > 0)
      .sort((a, b) => b.winRate - a.winRate || b.matches - a.matches)
      .slice(0, 2)
    return {
      enemyHeroId: r.enemyHeroId,
      enemyName: r.enemyName,
      enemyImage: r.enemyImage,
      enemyWinRate: wr,
      enemyMatches: r.enemyMatches,
      threat,
      items,
      _score: (wr ?? 48) + Math.min(4, Math.log10(Math.max(10, r.enemyMatches)) - 1)
    }
  })
  return scored
    .filter((h) => h.items.length > 0 || (h.enemyWinRate !== null && h.enemyWinRate >= 50))
    .sort((a, b) => b._score - a._score)
    .slice(0, limit)
    .map(({ _score, ...hint }) => hint)
}

/** Compact form-history from match-history rows (newest first). */
export function recentForm(
  matches: Array<{ player_match_outcome?: number | null; match_result?: number | null }>,
  limit = 8
): Array<'W' | 'L'> {
  const out: Array<'W' | 'L'> = []
  if (limit <= 0) return out
  for (const m of matches) {
    const outcome = m.player_match_outcome
    // deadlock-api outcome codes: 0 invalid, 1 win, 2 loss, 3/4 penalized, 5 not scored.
    if (outcome === 1) out.push('W')
    else if (outcome === 2) out.push('L')
    if (out.length >= limit) break
  }
  return out
}
