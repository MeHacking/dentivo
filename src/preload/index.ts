import { contextBridge, ipcRenderer } from 'electron';

// The screens get one function: call(method, ...args). What a method may do is decided in main/api.ts.
contextBridge.exposeInMainWorld('dentivo', {
  call: (method: string, ...args: unknown[]) => ipcRenderer.invoke('dentivo', method, args),
});
