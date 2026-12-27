import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { COUNTER_ITEMS, type CounterItemsData } from '@shared/counterItems'
import { CountersView } from '@/pages/CountersPage'
import { CounterItemsSection } from '@/pages/HeroDetailPage'

describe('CountersView (2-6 enemy shared view)', () => {
  it('renders empty state, 6 empty slots, role filters, and hero picker when 0 enemies selected', () => {
    const html = renderToStaticMarkup(
      createElement(CountersView, {
        sheet: COUNTER_ITEMS,
        enemies: [],
        onChangeEnemies: () => undefined
      })
    )
    expect(html).toContain('Select enemy heroes')
    expect(html).toContain('Frontline')
    expect(html).toContain('Gun Carry')
    expect(html).toContain('Spirit Carry')
    expect(html).toContain('0 of 6')
  })

  it('renders Best vs this team and orders By enemy with highest shared coverage first and highlighted', () => {
    const sample: CounterItemsData = {
      version: 2,
      source: 'deadlockitembuilder.com',
      updated: '2026-12',
      categoryColors: { Movement: 'purple', 'Debuffs & CC': 'green' },
      categories: { Movement: ['Knockdown'], 'Debuffs & CC': ['Dispel Magic'] },
      heroProfiles: {
        H1: { role: 'Pick', quickAnswer: 'Q1', buyFirst: ['SoloPick'], threats: [] },
        H2: { role: 'Pick', quickAnswer: 'Q2', buyFirst: ['Dispel Magic'], threats: [] },
        H3: { role: 'Pick', quickAnswer: 'Q3', buyFirst: ['Knockdown'], threats: [] }
      },
      heroes: {
        H1: [
          { item: 'SoloPick', stage: 'lane', reason: 'S1', whenToBuy: 'W1', howToUse: 'U1' },
          { item: 'Dispel Magic', stage: 'mid', reason: 'D1', whenToBuy: 'W2', howToUse: 'U2' },
          { item: 'Knockdown', stage: 'mid', reason: 'K1', whenToBuy: 'W3', howToUse: 'U3' }
        ],
        H2: [
          { item: 'Dispel Magic', stage: 'mid', reason: 'D2', whenToBuy: 'W2', howToUse: 'U2' },
          { item: 'Knockdown', stage: 'mid', reason: 'K2', whenToBuy: 'W3', howToUse: 'U3' }
        ],
        H3: [
          { item: 'Knockdown', stage: 'mid', reason: 'K3', whenToBuy: 'W3', howToUse: 'U3' }
        ]
      }
    }

    const html = renderToStaticMarkup(
      createElement(CountersView, {
        sheet: sample,
        enemies: ['H1', 'H2', 'H3'],
        onChangeEnemies: () => undefined
      })
    )
    expect(html).toContain('Best vs this team')
    expect(html).toContain('By enemy')
    expect(html).toContain('3/3')
    // Inside H1's By-enemy row, Knockdown (3/3, highlighted) must appear before Dispel Magic (2/3, highlighted), before SoloPick (1/3).
    const h1Start = html.indexOf('data-by-enemy-hero="H1"')
    const h2Start = html.indexOf('data-by-enemy-hero="H2"')
    const h1Slice = html.slice(h1Start, h2Start)
    const kPos = h1Slice.indexOf('data-by-enemy-item="Knockdown"')
    const dPos = h1Slice.indexOf('data-by-enemy-item="Dispel Magic"')
    const sPos = h1Slice.indexOf('data-by-enemy-item="SoloPick"')
    expect(kPos).toBeGreaterThan(-1)
    expect(dPos).toBeGreaterThan(kPos)
    expect(sPos).toBeGreaterThan(dPos)
    expect(h1Slice).toContain('data-highlighted="true"')
  })
})

describe('CountersView (1-enemy deep Matchup Breakdown)', () => {
  it('renders Buy first, threats, Lane/Mid/Late buckets with Alt tags, and When to buy / How to use guidance', () => {
    const html = renderToStaticMarkup(
      createElement(CountersView, {
        sheet: COUNTER_ITEMS,
        enemies: ['Haze'],
        onChangeEnemies: () => undefined
      })
    )
    expect(html).toContain('data-matchup-hero="Haze"')
    expect(html).toContain('Buy first')
    expect(html).toContain('Sleep Dagger')
    expect(html).toContain('Bullet Dance')
    expect(html).toContain('Lane')
    expect(html).toContain('0-10 min')
    expect(html).toContain('Mid')
    expect(html).toContain('10-20 min')
    expect(html).toContain('Late')
    expect(html).toContain('20+ min')
    expect(html).toContain('>Alt<')
    expect(html).toContain('When to buy')
    expect(html).toContain('How to use')
    expect(html).not.toContain('Best vs this team')
  })
})

