import { describe, expect, it } from 'vitest'
import {
  filterShopItems,
  heroThreats,
  itemTags,
  itemThreats,
  mapHeroItemStats,
  planCounters,
  stageOf,
  stageOptions,
  swapKey,
  type RawApiHero,
  type RawApiItem,
  type ShopItem,
  type ThreatProfile
} from '../src/shared/counter'

type RawItem = RawApiItem

function upgrade(over: Partial<RawItem> & { id: number; name: string; item_tier: number }): RawItem {
  const { item_tier, ...rest } = over
  return {
    type: 'upgrade',
    shopable: true,
    cost: [0, 800, 1600, 3200, 6400][item_tier] ?? 0,
    item_slot_type: 'vitality',
    image: `https://assets.example/items/${over.id}.webp`,
    description: { desc: '' },
    ...rest,
    item_tier
  }
}

function shopItem(over: Partial<RawItem> & { id: number; name: string; item_tier: number }): ShopItem {
  const items = filterShopItems([upgrade(over)])
  if (!items[0]) throw new Error(`fixture item ${over.name} was filtered out`)
  return items[0]
}

const ability = (over: Partial<RawItem> & { class_name: string; name: string }): RawItem => {
  const { class_name, name, ...rest } = over
  return { type: 'ability', description: { desc: '' }, ...rest, class_name, name }
}

describe('filterShopItems', () => {
  it('keeps normal shop upgrades with tier 1 to 4', () => {
    const items = filterShopItems([
      upgrade({ id: 1, name: 'Extra Health', item_tier: 1 }),
      upgrade({ id: 2, name: 'Healbane', item_tier: 2, description: { desc: 'Your spirit damage reduces the enemy Incoming Healing.' } }),
      upgrade({ id: 3, name: 'Silencer', item_tier: 4, disabled: false })
    ])
    expect(items.map((i) => i.name)).toEqual(['Extra Health', 'Healbane', 'Silencer'])
    expect(items.map((i) => i.cost)).toEqual([800, 1600, 6400])
  })

  it('drops Street Brawl Legendary (tier 5), holiday stock, enhanced/corrupted copies and off-shop rows', () => {
    const raw: RawItem[] = [
      upgrade({ id: 1, name: 'Extra Health', item_tier: 1 }),
      // Street Brawl Legendary: tier 5, 9999 souls
      upgrade({ id: 2, name: 'Ancient Shield', item_tier: 5, cost: 9999 }),
      // The Broker's holiday items: seasonal art and placeholder names
      upgrade({
        id: 3,
        name: 'upgrade_snowblind',
        class_name: 'upgrade_snowblind',
        item_tier: 2,
        image: 'https://assets.example/items/seasonal/christmas/snowblind.webp'
      }),
      upgrade({
        id: 4,
        name: 'Snow Day',
        class_name: 'upgrade_snow_day',
        item_tier: 1,
        shop_image: 'https://assets.example/items/seasonal/christmas/snow_day.webp'
      }),
      // Enhanced / Corrupted versions
      upgrade({ id: 5, name: 'Enhanced Silencer', item_tier: 4 }),
      upgrade({ id: 6, name: 'Silencer', class_name: 'upgrade_corrupted_silencer', item_tier: 4 }),
      // Not shopable, disabled, or not an upgrade
      upgrade({ id: 7, name: 'Disabled Thing', item_tier: 2, disabled: true }),
      upgrade({ id: 8, name: 'Hidden Thing', item_tier: 2, shopable: false }),
      { type: 'ability', id: 9, name: 'Some Ability', item_tier: 1, shopable: true },
      { type: 'weapon', id: 10, name: 'Some Weapon', item_tier: 1, shopable: true },
      // Duplicate id
      upgrade({ id: 1, name: 'Extra Health', item_tier: 1 })
    ]
    expect(filterShopItems(raw).map((i) => i.name)).toEqual(['Extra Health'])
  })

  it('maps tiers to early, mid and late', () => {
    expect(stageOf({ tier: 1, cost: 800 })).toBe('early')
    expect(stageOf({ tier: 2, cost: 1600 })).toBe('early')
    expect(stageOf({ tier: 3, cost: 3200 })).toBe('mid')
    expect(stageOf({ tier: 4, cost: 6400 })).toBe('late')
  })
})

