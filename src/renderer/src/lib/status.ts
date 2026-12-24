import { compactNumber } from '@shared/format'
import type { LiveState } from '@shared/types'

export interface LiveSummary {
  label: string
  tone: 'primary' | 'gold' | 'neutral' | 'danger' | 'info'
  pulse: boolean
  detail: string
}

export function leadText(lead: number): string {
  const sign = lead > 0 ? '+' : lead < 0 ? '−' : ''
  return `${sign}${compactNumber(Math.abs(lead), 1)} souls`
}

export function liveSummary(live: LiveState): LiveSummary {
  const match = live.match
  if (live.demo) {
    return {
      label: 'Demo overlay',
      tone: 'gold',
      pulse: true,
      detail: match ? `${match.myHeroName} · ${match.modeLabel} mock match` : 'Launching mock match…'
    }
  }
  if (live.phase === 'inMatch' && match) {
    return {
      label: 'In match',
      tone: 'primary',
      pulse: true,
      detail: `${match.myHeroName} · ${match.modeLabel} · ${leadText(match.lead)}`
    }
  }
  if (live.phase === 'paused') {
    return { label: 'Paused', tone: 'neutral', pulse: false, detail: 'Live tracking is paused. Resume it from Settings or the tray.' }
  }
  if (live.tracked) {
    const logOff = live.gameLog === 'missing' || live.gameLog === 'stale'
    const detail = live.error
      ? live.error
      : logOff
        ? 'Add -condebug to the Deadlock launch options in Steam so Atlas can find your match.'
        : live.gameLog === 'ready'
          ? 'Watching Deadlock. The overlay opens when your match starts.'
          : `Waiting for ${live.tracked.name ?? 'your'}'s next match.`
    return { label: 'Standby', tone: 'info', pulse: false, detail }
  }
  return { label: 'Not tracking', tone: 'neutral', pulse: false, detail: 'Connect your Steam account to auto-detect matches.' }
}
