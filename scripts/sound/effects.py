"""Every sound effect and stinger. All tuned to C, the key of the music, so nothing clashes with it.

`@sound(level)`: loudness of its loudest tenth of a second, in dB. That keeps quiet things quiet
and big things big however hot the recordings are.
"""
import numpy as np
from kit import SR, Mix, band, clap, fade, kick, limit, load, noise, pan, reverb, rng, sweep, tone, _t
from music import DRUM, bass, glock, marimba, pizz, spic, strings, trem, trombone, trumpet, xylo

SOUNDS = {}


def sound(level, names=None, bright=None):
    def wrap(make):
        for i, name in enumerate(names or [make.__name__.rstrip("_")]):
            SOUNDS[name] = (lambda i=i: make(i) if names else make(), level, bright)
        return make
    return wrap


def finish(name):
    make, level, bright = SOUNDS[name]
    x = band(make(), lo=60)
    if bright: x = x + band(x, lo=bright) * 0.6
    n = int(0.1 * SR)
    power = np.convolve((x ** 2).mean(1), np.ones(n) / n)
    x = x * 10 ** (level / 20) / np.sqrt(power.max())
    return limit(x, 0.84)


def notes(mix, instrument, line, step, gain=1.0, dur=None, at=0.0, p=0.0, spread=0.0):
    """Drop a run of notes; "C5+E5" is a chord, "-" is a rest."""
    for i, word in enumerate(line.split()):
        if word == "-": continue
        for j, name in enumerate(word.split("+")):
            mix.add(at + i * step + j * 0.004, instrument.note(name, dur), gain, p + spread * (i / max(1, len(line.split()) - 1) - 0.5) * 2)
    return mix


def brass(mix, at, names, dur, gain=1.0):
    for i, name in enumerate(names.split("+")):
        voice = trombone if int(name[-1]) < 4 else trumpet
        mix.add(at + i * 0.003, voice.note(name, dur), gain, -0.45 + 0.9 * i / max(1, len(names.split("+")) - 1))
    return mix


def sparkle(mix, at, seconds=0.7, gain=0.25, count=12, seed=1):
    r = np.random.default_rng(seed)
    scale = ["C6", "D6", "E6", "G6", "A6", "C7", "D7", "E7", "G7"]
    for i in range(count):
        mix.add(at + seconds * i / count + r.uniform(0, 0.02), glock.note(scale[min(8, int(i * 9 / count) + r.integers(0, 2))], 0.7), gain * (1 - 0.45 * i / count), r.uniform(-0.7, 0.7))
    return mix


def applause(seconds, people=26, seed=5):
    """A room of people clapping: each their own hands, tempo and place, easing in and out."""
    r = np.random.default_rng(seed)
    mix = Mix(seconds + 0.3)
    hands = []
    for _ in range(9):
        c = r.uniform(900, 2100)
        x = band(noise(0.07), c * 0.55, c * 1.9) * np.exp(-_t(0.07) * r.uniform(60, 110))[:, None]
        hands.append(fade(x / np.abs(x).max(), 0.0005, 0.02))
    for _ in range(people):
        t, every, p, h, v = r.uniform(0, 0.35), r.uniform(0.16, 0.27), r.uniform(-0.9, 0.9), hands[r.integers(9)], r.uniform(0.35, 1)
        while t < seconds:
            swell = min(1, t / 0.4) * min(1, (seconds - t) / (seconds * 0.55))
            mix.add(t, h, v * swell * r.uniform(0.7, 1), p)
            t += every * r.uniform(0.86, 1.14)
    return reverb(mix.x, 0.25, 0.8)