describe('heroThreats', () => {
  const abilities = new Map<string, RawApiItem>(
    [
      ability({ class_name: 'ab_stun', name: 'Static Charge', description: { desc: 'After a short duration, the static charge stuns enemies.' }, properties: { StunDuration: { value: '1.2' } } }),
      ability({ class_name: 'ab_dash', name: 'Flame Dash', description: { desc: 'Dash forward, leaving a flaming trail that deals spirit damage over time.' } }),
      ability({ class_name: 'ab_gun', name: 'Afterburn', description: { desc: 'Weapon hits build up a burning effect. Shoot enemies to set them on fire.' } }),
      ability({ class_name: 'ab_heal', name: 'Life Drain', description: { desc: 'Create a tether that drains enemy health over time and heals you.' } }),
      ability({ class_name: 'ab_antiheal', name: 'Crow', description: { desc: 'Reduces Incoming Healing by 35% and reduces bullet resist.' } })
    ].map((a) => [a.class_name!, a])
  )

  it('tags threats from signature abilities and the ultimate', () => {
    const hero: RawApiHero = {
      id: 1,
      name: 'Test Hero',
      hero_type: 'mystic',
      items: { signature1: 'ab_heal', signature2: 'ab_dash', signature3: 'ab_gun', ultimate: 'ab_stun' }
    }
    const profile = heroThreats(hero, abilities)
    expect(profile.scores.stuns).toBeGreaterThan(0)
    expect(profile.scores.mobility).toBeGreaterThan(0)
    expect(profile.scores.bullet).toBeGreaterThan(0)
    expect(profile.scores.spirit).toBeGreaterThan(0)
    expect(profile.scores.healing).toBeGreaterThan(0)
    expect(profile.tags[0]).toBe('spirit')
    expect(profile.sources.stuns).toContain('Static Charge')
  })

  it('does not read "reduces healing" as the hero having healing', () => {
    const hero: RawApiHero = { id: 2, name: 'Sniper', hero_type: 'marksman', items: { signature1: 'ab_antiheal' } }
    const profile = heroThreats(hero, abilities)
    expect(profile.scores.healing).toBe(0)
    expect(profile.scores.bullet).toBeGreaterThan(0)
  })

  it('falls back to one threat when a hero has no ability data', () => {
    const profile = heroThreats({ id: 3, name: 'Blank', hero_type: 'mystic', items: {} }, abilities)
    expect(profile.tags.length).toBeGreaterThanOrEqual(1)
    expect(profile.tags[0]).toBe('spirit')
  })
})

describe('itemTags and itemThreats', () => {
  it('tags what an item protects against or shuts down', () => {
    const cases: Array<[string, string, string]> = [
      ['Shielding', 'Become immune to bullets.', 'bullet'],
      ['Resilience', 'When below 50% health, gain additional Spirit Resist.', 'spirit'],
      ['Wave', 'Launch a projectile which Silences enemies for a short duration.', 'shutdown'],
      ['Rust', 'Your spirit damage applies healing reduction to enemies.', 'antiheal'],
      ['Bullets', 'Your bullets build up a Movement Slow on enemies.', 'antimob'],
      ['Reducer', 'Reduces the duration of all negative effects applied to you.', 'ccguard'],
      ['Decay', 'Inflict damage over time based on their current health.', 'antitank']
    ]
    for (const [name, desc, tag] of cases) {
      const item = shopItem({ id: 100, name, item_tier: 2, description: { desc } })
      expect(Object.keys(itemTags(item)), name).toContain(tag)
    }
  })

  it('keeps neutral and offensive items untagged', () => {
    const booster = shopItem({ id: 101, name: 'Healing Booster', item_tier: 2, description: { desc: 'Increases the effectiveness of your healing.' } })
    const shredder = shopItem({
      id: 102,
      name: 'Spirit Shredder',
      item_tier: 2,
      description: { desc: 'Your bullets reduce the Spirit Resist of the target and grant you Spirit Lifesteal against them.' }
    })
    expect(itemTags(booster)).toEqual({})
    expect(itemTags(shredder)).toEqual({})
  })

  it('reads what an enemy brings by buying an item', () => {
    const sustain = shopItem({ id: 110, name: 'Lifesteal Thing', item_tier: 2, description: { desc: 'Heals you for a portion of the damage dealt.' } })
    const runner = shopItem({ id: 111, name: 'Warp Thing', item_tier: 3, description: { desc: 'Teleport straight ahead, gaining Bullet Resist.' } })
    expect(itemThreats(sustain)).toContain('healing')
    expect(itemThreats(runner)).toContain('mobility')
    expect(itemThreats(runner)).not.toContain('bullet')
  })
})

