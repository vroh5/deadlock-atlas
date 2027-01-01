import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

interface SlideState {
  left: number
  width: number
  scrollable: boolean
  atStart: boolean
  atEnd: boolean
}

/**
 * Horizontal card row with arrow buttons and a draggable slide bar.
 * The bar shows how much of the row is visible and where it sits.
 */
export function SlideRow({
  label,
  children,
  className
}: {
  label: string
  children: ReactNode
  className?: string
}): ReactNode {
  const trackRef = useRef<HTMLDivElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ startX: number; startScroll: number } | null>(null)
  const [slide, setSlide] = useState<SlideState>({ left: 0, width: 100, scrollable: false, atStart: true, atEnd: true })

  const sync = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    const max = Math.max(0, el.scrollWidth - el.clientWidth)
    const scrollable = max > 4
    const ratio = scrollable ? el.clientWidth / el.scrollWidth : 1
    const width = Math.max(10, ratio * 100)
    const left = scrollable ? (el.scrollLeft / max) * (100 - width) : 0
    const next: SlideState = {
      left,
      width,
      scrollable,
      atStart: !scrollable || el.scrollLeft <= 4,
      atEnd: !scrollable || el.scrollLeft >= max - 4
    }
    setSlide((prev) =>
      prev.left === next.left &&
      prev.width === next.width &&
      prev.scrollable === next.scrollable &&
      prev.atStart === next.atStart &&
      prev.atEnd === next.atEnd
        ? prev
        : next
    )
  }, [])

  // Re-measure after every render so loaded cards are counted.
  useEffect(() => {
    sync()
  })

  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    window.addEventListener('resize', sync)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [sync])

  const page = (dir: 1 | -1): void => {
    const el = trackRef.current
    if (!el) return
    el.scrollBy({ left: dir * Math.max(220, el.clientWidth * 0.8), behavior: 'smooth' })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      page(1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      page(-1)
    }
  }

  const onThumbDown = (e: PointerEvent<HTMLDivElement>): void => {
    const el = trackRef.current
    if (!el) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { startX: e.clientX, startScroll: el.scrollLeft }
  }

  const onThumbMove = (e: PointerEvent<HTMLDivElement>): void => {
    const el = trackRef.current
    const rail = railRef.current
    const drag = dragRef.current
    if (!el || !rail || !drag) return
    const max = el.scrollWidth - el.clientWidth
    const usable = rail.clientWidth * (1 - slide.width / 100)
    if (max <= 0 || usable <= 0) return
    const next = drag.startScroll + ((e.clientX - drag.startX) / usable) * max
    el.scrollLeft = Math.min(max, Math.max(0, next))
  }

  const onThumbUp = (e: PointerEvent<HTMLDivElement>): void => {
    dragRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  const onRailDown = (e: PointerEvent<HTMLDivElement>): void => {
    if ((e.target as HTMLElement).dataset.slideThumb === 'true') return
    const el = trackRef.current
    const rail = railRef.current
    if (!el || !rail) return
    const max = el.scrollWidth - el.clientWidth
    if (max <= 0) return
    const rect = rail.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
    el.scrollTo({ left: ratio * max, behavior: 'smooth' })
  }

  return (
    <div className={cn('min-w-0', className)}>
      <div className="mb-3 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => page(-1)}
          disabled={slide.atStart}
          className="f-icon-btn"
          aria-label={`Slide ${label} left`}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => page(1)}
          disabled={slide.atEnd}
          className="f-icon-btn"
          aria-label={`Slide ${label} right`}
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>

      <div
        ref={trackRef}
        tabIndex={0}
        role="group"
        aria-label={label}
        onScroll={sync}
        onKeyDown={onKeyDown}
        className="home-slide-track rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--f-amber)]"
      >
        {children}
      </div>

      <div
        ref={railRef}
        className="home-slide-rail mt-1.5"
        onPointerDown={onRailDown}
        role="presentation"
        title={slide.scrollable ? `Drag to slide ${label}` : undefined}
      >
        <div
          data-slide-thumb="true"
          className={cn('home-slide-thumb', !slide.scrollable && 'opacity-0')}
          style={{ left: `${slide.left}%`, width: `${slide.width}%` }}
          onPointerDown={onThumbDown}
          onPointerMove={onThumbMove}
          onPointerUp={onThumbUp}
          onPointerCancel={onThumbUp}
        />
      </div>
    </div>
  )
}
