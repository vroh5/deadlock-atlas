import { useEffect, useState } from 'react'

export type RouteName = 'home' | 'counters' | 'heroes' | 'hero' | 'items' | 'item' | 'find' | 'player' | 'settings'

export interface Route {
  name: RouteName
  key: string
  heroId?: number
  itemId?: number
  accountId?: number
  query?: string
}

export function parseRoute(hash: string): Route {
  const raw = (hash || '').replace(/^#/, '')
  const [pathPart, queryPart] = raw.split('?')
  const path = (pathPart || '/').replace(/\/+$/, '') || '/'
  const params = new URLSearchParams(queryPart || '')
  const q = params.get('q') ?? undefined

  if (path === '/' || path === '') return { name: 'home', key: 'home' }
  if (path === '/counters') return { name: 'counters', key: 'counters' }
  if (path === '/heroes') return { name: 'heroes', key: 'heroes' }
  const heroMatch = path.match(/^\/heroes\/(\d+)$/)
  if (heroMatch) {
    const heroId = Number(heroMatch[1])
    return { name: 'hero', key: `hero-${heroId}`, heroId }
  }
  if (path === '/items') return { name: 'items', key: 'items' }
  const itemMatch = path.match(/^\/items\/(\d+)$/)
  if (itemMatch) {
    const itemId = Number(itemMatch[1])
    return { name: 'item', key: `item-${itemId}`, itemId }
  }
  if (path === '/find') return { name: 'find', key: `find-${q ?? ''}`, query: q }
  const playerMatch = path.match(/^\/players\/(\d+)$/)
  if (playerMatch) {
    const accountId = Number(playerMatch[1])
    return { name: 'player', key: `player-${accountId}`, accountId }
  }
  if (path === '/settings') return { name: 'settings', key: 'settings' }
  return { name: 'home', key: 'home' }
}

export function navigate(to: string): void {
  const target = `#${to.startsWith('/') ? to : `/${to}`}`
  if (window.location.hash !== target) window.location.hash = target
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const handler = () => {
      setHash(window.location.hash)
    }
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  }, [])
  return parseRoute(hash)
}
