# Ansager-Stimme

Die Live-Übersicht ruft Aufnahmen ab 100 aus wie ein Darts-Caller
(„One hundred … and eightyyy!“). Die Ansagen sind fertige Tonaufnahmen in
`public/ansager/`. Sie werden mit diesem Werkzeug einmal erzeugt und liegen danach
im Projekt, die App braucht dafür also keine Sprachausgabe und kein Internet.

So entsteht eine Ansage:

1. **Piper** spricht den Text. Das Modell ist so angepasst (`modell.py`), dass sich
   die Länge jedes einzelnen Lauts einstellen lässt. Dadurch werden die Vokale gezielt
   gedehnt: „Ooone huuundred“, der letzte Vokal hält bis zu gut einer Sekunde.
2. **Praat** setzt die Stimme tiefer (Grundton 90 Hz, Formanten × 0,9) und legt eine
   Ansager-Melodie darüber: „ONE“ von oben, „and“ unten, die Zahl steigt, der
   letzte Vokal oben mit leichtem Vibrato.
3. **Abmischung** für einen kräftigen Klang: Klangregelung, leichte Sättigung,
   Kompressor, S-Laut-Dämpfung und etwas Hallen-Raum.

## Neu erzeugen

Gebraucht werden Python 3, ffmpeg und das Sprachmodell (etwa 120 MB, nicht im Projekt):

```bash
cd tools/ansager
python3 -m venv venv
./venv/bin/pip install piper-tts onnx praat-parselmouth scipy soundfile
mkdir -p voices/en-us-ryan-high
curl -sL https://github.com/rhasspy/piper/releases/download/v0.0.2/voice-en-us-ryan-high.tar.gz | tar xz -C voices/en-us-ryan-high
./venv/bin/python modell.py voices/en-us-ryan-high/en-us-ryan-high.onnx voices/en-us-ryan-high/dur.onnx
./venv/bin/python erzeugen.py
```

Längen, Melodie und Klang stehen in `stimme.py` (`STYLE`, `phrase`, `master`).

## Quelle und Lizenz der Stimme

Die Stimme stammt aus dem Piper-Modell „Ryan (high)“ (rhasspy/piper). Es wurde auf dem
Datensatz „RyanSpeech“ trainiert (https://www.kaggle.com/datasets/roholazandie/ryanspeech).
Dessen Lizenz ist CC BY-NC-SA 4.0. Die Aufnahmen in `public/ansager/` stehen deshalb
ebenfalls unter CC BY-NC-SA 4.0 und dürfen nur nicht kommerziell genutzt werden.
