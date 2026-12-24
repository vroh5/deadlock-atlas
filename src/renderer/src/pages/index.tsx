import type { ReactNode } from 'react'
import type { Route } from '@/lib/router'
import { HomePage } from './HomePage'
import { HeroesPage } from './HeroesPage'
import { HeroDetailPage } from './HeroDetailPage'
import { ItemsPage } from './ItemsPage'
import { PatchesPage } from './PatchesPage'
import { FindPage } from './FindPage'
import { PlayerPage } from './PlayerPage'
import { SettingsPage } from './SettingsPage'
import { WelcomePage } from './WelcomePage'

export function PageSwitch({ route }: { route: Route }): ReactNode {
  switch (route.name) {
    case 'welcome':
      return <WelcomePage />
    case 'heroes':
      return <HeroesPage />
    case 'hero':
      return <HeroDetailPage heroId={route.heroId ?? 0} />
    case 'items':
      return <ItemsPage />
    case 'patches':
      return <PatchesPage />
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
