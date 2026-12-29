import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/overpass/wght.css';
import '@fontsource-variable/source-sans-3/wght.css';
import '@fontsource-variable/source-sans-3/wght-italic.css';
import './stil.css';
import { App } from './App.tsx';
import { ART } from './geraet.ts';
import { wolkeStarten } from './wolke.ts';
import { fehlerMelden, laden } from './zustand.ts';

document.documentElement.dataset.geraet = ART;
void laden().then(wolkeStarten).catch(fehlerMelden);
createRoot(document.getElementById('app')!).render(<StrictMode><App /></StrictMode>);
if (import.meta.env.PROD && ART === 'web' && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./dienst.js').catch(() => undefined);
