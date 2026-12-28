"""The three loops. One tune, three moods, so they belong together.

A marimba doubled an octave up plays like a ranat ek, with its rolled long notes;
ching and chap mark the beat; under it a party band of bass, claps and brass.
Melodies are written in sixteenths: "C5:2" = C5 for two sixteenths, "-:4" = rest.
"""
import numpy as np
from kit import SR, Instrument, Mix, band, clap, fade, hat, kick, limit, load, pan, reverb, rng, sweep, tone

MALLET = 12.12
marimba = Instrument("vsco/Percussion/Marimba/*.wav", MALLET, 1.2)
xylo = Instrument("vsco/Percussion/Xylo/*.wav", MALLET, 0.6)
glock = Instrument("vsco/Percussion/Glock/*.wav", MALLET, 1.6)
bass = Instrument("vsco/Strings/Solo Contrabass/Pizz/*.wav", 11.95, 0.5)
pizz = Instrument("vsco/Strings/Violin Section/Pizz/*.wav", 11.95, 0.3)
flute = Instrument("vsco/Woodwinds/Flute/susvib/*.wav", 12.0)
flick = Instrument("vsco/Woodwinds/Flute/stac/*.wav", 11.85, 0.3)
trumpet = Instrument("vsco/Brass/Trumpet/stac/*.wav", 12.0, 0.35)
trombone = Instrument("vsco/Brass/Tenor Trombone/stac/*.wav", 11.9, 0.35)
spic = Instrument("vsco/Strings/Cello Section/spic/*.wav", 11.9, 0.28)
trem = Instrument("vsco/Strings/Violin Section/Trem/*_v1*.wav", 11.9)
strings = Instrument("vsco/Strings/Violin Section/susVib/*.wav", 11.95)

DRUM = {
    "lo": load("vsco/Percussion/Tumba-HitN_v3_rr1*.wav", b=0.5), "mid": load("vsco/Percussion/Conga-HitN_v3_rr1*.wav", b=0.4),
    "hi": load("vsco/Percussion/Quinto-HitN_v3_rr1*.wav", b=0.35), "ching": load("vsco/Percussion/Triangle6-Hit_v2_rr1*.wav", b=1.6),
    "chap": load("vsco/Percussion/Triangle6-HitM_v2_rr1*.wav", b=0.12), "snare": load("vsco/Percussion/Snare2-HitSN_v7_rr1*.wav", b=0.3),
    "ghost": load("vsco/Percussion/Snare2-HitSN_v5_rr1*.wav", b=0.18), "crash": load("vsco/Percussion/cymbal-crash1_mf_rr1.wav", b=3.2),
    "tamb": load("vsco/Percussion/Tamb1-Hit_v2_rr1*.wav", b=0.25), "wood": load("vsco/Percussion/Claves1_Hit_v3_rr1*.wav", b=0.2),
    "cow": load("vsco/Percussion/Cowbell1_Hit_v2_rr1*.wav", b=0.25), "boom": load("vsco/Percussion/BDrumNewhit_v6_rr1*.wav", b=1.2),
}
SHAKE = [load(f"vsco/VSCO 1 Percussion/varWood/Camo's Shaker/shake{i}.wav", b=0.12) for i in (1, 2, 4, 5)]
KICK, CLAP, HAT = kick(), clap(), hat()

CHORDS = {
    "C": ["C", "E", "G"], "Am": ["A", "C", "E"], "F": ["F", "A", "C"], "G": ["G", "B", "D"], "Em": ["E", "G", "B"], "Dm": ["D", "F", "A"], "E": ["E", "G#", "B"], "G7": ["G", "B", "F"],
}


def parse(line):
    at = 0
    for word in line.split():
        name, n = word.split(":")
        if name != "-":
            yield at, name, float(n)
        at += float(n)


class Song:
    def __init__(self, bpm, bars, swing=0.0):
        self.step, self.bars, self.swing = 60 / bpm / 4, bars, swing
        self.seconds = bars * 16 * self.step
        self.parts = {}

    def at(self, bar, s):
        late = self.swing * self.step if int(s) % 2 else 0
        return (bar * 16 + s) * self.step + late

    def put(self, part, bar, s, x, gain=1.0, p=0.0, loose=0.004):
        mix = self.parts.setdefault(part, Mix(self.seconds + 4))
        mix.add(max(0, self.at(bar, s) + rng.normal(0, loose)), x, gain * (1 + rng.normal(0, 0.05)), p)

    def tune(self, part, bar, lines, play):
        for i, line in enumerate(lines):
            for s, name, n in parse(line):
                play(part, bar + i, s, name, n)

    def loop(self, levels, wet, master, loud):
        """Sum the parts, wrap the tails round to the start, add the room, and bring it to a level."""
        n = int(round(self.seconds * SR))
        total = np.zeros((n, 2))
        send = np.zeros((n, 2))
        for name, mix in self.parts.items():
            x = mix.x[:n].copy()
            rest = mix.x[n:]
            x[: len(rest)] += rest
            x = x / np.sqrt((x ** 2).mean() + 1e-12) * 10 ** (levels[name] / 20)
            total += x
            send += x * wet.get(name, 0.15)
        # the room, wrapped the same way: run the loop twice and keep the second pass
        wetted = reverb(np.vstack([send, send]), 1.0, 1.4) - np.vstack([send, send, np.zeros((int(1.4 * SR), 2))])
        total += wetted[n:2 * n]
        total = band(np.vstack([total, total]), lo=38)[n:]
        total = total / np.sqrt((total ** 2).mean()) * loud
        return limit(np.vstack([total, total]))[n:] if master else total


