import type { ApiResult } from '@shared/types'

function getBridge() {
  return typeof window !== 'undefined' ? window.atlasBridge : undefined
}

export async function invoke<T = unknown>(channel: string, payload?: unknown): Promise<T> {
  const b = getBridge()
  if (!b) throw new Error('Atlas IPC bridge unavailable')
  return b.invoke<T>(channel, payload)
}

export function on<T = any>(channel: string, listener: (payload: T) => void): () => void {
  const b = getBridge()
  if (!b) return () => undefined
  return b.on(channel, listener as (payload: any) => void)
}

/** Data-channel helper: unwraps the {ok, data, error} envelope from main. */
export async function api<T>(channel: string, payload?: unknown): Promise<T> {
  const res = await invoke<ApiResult<T>>(channel, payload)
  if (!res || !res.ok) throw new Error(res?.error || 'Request failed')
  return res.data as T
}

export function isOverlayWindow(): boolean {
  return window.location.hash.startsWith('#overlay')
}

export function openExternal(url: string): void {
  void invoke('shell:openExternal', url)
}