COIN = [load(f"packs/rpg80/item_coins_0{i}.ogg", b=0.5) for i in (1, 2, 3, 4)]
CLINK = [load(f"packs/casino/Audio/chips-collide-{i}.ogg", b=0.25) for i in (1, 2, 3, 4)]
BIG = load("vsco/Percussion/BDrumNewhit_v7_rr1*.wav", b=1.4)
CRASH = load("vsco/Percussion/cymbal-crash1_ff_rr1.wav", b=3.2)
GONG = load("vsco/Percussion/gongHit_f.wav", b=4.5)
TIMP = load("vsco/Percussion/Timpani/Timpani3_Hit_v4*.wav", b=1.4)
ROLL = load("vsco/Percussion/Timpani/Rolls/Timpani3_Roll_v5*.wav")
WOOD = load("packs/metalwood/wood_hammer_01.ogg", b=0.5)
HAMMER = [load(f"packs/metalwood/hammer_0{i}.ogg", b=0.35) for i in (1, 2, 3, 4)]


def kaching(mix, at, gain=1.0):
    mix.add(at, load("packs/rpg/OGG/metalLatch.ogg", b=0.3), 0.6 * gain)
    mix.add(at + 0.05, load("packs/sfx100/bell_02.ogg", b=1.2), 0.5 * gain, 0.15)
    for name, g in (("E6", 0.5), ("G6", 0.4), ("C7", 0.35)): mix.add(at + 0.05, glock.note(name, 1.0), g * gain, 0.2)
    for i in range(5): mix.add(at + 0.12 + i * 0.055, COIN[i % 4], 0.4 * gain, (-0.5, 0.4, -0.2, 0.6, 0)[i])
    return mix


# ------------------------------------------------------------------ dice and walking

@sound(-15, ["dice1", "dice2", "dice3", "dice4", "dice5"], 2500)
def dice(i):
    file, a, b = [("die-throw-1", .15, .38), ("die-throw-3", .07, .35), ("die-throw-4", .11, .30), ("dice-throw-2", 0, .2), ("chip-lay-3", 0, .2)][i]
    return Mix(0.4).add(0, load(f"packs/casino/Audio/{file}.ogg", a, b)).add(0, load("packs/metalwood/wood_hit_03.ogg", b=0.12), 0.35).cut()


@sound(-19, bright=2500)
def shake():
    return load("packs/casino/Audio/dice-shake-1.ogg", b=1.1)


@sound(-20)
def roll():
    """Snare roll that climbs while the dice tumble."""
    x = load("vsco/Percussion/Snare2-rollSN_v5*.wav", b=1.5)
    return fade(x * np.linspace(0.25, 1, len(x))[:, None] ** 1.5, 0.05, 0.03)


@sound(-16)
def total():
    """The dice have stopped: here is the number."""
    m = Mix(1.6).add(0, BIG, 0.6).add(0, clap(), 0.3)
    notes(m, marimba, "C5+G5+C6", 0.1, 0.8, 1.0)
    return reverb(m.add(0, glock.note("G6", 1), 0.35).cut(), 0.15)


@sound(-13)
def doubles():
    m = Mix(2.2).add(0, BIG, 0.8)
    brass(m, 0, "C4+E4+G4+C5", 0.12, 0.7)
    brass(m, 0.16, "E4+G4+C5+E5", 0.4, 0.9)
    notes(m, marimba, "C6 E6 G6 C7", 0.06, 0.5, 0.6, 0.16)
    return reverb(sparkle(m, 0.2, 0.5, 0.25, 9).cut(), 0.2)


@sound(-17)
def hop():
    return Mix(0.6).add(0, marimba.note("C5", 0.45)).add(0, load("vsco/Percussion/Claves1_Hit_v2_rr1*.wav", b=0.05), 0.22).cut()


@sound(-13)
def land():
    return Mix(0.9).add(0, DRUM["lo"], 0.9).add(0, load("packs/metalwood/wood_slam_02.ogg", b=0.35), 0.5).add(0, marimba.note("C4", 0.6), 0.5).add(0.01, load("packs/casino/Audio/chips-stack-2.ogg", b=0.25), 0.25).cut()


@sound(-17)
def whoosh():
    return sweep(0.75, 350, 3800)


@sound(-16)
def fly():
    m = Mix(1.8).add(0, sweep(1.2, 260, 5200, "rise", 0.6), 0.8)
    return reverb(notes(m, xylo, "C5 E5 G5 C6 E6 G6 C7", 0.13, 0.28, 0.3, 0.1, 0, 0.6).cut(), 0.25)


