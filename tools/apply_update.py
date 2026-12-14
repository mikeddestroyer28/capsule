"""
Applies this update's small edits to src\\App.jsx and src\\JavasOrb.jsx
(and tidies index.html). Run it from the prediction-capsule folder:

    python tools\\apply_update.py

It checks every edit first and changes nothing if one cannot be found.
Backups of the files it changes are saved next to them as *.bak
"""
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

APP = [
    # the video transition
    dict(
        old="import { PhotoFx, VoiceFx, playFxSound, FX_SECONDS } from './Transitions'",
        new="import { PhotoFx, VoiceFx, playFxSound, FX_SECONDS } from './Transitions'\n"
        "import { VideoFx, playVideoFxSound, VIDEO_FX_SECONDS } from './VideoFx'",
        marker="from './VideoFx'",
    ),
    dict(
        old="const fx = nextKind === 'photo' || nextKind === 'voice' ? nextKind : 'warp'",
        new="const fx = nextKind === 'photo' || nextKind === 'voice' || nextKind === 'video' ? nextKind : 'warp'",
        marker="nextKind === 'video' ? nextKind",
    ),
    dict(
        old="stopSound.current = playFxSound(fx)",
        new="stopSound.current = fx === 'video' ? playVideoFxSound() : playFxSound(fx)",
        marker="playVideoFxSound()",
    ),
    dict(
        old="FX_SECONDS[fx] * 1000",
        new="(fx === 'video' ? VIDEO_FX_SECONDS : FX_SECONDS[fx]) * 1000",
        marker="VIDEO_FX_SECONDS : FX_SECONDS",
    ),
    dict(
        old="{warpKind === 'voice' && <VoiceFx />}",
        new="{warpKind === 'voice' && <VoiceFx />}\n          {warpKind === 'video' && <VideoFx />}",
        marker="<VideoFx />",
    ),
    # Javas lines for video, photo and voice capsules
    dict(
        old="emit('step', { step: step === 2 && kind !== 'prediction' ? 99 : step, name: name.trim() })",
        new="emit('step', { step: step === 2 && kind !== 'prediction' ? '2_' + kind : step, name: name.trim() })",
        marker="'2_' + kind",
    ),
    dict(
        old="// Javas: tell him when the home page is showing",
        new="""// Javas: react when a photo, video or voice note is added to the capsule
  const memCount = useRef(0)
  useEffect(() => {
    if (memories.length > memCount.current) {
      const last = memories[memories.length - 1]
      if (last) emit('memory', { kind: last.kind })
    }
    memCount.current = memories.length
  }, [memories])

  // Javas: tell him when the home page is showing""",
        marker="emit('memory'",
    ),
    # the responsive styles go last so they win
    dict(
        old="import './showcase.css'",
        new="import './showcase.css'\nimport './responsive.css'",
        marker="./responsive.css",
    ),
]

ORB = [
    dict(
        old="if (st.step <= 4) trySay('idle_' + st.step, 'idle_' + st.step, {}, 0)",
        new="if (typeof st.step === 'string' || st.step <= 4) trySay('idle_' + st.step, 'idle_' + st.step, {}, 0)",
        marker="typeof st.step === 'string'",
    ),
    dict(
        old="say('locked_in', { priority: 'high' })",
        new="""say('locked_in', { priority: 'high' })
    } else if (d.type === 'memory') {
      const mk = 'memory_' + (d.kind === 'audio' ? 'voice' : d.kind)
      schedule('memory', () => trySay(mk, mk, {}, 2), 900)""",
        marker="d.type === 'memory'",
    ),
]

# nice to have: skipped quietly if the lines are not found
HTML = [
    dict(
        old='<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        new='<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />\n'
        '    <meta name="theme-color" content="#04060f" />\n'
        '    <meta name="description" content="Seal a prediction, a video, your photos or a voice note in a time capsule. It comes back to you on the day you choose." />',
        marker="viewport-fit=cover",
    ),
    dict(
        old="<title>prediction-capsule</title>",
        new="<title>capsule. | Seal it. Forget it. Be proven right.</title>",
        marker="capsule. | Seal it",
    ),
]


def plan(path, edits, required):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    for i, e in enumerate(edits, 1):
        if e["marker"] in text:
            print("  edit", i, "is already in place")
            continue
        n = text.count(e["old"])
        if n != 1:
            if required:
                print("  PROBLEM with edit", i, ": expected to find this line once, found", n, "times:")
                print("   ", e["old"])
                return None
            print("  skipped edit", i, "(line not found)")
            continue
        text = text.replace(e["old"], e["new"])
        print("  edit", i, "ready")
    return text


def main():
    jobs = [
        ("src/App.jsx", APP, True),
        ("src/JavasOrb.jsx", ORB, True),
        ("index.html", HTML, False),
    ]
    results = {}
    ok = True
    for rel, edits, required in jobs:
        path = os.path.join(ROOT, *rel.split("/"))
        print(rel)
        if not os.path.exists(path):
            print("  cannot find this file")
            if required:
                ok = False
            continue
        out = plan(path, edits, required)
        if out is None:
            ok = False
        else:
            results[path] = out
    if not ok:
        print("\nNothing was changed. Copy the lines above and send them to me.")
        sys.exit(1)
    for path, text in results.items():
        shutil.copyfile(path, path + ".bak")
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
    print("\nDone. The old versions are saved as .bak files next to them.")


if __name__ == "__main__":
    main()