def ranat(song, gain=1.0, high=True, p=-0.15):
    """Ranat ek: octaves struck together; anything a beat and a half or longer is rolled."""

    def play(part, bar, s, name, n):
        low = name[:-1] + str(int(name[-1]) - 1)
        if n >= 6:
            hits = int(n * 2) - 2
            for i in range(hits):
                swell = 0.42 + 0.3 * np.sin(np.pi * i / hits) + (0.35 if i == 0 else 0)
                song.put(part, bar, s + i / 2, marimba.note(name if i % 2 == 0 else low, 0.4), gain * swell, p, 0.002)
        else:
            accent = 1.0 if s % 4 == 0 else 0.82
            song.put(part, bar, s, marimba.note(name, 0.9), gain * accent, p)
            song.put(part, bar, s, marimba.note(low, 0.9), gain * accent * 0.7, p)
        if high:
            song.put(part, bar, s, xylo.note(name, 0.3), gain * 0.3, p)

    return play


def chord_at(chords, bar):
    return CHORDS[chords[bar % len(chords)]]


def groove(song, chords, first, last, o):
    """Bass, off-beat pizzicato and drums from bar `first` to `last`. `o` says who plays."""
    for bar in range(first, last):
        root, third, fifth = chord_at(chords, bar)
        end = bar == last - 1
        if "bass" in o:
            for s, name, d, v in [(0, root + "2", 0.42, 1), (3, root + "2", 0.2, 0.6), (6, fifth + "2", 0.3, 0.85), (8, root + "2", 0.35, 0.9), (11, fifth + "2", 0.2, 0.6), (14, third + "2", 0.25, 0.8)]:
                n = bass.note(name, d)
                song.put("bass", bar, s, n, v, 0, 0.002)
        if "pizz" in o:
            for s in (2, 6, 10, 14):
                for i, name in enumerate((third + "4", fifth + "4", root + "5")):
                    song.put("pizz", bar, s, pizz.note(name, 0.22), 0.8 if s in (6, 14) else 1, 0.35 - i * 0.3)
        if "arp" in o:
            for i, s in enumerate(range(0, 16, 2)):
                name = [root + "4", fifth + "4", root + "5", fifth + "4", third + "5", fifth + "4", root + "5", fifth + "4"][i]
                song.put("arp", bar, s, marimba.note(name, 0.5), 0.7 if i % 2 else 0.9, 0.3)
        if "ching" in o:
            song.put("ching", bar, 4, DRUM["ching"], 0.8, 0.25)
            song.put("ching", bar, 12, DRUM["chap"], 1, 0.25)
        if "hand" in o:
            for s, d, v in [(0, "lo", 1), (3, "mid", 0.6), (6, "hi", 0.8), (8, "mid", 0.7), (10, "lo", 0.85), (12, "hi", 0.75), (14, "hi", 0.6), (15, "mid", 0.5)]:
                song.put("hand", bar, s, DRUM[d], v, {"lo": -0.35, "mid": -0.15, "hi": 0.2}[d])
        if "shake" in o:
            for s in range(0, 16, 1 if "fast" in o else 2):
                song.put("shake", bar, s, SHAKE[int(rng.integers(4))], (1 if s % 4 == 2 else 0.55), 0.4)
        if "kick" in o:
            for s, v in [(0, 1), (8, 1), (11, 0.6)] if bar % 2 == 0 else [(0, 1), (6, 0.65), (8, 1)]:
                song.put("kick", bar, s, KICK, v, 0, 0.001)
        if "clap" in o:
            for s in (4, 12):
                song.put("clap", bar, s, CLAP, 1, 0.05, 0.002)
                song.put("clap", bar, s, DRUM["snare"], 0.5, 0, 0.002)
        if "hat" in o:
            for s in range(0, 16, 2):
                song.put("hat", bar, s, HAT, 1 if s % 4 == 2 else 0.5, -0.3)
        if "brass" in o:
            for s, d, v in [(0, 0.16, 1), (3, 0.12, 0.8), (6, 0.22, 1)] if bar % 2 == 0 else [(6, 0.12, 0.8), (8, 0.12, 0.85), (10, 0.3, 1)]:
                for i, name in enumerate((root + "4", third + "4", fifth + "4", root + "5")):
                    song.put("brass", bar, s, trumpet.note(name, d), v, -0.4 + i * 0.25)
                song.put("brass", bar, s, trombone.note(root + "3", d), v * 0.9, 0.3)
        if end and "fill" in o:
            for i, s in enumerate((8, 9, 10, 12, 13, 14, 15)):
                song.put("hand", bar, s, DRUM[["hi", "hi", "mid", "hi", "mid", "lo", "lo"][i]], 0.9 + i * 0.05, 0.4 - i * 0.12)
            for i in range(8):
                song.put("clap", bar, 12 + i / 2, DRUM["ghost"], 0.25 + i * 0.07, 0, 0.001)


