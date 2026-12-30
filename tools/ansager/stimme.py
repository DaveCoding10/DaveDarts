"""Ansager-Stimme: Piper (Länge jedes Lauts einstellbar) → Praat (Melodie, tiefer) → Abmischung (kräftig, S-Laute gedämpft, etwas Hall)."""
import os, warnings
warnings.filterwarnings('ignore')
import numpy as np, onnxruntime as ort, parselmouth
from parselmouth.praat import call
from scipy import signal
from piper_tts import PiperVoice

VOWELS = set('aeiouɑɐɒæɔəɛɜɪʊʌʏɚɝ') | {'ː'}
HOP = 256
VOICES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'voices')

class Caller:
    def __init__(self, name, speaker=None):
        base = os.path.join(VOICES, name, name)
        self.voice = PiperVoice.load(base + '.onnx')
        self.sess = ort.InferenceSession(os.path.join(VOICES, name, 'dur.onnx'), providers=['CPUExecutionProvider'])
        self.idmap = self.voice.config.phoneme_id_map
        self.sr = self.voice.config.sample_rate
        self.speaker = speaker

    def words(self, text):
        """Laute je Wort: [[(laut, ist_vokal)], ...]"""
        ph = self.voice.phonemize(text)[0]
        out, cur = [], []
        for p in ph:
            if p == ' ':
                if cur: out.append(cur)
                cur = []
            elif p in '!.,?':
                continue
            else:
                cur.append(p)
        if cur: out.append(cur)
        return out

    def _ids(self, text, plan):
        ws = self.words(text)
        ids, spec, tags = [self.idmap['^'][0], 0], [1.0, 1.0], [None, None]
        for wi, w in enumerate(ws):
            p = plan[wi] if wi < len(plan) else {}
            vs, cs = p.get('v', [1.0]), p.get('c', 1.0)
            g, prev_v = -1, False
            for ph in w:
                isv = ph in VOWELS
                if isv and not prev_v: g += 1
                if ph not in 'ˈˌ': prev_v = isv
                f = vs[min(g, len(vs) - 1)] if isv else (1.0 if ph in 'ˈˌ' else cs)
                tag = (wi, g) if isv else None
                for i in self.idmap[ph]:
                    ids += [i, 0]; spec += [f, f]; tags += [tag, tag]
            if wi < len(ws) - 1:
                ids += [self.idmap[' '][0], 0]; spec += [p.get('gap', 1.0)] * 2; tags += [None, None]
        ids += [self.idmap['!'][0], 0, self.idmap['$'][0]]; spec += [1.0, 1.0, 1.0]; tags += [None, None, None]
        return ids, spec, tags

    def _run(self, ids, dur, length, noise):
        args = {'input': np.array([ids], np.int64), 'input_lengths': np.array([len(ids)], np.int64),
                'scales': np.array([noise, length, 0.0], np.float32), 'dur': np.array([[dur]], np.float32)}
        if self.speaker is not None: args['sid'] = np.array([self.speaker], np.int64)
        audio, w = self.sess.run(None, args)
        return audio.squeeze().astype(np.float64), np.asarray(w).squeeze()

    def synth(self, text, plan, length=1.0, noise=0.55):
        """plan: je Wort 'v' = Vokalgruppen (Zahl = Faktor, Text '0.8s' = feste Länge in Sekunden; der letzte gilt weiter),
        'c' = Faktor für Konsonanten, 'gap' = Faktor für die Pause danach. Gibt Audio und [(wort, gruppe, start, ende)]."""
        ids, spec, tags = self._ids(text, plan)
        _, raw = self._run(ids, np.ones(len(ids)), length, noise)   # Dauern sind ohne noise_w immer gleich
        fps = self.sr / HOP
        dur = np.ones(len(ids))
        groups = {}
        for k, tag in enumerate(tags):
            if tag is not None: groups.setdefault(tag, []).append(k)
        for k, f in enumerate(spec):
            if not isinstance(f, str): dur[k] = f
        for tag, ks in groups.items():
            f = spec[ks[0]]
            if isinstance(f, str):
                want = float(f[:-1]) * fps
                have = sum(max(1, raw[k]) for k in ks)
                for k in ks: dur[k] = want / have
        audio, w = self._run(ids, dur, length, noise)
        t = np.concatenate([[0], np.cumsum(w)]) / fps
        out = [(tag[0], tag[1], t[ks[0]], t[ks[-1] + 1]) for tag, ks in sorted(groups.items())]
        return audio, out

def st(base, semis):
    return base * 2 ** (semis / 12)

