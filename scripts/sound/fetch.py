"""Download the CC0 recordings the game's sound is made from. Usage: python scripts/sound/fetch.py   (about 380 MB, kept outside the repo)"""
import io, json, os, re, urllib.parse, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
from kit import SRC

AGENT = {"User-Agent": "Mozilla/5.0"}
OGA = "https://opengameart.org/sites/default/files/"
PACKS = {
    "casino": "kenney_casino-audio.zip", "interface": "kenney_interfaceSounds.zip", "rpg": "RPGsounds_Kenney.zip",
    "sfx100": "100-CC0-SFX_0.zip", "metalwood": "100-CC0-wood-metal-SFX.zip", "bangs": "25-CC0-bang-sfx.zip", "rpg80": "80-CC0-RPG-SFX_0.zip",
}
VSCO = "https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/"
WANT = [
    r"^Percussion/(Marimba|Xylo|Glock)/", r"^Strings/Solo Contrabass/Pizz/.*_v1_rr1", r"^Strings/Violin Section/Pizz/.*_v2_rr1",
    r"^Brass/Trumpet/stac/.*_v3_rr1", r"^Brass/Trumpet/susvib/.*_v2", r"^Brass/Tenor Trombone/stac/.*_v4_rr1", r"^Brass/Tenor Trombone/sus/", r"^Brass/F Horn/sus/",
    r"^Woodwinds/Flute/stac/.*_v2_rr1", r"^Woodwinds/Flute/susvib/", r"^Strings/Violin Section/(Trem/|Spic/.*_v2_rr1|susVib/.*_v1)", r"^Strings/Cello Section/spic/.*_v2_RR1",
    r"^Percussion/(BDrumNewhit_v[3-7]_rr1|Snare2-HitSN_v[579]_rr\d|Snare2-rollSN|Conga|Quinto|Tumba|Claves1_Hit_v[23]|Cowbell1_Hit_v[23]|Triangle[36]-Hit|Tamb1|cymbal-crash|susCymb1-(cresc|hit_)|BellTree|gongHit)",
    r"^Percussion/Timpani/Timpani\d_Hit_v[34]_rr1", r"^Percussion/Timpani/Rolls", r"^VSCO 1 Percussion/varWood/(Camo's Shaker|slapstick|wood_click)", r"^Miscellania Raw/Misc 1/glass", r"^Miscellania Raw/Misc 2/glock_gliss",
]


def get(url):
    for left in (2, 1, 0):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60).read()
        except Exception:
            if not left: raise


def pack(item):
    name, file = item
    to = os.path.join(SRC, "packs", name)
    if not os.path.isdir(to):
        zipfile.ZipFile(io.BytesIO(get(OGA + file))).extractall(to)


def sample(path):
    to = os.path.join(SRC, "vsco", path)
    if os.path.exists(to): return
    os.makedirs(os.path.dirname(to), exist_ok=True)
    data = get(VSCO + urllib.parse.quote(path))
    open(to, "wb").write(data)


if __name__ == "__main__":
    tree = json.loads(get("https://api.github.com/repos/sgossner/VSCO-2-CE/git/trees/master?recursive=1"))["tree"]
    files = [t["path"] for t in tree if t["path"].endswith(".wav") and any(re.search(w, t["path"]) for w in WANT)]
    with ThreadPoolExecutor(20) as pool:
        list(pool.map(pack, PACKS.items()))
        list(pool.map(sample, files))
    print(f"{len(PACKS)} packs and {len(files)} instrument samples in {SRC}")