A = ["G5:2 A5:2 C6:2 A5:2 G5:2 E5:2 G5:4", "E5:2 G5:2 E5:2 D5:2 C5:4 -:4", "A5:2 C6:2 D6:2 C6:2 A5:2 G5:2 A5:4", "E5:2 G5:2 A5:2 G5:2 E5:4 -:4",
     "F5:2 A5:2 C6:2 A5:2 D6:2 C6:2 A5:4", "G5:2 B5:2 D6:2 B5:2 G5:2 A5:2 B5:4", "C6:3 A5:3 G5:2 E5:3 D5:3 C5:2", "D5:2 E5:2 G5:2 A5:2 G5:8"]
A2 = A[:4] + ["F5:1 G5:1 A5:2 C6:2 A5:2 D6:2 C6:2 A5:2 G5:2", "G5:1 A5:1 B5:2 D6:2 B5:2 E6:2 D6:2 B5:4", "C6:3 D6:3 E6:2 D6:3 C6:3 A5:2", "C6:2 G5:2 E5:2 G5:2 C6:4 -:4"]
B = ["A5:6 C6:2 A5:4 G5:4", "B5:6 D6:2 B5:4 A5:4", "G5:6 B5:2 G5:4 E5:4", "A5:4 G5:4 E5:8", "C6:6 D6:2 C6:4 A5:4", "D6:6 E6:2 D6:4 B5:4", "C6:3 D6:3 E6:2 D6:3 C6:3 A5:2", "G5:2 A5:2 B5:2 C6:2 D6:8"]
ANSWER = {1: "-:12 E6:1 G6:1 A6:2", 3: "-:12 G6:2 E6:2", 5: "-:12 D6:1 G6:1 B6:2", 7: "-:12 G6:1 A6:1 B6:2"}
CA = ["C", "C", "Am", "Am", "F", "G", "C", "G"]
CA2 = ["C", "C", "Am", "Am", "F", "G", "Am", "C"]
CB = ["F", "G", "Em", "Am", "F", "G", "C", "G"]


def lead(song, part, instrument, gain, p=0.0, up=0):
    def play(_, bar, s, name, n):
        x = instrument.note(name[:-1] + str(int(name[-1]) + up), n * song.step * 0.96)
        song.put(part, bar, s, fade(x, 0.03, 0.05), gain, p)
    return play


def answers(song, first):
    for i, line in ANSWER.items():
        for s, name, _ in parse(line):
            song.put("glock", first + i, s, glock.note(name, 1.0), 1, 0.45)


def play_song():
    """Thirty-two bars: tune, tune with claps, a flute middle part, and everybody."""
    song = Song(116, 32, 0.12)
    song.tune("ranat", 0, A, ranat(song))
    groove(song, CA, 0, 8, {"bass", "pizz", "ching", "hand", "shake", "kick", "fill"})
    song.tune("ranat", 8, A2, ranat(song))
    answers(song, 8)
    groove(song, CA2, 8, 16, {"bass", "pizz", "ching", "hand", "shake", "fast", "kick", "clap", "fill"})
    song.tune("flute", 16, B, lead(song, "flute", flute, 1.0, 0.1))
    groove(song, CB, 16, 24, {"bass", "arp", "ching", "hand", "shake", "kick", "hat", "fill"})
    for bar in range(8):
        for name in chord_at(CB, bar)[1:]:
            song.put("pad", 16 + bar, 0, fade(strings.note(name + "4", 16 * song.step), 0.25, 0.2), 1, 0.4 if name in "CEG" else -0.4)
    song.tune("ranat", 24, A2, ranat(song))
    answers(song, 24)
    groove(song, CA2, 24, 32, {"bass", "pizz", "ching", "hand", "shake", "fast", "kick", "clap", "hat", "brass", "fill"})
    for bar in (8, 24):
        song.put("crash", bar, 0, DRUM["crash"], 1, -0.2)
    song.put("crash", 23, 0, sweep(16 * song.step, 500, 7000, "rise"), 0.35)
    levels = {"ranat": -19, "flute": -21, "pad": -30, "bass": -20, "pizz": -27, "arp": -28, "ching": -33, "hand": -25, "shake": -35, "kick": -20.5, "clap": -26, "hat": -36, "brass": -27, "glock": -33, "crash": -35}
    wet = {"kick": 0.02, "bass": 0.03, "ranat": 0.2, "flute": 0.3, "pad": 0.3, "glock": 0.35, "brass": 0.25, "clap": 0.15}
    return song.loop(levels, wet, True, 0.125)


