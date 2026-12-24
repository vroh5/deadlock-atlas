import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { ToastViewport, type ToastItem } from './Feedback'

interface ToastApi {
  push: (title: string, opts?: { description?: string; tone?: ToastItem['tone'] }) => void
  success: (title: string, description?: string) => void
  error: (title: string, description?: string) => void
  info: (title: string, description?: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

export function ToastProvider({ children }: { children: ReactNode }): ReactNode {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const counter = useRef(0)

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id))
  }, [])

  const push = useCallback<ToastApi['push']>((title, opts) => {
    const id = ++counter.current
    const item: ToastItem = { id, title, description: opts?.description, tone: opts?.tone ?? 'info' }
    setToasts((list) => [...list.slice(-3), item])
    setTimeout(() => dismiss(id), opts?.tone === 'error' ? 6500 : 4200)
  }, [dismiss])

  const api = useMemo<ToastApi>(
    () => ({
      push,
      success: (title, description) => push(title, { description, tone: 'success' }),
      error: (title, description) => push(title, { description, tone: 'error' }),
      info: (title, description) => push(title, { description, tone: 'info' })
    }),
    [push]
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
