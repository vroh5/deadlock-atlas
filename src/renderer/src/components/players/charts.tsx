import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface ChartSeries {
  key: string
  color: string
  points: Array<{ x: number; y: number }>
  width?: number
  opacity?: number
  dashed?: boolean
  area?: boolean
}

/** Small SVG line chart for player trends, rank history and match timelines. */
export function LineChart({
  series,
  xMin,
  xMax,
  yMin,
  yMax,
  yTicks,
  xTicks = [],
  formatY,
  formatX,
  height = 150,
  area = false,
  ariaLabel,
  className
}: {
  series: ChartSeries[]
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  yTicks: number[]
  xTicks?: number[]
  formatY: (value: number) => string
  formatX?: (value: number) => string
  height?: number
  area?: boolean
  ariaLabel: string
  className?: string
}): ReactNode {
  if (!(xMax > xMin) || !(yMax > yMin)) return null
  const W = 640
  const padL = 50
  const padR = 12
  const padT = 10
  const padB = xTicks.length > 0 ? 22 : 10
  const sx = (x: number): number => padL + ((x - xMin) / (xMax - xMin)) * (W - padL - padR)
  const sy = (y: number): number => padT + (1 - (y - yMin) / (yMax - yMin)) * (height - padT - padB)

  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      className={cn('block h-auto w-full', className)}
      role="img"
      aria-label={ariaLabel}
    >
      {yTicks.map((tick) => (
        <g key={`y-${tick}`}>
          <line
            x1={padL}
            y1={sy(tick)}
            x2={W - padR}
            y2={sy(tick)}
            stroke="var(--f-line)"
            strokeWidth="1"
          />
          <text
            x={padL - 6}
            y={sy(tick) + 3}
            textAnchor="end"
            fontSize="9"
            fill="var(--f-mute)"
            fontFamily="var(--f-font-num)"
          >
            {formatY(tick)}
          </text>
        </g>
      ))}
      {xTicks.map((tick) => (
        <text
          key={`x-${tick}`}
          x={sx(tick)}
          y={height - 6}
          textAnchor="middle"
          fontSize="9"
          fill="var(--f-mute)"
          fontFamily="var(--f-font-num)"
        >
          {formatX ? formatX(tick) : String(tick)}
        </text>
      ))}
      {series.map((s) => {
        const pts = s.points
          .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
          .sort((a, b) => a.x - b.x)
        if (pts.length === 0) return null
        const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`).join(' ')
        const last = pts[pts.length - 1]
        const areaPath =
          area && series.length === 1 && pts.length >= 2
            ? `${d} L ${sx(last.x).toFixed(1)} ${sy(yMin).toFixed(1)} L ${sx(pts[0].x).toFixed(1)} ${sy(yMin).toFixed(1)} Z`
            : null
        return (
          <g key={s.key} opacity={s.opacity ?? 1}>
            {areaPath && <path d={areaPath} fill={s.color} fillOpacity="0.1" />}
            {pts.length === 1 ? (
              <circle cx={sx(pts[0].x)} cy={sy(pts[0].y)} r="3" fill={s.color} />
            ) : (
              <path
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth={s.width ?? 2}
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={s.dashed ? '4 4' : undefined}
              />
            )}
            <circle cx={sx(last.x)} cy={sy(last.y)} r={s.width && s.width >= 2.4 ? 3.2 : 2.2} fill={s.color} />
          </g>
        )
      })}
    </svg>
  )
}