# ------------------------------------------------------------------ money

@sound(-20, ["coin1", "coin2", "coin3", "coin4"], 3000)
def coin(i):
    return Mix(0.6).add(0, COIN[i]).add(0, glock.note(["E7", "G7", "C7", "D7"][i], 0.4), 0.3).cut()


@sound(-15, bright=3500)
def cash():
    """Money coming in."""
    m = kaching(Mix(1.8), 0)
    return reverb(notes(m, marimba, "G5 C6 E6 G6", 0.07, 0.45, 0.5, 0.06).cut(), 0.12)


@sound(-16)
def spend():
    """Money going out."""
    m = Mix(1.2).add(0, sweep(0.5, 2600, 350, "fall"), 0.45)
    notes(m, marimba, "G4 E4 C4", 0.1, 0.8, 0.4, 0.03)
    for i in range(5): m.add(0.02 + i * 0.07, COIN[(i * 3) % 4], 0.35 - i * 0.04, 0.3 - i * 0.15)
    return m.cut()


@sound(-13)
def rent():
    """A lot of rent: ouch."""
    m = Mix(1.9).add(0, BIG, 0.9).add(0, load("packs/metalwood/metal_falling_01.ogg", b=0.8), 0.3)
    brass(m, 0, "C3+F#4+C5", 0.18, 0.8)
    brass(m, 0.24, "B3+F4+B4", 0.4, 0.8)
    for i in range(9): m.add(0.1 + i * 0.075, COIN[(i * 3) % 4], 0.45, 0.6 - i * 0.15)
    return reverb(m.cut(), 0.15)


@sound(-13)
def buy():
    m = kaching(Mix(2.4), 0.02, 0.9).add(0, BIG, 0.7).add(0, load("packs/metalwood/wood_slam_01.ogg", b=0.3), 0.6)
    notes(m, marimba, "C5 E5 G5 C6 E6", 0.075, 0.6, 0.7, 0.06, 0, 0.4)
    brass(m, 0.42, "C4+E4+G4+C5", 0.4, 0.55)
    return reverb(sparkle(m, 0.44, 0.45, 0.18, 8).cut(), 0.18)


@sound(-13)
def stamp():
    return Mix(0.8).add(0, band(load("packs/metalwood/wood_slam_01.ogg", b=0.4), lo=160)).add(0, BIG, 0.3).add(0, WOOD, 0.6).add(0.015, load("packs/rpg/OGG/bookPlace1.ogg", b=0.3), 0.6).cut()


# ------------------------------------------------------------------ building

@sound(-13)
def build():
    m = Mix(1.8)
    for i, t in enumerate((0, 0.13)): m.add(t, HAMMER[i], 0.55, -0.2 + i * 0.4)
    m.add(0.28, load("packs/metalwood/wood_slam_03.ogg", b=0.4), 0.8).add(0.28, BIG, 0.8)
    notes(m, marimba, "C5+E5+G5 -", 0.1, 0.6, 0.8, 0.28)
    return reverb(m.add(0.3, glock.note("C7", 1), 0.3).cut(), 0.15)


@sound(-11)
def hotel():
    m = Mix(3.6)
    for i in range(3): m.add(i * 0.12, HAMMER[i], 0.45, -0.3 + i * 0.3)
    m.add(0.38, load("packs/bangs/cannon_02.ogg", b=1.3), 0.7).add(0.38, BIG, 0.9).add(0.38, CRASH, 0.5)
    brass(m, 0.38, "C3+C4+E4+G4+C5", 0.14, 0.9)
    brass(m, 0.58, "D3+D4+F4+A4+D5", 0.12, 0.8)
    brass(m, 0.76, "C3+E4+G4+C5+E5", 0.8, 1)
    notes(m, marimba, "C6 E6 G6 C7 G6 E6 G6 C7", 0.07, 0.4, 0.6, 0.76)
    return reverb(sparkle(m, 0.8, 0.8, 0.22, 14).cut(), 0.22)


