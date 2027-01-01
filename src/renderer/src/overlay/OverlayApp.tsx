import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { COUNTER_ITEMS, normalizeCounterData, type CounterItemsData } from '@shared/counterItems'
import { invoke, on } from '@/lib/bridge'
import type { ApiResult } from '@shared/types'
import type { ScoreboardState } from '@shared/scoreboard'
import { useAtlas } from '@/state/AtlasContext'
import { CounterOverlay } from './CounterPopup'

export function OverlayApp(): ReactNode {
  const { settings, updateSettings, live } = useAtlas()
  const [data, setData] = useState<CounterItemsData>(COUNTER_ITEMS)
  const [scoreboard, setScoreboard] = useState<ScoreboardState | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    invoke<ApiResult<CounterItemsData>>('counters:getData')
      .then((res) => {
        if (!cancelled && res?.ok && res.data) setData(normalizeCounterData(res.data, COUNTER_ITEMS))
      })
      .catch(() => undefined)
    const off = on<CounterItemsData>('counters:changed', (next) => {
      if (next) setData(normalizeCounterData(next, COUNTER_ITEMS))
    })
    return () => {
      cancelled = true
      off()
    }
  }, [])

  // Automatic scoreboard detection result (enemy names + "?" markers).
  useEffect(() => {
    let cancelled = false
    invoke<ScoreboardState | null>('scoreboard:get')
      .then((state) => {
        if (!cancelled && state) setScoreboard(state)
      })
      .catch(() => undefined)
    const off = on<ScoreboardState>('scoreboard:state', (next) => {
      if (next) setScoreboard(next)
    })
    return () => {
      cancelled = true
      off()
    }
  }, [])

  const sidebarCollapsed = settings.overlay.collapsed
  const onToggleSidebar = useCallback(() => {
    void updateSettings({ overlay: { collapsed: !settings.overlay.collapsed } }).catch(() => undefined)
  }, [settings.overlay.collapsed, updateSettings])

  const onChangeHeroes = useCallback(
    (heroes: string[]): void => {
      // A manual edit is the new source of truth: drop the scoreboard markers.
      void invoke('scoreboard:manual').catch(() => undefined)
      void updateSettings({ overlay: { panel: { selectedHeroes: heroes } } }).catch(() => undefined)
    },
    [updateSettings]
  )

  // Online shop icons from the cached deadlock-api.com assets, keyed by item name.
  const itemImages = useMemo(() => {
    const out: Record<string, string> = {}
    for (const [name, asset] of Object.entries(live.counterAssets ?? {})) {
      if (asset?.image) out[name] = asset.image
    }
    return out
  }, [live.counterAssets])

  // The window height follows the panel content (scale is applied by main via page zoom).
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    let raf = 0
    const report = (): void => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const height = Math.ceil(el.getBoundingClientRect().height)
        if (height > 0) void invoke('overlay:setContentHeight', height).catch(() => undefined)
      })
    }
    report()
    const observer = new ResizeObserver(report)
    observer.observe(el)
    window.addEventListener('resize', report)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      window.removeEventListener('resize', report)
    }
  }, [])

  return (
    <div ref={rootRef} className={sidebarCollapsed ? 'ao-stage is-rail' : 'ao-stage'}>
      <CounterOverlay
        data={data}
        heroes={settings.overlay.panel.selectedHeroes}
        heroImages={live.heroImages}
        itemImages={itemImages}
        onChangeHeroes={onChangeHeroes}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={onToggleSidebar}
        scoreboard={scoreboard}
        livePhase={live.phase}
        liveEnemies={live.overlayEnemies}
        liveMatch={live.match}
        textScale={settings.overlay.textScale}
      />
    </div>
  )
}