def lobby_song():
    """The same tune, relaxed: flute and marimba, brushes of percussion, no rush."""
    song = Song(100, 16, 0.14)
    song.tune("flute", 0, B, lead(song, "flute", flute, 1.0, 0.1))
    groove(song, CB, 0, 8, {"bass", "arp", "ching", "shake"})
    song.tune("ranat", 8, A2, ranat(song, high=False))
    answers(song, 8)
    groove(song, CA2, 8, 16, {"bass", "pizz", "ching", "hand", "shake", "kick"})
    for bar in range(16):
        ch = chord_at(CB if bar < 8 else CA2, bar)
        for i, name in enumerate(ch[1:]):
            song.put("pad", bar, 0, fade(strings.note(name + "4", 16 * song.step), 0.3, 0.25), 1, 0.5 - i)
    levels = {"flute": -20, "ranat": -20, "bass": -22, "arp": -25, "pizz": -28, "ching": -33, "shake": -36, "hand": -27, "kick": -24, "pad": -29, "glock": -33}
    wet = {"flute": 0.35, "ranat": 0.28, "arp": 0.25, "pad": 0.35, "glock": 0.4, "bass": 0.04, "kick": 0.03}
    return song.loop(levels, wet, True, 0.115)


def tense_song():
    """Auctions: eight bars in A minor, low strings hammering, claves ticking, tremolo climbing."""
    song = Song(132, 8)
    chords = ["Am", "Am", "F", "G", "Am", "Am", "F", "E"]
    for bar in range(8):
        root, third, fifth = CHORDS[chords[bar]]
        low = {"A": "A2", "F": "F2", "G": "G2", "E": "E2"}[root]
        for s in range(16):
            name = low if s % 4 != 3 else fifth + ("3" if fifth in "CDE" else "2")
            song.put("low", bar, s, spic.note(name, 0.13), 1 if s % 4 == 0 else 0.62, -0.2, 0.002)
        for s in (0, 3, 6, 10):
            song.put("bass", bar, s, bass.note(low, 0.3), 1)
        for s in (0, 6, 8):
            song.put("kick", bar, s, KICK, 1 if s != 6 else 0.7, 0, 0.001)
        for s in (4, 12):
            song.put("clap", bar, s, CLAP, 1)
        for s in range(0, 16, 4):
            song.put("tick", bar, s, DRUM["wood"], 1 if s % 8 == 0 else 0.7, 0.35, 0.001)
            song.put("tick", bar, s + 2, DRUM["chap"], 0.5, -0.35, 0.001)
        for s, d in [(2, "hi"), (5, "mid"), (7, "hi"), (10, "lo"), (11, "lo"), (13, "mid"), (15, "hi")]:
            song.put("hand", bar, s, DRUM[d], 0.8, 0.2)
        for i, name in enumerate((third + "5", fifth + "5" if fifth in "CDE" else fifth + "4")):
            song.put("trem", bar, 0, fade(trem.note(name, 16 * song.step), 0.12, 0.1), 0.6 + bar * 0.06, -0.4 + i * 0.8)
    riff = ["A5:2 -:1 A5:1 C6:2 A5:2 E5:2 G5:2 A5:4", "A5:2 -:1 A5:1 C6:2 D6:2 E6:4 -:4", "F5:2 -:1 A5:1 C6:2 A5:2 F5:2 A5:2 C6:4", "B5:2 -:1 B5:1 D6:2 B5:2 G5:4 -:4"]
    song.tune("ranat", 0, riff, ranat(song))
    song.tune("ranat", 4, riff[:3] + ["B5:2 G#5:2 B5:2 E6:2 B5:8"], ranat(song))
    for i in range(16):
        song.put("clap", 7, 8 + i / 2, DRUM["ghost"], 0.2 + i * 0.05, 0, 0.001)
    levels = {"low": -21, "bass": -22, "kick": -21, "clap": -28, "tick": -31, "hand": -27, "trem": -28, "ranat": -21}
    return song.loop(levels, {"low": 0.12, "ranat": 0.2, "trem": 0.3, "tick": 0.25, "kick": 0.02, "bass": 0.03}, True, 0.125)
