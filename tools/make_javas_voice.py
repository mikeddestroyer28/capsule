"""
Makes Javas's voice files from the lines in src/javasDirector.js
using Microsoft's free neural voices (the same family your desktop Javas uses).

Run these from the prediction-capsule folder:

  python tools\\make_javas_voice.py samples                   7 sample files to listen to
  python tools\\make_javas_voice.py make en-GB-RyanNeural     makes only the files that do not exist yet
  python tools\\make_javas_voice.py remake en-GB-RyanNeural   makes every file again (use it to change the voice)
  python tools\\make_javas_voice.py list                      every line and its file name
                                                             (use it to record the lines yourself)
Optional last argument: speed, for example +5% or -5% (default +5%).
"""
import asyncio
import os
import re
import sys

try:
    import edge_tts
except ImportError:
    print("edge-tts is not installed. Run:  python -m pip install edge-tts")
    sys.exit(1)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LINES_FILE = os.path.join(ROOT, "src", "javasDirector.js")
OUT_DIR = os.path.join(ROOT, "public", "javas")
SAMPLE_DIR = os.path.join(ROOT, "voice-samples")

SAMPLE_VOICES = [
    "en-GB-RyanNeural",
    "en-GB-ThomasNeural",
    "en-GB-OliverNeural",
    "en-GB-AlfieNeural",
    "en-US-AndrewMultilingualNeural",
    "en-US-BrianMultilingualNeural",
    "en-US-GuyNeural",
]
SAMPLE_TEXT = (
    "Good day. I am Javas. Shall we see if the universe complies, "
    "or should I prepare the humble pie?"
)


def read_lines():
    text = open(LINES_FILE, encoding="utf-8").read()
    start = text.index("export const LINES = {")
    end = text.index("\n}\n", start)
    lines = {}
    moment = None
    for raw in text[start:end].split("\n"):
        head = re.match(r"^\s{2}([a-z_0-9]+):\s*\[\s*$", raw)
        if head:
            moment = head.group(1)
            lines[moment] = []
            continue
        if moment and raw.strip().startswith("]"):
            moment = None
            continue
        if moment:
            item = re.match(r"^\s*'((?:[^'\\]|\\.)*)',?\s*$", raw)
            if item:
                lines[moment].append(item.group(1).replace("\\'", "'"))
    return lines


async def save(text, voice, rate, path):
    try:
        await edge_tts.Communicate(text, voice, rate=rate).save(path)
        print("made   " + os.path.basename(path))
    except Exception as e:
        print("FAILED " + os.path.basename(path) + "  (" + str(e) + ")")


async def make_samples(rate):
    os.makedirs(SAMPLE_DIR, exist_ok=True)
    for voice in SAMPLE_VOICES:
        await save(SAMPLE_TEXT, voice, rate, os.path.join(SAMPLE_DIR, voice + ".mp3"))
    print("\nListen to the files in the voice-samples folder, then run:")
    print("  python tools\\make_javas_voice.py make <voice name>")


async def make_all(voice, rate, force):
    os.makedirs(OUT_DIR, exist_ok=True)
    lines = read_lines()
    made = 0
    kept = 0
    for moment, items in lines.items():
        for i, text in enumerate(items, 1):
            path = os.path.join(OUT_DIR, moment + "-" + str(i) + ".mp3")
            if os.path.exists(path) and not force:
                kept += 1
                continue
            await save(text, voice, rate, path)
            made += 1
    print("\nDone: " + str(made) + " files made, " + str(kept) + " already there, in public\\javas. Reload the site.")


def main():
    args = sys.argv[1:]
    cmd = args[0] if args else ""
    if cmd == "samples":
        asyncio.run(make_samples(args[1] if len(args) > 1 else "+5%"))
    elif cmd in ("make", "remake") and len(args) >= 2:
        asyncio.run(make_all(args[1], args[2] if len(args) > 2 else "+5%", cmd == "remake"))
    elif cmd == "list":
        for moment, items in read_lines().items():
            for i, text in enumerate(items, 1):
                print(moment + "-" + str(i) + "   " + text)
    else:
        print(__doc__)


if __name__ == "__main__":
    main()