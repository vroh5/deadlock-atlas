import { contextBridge, ipcRenderer } from 'electron'

type Listener = (payload: any) => void

const bridge = {
  invoke: <T = unknown>(channel: string, payload?: unknown): Promise<T> =>
    ipcRenderer.invoke(channel, payload) as Promise<T>,
  on: (channel: string, listener: Listener): (() => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, payload: unknown) => listener(payload)
    ipcRenderer.on(channel, wrapped)
    return () => {
      ipcRenderer.removeListener(channel, wrapped)
    }
  },
  platform: process.platform
}

contextBridge.exposeInMainWorld('atlasBridge', bridge)

export type AtlasBridge = typeof bridge
