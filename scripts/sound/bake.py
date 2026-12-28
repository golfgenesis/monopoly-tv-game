"""Render everything to packages/shared/sound. Usage: python scripts/sound/bake.py [name ...]"""
import json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "packages", "shared", "sound")
LOOPS = {"lobby": "lobby_song", "play": "play_song", "tense": "tense_song"}
PAD = 0.1  # seconds of the loop repeated before and after it: MP3 blurs a file's two ends


def write(name, x, rate, sr):
    os.makedirs(OUT, exist_ok=True)
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(sr), "-ac", "2", "-i", "-", "-map_metadata", "-1", "-c:a", "libmp3lame", *rate, os.path.join(OUT, name + ".mp3")]
    subprocess.run(cmd, input=x.astype(np.float32).tobytes(), check=True)


def one(name):
    import kit
    if name in LOOPS:
        import music
        x = getattr(music, LOOPS[name])()
        n = int(PAD * kit.SR)
        write("music-" + name, np.vstack([x[-n:], x, x[:n]]), ["-b:a", "128k"], kit.SR)
        return name, len(x) / kit.SR, True
    import effects
    x = effects.finish(name)
    write(name, x, ["-q:a", "4"], kit.SR)
    return name, len(x) / kit.SR, False


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import effects
    names = sys.argv[1:] or [*LOOPS, *effects.SOUNDS]
    with ProcessPoolExecutor(min(6, os.cpu_count() or 2)) as pool:
        for name, seconds, loop in pool.map(one, names):
            print(f"{name:10} {seconds:6.2f} s", "loop" if loop else "", flush=True)
