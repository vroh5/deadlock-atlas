// Counter picker logic: shop-item filter, threat tags from hero abilities,
// counter tags from item text, and the early / mid / late pick planner.
// Data always comes from the Deadlock API; nothing here hardcodes an item id,
// name or hero. All tags are computed by keyword rules over API text.

export type ThreatKey = 'bullet' | 'spirit' | 'healing' | 'mobility' | 'stuns'
export const THREAT_KEYS: ThreatKey[] = ['bullet', 'spirit', 'healing', 'mobility', 'stuns']

export const THREAT_LABEL: Record<ThreatKey, string> = {
  bullet: 'Bullet damage',
  spirit: 'Spirit damage',
  healing: 'Healing',
  mobility: 'Mobility',
  stuns: 'Stuns'
}

export type ItemTag = 'bullet' | 'spirit' | 'shutdown' | 'antiheal' | 'antimob' | 'ccguard' | 'antitank'

/** Short reason shown under a counter item. Keep to a few words. */
export const TAG_REASON: Record<ItemTag, string> = {
  bullet: 'Blocks bullets',
  spirit: 'Damps spirit',
  shutdown: 'Silences spells',
  antiheal: 'Cuts healing',
  antimob: 'Stops runners',
  ccguard: 'Beats stuns',
  antitank: 'Shreds tanks'
}

/** Which enemy threat each item tag answers, and how strongly. */
const TAG_COUNTERS: Record<ItemTag, Partial<Record<ThreatKey, number>>> = {
  bullet: { bullet: 1 },
  spirit: { spirit: 1 },
  shutdown: { spirit: 0.65 },
  antiheal: { healing: 1 },
  antimob: { mobility: 1 },
  ccguard: { stuns: 1 },
  antitank: { healing: 0.6 }
}

export type Stage = 'early' | 'mid' | 'late'
export const STAGES: Stage[] = ['early', 'mid', 'late']

export const STAGE_LABEL: Record<Stage, string> = {
  early: 'Early',
  mid: 'Mid',
  late: 'Late'
}

export const STAGE_COST: Record<Stage, number> = {
  early: 1600,
  mid: 3200,
  late: 6400
}

// ------------------------------------------------------------------ raw shapes

export interface RawApiItem {
  type?: string
  id?: number
  class_name?: string
  name?: string
  image?: string
  image_webp?: string
  shop_image?: string
  shop_image_webp?: string
  item_slot_type?: string
  item_tier?: number
  cost?: number
  shopable?: boolean
  disabled?: boolean
  description?: unknown
  [key: string]: unknown
}

export interface PopularItem {
  item_id?: number
  class_name?: string
  pick_pct?: number
  winrate_pct?: number
}

export interface RawPopularItems {
  early_game?: PopularItem[]
  mid_game?: PopularItem[]
  late_game?: PopularItem[]
}

export interface RawApiHero {
  id?: number
  name?: string
  hero_type?: string
  gun_tag?: string
  images?: Record<string, string>
  items?: Record<string, string>
  popular_items?: RawPopularItems
  [key: string]: unknown
}

// ----------------------------------------------------------------- shop items

export interface ShopItem {
  id: number
  name: string
  className: string
  slot: string
  tier: 1 | 2 | 3 | 4
  cost: number
  image: string
  /** Lowercased searchable text: name + class name words + plain item description. */
  text: string
}

