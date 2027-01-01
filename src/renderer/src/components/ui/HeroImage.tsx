import { useEffect, useState, type ReactNode } from 'react'
import { Box } from 'lucide-react'
import { initials } from '@shared/format'
import { cn } from '@/lib/utils'

export function HeroImage({
  src,
  name,
  hue = 160,
  className,
  textClassName,
  loading = 'lazy'
}: {
  src?: string | null
  name: string
  hue?: number
  className?: string
  textClassName?: string
  loading?: 'lazy' | 'eager'
}): ReactNode {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!src || failed) {
    return (
      <div
        className={cn('flex items-center justify-center overflow-hidden bg-card-2 text-foreground', className)}
        aria-label={name}
      >
        <span className={cn('font-display text-[0.95em] font-bold tracking-wide', textClassName)}>{initials(name)}</span>
      </div>
    )
  }
  return (
    <img
      src={src}
      alt={name}
      draggable={false}
      loading={loading}
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('object-cover', className)}
    />
  )
}

/** Upgrade / ability icon with a graceful fallback when the asset is missing. */
export function ItemImage({
  src,
  name,
  className,
  loading = 'lazy'
}: {
  src?: string | null
  name: string
  className?: string
  loading?: 'lazy' | 'eager'
}): ReactNode {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [src])
  if (!src || failed) {
    return (
      <span
        className={cn('grid shrink-0 place-items-center overflow-hidden rounded-lg bg-foreground/[0.06] text-muted-foreground', className)}
        title={name}
      >
        <Box className="size-3.5" />
      </span>
    )
  }
  return (
    <img
      src={src}
      alt={name}
      title={name}
      draggable={false}
      loading={loading}
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('shrink-0 rounded-lg object-contain', className)}
    />
  )
}

export function HeroAvatar({
  src,
  name,
  hue,
  size = 'md',
  className,
  dim = false
}: {
  src?: string | null
  name: string
  hue?: number
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  className?: string
  dim?: boolean
}): ReactNode {
  const dims =
    size === 'xs'
      ? 'size-6 text-[9px]'
      : size === 'sm'
        ? 'size-8 text-[10px]'
        : size === 'lg'
          ? 'size-14 text-sm'
          : size === 'xl'
            ? 'size-20 text-lg'
            : 'size-10 text-[11px]'
  return (
    <div
      className={cn(
        'relative shrink-0 overflow-hidden rounded-full border border-foreground/10 bg-card-2 ring-1 ring-black/20',
        dims,
        dim && 'opacity-45 grayscale',
        className
      )}
    >
      <HeroImage src={src} name={name} hue={hue} className="size-full" textClassName="text-[0.9em]" />
    </div>
  )
}
