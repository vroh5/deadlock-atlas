import type { ReactNode } from 'react'
import { decodeRank } from '@shared/ranks'
import { cn } from '@/lib/utils'

/** Stylised rank crest: shield silhouette tinted by tier with the tier name. */
export function RankCrest({
  badge,
  size = 'md',
  showLabel = true,
  className
}: {
  badge: number | null | undefined
  size?: 'sm' | 'md' | 'lg'
  showLabel?: boolean
  className?: string
}): ReactNode {
  const rank = decodeRank(badge)
  const dims = size === 'sm' ? 'size-9' : size === 'lg' ? 'size-[74px]' : 'size-12'
  const roman = rank.tier ? rank.subrankLabel : 'Unranked'
  const numeral = size === 'sm' ? 'text-[10px]' : size === 'lg' ? 'text-lg' : 'text-xs'
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className={cn('relative shrink-0', dims)} title={rank.label}>
        <svg viewBox="0 0 64 72" aria-hidden="true" className="size-full">
          <defs>
            <linearGradient id={`crest-${rank.badge}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={rank.color} stopOpacity="0.95" />
              <stop offset="100%" stopColor="var(--card)" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <path
            d="M32 2 60 11v24c0 17-11.5 28.5-28 35C15.5 63.5 4 52 4 35V11L32 2Z"
            fill={`url(#crest-${rank.badge})`}
            stroke={rank.color}
            strokeOpacity="0.7"
            strokeWidth="1.6"
          />
          <path
            d="M32 8.5 54 15.4v19.4c0 13.4-8.8 22.6-22 28.2-13.2-5.6-22-14.8-22-28.2V15.4L32 8.5Z"
            fill="var(--card)"
            fillOpacity="0.55"
            stroke="var(--fg)"
            strokeOpacity="0.08"
            strokeWidth="1"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center pt-0.5">
          <span className={cn('font-display leading-none font-bold text-foreground tabular-nums', numeral)}>{roman}</span>
        </div>
      </div>
      {showLabel && (
        <div className="min-w-0">
          <p className="text-label">Rank</p>
          <p className="font-display text-sm font-semibold text-foreground">{rank.label}</p>
        </div>
      )}
    </div>
  )
}