def melody(snd, groups, contour, base, formant=0.9, vib=(5.2, 0.35)):
    """contour: je (wort, gruppe) Halbtöne [start, ende] über base; dazwischen gleitet die Tonhöhe. Dehnt nichts."""
    s = snd
    if formant != 1.0:
        s = call(s, 'Change gender', 60, 300, formant, 0, 1.0, 1.0)
    man = call(s, 'To Manipulation', 0.01, 55, 320)
    tier = call(man, 'Extract pitch tier')
    call(tier, 'Remove points between', 0, s.duration)
    for key, pts in groups_with(contour, groups):
        _, _, t0, t1 = key
        n = max(2, int((t1 - t0) / 0.02))
        for i in range(n + 1):
            x = t0 + (t1 - t0) * i / n
            semi = float(np.interp(i / n, np.linspace(0, 1, len(pts)), pts))
            if t1 - t0 > 0.35 and vib:  # langer Vokal: leichtes Vibrato, setzt erst nach 0,15 s ein
                ramp = min(1, max(0, (x - t0 - 0.15) / 0.2))
                semi += vib[1] * ramp * np.sin(2 * np.pi * vib[0] * (x - t0))
            call(tier, 'Add point', x, st(base, semi))
    call([tier, man], 'Replace pitch tier')
    return call(man, 'Get resynthesis (overlap-add)')

def groups_with(contour, groups):
    for g in groups:
        c = contour.get((g[0], g[1]))
        if c is None: c = contour.get((g[0], -1), (0, 0))
        yield g, c

def biquad(kind, f, sr, q=0.7, gain=0.0):
    A = 10 ** (gain / 40); w = 2 * np.pi * f / sr; al = np.sin(w) / (2 * q); cw = np.cos(w)
    if kind == 'peak':
        b = [1 + al * A, -2 * cw, 1 - al * A]; a = [1 + al / A, -2 * cw, 1 - al / A]
    elif kind == 'hp':
        b = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2]; a = [1 + al, -2 * cw, 1 - al]
    elif kind == 'lowshelf':
        sq = 2 * np.sqrt(A) * al
        b = [A * ((A + 1) - (A - 1) * cw + sq), 2 * A * ((A - 1) - (A + 1) * cw), A * ((A + 1) - (A - 1) * cw - sq)]
        a = [(A + 1) + (A - 1) * cw + sq, -2 * ((A - 1) + (A + 1) * cw), (A + 1) + (A - 1) * cw - sq]
    return np.array(b) / a[0], np.array(a) / a[0]

def compress(x, sr, thr_db=-22, ratio=4, att=0.004, rel=0.12):
    env = np.zeros_like(x); e = 0.0
    ka, kr = np.exp(-1 / (att * sr)), np.exp(-1 / (rel * sr))
    ax = np.abs(x)
    for i in range(len(x)):
        k = ka if ax[i] > e else kr
        e = k * e + (1 - k) * ax[i]; env[i] = e
    db = 20 * np.log10(env + 1e-9)
    over = np.maximum(0, db - thr_db)
    return x * 10 ** (-(over * (1 - 1 / ratio)) / 20)

def reverb(x, sr, rt60=1.3, wet=0.16, pre=0.025, seed=7):
    rng = np.random.default_rng(seed)
    n = int(rt60 * sr)
    t = np.arange(n) / sr
    ir = rng.standard_normal(n) * np.exp(-6.9 * t / rt60)
    b, a = signal.butter(2, [300 / (sr / 2), 4500 / (sr / 2)], 'band'); ir = signal.lfilter(b, a, ir)
    ir = np.concatenate([np.zeros(int(pre * sr)), ir]); ir /= np.sqrt(np.sum(ir ** 2))
    tail = signal.fftconvolve(np.concatenate([x, np.zeros(n)]), ir)[: len(x) + n]
    dry = np.concatenate([x, np.zeros(n)])
    return dry + wet * tail

def env_follow(x, sr, att=0.002, rel=0.05):
    b1 = np.exp(-1 / (att * sr)); b2 = np.exp(-1 / (rel * sr))
    ax = np.abs(x); e = np.zeros_like(x); v = 0.0
    for i in range(len(x)):
        k = b1 if ax[i] > v else b2
        v = k * v + (1 - k) * ax[i]; e[i] = v
    return e

def deess(x, sr, f=4200, ratio=0.55, max_cut_db=9):
    """S-Laute dämpfen: Höhen über f dürfen höchstens ratio × so laut sein wie der Rest"""
    bl, al = signal.butter(2, f / (sr / 2), 'low'); bh, ah = signal.butter(2, f / (sr / 2), 'high')
    lo = signal.lfilter(bl, al, signal.lfilter(bl, al, x)); hi = signal.lfilter(bh, ah, signal.lfilter(bh, ah, x))
    el, eh = env_follow(lo, sr), env_follow(hi, sr)
    g = np.minimum(1.0, ratio * el / (eh + 1e-9))
    g = np.maximum(g, 10 ** (-max_cut_db / 20))
    return lo + hi * g