@sound(-16)
def sell():
    m = Mix(1.2).add(0, load("packs/metalwood/wood_falling_02.ogg", b=0.6), 0.8)
    return notes(m, marimba, "G5 D5 G4", 0.09, 0.6, 0.5).cut()


# ------------------------------------------------------------------ cards

@sound(-15, bright=3000)
def card():
    m = Mix(1.5).add(0, load("packs/casino/Audio/card-fan-1.ogg", b=0.6), 0.6, -0.3).add(0.22, load("packs/casino/Audio/card-slide-3.ogg", b=0.4), 0.7)
    m.add(0.05, sweep(0.5, 500, 5000, "rise"), 0.3).add(0.5, load("packs/casino/Audio/card-place-2.ogg", b=0.3), 0.8)
    return reverb(m.cut(), 0.12)


@sound(-14)
def good():
    m = notes(Mix(2.2), marimba, "G5 C6 E6 G6 C7", 0.07, 0.6, 0.7)
    brass(m, 0.28, "C4+E4+G4+C5", 0.45, 0.6)
    return reverb(sparkle(m, 0.05, 0.7, 0.28, 13).cut(), 0.25)


@sound(-14)
def bad():
    """The sad trumpet."""
    m = Mix(2.6)
    for i, (name, d) in enumerate([("A#4", 0.24), ("A4", 0.24), ("G#4", 0.24), ("G4", 1.0)]):
        x = trumpet.note(name, d) if d < 0.5 else trumpet.note(name, 0.35)
        m.add(i * 0.27, x, 0.8, -0.1).add(i * 0.27, trombone.note(name[:-1] + "3", min(d, 0.35)), 0.7, 0.2)
        if d > 0.5:
            t = _t(0.95)
            f = 392 * 2 ** (-t * 2.2 / 12) * (1 + 0.025 * np.sin(2 * np.pi * 6.5 * t))
            ph = 2 * np.pi * np.cumsum(f) / SR
            w = sum(np.sin(ph * k) * np.exp(-0.32 * k) for k in range(1, 9)) * np.minimum(1, t / 0.03) * np.exp(-t * 2)
            m.add(i * 0.27 + 0.02, fade(np.repeat(w[:, None], 2, 1), 0, 0.15), 0.42)
    return reverb(m.add(0.81, TIMP, 0.5).cut(), 0.2)


# ------------------------------------------------------------------ jail

@sound(-13)
def siren():
    t = _t(1.75)
    f = 720 + 300 * np.sin(2 * np.pi * 1.7 * t - np.pi / 2)
    ph = 2 * np.pi * np.cumsum(f) / SR
    w = np.tanh(1.8 * (np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph))) * np.minimum(1, t / 0.08)
    x = pan(np.repeat(w[:, None], 2, 1), 0)
    side = np.sin(2 * np.pi * 0.8 * t)
    x[:, 0] *= 1 - 0.35 * side
    x[:, 1] *= 1 + 0.35 * side
    return reverb(fade(x, 0, 0.5), 0.2)


@sound(-11)
def slam():
    m = Mix(1.9).add(0, band(load("packs/metalwood/metal_slam_01.ogg", b=1.2), 220, 7000), 1.4).add(0, BIG, 0.3).add(0, load("packs/metalwood/metal_hit_03.ogg", b=0.8), 0.6).add(0.12, load("packs/rpg80/chain_01.ogg", b=0.8), 0.5)
    return reverb(m.cut(), 0.3, 1.6)


@sound(-15)
def locked():
    m = Mix(1.0).add(0, load("packs/rpg80/chain_02.ogg", b=0.6), 0.8)
    return notes(m, marimba, "E4 C4", 0.14, 0.8, 0.4, 0.08).cut()


@sound(-14)
def free():
    m = Mix(2.2).add(0, load("packs/rpg80/lock_01.ogg", b=0.4), 0.9).add(0.18, load("packs/rpg/OGG/doorOpen_1.ogg", b=0.6), 0.5)
    notes(m, marimba, "C5 G5 C6 E6 G6", 0.075, 0.7, 0.7, 0.3)
    return reverb(sparkle(m, 0.4, 0.5, 0.22, 9).cut(), 0.2)


