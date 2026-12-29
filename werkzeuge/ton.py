"""
Erzeugt die Tonaufnahmen des Kurses und die Lautschrift. Stimmen: Kokoro-82M (Apache-2.0), Lautschrift: misaki (MIT).

  python werkzeuge/ton.py erzeugen [Prozesse]   fehlende Aufnahmen rechnen, Zwischenstand in $TON_LAGER
  python werkzeuge/ton.py packen [Lektionen]    je Lektion eine Tondatei und ein Verzeichnis nach oeffentlich/ton schreiben

Benötigt: onnxruntime, misaki[en], huggingface_hub, numpy, ffmpeg.
"""
import glob, hashlib, json, os, re, subprocess, sys
import torch
if not hasattr(torch.jit, 'script'): torch.jit.script = lambda f=None, *a, **k: f
import numpy as np
import onnxruntime as ort
from misaki import en, espeak

HIER = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAGER = os.environ.get('TON_LAGER', os.path.join(HIER, 'ausgabe', 'ton-lager'))
ZIEL = os.path.join(HIER, 'oeffentlich', 'ton')
STIMMEN = {'mia': 'af_heart', 'tom': 'bm_george', 'priya': 'bf_emma', 'jack': 'am_michael', 'grace': 'bf_isabella', 'frau': 'af_bella', 'mann': 'bm_fable'}
TEMPO = {'a1': 0.9, 'a2': 0.94, 'b1': 0.97, 'b2': 1.0, 'bu': 1.0}
# Diese Abkürzungen werden buchstabiert. Andere Großbuchstaben sind Betonung und werden normal gelesen.
KUERZEL = set('UK US USA TV PC CEO PDF CV ID IT HR VAT DVD GPS OK FAQ ATM DIY EU BBC CFO PIN SUV NHS PR KPI ROI USB WC AM PM RSVP AOB Q&A FOB EXW LTD KG CC PS ASAP FYI EOD TBC PLC VIP LED'.split())
# Aussprache einzelner Wörter ohne Satz, wo die Schreibung zwei Aussprachen hat, richtet sich nach dem Beispielsatz.
MEHRDEUTIG = set('read live lives close use used record present object project lead wind tear minute content contract refund increase export import permit estimate separate house excuse desert perfect produce invalid row bow polish decrease transfer update upgrade discount conflict progress protest survey suspect upset research address attribute graduate deliberate appropriate advocate delegate moderate alternate associate'.split())

os.makedirs(LAGER, exist_ok=True)
_g = {}
def g2p(brit):
    if brit not in _g: _g[brit] = en.G2P(trf=False, british=brit, fallback=espeak.EspeakFallback(british=brit))
    return _g[brit]