export function plainText(value: unknown): string {
  if (value === null || value === undefined) return ''
  let raw = ''
  if (typeof value === 'string') raw = value
  else if (typeof value === 'object') raw = Object.values(value as Record<string, unknown>).filter((v) => typeof v === 'string').join(' ')
  else raw = String(value)
  return raw
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function itemImage(r: RawApiItem): string {
  return r.shop_image_webp || r.image_webp || r.shop_image || r.image || ''
}

/** Holiday / seasonal event stock (for example The Broker's winter items). */
export function isHolidayItem(r: RawApiItem): boolean {
  const img = itemImage(r).toLowerCase()
  const cls = String(r.class_name ?? '').toLowerCase()
  return img.includes('/seasonal/') || /christmas|holiday|festive/.test(img) || /christmas|holiday|festive/.test(cls)
}

/** Enhanced / Corrupted variants and other non-shop copies. */
export function isEnhancedOrCorrupted(r: RawApiItem): boolean {
  const name = String(r.name ?? '')
  const cls = String(r.class_name ?? '')
  return /\b(enhanced|corrupted)\b/i.test(name) || /enhanced|corrupted/i.test(cls)
}

/**
 * Normal shop stock only: type "upgrade", shopable, not disabled, tier 1-4.
 * The API leaves `disabled` out on live items, so only `disabled === true` is off.
 * Street Brawl Legendary items are tier 5 (cost 9999), so the tier range drops them.
 * Seasonal stock and unlocalised placeholder names are dropped too.
 */
export function filterShopItems(raw: RawApiItem[]): ShopItem[] {
  const out: ShopItem[] = []
  const seen = new Set<number>()
  for (const r of raw) {
    if (!r || typeof r.id !== 'number' || typeof r.name !== 'string' || !r.name.trim()) continue
    if (r.type !== 'upgrade') continue
    if (r.shopable !== true) continue
    if (r.disabled === true) continue
    const tier = Number(r.item_tier)
    if (!Number.isInteger(tier) || tier < 1 || tier > 4) continue
    if (isHolidayItem(r) || isEnhancedOrCorrupted(r)) continue
    // Seasonal items also ship with raw placeholder names such as "upgrade_snowblind".
    if (/^upgrade_/.test(r.name)) continue
    if (seen.has(r.id)) continue
    seen.add(r.id)
    const slot = String(r.item_slot_type ?? '').toLowerCase()
    const cost = Number(r.cost)
    out.push({
      id: r.id,
      name: r.name.trim(),
      className: String(r.class_name ?? ''),
      slot,
      tier: tier as 1 | 2 | 3 | 4,
      cost: Number.isFinite(cost) && cost > 0 ? cost : 0,
      image: itemImage(r),
      text: `${r.name} ${String(r.class_name ?? '').replace(/_/g, ' ')} ${plainText(r.description)}`.toLowerCase()
    })
  }
  return out.sort((a, b) => a.tier - b.tier || a.cost - b.cost || a.name.localeCompare(b.name))
}

export function stageOf(item: Pick<ShopItem, 'tier' | 'cost'>): Stage {
  if (item.tier <= 2 || item.cost <= 1600) return 'early'
  if (item.tier === 3 || item.cost <= 3200) return 'mid'
  return 'late'
}

// ------------------------------------------------------------- item tagging

interface Rule<T extends string> {
  tag: T
  w: number
  re: RegExp
}

const ITEM_RULES: Array<Rule<ItemTag>> = [
  // Bullet protection / weakening enemy fire.
  {
    tag: 'bullet',
    w: 1.0,
    re: /immune to bullets|deflect incoming bullets|prevent all .{0,20}weapon damage|barrier whenever you take significant .{0,20}weapon damage|gain additional bullet resist|gaining bullet resist|provides bullet resist to nearby/
  },
  {
    tag: 'bullet',
    w: 0.85,
    re: /reduce their fire rate and bullet resistance|reduce their fire rate|reduces? nearby enemies' bullet resist and fire rate|also reduce their fire rate|disarms? enemy target|enemy target and reduces their bullet resist|reduce the target'?s outgoing damage/
  },
  {
    tag: 'bullet',
    w: 0.3,
    re: /extra health|barrier for a short|health regen|cheat death/
  },
  // Spirit protection / ability shutdown.
  {
    tag: 'spirit',
    w: 1.0,
    re: /spirit resilience|spellbreaker|gain additional spirit resist|gaining bullet resist, spirit resist|spirit resist, debuff resist|barrier whenever you take significant .{0,20}spirit damage|spirit damage you take is .{0,30}reduced|immune to stun, silence, sleep, root, and disarm/
  },
  {
    tag: 'spirit',
    w: 0.85,
    re: /parry protects you from the damage and effects of enemy abilities|taking heavy hits of .{0,10}spirit damage from an enemy|purge all non-ultimate|enter a void state and become invulnerable/
  },
  {
    tag: 'spirit',
    w: 0.3,
    re: /extra health|barrier for a short|health regen|cheat death/
  },
  {
    tag: 'shutdown',
    w: 1.0,
    re: /silences? (enemies|them|the target|target|an enemy)|build up to a silence|to silence them|curses an enemy|preventing item usage/
  },
  // Healing reduction.
  {
    tag: 'antiheal',
    w: 1.0,
    re: /reduces the enemy'?s incoming healing|reduces? .{0,30}incoming healing|incoming healing|receive reduced healing|appl(y|ies) healing reduction/
  },
  // Slows, roots, stuns and anti-dash tools.
  {
    tag: 'antimob',
    w: 1.0,
    re: /silences their movement|strong slow|prevents stamina usage|freezing and then slowing|slows movement of enemy target|applying slowing hex|pull them to the ground|apply a stun after|stuns? .{0,25}targets|pulling all enemies/
  },
  {
    tag: 'antimob',
    w: 0.85,
    re: /movement slow on enemies|movement slow|their move speed reduced|move speed reduced|applying slow|applies movement slow|slows targets it hits|slows? enemies .{0,30}stamina|apply movement slow/
  },
  // Debuff and crowd-control protection.
  {
    tag: 'ccguard',
    w: 0.9,
    re: /reduces the duration of all negative|purge all non-ultimate|immune to stun, silence, sleep, root, and disarm|barrier when you are stunned|barrier whenever you are stunned|debuff resistance|existing debuffs on (you|the target) are reduced|debuffs on you are reduced|remove all non-stun debuffs|auto cleanse|apply spirit resist, debuff resist/
  },
  // Percentage-health and resist-shred tools for tanks.
  {
    tag: 'antitank',
    w: 0.85,
    re: /based on their current health|based on the target'?s current health|ignores? spirit resistance|steal max hp|percentage of their max health over time/
  }
]

const tagCache = new Map<string, Partial<Record<ItemTag, number>>>()

/** What an item protects against or shuts down, from its API description text. */
export function itemTags(item: Pick<ShopItem, 'text'>): Partial<Record<ItemTag, number>> {
  const cached = tagCache.get(item.text)
  if (cached) return cached
  const tags: Partial<Record<ItemTag, number>> = {}
  for (const rule of ITEM_RULES) {
    if (rule.re.test(item.text)) tags[rule.tag] = Math.max(tags[rule.tag] ?? 0, rule.w)
  }
  if (tagCache.size > 600) tagCache.clear()
  tagCache.set(item.text, tags)
  return tags
}

const NEGATIVE_HEAL = /incoming healing|healing reduction|reduced healing|heal reduction|reduces the effect of enemy applied healing reduction|effective vs non-heroes/g

/** What an enemy brings to the fight by buying this item (threats it adds). */
export function itemThreats(item: Pick<ShopItem, 'text'>): ThreatKey[] {
  const text = item.text
  const healText = text.replace(NEGATIVE_HEAL, ' ')
  const attackText = text.replace(/bullet resist(ance)?/g, ' ')
  const out: ThreatKey[] = []
  if (/weapon damage|bullets?\b|fire rate|ammo|headshot|reload|shoot/.test(attackText)) out.push('bullet')
  if (/spirit damage|spirit power|spirit lifesteal|spirit amp/.test(text)) out.push('spirit')
  if (/heal|lifesteal|life drain|regenerat|drain .{0,20}health|restore .{0,20}health/.test(healText)) out.push('healing')
  if (/bonus move speed|move speed bonus|increased move speed|gain .{0,20}move speed|dash|leap|teleport|blink|sprint|speed boost/.test(text)) out.push('mobility')
  if (/stun|root|silence|sleep|immobiliz|disarm|knockup|knock up|chain|tether/.test(text)) out.push('stuns')
  return out
}

// ------------------------------------------------------------ hero threats

export interface ThreatProfile {
  /** Raw score per threat; higher means the hero leans on it more. */
  scores: Record<ThreatKey, number>
  /** Threats that scored high enough, strongest first. */
  tags: ThreatKey[]
  /** Ability names that triggered each threat (for tooltips). */
  sources: Partial<Record<ThreatKey, string[]>>
}

function emptyScores(): Record<ThreatKey, number> {
  return { bullet: 0, spirit: 0, healing: 0, mobility: 0, stuns: 0 }
}

function nonZeroKeys(props: unknown): string {
  if (!props || typeof props !== 'object') return ''
  const out: string[] = []
  for (const [key, value] of Object.entries(props as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue
    const v = (value as { value?: unknown }).value
    const s = v === null || v === undefined ? '' : String(v)
    if (s !== '' && s !== '0' && s !== 'false') out.push(key)
  }
  return out.join(' ')
}

const HEAL_RULES = /\bheals?\b(?! (reduction|reduced))|lifesteal|life drain|health regen|regeneration|restore .{0,25}health|drain .{0,25}health|healing for|healing allies|heals? allies|bonus .{0,10}regen/
const MOBILITY_RULES = /dash|leap|fly\b|flying|flight|teleport|blink|reel yourself|pull yourself|launch yourself|jump|grapple|sprint|bonus move speed|move speed bonus|increased move speed|bonus .{0,10}move speed|gain .{0,20}move speed|speed boost/
const STUN_RULES = /stun|stuns|stunned|immobiliz|rooted|roots|tether|chained|disarm|knockup|knock up|knock back|knockback|sleeps?|slept|silence|silenced|petrify|fear\b|taunt/
const BULLET_RULES = /weapon damage|bullets?\b|fire rate|ammo|headshot|reload|shoot|shotgun|gun\b/
const SPIRIT_RULES = /spirit damage|spirit power|spirit lifesteal|magic damage|spell/

/** Tag a hero's threats from their signature abilities and ultimate. */
export function heroThreats(hero: RawApiHero | null | undefined, abilitiesByClass: Map<string, RawApiItem>): ThreatProfile {
  const scores = emptyScores()
  const sources: Partial<Record<ThreatKey, string[]>> = {}
  const add = (key: ThreatKey, abilityName: string): void => {
    scores[key] += 1
    const list = (sources[key] ??= [])
    if (abilityName) list.push(abilityName)
  }
  const seen = new Set<string>()
  const abilities: RawApiItem[] = []
  for (const [key, className] of Object.entries(hero?.items ?? {})) {
    if (typeof className !== 'string') continue
    if (!(key.startsWith('signature') || key === 'ultimate')) continue
    if (seen.has(className)) continue
    seen.add(className)
    const ability = abilitiesByClass.get(className)
    if (ability) abilities.push(ability)
  }
  for (const a of abilities) {
    const name = typeof a.name === 'string' ? a.name : ''
    const text = `${name} ${plainText(a.description)}`.toLowerCase()
    const keys = nonZeroKeys(a.properties)
    const healText = text.replace(NEGATIVE_HEAL, ' ')
    if (BULLET_RULES.test(text) || /WeaponDamage|BulletDamage|FireRate|Ammo|Headshot|Clip/.test(keys)) add('bullet', name)
    if (SPIRIT_RULES.test(text) || /TechDamage|SpiritDamage|TechPower|MagicDamage/.test(keys)) add('spirit', name)
    if (HEAL_RULES.test(healText) || /\b(Heal|HealFixedHealth|HealPct|Healing|Lifesteal|LifeDrain|HealthRegen|BonusHealthRegen|MaxHealthRegen|HealingPer|HealingPerSecond|CombatBarrier)/.test(keys)) add('healing', name)
    if (MOBILITY_RULES.test(text) || /DashSpeed|JumpVelocity|MaxFlyHeight|Teleport|Blink|BonusMoveSpeed|MoveSpeedBonus|SpeedBurstSpeed|FlyingSpeed/.test(keys)) add('mobility', name)
    if (STUN_RULES.test(text) || /StunDuration|ImmobilizeDuration|SilenceDuration|RootDuration|SleepDuration|Tether|Disarm/.test(keys)) add('stuns', name)
  }
  // A small prior from the API's own hero_type field.
  switch (hero?.hero_type) {
    case 'mystic':
      scores.spirit += 1
      break
    case 'healer':
      scores.healing += 1
      scores.spirit += 0.5
      break
    case 'marksman':
      scores.bullet += 1
      break
    case 'assassin':
      scores.mobility += 0.5
      scores.bullet += 0.5
      break
    case 'brawler':
      scores.bullet += 0.25
      break
    default:
      break
  }
  let tags = THREAT_KEYS.filter((k) => scores[k] >= 1).sort((a, b) => scores[b] - scores[a])
  if (!tags.length) {
    const best = [...THREAT_KEYS].sort((a, b) => scores[b] - scores[a])[0] ?? 'bullet'
    scores[best] = 1
    tags = [best]
  }
  return { scores, tags, sources }
}

// ------------------------------------------------------------- hero synergy

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}

/** How well an item suits a hero by stage, from the hero asset's popular_items. */
export function heroFitMap(myHero: RawApiHero | null | undefined, stage: Stage): Map<number, number> {
  const key = stage === 'early' ? 'early_game' : stage === 'mid' ? 'mid_game' : 'late_game'
  const list = myHero?.popular_items?.[key] ?? []
  const out = new Map<number, number>()
  for (const row of list) {
    if (!row || typeof row.item_id !== 'number') continue
    const pick = clamp(Number(row.pick_pct) || 0, 0, 100) / 100
    const wr = Number(row.winrate_pct) || 50
    out.set(row.item_id, 0.4 + pick * 0.9 + clamp((wr - 50) / 8, -0.4, 0.5))
  }
  return out
}

// ------------------------------------------------------------- counter plan

export interface CounterPick {
  item: ShopItem
  reason: string
  tag: ItemTag | null
  reasonThreat: ThreatKey | null
  score: number
  fit: number
  swapped: boolean
}

export interface CounterPlan {
  /** Weak points to exploit, strongest first. */
  weakPoints: ThreatKey[]
  /** Threat weights after adding what the enemy bought. */
  scores: Record<ThreatKey, number>
  rows: Record<Stage, CounterPick[]>
}

export type SwapMap = Record<string, number>

export function swapKey(myHeroId: number, enemyHeroId: number, stage: Stage, slot: number): string {
  return `${myHeroId}:${enemyHeroId}:${stage}:${slot}`
}

export interface PlanInput {
  myHero: RawApiHero | null | undefined
  myHeroId: number
  enemyHeroId: number
  enemyThreats: ThreatProfile
  items: ShopItem[]
  boughtItems?: ShopItem[]
  swaps?: SwapMap
}

interface ScoredItem {
  item: ShopItem
  score: number
  fit: number
  reason: string
  tag: ItemTag | null
  threat: ThreatKey | null
}

const BOUGHT_BOOST = 0.9
const BOUGHT_BOOST_CAP = 2.4

function scoreFor(
  item: ShopItem,
  threatWeights: Record<ThreatKey, number>,
  fit: number,
  myHeroName: string
): ScoredItem {
  const tags = itemTags(item)
  let counterScore = 0
  let best: { tag: ItemTag; threat: ThreatKey; value: number } | null = null
  for (const [tag, weight] of Object.entries(tags) as Array<[ItemTag, number]>) {
    for (const [threat, cv] of Object.entries(TAG_COUNTERS[tag]) as Array<[ThreatKey, number]>) {
      const value = (threatWeights[threat] ?? 0) * weight * cv
      counterScore += value
      if (!best || value > best.value) best = { tag, threat, value }
    }
  }
  const score = counterScore + fit * 0.45
  if (best && best.value >= 0.75) {
    // Low-weight tags are generic bulk (extra health, barrier, regen), not a sharp counter.
    const generic = (tags[best.tag] ?? 1) < 0.6
    return {
      item,
      score,
      fit,
      reason: generic ? 'Extra bulk' : TAG_REASON[best.tag],
      tag: best.tag,
      threat: best.threat
    }
  }
  if (fit > 0) {
    return { item, score, fit, reason: `Good on ${myHeroName}`, tag: null, threat: null }
  }
  return { item, score, fit, reason: 'Solid pickup', tag: null, threat: null }
}

/** Rank every item of one stage for this enemy + my hero. */
export function rankStage(input: PlanInput, stage: Stage, threatWeights: Record<ThreatKey, number>): ScoredItem[] {
  const myHeroName = String(input.myHero?.name ?? 'you').split(' ')[0] || 'you'
  const fit = heroFitMap(input.myHero, stage)
  return input.items
    .filter((item) => stageOf(item) === stage)
    .map((item) => scoreFor(item, threatWeights, fit.get(item.id) ?? 0, myHeroName))
    .sort((a, b) => b.score - a.score || b.fit - a.fit || a.item.cost - b.item.cost || a.item.name.localeCompare(b.item.name))
}

export const PICKS_PER_STAGE = 3

function threatWeightsFor(input: PlanInput): Record<ThreatKey, number> {
  const threatWeights: Record<ThreatKey, number> = { ...input.enemyThreats.scores }
  const boughtByThreat: Record<ThreatKey, number> = emptyScores()
  for (const item of input.boughtItems ?? []) {
    for (const threat of itemThreats(item)) {
      boughtByThreat[threat] += BOUGHT_BOOST
    }
  }
  for (const key of THREAT_KEYS) {
    threatWeights[key] += Math.min(BOUGHT_BOOST_CAP, boughtByThreat[key])
  }
  return threatWeights
}

export function planCounters(input: PlanInput): CounterPlan {
  const threatWeights = threatWeightsFor(input)

  const rows = {} as Record<Stage, CounterPick[]>
  for (const stage of STAGES) {
    const ranked = rankStage(input, stage, threatWeights)
    const picks: CounterPick[] = []
    const used = new Set<number>()

    // Manual swaps first: the player's own choice always wins for that slot.
    const manual: Array<ScoredItem | null> = [null, null, null]
    for (let slot = 0; slot < PICKS_PER_STAGE; slot++) {
      const key = swapKey(input.myHeroId, input.enemyHeroId, stage, slot)
      const chosenId = input.swaps?.[key]
      if (typeof chosenId !== 'number') continue
      const row = ranked.find((r) => r.item.id === chosenId && !used.has(r.item.id))
      if (!row) continue
      used.add(row.item.id)
      manual[slot] = row
    }
    for (const row of ranked) {
      if (picks.length >= PICKS_PER_STAGE) break
      if (used.has(row.item.id)) continue
      used.add(row.item.id)
      picks.push(toPick(row, false))
    }
    const finalRows = picks.map((pick, slot) => {
      const custom = manual[slot]
      return custom ? toPick(custom, true) : pick
    })
    rows[stage] = finalRows
  }

  return {
    weakPoints: input.enemyThreats.tags.slice(0, 3),
    scores: threatWeights,
    rows
  }
}

function toPick(row: ScoredItem, swapped: boolean): CounterPick {
  return {
    item: row.item,
    reason: row.reason,
    tag: row.tag,
    reasonThreat: row.threat,
    score: row.score,
    fit: row.fit,
    swapped
  }
}

/** Alternatives for the swap sheet, best first. */
export function stageOptions(input: PlanInput, stage: Stage): ScoredItem[] {
  return rankStage(input, stage, threatWeightsFor(input))
}

/** Item stats rows to "their build" list; only normal shop items, most bought first. */
export function mapHeroItemStats(
  rows: Array<{ item_id?: number; matches?: number; wins?: number; avg_buy_time_s?: number }>,
  items: ShopItem[],
  limit = 10
): Array<{ item: ShopItem; matches: number }> {
  const byId = new Map(items.map((i) => [i.id, i]))
  return rows
    .map((r) => {
      const item = typeof r.item_id === 'number' ? byId.get(r.item_id) : undefined
      const matches = Number(r.matches) || 0
      if (!item || matches <= 0) return null
      return { item, matches }
    })
    .filter((x): x is { item: ShopItem; matches: number } => x !== null)
    .sort((a, b) => b.matches - a.matches || a.item.name.localeCompare(b.item.name))
    .slice(0, limit)
}

/** Hero portrait for the grid. */
export function heroPortrait(hero: RawApiHero | null | undefined): string {
  const img = hero?.images ?? {}
  return img.icon_image_small_webp || img.icon_image_small || img.icon_hero_card_webp || img.icon_hero_card || ''
}

/** Normal shop count expected from the live Deadlock API (winter 2026). */
export const EXPECTED_SHOP_SIZE = 156
