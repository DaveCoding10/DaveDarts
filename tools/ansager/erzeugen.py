"""Erzeugt alle Ansagen für die Live-Übersicht.

Schreibt public/ansager/<100 … 180>.mp3, game-shot.mp3, game-on.mp3
und src/lib/ansager.json (wann die Stimme in jeder Datei endet – dort setzt „Game shot!“ ein).
Aufruf aus tools/ansager/ – siehe README.md.
"""
import json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(__file__))
from stimme import Caller, STYLE, phrase, render, extra, master
import soundfile as sf

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'ansager')
VOICE = os.environ.get('STIMME', 'en-us-ryan-high')

def mp3(x, sr, name):
    with tempfile.NamedTemporaryFile(suffix='.wav') as tmp:
        sf.write(tmp.name, x, sr)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', tmp.name, '-ac', '1', '-ar', str(sr), '-codec:a', 'libmp3lame', '-b:a', '56k', os.path.join(OUT, name + '.mp3')], check=True)

def main():
    os.makedirs(OUT, exist_ok=True)
    c = Caller(VOICE)
    ends = {}
    for n in range(100, 181):
        text, plan, contour = phrase(c, n, STYLE)
        x, _ = render(c, text, plan, contour)
        mp3(x, c.sr, str(n)); ends[str(n)] = round(master.speech_end, 3)
    for name, text in [('game-shot', 'Game shot!'), ('game-on', 'Game on!')]:
        x, _ = extra(c, text)
        mp3(x, c.sr, name); ends[name] = round(master.speech_end, 3)
    with open(os.path.join(ROOT, 'src', 'lib', 'ansager.json'), 'w') as f:
        json.dump(ends, f, separators=(',', ':'))
        f.write('\n')
    print(len(ends), 'Ansagen geschrieben nach', OUT)

if __name__ == '__main__':
    main()
