import type { ReactNode } from 'react'
import type { Route } from '@/lib/router'
import { HomePage } from './HomePage'
import { CountersPage } from './CountersPage'
import { HeroesPage } from './HeroesPage'
import { HeroDetailPage } from './HeroDetailPage'
import { ItemsPage } from './ItemsPage'
import { FindPage } from './FindPage'
import { PlayerPage } from './PlayerPage'
import { SettingsPage } from './SettingsPage'

export function PageSwitch({ route }: { route: Route }): ReactNode {
  switch (route.name) {
    case 'counters':
      return <CountersPage />
    case 'heroes':
      return <HeroesPage />
    case 'hero':
      return <HeroDetailPage heroId={route.heroId ?? 0} />
    case 'items':
      return <ItemsPage />
    case 'find':
      return <FindPage />
    case 'player':
      return <PlayerPage accountId={route.accountId ?? 0} />
    case 'settings':
      return <SettingsPage />
    case 'home':
    default:
      return <HomePage />
  }
}