def master(x, sr, drive=1.6, wet=0.16):
    for kind, f, q, g in [('hp', 75, 0.7, 0), ('lowshelf', 160, 0.7, 3.5), ('peak', 420, 1.0, -2.5), ('peak', 2600, 0.9, 3.0), ('peak', 7000, 0.8, -3.0)]:
        b, a = biquad(kind, f, sr, q, g); x = signal.lfilter(b, a, x)
    x = x / (np.max(np.abs(x)) + 1e-9)
    x = np.tanh(drive * x) / np.tanh(drive)          # etwas Sättigung = Druck
    x = compress(x, sr)
    x = deess(x, sr)
    # Ende der Stimme (vor dem Hall) – danach darf die nächste Ansage einsetzen
    loud = np.nonzero(np.abs(x) > 10 ** (-40 / 20))[0]
    speech_end = (loud[-1] if len(loud) else len(x)) / sr
    x = reverb(x, sr, wet=wet)
    # Stille am Ende abschneiden, sanft ausblenden
    env = np.abs(x) > 10 ** (-58 / 20)
    end = min(len(x), np.nonzero(env)[0][-1] + int(0.05 * sr)) if env.any() else len(x)
    x = x[:end]
    fade = int(0.08 * sr); x[-fade:] *= np.linspace(1, 0, fade)
    start_pad = np.zeros(int(0.02 * sr))
    x = np.concatenate([start_pad, x])
    master.speech_end = speech_end + 0.02
    return 0.89 * x / (np.max(np.abs(x)) + 1e-9)

# ---------------------------------------------------------------------------
# Ansagen

ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

def words_for(n):
    r = n - 100
    if r <= 0: return 'One hundred!'
    w = ONES[r] if r < 10 else TEENS[r - 10] if r < 20 else TENS[r // 10] + (f'-{ONES[r % 10]}' if r % 10 else '')
    return f'One hundred and {w}!'

def phrase(c, n, S):
    """Plan (Längen) und Melodie für eine Zahl"""
    text = words_for(n)
    ws = c.words(text)
    big = n == 180
    gpw = []
    for w in ws:
        g, prev = 0, False
        for ph in w:
            isv = ph in VOWELS
            if isv and not prev: g += 1
            if ph not in 'ˈˌ': prev = isv
        gpw.append(g)
    plan = [{'v': [S['one']], 'c': 1.1}]
    # „ONE“ kräftig von oben, „HUN-dred“ fällt, „and“ unten – dann steigt die Zahl
    contour = {(0, 0): [4, 6, 5]}
    if n == 100:
        plan.append({'v': [S['hun'], S['end100']], 'c': 1.05})
        contour[(1, 0)] = [5.5, 4]
        contour[(1, 1)] = [4, 7, 7, 6.5, 2]
        return text, plan, contour
    plan.append({'v': [S['hun'], 1.15], 'c': 1.05, 'gap': S['gap']})
    contour[(1, 0)] = [5.5, 4]
    contour[(1, 1)] = [2.5, 1]
    plan.append({'v': [S['and']], 'c': 0.95})
    contour[(2, 0)] = [0, 0.5]
    # Zahl: alle Vokale etwas gedehnt, der letzte ganz lang und oben
    total = sum(gpw[3:])
    k = 0
    top = S['top180'] if big else S['top']
    for wi in range(3, len(ws)):
        vs = []
        for gi in range(gpw[wi]):
            last = k == total - 1
            vs.append((S['last180'] if big else S['last']) if last else S['mid'])
            if last:
                contour[(wi, gi)] = [top - 2.5, top, top, top - 0.3, top - 4]
            else:
                a = 2 + (k / max(1, total - 1)) * (top - 4)
                contour[(wi, gi)] = [a, a + 1.5]
            k += 1
        plan.append({'v': vs, 'c': 1.0})
    return text, plan, contour

STYLE = {'one': '0.34s', 'hun': '0.24s', 'end100': '0.85s', 'gap': 3.0, 'and': 1.1, 'mid': 1.5, 'last': '0.80s', 'last180': '1.15s', 'top': 7, 'top180': 10}

def render(c, text, plan, contour, base=90, formant=0.9, wet=0.16):
    a, g = c.synth(text, plan)
    snd = parselmouth.Sound(a, c.sr)
    out = melody(snd, g, contour, base, formant)
    x = master(out.values[0].astype(np.float64), c.sr, wet=wet)
    return x, g

def extra(c, text, base=90):
    if text == 'Game shot!':
        plan = [{'v': ['0.30s'], 'c': 1.1}, {'v': ['0.45s'], 'c': 1.1}]
        contour = {(0, 0): [5, 4], (1, 0): [6, 6.5, 2.5]}
    else:  # Game on!
        plan = [{'v': ['0.28s'], 'c': 1.1}, {'v': ['0.75s'], 'c': 1.0}]
        contour = {(0, 0): [3, 3], (1, 0): [4, 7, 7, 6, 1]}
    return render(c, text, plan, contour, base)