# ------------------------------------------------------------------ auctions and trades

@sound(-12)
def auction():
    m = Mix(3.0).add(0, GONG[: int(2.6 * SR)], 0.7).add(0, WOOD, 0.8).add(0.2, WOOD, 0.9).add(0.2, BIG, 0.7)
    brass(m, 0.45, "A3+E4+A4", 0.1, 0.8); brass(m, 0.6, "A3+E4+A4", 0.1, 0.8); brass(m, 0.75, "A3+E4+A4+C5+E5", 0.5, 1)
    return reverb(m.cut(), 0.18)


@sound(-14)
def bid():
    m = Mix(0.8).add(0, load("packs/casino/Audio/chips-stack-1.ogg", b=0.25), 0.5)
    return notes(m, marimba, "C5 G5", 0.07, 0.9, 0.5).add(0, DRUM["hi"], 0.4).cut()


@sound(-19)
def pass_():
    return notes(Mix(0.6), marimba, "G4 D4", 0.1, 0.8, 0.3).cut()


@sound(-11)
def sold():
    m = Mix(1.2)
    for t, g in ((0, 0.8), (0.2, 1)): m.add(t, WOOD, g).add(t, load("packs/metalwood/wood_slam_01.ogg", b=0.25), 0.6 * g)
    return reverb(m.add(0.2, BIG, 0.6).cut(), 0.2)


@sound(-16)
def offer():
    m = Mix(1.2).add(0, load("packs/casino/Audio/card-slide-5.ogg", b=0.3), 0.6)
    return reverb(notes(m, marimba, "G5 A5 D6", 0.1, 0.8, 0.6, 0.05).cut(), 0.15)


@sound(-13)
def deal():
    m = kaching(Mix(2.2), 0.3, 0.7)
    for t, n in ((0, "C4+E4+G4"), (0.15, "D4+F4+A4"), (0.3, "E4+G4+C5+E5")): brass(m, t, n, 0.12 if t < 0.3 else 0.5, 0.8)
    return reverb(m.add(0.3, BIG, 0.7).cut(), 0.18)


@sound(-16)
def nodeal():
    m = Mix(1.0)
    brass(m, 0, "D#4+A4", 0.12, 0.8); brass(m, 0.18, "D4+G#4", 0.3, 0.8)
    return m.cut()


# ------------------------------------------------------------------ turns and milestones

@sound(-16)
def turn():
    m = Mix(1.4).add(0, sweep(0.4, 500, 3500), 0.3)
    return reverb(notes(m, marimba, "G5 C6+E6", 0.11, 0.8, 0.7, 0.05).cut(), 0.15)


@sound(-13)
def monopoly():
    """A whole street in one hand."""
    m = Mix(4.4).add(0, ROLL[: int(0.55 * SR)], 0.6).add(0, sweep(0.5, 400, 6000, "rise"), 0.4)
    m.add(0.5, BIG, 0.9).add(0.5, CRASH, 0.5)
    for t, n, d in ((0.5, "G3+G4+B4+D5", 0.1), (0.64, "G3+G4+B4+D5", 0.1), (0.78, "G3+G4+B4+D5", 0.1), (0.92, "C3+G4+C5+E5+G5", 0.35), (1.3, "F3+A4+C5+F5", 0.16), (1.5, "C3+G4+C5+E5+G5", 0.9)):
        brass(m, t, n, d, 0.9)
    notes(m, marimba, "C6 E6 G6 C7 G6 C7 E6 G6 C7 G6 C7 C7", 0.075, 0.45, 0.5, 1.5)
    m.add(1.5, TIMP, 0.8)
    return reverb(sparkle(m, 1.5, 1.0, 0.25, 18).cut(), 0.25)


@sound(-13)
def last():
    """The last rounds: the clock is running."""
    m = Mix(3.4)
    for i in range(3): m.add(i * 0.4, load("packs/sfx100/bell_03.ogg", b=1.6), 0.6, 0.1).add(i * 0.4, glock.note("A5", 1.2), 0.5).add(i * 0.4, TIMP, 0.6)
    brass(m, 1.2, "A3+E4+A4+C5+E5", 0.7, 0.9)
    return reverb(m.add(1.2, CRASH, 0.35).add(0.6, sweep(0.6, 400, 5000, "rise"), 0.4).cut(), 0.25)