MONATE = 'January|February|March|April|May|June|July|August|September|October|November|December'
EINS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
ZEHN = '_ _ twenty thirty forty fifty sixty seventy eighty ninety'.split()
ORDNUNG = {'one': 'first', 'two': 'second', 'three': 'third', 'five': 'fifth', 'eight': 'eighth', 'nine': 'ninth', 'twelve': 'twelfth', 'twenty': 'twentieth', 'thirty': 'thirtieth'}
def zahl(n): return EINS[n] if n < 20 else ZEHN[n // 10] + ('-' + EINS[n % 10] if n % 10 else '')
def ordnung(n):
    k, _, e = zahl(n).rpartition('-'); return (k + '-' if k else '') + ORDNUNG.get(e, e + 'th')
def uhrzeit(m):
    h, n = int(m[1]), int(m[2]); return zahl(h) + ('' if n == 0 else ' oh ' + zahl(n) if n < 10 else ' ' + zahl(n))
def ziffern(m): return ', '.join(' '.join('oh' if c == '0' else EINS[int(c)] for c in g) for g in m[0].split())

def zahlen(t):
    t = re.sub(r'\b0\d{4} \d{3} ?\d{3}\b', ziffern, t)
    t = re.sub(r'(?<![£$€\d.,])\b([01]?\d|2[0-3])[.:]([0-5]\d)\b(?![.,]?\d| per| percent|%)', uhrzeit, t)
    t = re.sub(r'\b(\d{1,2}) (' + MONATE + r')\b', lambda m: f'the {ordnung(int(m[1]))} of {m[2]}', t)
    t = re.sub(r'\b(' + MONATE + r') (\d{1,2})(?!\d)', lambda m: f'{m[1]} {ordnung(int(m[2]))}', t)
    t = re.sub(r'\b(\d{1,2})\.(\d)\b', lambda m: f'{zahl(int(m[1]))} point {EINS[int(m[2])]}', t)
    t = re.sub(r'\b([ap])\.?m\b\.?(?=(\s+[A-Z])?)', lambda m: m[1].upper() + ' M' + ('.' if m[2] else ''), t)
    t = re.sub(r'\b(\d{1,2})\b(?![.,]\d|\s*(?:million|thousand)|%)', lambda m: zahl(int(m[1])), t) if not re.search(r'[£$€]\s?\d', t) else t
    return t.replace('&', 'and')

def sprechtext(t):
    t = zahlen(t)
    t = re.sub(r'\([^)]*\)', '', t).replace('...', '…')
    t = re.sub(r"\b[A-Z][A-Z]+\b", lambda m: m[0] if m[0] in KUERZEL else m[0].lower(), t)
    t = t.replace('₤', '£').replace(' / ', ', ').replace('*', '')
    return re.sub(r'\bMs\b\.?', '[Ms](/mˈɪz/)', re.sub(r'\s+', ' ', t).strip())

# Hier liegt das Wörterbuch daneben, oder es kennt den Satz nicht. Laute in britischer Schreibung.
RICHTIG = [(re.compile(m), l) for m, l in [
    (r'\bSabine\b', 'səbˈiːnə'), (r'\bKaren\b', 'kˈaɹən'), (r'\bSamir\b', 'səmˈɪə'), (r'\bAisha\b', 'Iˈiːʃə'), (r'\bFarida\b', 'fəɹˈiːdə'),
    (r'(?<=")Sie(?=")', 'zˈiː'), (r"\bthere'll\b", 'ðɛːl'),
    (r'^live$', 'lˈɪv'), (r'\bread(?= between the lines)', 'ɹˈiːd'), (r'(?<=shops )close\b', 'klˈQz'),
    (r"(?:(?<=[Dd]id )|(?<=[Dd]idn't )|(?<=[Dd]id you ))use(?= to\b)", 'jˈuːs'), (r'(?:(?<=get )|(?<=got )|(?<=getting ))used(?= to\b)', 'jˈuːst')]]
def sprechlaute(t, brit):
    t = sprechtext(t)
    for m, l in RICHTIG: t = m.sub(lambda x: f"[{x[0]}](/{l if brit else l.replace('ː', '').replace('Q', 'O').replace('a', 'æ')}/)", t)
    return g2p(brit)(t)

def lautworte(t, brit):
    """Wort für Wort: [Schreibweise, Laute]"""
    _, toks = sprechlaute(t, brit)
    aus = []; neu = True
    for x in toks:
        if neu: aus.append(['', ''])
        aus[-1][0] += x.text; aus[-1][1] += x.phonemes or ''
        neu = bool(x.whitespace)
    return aus

def laute(t, brit, satz=None):
    if satz and t.lower() in MEHRDEUTIG:
        for w, p in lautworte(satz, brit):
            if re.sub(r'\W', '', w).lower() == t.lower() and p: return re.sub(r'[^\w\sˈˌː]', '', p)
    return sprechlaute(t, brit)[0]

def clips(l):
    """Alles, was in einer Lektion zu hören ist: (Text, Stimme, Beispielsatz für mehrdeutige Wörter)"""
    if 'standtest' in l: return list(dict.fromkeys((z['en'], z['wer'], None) for x in l['standtest'] for z in x['hoeren']['zeilen']))
    aus = []
    dazu = lambda t, s, satz=None: aus.append((t, s, satz))
    for i, w in enumerate(l['woerter']):
        dazu(w['en'], 'priya', w['satz']); dazu(w['satz'], 'tom' if i % 2 else 'priya')
    for z in l['dialog']['zeilen']: dazu(z['en'], z['wer'])
    for a in l['lesen']['absaetze']: dazu(a, 'tom' if l['nr'] % 2 else 'priya')
    for b in l['grammatik']['beispiele']: dazu(b['en'], 'priya')
    for a, b in l['aussprache'].get('paare', []): dazu(a, 'priya'); dazu(b, 'priya')
    for s in l['aussprache']['saetze']: dazu(s, 'priya')
    for r in l['sprechen']['redemittel']: dazu(r['en'], 'priya')
    dazu(l['sprechen']['start'], 'mann')
    for u in l['uebungen']:
        t = u['t']
        if t == 'luecke': dazu(u['satz'].replace('___', u['loesung'][0], 1), 'priya')
        elif t == 'ordnen': dazu(u['satz'], 'priya')
        elif t == 'uebersetzen': dazu(u['en'][0], 'priya')
        elif t == 'fehler': dazu(u['richtig'][0], 'priya')
        elif t == 'umformen': dazu(u['loesung'][0], 'priya')
    # Gleicher Text mit gleicher Stimme nur einmal
    return list(dict.fromkeys(aus))

def lektionen():
    for f in sorted(glob.glob(os.path.join(HIER, 'inhalte', '*', '[0-9][0-9].json'))):
        l = json.load(open(f, encoding='utf8')); yield f"{l['stufe']}-{l['nr']:02d}", l
    for s in TEMPO: yield f'test-{s}', {'stufe': s, 'standtest': json.load(open(os.path.join(HIER, 'inhalte', 'standtest', s + '.json'), encoding='utf8'))}

def name(text, stimme, tempo, ph): return hashlib.sha1(f'{text}|{stimme}|{tempo}|{ph}'.encode()).hexdigest()

def auftraege():
    gesehen = {}
    for lid, l in lektionen():
        for text, wer, satz in clips(l):
            s = STIMMEN[wer]; ph = laute(text, s[0] == 'b', satz); t = TEMPO[l['stufe']]
            gesehen.setdefault(name(text, s, t, ph), (text, s, t, ph))
    return gesehen

def modell():
    from huggingface_hub import snapshot_download
    b = snapshot_download('onnx-community/Kokoro-82M-v1.0-ONNX', allow_patterns=['onnx/model.onnx', 'tokenizer.json', 'voices/*'], local_files_only=bool(os.environ.get('HF_HUB_OFFLINE')))
    o = ort.SessionOptions(); o.intra_op_num_threads = 1; o.inter_op_num_threads = 1
    return b, json.load(open(b + '/tokenizer.json'))['model']['vocab'], ort.InferenceSession(b + '/onnx/model.onnx', o)

def stuecke(ph, grenze=320):
    """Lange Absätze an Satzenden teilen, das Modell nimmt höchstens 510 Zeichen."""
    aus = ['']
    for s in re.split(r'(?<=[.!?…]) ', ph):
        if aus[-1] and len(aus[-1]) + len(s) > grenze: aus.append('')
        aus[-1] = (aus[-1] + ' ' + s).strip()
    r = []
    for s in aus:
        while len(s) > 500: i = s.rfind(' ', 0, 500); r.append(s[:i]); s = s[i + 1:]
        r.append(s)
    return r

def rechnen(liste):
    b, vocab, s = modell(); stimmen = {}
    for n, (text, stimme, tempo, ph) in liste:
        ziel = os.path.join(LAGER, n + '.mp3')
        if os.path.exists(ziel): continue
        if stimme not in stimmen: stimmen[stimme] = np.fromfile(f'{b}/voices/{stimme}.bin', dtype=np.float32).reshape(-1, 1, 256)
        teile = []
        for p in stuecke(ph):
            ids = [vocab[c] for c in p if c in vocab]
            a = s.run(None, {'input_ids': np.array([[0, *ids, 0]], dtype=np.int64), 'style': stimmen[stimme][min(len(ids), 509)], 'speed': np.array([tempo], dtype=np.float32)})[0].squeeze()
            laut = np.flatnonzero(np.abs(a) > 0.008)
            if len(laut): a = a[max(0, laut[0] - 1200):laut[-1] + 2400]
            teile += [a, np.zeros(6000, np.float32)]
        a = np.concatenate(teile[:-1]); stark = np.sqrt(np.mean(a[np.abs(a) > 0.01] ** 2)) if (np.abs(a) > 0.01).any() else 1
        a = np.clip(a * min(0.12 / stark, 0.97 / max(1e-6, np.abs(a).max())), -1, 1)
        a = np.concatenate([np.zeros(720, np.float32), a.astype(np.float32), np.zeros(1200, np.float32)])
        mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', '24000', '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '40k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], input=a.tobytes(), capture_output=True, check=True).stdout
        open(ziel + '.teil', 'wb').write(mp3); os.replace(ziel + '.teil', ziel)

ARP = {'b':'B','d':'D','f':'F','h':'HH','j':'Y','k':'K','l':'L','m':'M','n':'N','p':'P','s':'S','t':'T','v':'V','w':'W','z':'Z','ɡ':'G','ŋ':'NG','ɹ':'R','ʃ':'SH','ʒ':'ZH','ð':'DH','θ':'TH','ʤ':'JH','ʧ':'CH','ə':'AH','i':'IY','u':'UW','ɑ':'AA','ɔ':'AO','ɛ':'EH','ɜ':'ER','ɪ':'IH','ʊ':'UH','ʌ':'AH','A':'EY','I':'AY','W':'AW','Y':'OY','O':'OW','Q':'OW','æ':'AE','ᵊ':'AH','ᵻ':'IH','ɾ':'T','ʔ':'T','ɒ':'AA','a':'AE','ɐ':'AH'}
def arpabet(ph):
    r = []
    for c in ph:
        a = ARP.get(c)
        if a and not (a == 'R' and r and r[-1] == 'ER'): r.append(a)
    return r

VOKAL = set('əiuɑɔɛɜɪʊʌAIWYOQæᵊᵻɒa')
ANLAUT = set('p b t d k ɡ f v θ ð s z ʃ ʒ h m n l ɹ w j ʧ ʤ pl pɹ pj bl bɹ bj tɹ tj tw dɹ dj dw kl kɹ kj kw ɡl ɡɹ ɡw fl fɹ fj θɹ ʃɹ sl sw sp st sk sm sn spl spɹ stɹ skɹ skw stj spj mj nj vj hj lj'.split())
IPA = {'A':'eɪ','I':'aɪ','W':'aʊ','Y':'ɔɪ','O':'oʊ','Q':'əʊ','ʤ':'dʒ','ʧ':'tʃ','ᵊ':'ə','ᵻ':'ɪ','ɾ':'t','ɹ':'r','ɡ':'ɡ','a':'æ','ɐ':'ə'}
def ipa(ph):
    """Betonungszeichen vor die Silbe statt vor den Vokal, dann die im Wörterbuch üblichen Zeichen"""
    aus = ''
    for c in re.sub(r'[^\w\sˈˌː]', '', ph).strip():
        if c in 'ˈˌ':
            i = len(aus)
            while i > 0 and aus[i - 1] not in VOKAL | set(' ːˈˌ') and aus[i - 1:].strip() in ANLAUT: i -= 1
            aus = aus[:i] + c + aus[i:]
        else: aus += c
    return ''.join(IPA.get(c, c) for c in aus)

def packen(nur=()):
    os.makedirs(ZIEL, exist_ok=True); gesamt = 0
    for lid, l in lektionen():
        if nur and lid not in nur: continue
        daten = b''; v = []
        for text, wer, satz in clips(l):
            s = STIMMEN[wer]; t = TEMPO[l['stufe']]
            m = open(os.path.join(LAGER, name(text, s, t, laute(text, s[0] == 'b', satz)) + '.mp3'), 'rb').read()
            v.append([text, wer, len(daten), len(m)]); daten += m
        saetze = {}; schrift = {}
        for t in () if 'standtest' in l else dict.fromkeys([w['en'] for w in l['woerter']] + [w['satz'] for w in l['woerter']] + [z['en'] for z in l['dialog']['zeilen']] + l['aussprache']['saetze'] + [x for p in l['aussprache'].get('paare', []) for x in p]):
            satz = next((w['satz'] for w in l['woerter'] if w['en'] == t), None)
            if satz and t.lower() in MEHRDEUTIG: saetze[t] = [[t, ' '.join(arpabet(laute(t, False, satz)))]]
            else: saetze[t] = [[w, ' '.join(arpabet(p))] for w, p in lautworte(t, False)]
        if 'standtest' not in l: schrift = {w['en']: ipa(laute(w['en'], True, w['satz'])) for w in l['woerter']}
        open(os.path.join(ZIEL, lid + '.mp3'), 'wb').write(daten)
        json.dump({'clips': v, 'laute': saetze, 'ipa': schrift}, open(os.path.join(ZIEL, lid + '.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
        gesamt += len(daten); print(lid, len(v), 'Aufnahmen', round(len(daten) / 1e6, 2), 'MB', flush=True)
    print('gesamt', round(gesamt / 1e6, 1), 'MB,', round(gesamt / 5000 / 3600, 2), 'Stunden')

if __name__ == '__main__':
    if sys.argv[1] == 'packen': packen(sys.argv[2:])
    else:
        n = int(sys.argv[2]) if len(sys.argv) > 2 else 4
        offen = [(k, v) for k, v in auftraege().items() if not os.path.exists(os.path.join(LAGER, k + '.mp3'))]
        print(len(offen), 'Aufnahmen offen', flush=True)
        kinder = []
        for i in range(n):
            if os.fork() == 0: rechnen(offen[i::n]); os._exit(0)
        ok = all(os.waitstatus_to_exitcode(os.wait()[1]) == 0 for _ in range(n)); print('fertig' if ok else 'FEHLER'); sys.exit(0 if ok else 1)