describe('CountersView (Player Hero tracking and filters)', () => {
  it('defaults to Usual counters out of match with Player Hero, Build Focus, Stage, and Category controls', () => {
    const html = renderToStaticMarkup(
      createElement(CountersView, {
        sheet: COUNTER_ITEMS,
        enemies: ['Abrams', 'Haze'],
        onChangeEnemies: () => undefined,
        livePhase: 'standby',
        liveMatch: null
      })
    )
    expect(html).toContain('Usual counters')
    expect(html).toContain("You&#x27;re playing")
    expect(html).toContain('Weapon')
    expect(html).toContain('Spirit')
    expect(html).toContain('Hybrid')
    expect(html).toContain('All stages')
    expect(html).toContain('Lane')
    expect(html).toContain('Mid')
    expect(html).toContain('Late')
    expect(html).toContain('Healing')
    expect(html).not.toContain('data-applicable="true"')
  })

  it('auto-tracks live match myHeroName and offers Use live enemies when in match', () => {
    const html = renderToStaticMarkup(
      createElement(CountersView, {
        sheet: COUNTER_ITEMS,
        enemies: ['Abrams', 'Seven'],
        onChangeEnemies: () => undefined,
        livePhase: 'inMatch',
        liveMatch: {
          matchId: 1,
          startTime: 1000,
          snapshotAt: 1600,
          elapsedS: 600,
          modeLabel: 'Unranked',
          mode: 'unranked',
          region: 'na',
          myAccountId: 42,
          myHeroId: 13,
          myHeroName: 'Haze',
          myHeroImage: '',
          myTeam: 0,
          allies: [],
          enemies: [
            {
              accountId: 1,
              heroId: 1,
              heroName: 'Abrams',
              heroImage: '',
              isMe: false,
              abandoned: false
            }
          ],
          myTeamSouls: 20000,
          enemyTeamSouls: 19500,
          lead: 500,
          brawl: null,
          spectators: null,
          hints: [],
          hintsLoading: false,
          form: null,
          rankBadge: null,
          rankLabel: null
        },
        onUseLiveEnemies: () => undefined
      })
    )
    expect(html).toContain('Live match')
    expect(html).toContain('Haze')
    expect(html).toContain('aria-label="You&#x27;re playing"')
    expect(html).toContain('Use live enemies')
    expect(html).toContain('data-applicable="true"')
  })

  it('highlights applicable items when Player Hero is selected out of match and filters by stage + category', () => {
    const weaponMidHtml = renderToStaticMarkup(
      createElement(CountersView, {
        sheet: COUNTER_ITEMS,
        enemies: ['Abrams', 'Lady Geist'],
        onChangeEnemies: () => undefined,
        playerHero: 'Haze',
        buildFocus: 'weapon',
        stage: 'mid',
        activeCategories: ['Healing']
      })
    )
    expect(weaponMidHtml).toContain('data-applicable="true"')
    expect(weaponMidHtml).toContain('Toxic Bullets')
    expect(weaponMidHtml).not.toContain('data-team-item="Healbane"')
    expect(weaponMidHtml).not.toContain('data-team-item="Cursed Relic"')
  })
})

describe('HeroDetailPage CounterItemsSection (v2 unified)', () => {
  it('renders Lane/Mid/Late buckets, threats, Alt tags, and When to buy / How to use guidance', () => {
    const html = renderToStaticMarkup(
      createElement(CounterItemsSection, {
        heroName: 'Haze',
        sheet: COUNTER_ITEMS,
        data: null
      })
    )
    expect(html).toContain('Counter items against Haze')
    expect(html).toContain('Lane')
    expect(html).toContain('0-10 min')
    expect(html).toContain('Mid')
    expect(html).toContain('10-20 min')
    expect(html).toContain('Late')
    expect(html).toContain('20+ min')
    expect(html).toContain('Bullet Dance')
    expect(html).toContain('When to buy')
    expect(html).toContain('How to use')
  })
})