@sound(-11)
def start():
    m = Mix(4.2)
    roll_ = ROLL[: int(0.9 * SR)]
    m.add(0, roll_ * np.linspace(0.3, 1, len(roll_))[:, None], 0.7).add(0.1, sweep(0.8, 300, 6000, "rise"), 0.4)
    for t, n, d in ((0.9, "C3+E4+G4+C5", 0.12), (1.1, "C3+E4+G4+C5", 0.08), (1.2, "C3+E4+G4+C5", 0.12), (1.4, "F3+F4+A4+C5+F5", 0.22), (1.65, "G3+G4+B4+D5+G5", 0.22), (1.9, "C3+E4+G4+C5+E5", 0.9)):
        brass(m, t, n, d, 0.9)
    m.add(0.9, BIG, 0.9).add(0.9, CRASH, 0.4).add(1.9, BIG, 0.9).add(1.9, CRASH, 0.5)
    notes(m, marimba, "C5 E5 G5 C6 E6 G6 C7 G6 C7 E6 G6 C7", 0.075, 0.5, 0.5, 1.9)
    return reverb(m.cut(), 0.22)


@sound(-11)
def bust():
    m = Mix(3.8)
    notes(m, trombone, "C4 B3 A#3 A3 G#3", 0.13, 0.7, 0.14)
    notes(m, trumpet, "C5 B4 A#4 A4 G#4", 0.13, 0.6, 0.14)
    m.add(0.7, load("packs/sfx100/explosion.ogg", b=2.2), 0.9).add(0.7, BIG, 1).add(0.72, load("packs/sfx100/glass_01.ogg", b=1), 0.4, 0.3)
    m.add(0.9, load("packs/metalwood/metal_falling_02.ogg", b=1.2), 0.3, -0.3)
    for i in range(10): m.add(1.0 + i * 0.09, COIN[(i * 3) % 4], 0.4 - i * 0.03, rng.uniform(-0.8, 0.8))
    return reverb(m.cut(), 0.2)


@sound(-12)
def win():
    """Seven seconds of glory."""
    m = Mix(9.0)
    beat = 60 / 132
    r = ROLL[: int(0.6 * SR)]
    m.add(0, r * np.linspace(0.3, 1, len(r))[:, None], 0.7)
    t0 = 0.6
    line = [(0, "C3+E4+G4+C5", 0.3), (0.5, "C3+E4+G4+C5", 0.12), (0.75, "C3+E4+G4+C5", 0.12), (1, "C3+G4+C5+E5", 0.4), (2, "F3+A4+C5+F5", 0.4), (3, "G3+B4+D5+G5", 0.4),
            (4, "A3+C5+E5+A5", 0.5), (5.5, "F3+A4+C5+F5", 0.2), (6, "G3+B4+D5+G5", 0.5), (7, "G3+D5+F5+B5", 0.4), (8, "C3+G4+C5+E5+C6", 1.6)]
    for b, n, d in line: brass(m, t0 + b * beat, n, d, 0.9)
    tune = "C6 E6 G6 C7 G6 E6 G6 C7 A6 F6 A6 C7 B6 G6 B6 D7 C7 A6 E6 A6 C7 A6 F6 A6 B6 G6 D6 G6 B6 D7 B6 G6"
    notes(m, marimba, tune, beat / 4, 0.45, 0.3, t0)
    notes(m, marimba, "C7 G6 E6 C6 E6 G6 C7 G6 E6 C6 E6 G6 C7 C7 C7 C7", beat / 4, 0.45, 0.3, t0 + 8 * beat)
    for b in range(8):
        m.add(t0 + b * beat, kick(), 0.7).add(t0 + (b + 0.5) * beat, clap(), 0.35)
        m.add(t0 + b * beat, bass.note(["C3", "C3", "F2", "G2", "A2", "A2", "G2", "G2"][b], 0.4), 0.8)
    for b in (0, 4, 8): m.add(t0 + b * beat, CRASH, 0.45).add(t0 + b * beat, TIMP, 0.7)
    m.add(t0 + 8 * beat, BIG, 1)
    sparkle(m, t0 + 8 * beat, 1.4, 0.25, 22)
    m.add(t0 + 7.6 * beat, applause(4.4, 34), 0.5)
    return reverb(m.cut(), 0.22)


