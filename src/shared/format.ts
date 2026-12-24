export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  return Math.round(n).toLocaleString('en-US')
}

export function compactNumber(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(digits)}B`
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(digits)}M`
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(digits)}k`
  return `${sign}${Math.round(abs)}`
}

export function pct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return `${value.toFixed(digits)}%`
}

export function signed(value: number, digits = 1): string {
  const s = value >= 0 ? '+' : '−'
  return `${s}${Math.abs(value).toFixed(digits)}`
}

export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(totalSeconds)) return '—'
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  return `${m}:${String(sec).padStart(2, '0')}`
}

export function formatMinutes(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(totalSeconds)) return '—'
  const m = Math.floor(totalSeconds / 60)
  const s = Math.floor(totalSeconds % 60)
  return `${m}m ${String(s).padStart(2, '0')}s`
}

/** Accepts either unix seconds or milliseconds. */
export function toDate(value: number | null | undefined): Date | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null
  const ms = value < 10_000_000_000 ? value * 1000 : value
  return new Date(ms)
}

export function formatDate(value: number | null | undefined): string {
  const d = toDate(value)
  if (!d) return '—'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatDateTime(value: number | null | undefined): string {
  const d = toDate(value)
  if (!d) return '—'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
    ', ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
}

export function timeAgo(value: number | null | undefined, nowMs: number = Date.now()): string {
  const d = toDate(value)
  if (!d) return '—'
  const diff = Math.max(0, Math.floor((nowMs - d.getTime()) / 1000))
  if (diff < 45) return 'just now'
  if (diff < 90) return '1 min ago'
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`
  if (diff < 7200) return '1 hour ago'
  if (diff < 86400) return `${Math.round(diff / 3600)} hours ago`
  if (diff < 172800) return 'yesterday'
  if (diff < 2592000) return `${Math.round(diff / 86400)} days ago`
  if (diff < 31536000) return `${Math.round(diff / 2592000)} months ago`
  const years = Math.round(diff / 31536000)
  return `${years} ${years === 1 ? 'year' : 'years'} ago`
}

export function initials(name: string | null | undefined): string {
  const n = (name ?? '').trim()
  if (!n) return '?'
  const parts = n.split(/\s+/).slice(0, 2)
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || '?'
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}
