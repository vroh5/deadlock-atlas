import type { ReactNode } from 'react'
import type { Route } from '@/lib/router'
import { HomePage } from './HomePage'
import { CountersPage } from './CountersPage'
import { GameIntelPage } from './GameIntelPage'
import { HeroDetailPage } from './HeroDetailPage'
import { ItemDetailPage } from './ItemDetailPage'
import { PlayersPage } from './PlayersPage'
import { SettingsPage } from './SettingsPage'

export function PageSwitch({ route }: { route: Route }): ReactNode {
  switch (route.name) {
    case 'counters':
      return <CountersPage />
    case 'heroes':
      return <GameIntelPage tab="heroes" />
    case 'hero':
      return <HeroDetailPage heroId={route.heroId ?? 0} />
    case 'items':
      return <GameIntelPage tab="items" />
    case 'item':
      return <ItemDetailPage itemId={route.itemId ?? 0} />
    case 'find':
      return <PlayersPage />
    case 'player':
      return <PlayersPage accountId={route.accountId ?? 0} />
    case 'settings':
      return <SettingsPage />
    case 'home':
    default:
      return <HomePage />
  }
}
