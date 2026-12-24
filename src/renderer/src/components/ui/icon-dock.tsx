import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import { LayoutGroup, motion, useReducedMotion, useSpring } from 'motion/react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface DockItem {
  id: string
  label: string
  icon: LucideIcon
  active?: boolean
  onSelect: () => void
}

const BASE_SIZE = 40
const MAX_SIZE = 56
const FALLOFF = 84
const SPRING = { stiffness: 360, damping: 26, mass: 0.7 }

function useFinePointer(): boolean {
  const query = '(hover: hover) and (pointer: fine)'
  const [fine, setFine] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true
    return window.matchMedia(query).matches
  })

  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia(query)
    const update = (): void => setFine(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  return fine
}

interface DockButtonProps {
  item: DockItem
  target: number
  interactive: boolean
  layoutGroup: string
}

const DockButton = forwardRef<HTMLButtonElement, DockButtonProps>(function DockButton(
  { item, target, interactive, layoutGroup },
  ref
) {
  const reduced = useReducedMotion()
  const spring = useSpring(BASE_SIZE, SPRING)
  const Icon = item.icon

  useEffect(() => {
    if (!interactive || reduced) {
      spring.jump(BASE_SIZE)
      return
    }
    spring.set(target)
  }, [target, interactive, reduced, spring])

  const size = interactive && !reduced ? spring : BASE_SIZE

  return (
    <motion.button
      ref={ref}
      type="button"
      aria-label={item.label}
      aria-current={item.active ? 'page' : undefined}
      onClick={item.onSelect}
      whileTap={{ scale: 0.94 }}
      transition={{ duration: 0.12, ease: 'easeOut' }}
      style={{ width: size, height: size }}
      className={cn(
        'group relative flex shrink-0 items-center justify-center rounded-full outline-none',
        'text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60'
      )}
    >
      {item.active && (
        <motion.span
          layoutId={`${layoutGroup}-active`}
          className="pointer-events-none absolute inset-0 rounded-full border border-primary/40 bg-primary/12"
          transition={reduced ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
        />
      )}

      <Icon
        aria-hidden="true"
        strokeWidth={item.active ? 2 : 1.7}
        className={cn('relative z-10 size-1/2 transition-colors duration-150', item.active && 'text-primary')}
      />

      {/* Label: fades and slides up on hover or keyboard focus. */}
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -top-8 left-1/2 z-30 -translate-x-1/2 translate-y-1 rounded-lg border border-border',
          'bg-card px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-foreground opacity-0',
          'transition-[opacity,transform] duration-150 ease-out',
          'group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100',
          'motion-reduce:transition-none'
        )}
      >
        {item.label}
      </span>
    </motion.button>
  )
})

export function IconDock({
  items,
  className,
  ariaLabel = 'Primary navigation'
}: {
  items: DockItem[]
  className?: string
  ariaLabel?: string
}): ReactNode {
  const layoutGroup = useId()
  const finePointer = useFinePointer()
  const reduced = useReducedMotion()
  const interactive = finePointer && !reduced
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const [targets, setTargets] = useState<number[]>(() => items.map(() => BASE_SIZE))

  useEffect(() => {
    setTargets((prev) =>
      prev.length === items.length && prev.every((t) => t === BASE_SIZE) ? prev : items.map(() => BASE_SIZE)
    )
  }, [items.length])

  const reset = (): void => {
    setTargets((prev) => (prev.every((t) => t === BASE_SIZE) ? prev : items.map(() => BASE_SIZE)))
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!interactive || e.pointerType === 'touch') return
    const pointerX = e.clientX
    const next = items.map((_, i) => {
      const el = refs.current[i]
      if (!el) return BASE_SIZE
      const rect = el.getBoundingClientRect()
      const center = rect.left + rect.width / 2
      const distance = Math.abs(pointerX - center)
      const weight = Math.exp(-Math.pow(distance / FALLOFF, 2))
      return Math.round((BASE_SIZE + (MAX_SIZE - BASE_SIZE) * weight) * 10) / 10
    })
    setTargets((prev) =>
      prev.length === next.length && next.every((v, i) => Math.abs(v - (prev[i] ?? BASE_SIZE)) < 0.25) ? prev : next
    )
  }

  return (
    <LayoutGroup id={layoutGroup}>
      <div
        role="navigation"
        aria-label={ariaLabel}
        onPointerMove={onPointerMove}
        onPointerLeave={reset}
        onPointerCancel={reset}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) reset()
        }}
        className={cn(
          'relative flex h-[72px] items-end gap-2 rounded-3xl border border-border bg-card px-2.5 pb-2.5',
          className
        )}
      >
        {items.map((item, i) => (
          <DockButton
            key={item.id}
            ref={(node) => {
              refs.current[i] = node
            }}
            item={item}
            target={targets[i] ?? BASE_SIZE}
            interactive={interactive}
            layoutGroup={layoutGroup}
          />
        ))}
      </div>
    </LayoutGroup>
  )
}
