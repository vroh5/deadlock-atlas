import { useEffect, useRef, useState, type DependencyList } from 'react'
import { errorMessage } from './utils'

export interface AsyncState<T> {
  data: T | null
  loading: boolean
  error: string | null
  /** Re-run the loader; keeps previous data on screen while refreshing. */
  reload: () => void
}

/**
 * Tiny data-fetching hook: guards against stale responses, keeps the previous
 * payload while a new key loads when requested, and exposes a manual reload.
 */
export function useAsync<T>(
  loader: () => Promise<T>,
  deps: DependencyList,
  options: { keepPrevious?: boolean } = {}
): AsyncState<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const loaderRef = useRef(loader)
  loaderRef.current = loader
  const keepPrevious = options.keepPrevious ?? false
  const requestId = useRef(0)

  useEffect(() => {
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    if (!keepPrevious) setData(null)
    loaderRef
      .current()
      .then((result) => {
        if (id !== requestId.current) return
        setData(result)
        setError(null)
      })
      .catch((err) => {
        if (id !== requestId.current) return
        setError(errorMessage(err))
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false)
      })
    return () => {
      // Invalidate pending requests when deps change or the component unmounts.
      if (id === requestId.current) requestId.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useRef(() => setTick((t) => t + 1)).current
  return { data, loading, error, reload }
}

export function useDebounced<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(t)
  }, [value, delayMs])
  return debounced
}

/** Smoothly animates a number toward its target (used by tickers and counters). */
export function useAnimatedNumber(target: number, durationMs = 900): number {
  const [display, setDisplay] = useState(0)
  const fromRef = useRef(0)
  useEffect(() => {
    const from = fromRef.current
    const start = performance.now()
    let raf = 0
    const ease = (t: number) => 1 - Math.pow(1 - t, 3)
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs)
      const value = from + (target - from) * ease(p)
      fromRef.current = value
      setDisplay(value)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, durationMs])
  return display
}

/** Ticking seconds since `start` (unix seconds). Returns live elapsed seconds. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}
