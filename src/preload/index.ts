import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { AUFRUFE, EREIGNISSE, type PcBruecke } from '../bruecke.ts';

const bruecke: PcBruecke = {
  rufen: (name, argumente) => {
    if (!(AUFRUFE as readonly string[]).includes(name)) return Promise.reject(new Error('Unbekannter Aufruf'));
    return ipcRenderer.invoke(name, ...argumente);
  },
  bei: (name, fn) => {
    if (!(EREIGNISSE as readonly string[]).includes(name)) throw new Error('Unbekanntes Ereignis');
    const h = (_e: IpcRendererEvent, d: unknown) => fn(d as never);
    ipcRenderer.on(name, h);
    return () => void ipcRenderer.off(name, h);
  },
};
contextBridge.exposeInMainWorld('pc', bruecke);
