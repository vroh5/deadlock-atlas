/// <reference types="vite/client" />

interface AtlasBridgeApi {
  invoke<T = unknown>(channel: string, payload?: unknown): Promise<T>
  on(channel: string, listener: (payload: any) => void): () => void
  platform: string
}

interface Window {
  atlasBridge: AtlasBridgeApi
}