@sound(-17)
def cheer():
    return applause(2.2, 24, 8)


# ------------------------------------------------------------------ fireworks

@sound(-21)
def rocket():
    t = _t(0.9)
    w = np.sin(2 * np.pi * np.cumsum(700 + 1500 * (t / 0.9) ** 0.7 + 40 * np.sin(2 * np.pi * 21 * t)) / SR) * np.sin(np.pi * t / 0.9) ** 0.8
    return Mix(1.0).add(0, np.repeat(w[:, None], 2, 1), 0.3).add(0, sweep(0.9, 700, 5200), 0.7).cut()


@sound(-13, ["burst1", "burst2", "burst3"], 3500)
def burst(i):
    m = Mix(2.0).add(0, load(f"packs/bangs/fw_0{(1, 3, 5)[i]}.ogg", b=1.7), 1).add(0, BIG, 0.35)
    r = np.random.default_rng(20 + i)
    for _ in range(26):
        d = 0.012
        m.add(0.25 + r.exponential(0.32), fade(band(noise(d), lo=3500) * 3, 0, 0.008), r.uniform(0.05, 0.3), r.uniform(-0.8, 0.8))
    return m.cut()


# ------------------------------------------------------------------ clock and buttons

@sound(-17)
def tick():
    return Mix(0.3).add(0, DRUM["wood"]).add(0, tone(1200, 0.05, "sine", 0.001, 60), 0.4).cut()


@sound(-15)
def hurry():
    """The last five seconds."""
    return Mix(0.6).add(0, DRUM["wood"]).add(0, kick(0.25, 130, 60), 0.22).add(0.14, kick(0.25, 110, 55), 0.15).add(0, marimba.note("A5", 0.3), 0.9).add(0, DRUM["mid"], 0.4).add(0.14, DRUM["lo"], 0.35).cut()


@sound(-27)
def focus():
    return Mix(0.2).add(0, load("packs/interface/Audio/tick_002.ogg", b=0.08)).add(0, xylo.note("G5", 0.09), 0.5).cut()


@sound(-18)
def select():
    return Mix(0.5).add(0, load("packs/interface/Audio/click_003.ogg", b=0.1), 0.7).add(0, marimba.note("G5", 0.25), 0.8).add(0.05, marimba.note("C6", 0.3), 0.7).cut()


@sound(-19)
def open_():
    m = Mix(0.7).add(0, sweep(0.25, 600, 3600), 0.35)
    return notes(m, marimba, "C5 G5 C6", 0.05, 0.6, 0.3).cut()


@sound(-20)
def back():
    return notes(Mix(0.5), marimba, "G5 C5", 0.06, 0.8, 0.25).cut()


@sound(-17)
def error():
    return Mix(0.6).add(0, marimba.note("D#4", 0.2)).add(0.11, marimba.note("D4", 0.3)).add(0, DRUM["lo"], 0.3).add(0.11, DRUM["lo"], 0.3).cut()


@sound(-14)
def join():
    m = Mix(1.6).add(0, load("packs/sfx100/plop_01.ogg", b=0.2), 0.5)
    notes(m, marimba, "C5 E5 G5 C6", 0.065, 0.8, 0.6)
    return reverb(m.add(0.2, glock.note("C7", 1), 0.4).add(0.2, clap(), 0.25).cut(), 0.15)


@sound(-13)
def your():
    """On the phone: it is your turn."""
    m = notes(Mix(1.4), marimba, "C6 G5 C6 E6 G6", 0.08, 0.8, 0.5)
    return reverb(m.add(0.32, glock.note("G6", 0.9), 0.5).cut(), 0.12)