describe('planCounters', () => {
  const items: ShopItem[] = [
    // EARLY (tier 1 and 2)
    shopItem({ id: 1, name: 'Rusted Barrel', item_tier: 1, description: { desc: 'Target an enemy to reduce their Fire Rate and Bullet Resistance.' } }),
    shopItem({ id: 2, name: 'Weapon Shielding', item_tier: 2, description: { desc: 'Gain a Barrier whenever you take significant weapon damage from enemy Heroes.' } }),
    shopItem({ id: 3, name: 'Healbane', item_tier: 2, description: { desc: 'Your spirit damage reduces the enemy Incoming Healing.' } }),
    shopItem({ id: 4, name: 'Slowing Bullets', item_tier: 1, description: { desc: 'Your bullets build up a Movement Slow on enemies.' } }),
    // MID (tier 3)
    shopItem({ id: 11, name: 'Bullet Resilience', item_tier: 3, description: { desc: 'When below 50% health, gain additional Bullet Resist.' } }),
    shopItem({ id: 12, name: 'Metal Skin', item_tier: 3, description: { desc: 'Become immune to bullets.' } }),
    shopItem({ id: 13, name: 'Toxic Bullets', item_tier: 3, description: { desc: 'Your bullets cause bleeding and reduce Incoming Healing on the target.' } }),
    shopItem({ id: 14, name: 'Knockdown', item_tier: 3, description: { desc: 'Apply a Stun after 2s.' } }),
    shopItem({ id: 15, name: 'Dispel Magic', item_tier: 3, description: { desc: 'Purge all non-ultimate negative effects currently applied to you.' } }),
    // LATE (tier 4)
    shopItem({ id: 21, name: 'Colossus', item_tier: 4, description: { desc: 'Grow larger, gaining bullet resist, spirit resist, and melee damage.' } }),
    shopItem({ id: 22, name: 'Plated Armor', item_tier: 4, description: { desc: 'Gain a chance to deflect incoming bullets, preventing all weapon damage.' } }),
    shopItem({ id: 23, name: 'Spellbreaker', item_tier: 4, description: { desc: 'The next instance of high spirit damage you take is significantly reduced.' } }),
    shopItem({ id: 24, name: 'Unstoppable', item_tier: 4, description: { desc: 'Become immune to Stun, Silence, Sleep, Root, and Disarm.' } })
  ]

  const myHero: RawApiHero = {
    id: 13,
    name: 'Haze',
    hero_type: 'assassin',
    popular_items: {
      early_game: [{ item_id: 4, pick_pct: 80, winrate_pct: 54 }],
      mid_game: [
        { item_id: 12, pick_pct: 70, winrate_pct: 53 },
        { item_id: 13, pick_pct: 40, winrate_pct: 51 }
      ],
      late_game: [{ item_id: 22, pick_pct: 60, winrate_pct: 54 }]
    }
  }

  const bulletThreats: ThreatProfile = {
    scores: { bullet: 3, spirit: 0, healing: 0, mobility: 0, stuns: 0 },
    tags: ['bullet'],
    sources: {}
  }

  const baseInput = {
    myHero,
    myHeroId: 13,
    enemyHeroId: 7,
    enemyThreats: bulletThreats,
    items
  }

  it('returns 3 picks for each stage, all from the right soul cost', () => {
    const plan = planCounters(baseInput)
    for (const stage of ['early', 'mid', 'late'] as const) {
      expect(plan.rows[stage]).toHaveLength(3)
      const allowed = stage === 'early' ? [1, 2] : stage === 'mid' ? [3] : [4]
      for (const pick of plan.rows[stage]) expect(allowed).toContain(pick.item.tier)
    }
    expect(plan.weakPoints).toEqual(['bullet'])
  })

  it('puts items that answer the enemy threat first and uses the right reason', () => {
    const plan = planCounters(baseInput)
    expect(plan.rows.early[0].item.name).toBe('Weapon Shielding')
    expect(plan.rows.early[1].item.name).toBe('Rusted Barrel')
    expect(plan.rows.early[0].reason).toBe('Blocks bullets')
    expect(plan.rows.mid[0].item.name).toBe('Metal Skin')
    expect(plan.rows.mid[0].reason).toBe('Blocks bullets')
    expect(plan.rows.mid[1].item.name).toBe('Bullet Resilience')
    expect(plan.rows.late[0].item.name).toBe('Plated Armor')
    expect(plan.rows.late[1].item.name).toBe('Colossus')
    // No healing threat, so the anti-heal item stays out.
    expect(plan.rows.early.map((p) => p.item.id)).not.toContain(3)
  })

  it('favors items that also suit my hero', () => {
    const plan = planCounters(baseInput)
    // Haze likes Metal Skin in mid and Plated Armor late, so they edge out the other bullet items.
    expect(plan.rows.mid[0].item.name).toBe('Metal Skin')
    expect(plan.rows.late[0].item.name).toBe('Plated Armor')
    // The third slot falls back to the hero's own popular pick.
    expect(plan.rows.mid[2].item.name).toBe('Toxic Bullets')
    expect(plan.rows.mid[2].reason).toBe('Good on Haze')
  })

  it('remembers a manual swap and can reset it', () => {
    const key = swapKey(13, 7, 'mid', 0)
    const swapped = planCounters({ ...baseInput, swaps: { [key]: 14 } })
    expect(swapped.rows.mid[0].item.name).toBe('Knockdown')
    expect(swapped.rows.mid[0].swapped).toBe(true)
    expect(new Set(swapped.rows.mid.map((p) => p.item.id)).size).toBe(3)

    // A different slot key does not leak into this slot.
    const other = planCounters({ ...baseInput, swaps: { [swapKey(13, 7, 'mid', 2)]: 14 } })
    expect(other.rows.mid[2].item.name).toBe('Knockdown')
    expect(other.rows.mid[0].swapped).toBe(false)
    expect(planCounters({ ...baseInput, swaps: { [key]: 14 } }).rows.mid[2].item.name).toBe('Toxic Bullets')

    // Without the swap the auto pick comes back.
    expect(planCounters(baseInput).rows.mid[0].item.name).toBe('Metal Skin')
  })

  it('ignores a swap that is not in the stage or duplicates another slot', () => {
    const wrongStage = planCounters({ ...baseInput, swaps: { [swapKey(13, 7, 'mid', 0)]: 1 } })
    expect(wrongStage.rows.mid[0].item.name).toBe('Metal Skin')
    const duplicate = planCounters({ ...baseInput, swaps: { [swapKey(13, 7, 'mid', 0)]: 12 } })
    expect(new Set(duplicate.rows.mid.map((p) => p.item.id)).size).toBe(3)
  })

  it('updates counters when the enemy bought sustain items', () => {
    const sustain = shopItem({ id: 30, name: 'Fortitude', item_tier: 3, description: { desc: 'After not taking damage, gain health regen.' } })
    const before = planCounters(baseInput)
    const after = planCounters({ ...baseInput, boughtItems: [sustain] })
    expect(before.rows.early.map((p) => p.item.id)).not.toContain(3)
    expect(after.rows.early.map((p) => p.item.id)).toContain(3)
    expect(after.rows.early.find((p) => p.item.id === 3)?.reason).toBe('Cuts healing')
    expect(after.scores.healing).toBeGreaterThan(0)
  })

  it('lists alternatives for one stage, best first, and maps hero item stats', () => {
    const options = stageOptions(baseInput, 'mid')
    expect(options).toHaveLength(5)
    expect(options[0].item.name).toBe('Metal Skin')
    const stats = mapHeroItemStats(
      [
        { item_id: 12, matches: 500 },
        { item_id: 999, matches: 900 }, // not in the normal shop
        { item_id: 13, matches: 900 }
      ],
      items,
      10
    )
    expect(stats.map((s) => s.item.name)).toEqual(['Toxic Bullets', 'Metal Skin'])
  })
})
