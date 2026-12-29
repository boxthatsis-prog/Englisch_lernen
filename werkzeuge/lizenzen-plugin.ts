import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/* Schreibt LIZENZEN-DRITTER.txt: alles, was wirklich in der fertigen App steckt, mit vollem Lizenztext. */

const wurzel = process.cwd();
const nm = path.join(wurzel, 'node_modules');
interface Eintrag { name: string; version: string; lizenz: string; text: string }
const gefunden = new Map<string, Eintrag>();

function aufnehmen(ordner: string): void {
  const datei = path.join(ordner, 'package.json');
  if (gefunden.has(ordner) || !existsSync(datei)) return;
  const p = JSON.parse(readFileSync(datei, 'utf8')) as { name?: string; version?: string; license?: string | { type: string } };
  if (!p.name || !p.version) return;
  const text = readdirSync(ordner).filter((n) => /^(licen[sc]e|copying|notice)/i.test(n) && !/\.(js|json)$/.test(n)).map((n) => readFileSync(path.join(ordner, n), 'utf8').trim()).join('\n\n');
  gefunden.set(ordner, { name: p.name, version: p.version, lizenz: typeof p.license === 'string' ? p.license : (p.license?.type ?? 'keine Angabe'), text });
}

/** Diese Pakete nennen ihre MIT-Lizenz nur in package.json. Der Text gehört trotzdem dazu. */
const MIT: Record<string, string> = { 'data-uri-to-buffer': 'Copyright (c) Nathan Rajlich', 'onnxruntime-web': 'Copyright (c) Microsoft Corporation', standardwebhooks: 'Copyright (c) Standard Webhooks' };
const mitText = (n: string): string => {
  const [, ...rest] = readFileSync(path.join(wurzel, 'werkzeuge/lizenz-windows-terminal.txt'), 'utf8').trim().split('\n');
  return MIT[n] ? [MIT[n], ...rest].join('\n') : '';
};

const APACHE = 'Der Text der Apache-Lizenz 2.0 steht am Ende dieser Datei.';
const CC = 'Lizenztext: https://creativecommons.org/licenses/by/4.0/legalcode';
/** Modelle und Daten, die nicht aus npm stammen */
const DATEN = [
  { name: 'hubert-base-phoneme-en', version: '', lizenz: 'Apache-2.0', text: `Modell für die Aussprachebewertung, von Peacockery, https://huggingface.co/Peacockery/hubert-base-phoneme-en\nGeändert: in das ONNX-Format umgewandelt und auf kleinere Zahlen gerundet (laute/laute.onnx).\n${APACHE}` },
  { name: 'Kokoro-82M', version: '1.0', lizenz: 'Apache-2.0', text: `Mit diesem Modell von hexgrad entstanden die Tonaufnahmen des Kurses. Das Modell selbst liegt nicht bei. https://huggingface.co/hexgrad/Kokoro-82M\n${APACHE}` },
];
const NUR_PC = [
  { name: 'Parakeet TDT 0.6B v3', version: '', lizenz: 'CC-BY-4.0', text: `Spracherkennung von NVIDIA, https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3, umgerechnet von istupakov, https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx. Wird erst auf Wunsch geladen.\n${CC}` },
  { name: 'Pocket TTS', version: '', lizenz: 'CC-BY-4.0', text: `Stimme von Kyutai, https://huggingface.co/kyutai/pocket-tts, umgerechnet von KevinAHM und OpenVoiceOS. Wird erst auf Wunsch geladen.\n${CC}` },
  { name: 'CSTR VCTK Corpus', version: '0.92', lizenz: 'CC-BY-4.0', text: `Vorlage für die Stimmen „vera“ (p229) und „charles“ (p254). Yamagishi, Veaux, MacDonald, University of Edinburgh, https://doi.org/10.7488/ds/2645\n${CC}` },
];
const NUR_ANDROID = [{ name: 'AndroidX, Material Components und Kotlin', version: '', lizenz: 'Apache-2.0', text: `Stecken in der Android-App. The Android Open Source Project, Google LLC und JetBrains s.r.o.\n${APACHE}` }];

export function lizenzen(ziel: string, pc: boolean): Plugin {
  return {
    name: 'lizenzen',
    apply: 'build',
    generateBundle() {
      for (const id of this.getModuleIds()) {
        const m = /^\0?(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id);
        if (m) aufnehmen(path.normalize(m[1]!));
      }
    },
    closeBundle() {
      aufnehmen(path.join(nm, 'onnxruntime-web'));
      for (const n of readdirSync(path.join(nm, '@fontsource-variable'))) aufnehmen(path.join(nm, '@fontsource-variable', n));
      const weitere: Eintrag[] = [...DATEN];
      if (pc) {
        aufnehmen(path.join(nm, 'node-pty'));
        // Liegt node-pty für Windows bei: https://github.com/microsoft/terminal
        weitere.push({ name: 'Windows-Konsole (conpty.dll, OpenConsole.exe)', version: readdirSync(path.join(nm, 'node-pty/third_party/conpty'))[0] ?? '', lizenz: 'MIT', text: readFileSync(path.join(wurzel, 'werkzeuge/lizenz-windows-terminal.txt'), 'utf8').trim() }, ...NUR_PC);
      } else {
        for (const n of ['android', 'filesystem', 'share']) aufnehmen(path.join(nm, '@capacitor', n));
        for (const n of ['speech-recognition', 'text-to-speech']) aufnehmen(path.join(nm, '@capacitor-community', n));
        weitere.push(...NUR_ANDROID);
      }
      const l = [...gefunden.values(), ...weitere].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
      const name = (x: Eintrag) => `${x.name} ${x.version}`.trim();
      const apache = readFileSync(path.join(wurzel, 'werkzeuge/lizenz-apache-2.0.txt'), 'utf8').trim();
      const strich = '='.repeat(78);
      mkdirSync(path.dirname(ziel), { recursive: true });
      writeFileSync(ziel, `Die Englisch-Werkstatt enthält Software, Schriften und Modelle von Dritten.${pc ? '\nElectron und Chromium liegen ihre Lizenzen in eigenen Dateien bei (LICENSE.electron.txt, LICENSES.chromium.html).' : ''}\n\n${l.map((x) => `${name(x)} (${x.lizenz})`).join('\n')}\n\n${l.map((x) => `${strich}\n${name(x)}\nLizenz: ${x.lizenz}\n\n${x.text || mitText(x.name) || 'Das Paket enthält keine eigene Lizenzdatei.'}`).join('\n\n')}\n\n${strich}\nApache License 2.0\n\n${apache}\n`);
    },
  };
}
