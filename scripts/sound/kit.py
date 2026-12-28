"""Samples, filters and a small arranger. Everything is 44.1 kHz stereo float."""
import glob, os, re, subprocess
from functools import lru_cache
import numpy as np
from scipy.signal import butter, fftconvolve, resample, sosfilt

SR = 44100
SRC = os.environ.get("SOUND_SRC", os.path.expanduser("~/.cache/siamsetthi-sound"))
rng = np.random.default_rng(7)
NOTE = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}


def midi(name):
    m = re.fullmatch(r"([A-G]#?)(-?\d)", name)
    return NOTE[m[1]] + 12 * (int(m[2]) + 1)


@lru_cache(None)
def _read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def find(pattern):
    hits = sorted(glob.glob(os.path.join(glob.escape(SRC), pattern), recursive=True))
    if not hits:
        raise FileNotFoundError(pattern)
    return hits


def trim(x, level=0.02):
    loud = np.nonzero(np.abs(x).max(1) > level * np.abs(x).max())[0]
    return x[max(0, loud[0] - 60):]


def load(pattern, a=0.0, b=None, gain=1.0, rate=1.0, tight=True):
    """First file matching `pattern`, cut to a..b seconds, peak-normalised."""
    x = _read(find(pattern)[0])
    x = x[int(a * SR): None if b is None else int(b * SR)]
    if tight:
        x = trim(x)
    if rate != 1:
        x = resample(x, max(8, int(len(x) / rate)))
    x = x / max(1e-9, np.abs(x).max())
    return fade(x, 0.0, min(0.03, len(x) / SR / 3)) * gain


def fade(x, a=0.0, b=0.02):
    x = x.copy()
    n, m = int(a * SR), int(b * SR)
    if n: x[:n] *= np.linspace(0, 1, n)[:, None]
    if m: x[-m:] *= np.linspace(1, 0, m)[:, None] ** 1.5
    return x


def band(x, lo=None, hi=None, order=2):
    if lo and hi: sos = butter(order, [lo, hi], "bandpass", fs=SR, output="sos")
    elif lo: sos = butter(order, lo, "highpass", fs=SR, output="sos")
    else: sos = butter(order, hi, "lowpass", fs=SR, output="sos")
    return sosfilt(sos, x, axis=0)


@lru_cache(None)
def _room(seconds, dark):
    r = np.random.default_rng(3)
    n = int(seconds * SR)
    ir = r.standard_normal((n, 2)) * (10 ** (-3 * np.arange(n) / n))[:, None]
    ir[: int(0.012 * SR)] *= 0.1
    ir = band(band(ir, hi=dark), lo=220)
    return ir / np.sqrt((ir ** 2).sum(0))


def reverb(x, wet=0.2, seconds=1.2, dark=6500):
    out = np.zeros((len(x) + int(seconds * SR), 2))
    out[: len(x)] = x
    tail = np.stack([fftconvolve(x[:, c], _room(seconds, dark)[:, c]) for c in range(2)], 1)
    out[: len(tail)] += tail[: len(out)] * wet
    return out


def pan(x, p):
    """p = -1 left … 1 right, equal power."""
    a = (p + 1) * np.pi / 4
    return x * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2)


def limit(x, ceiling=0.89):
    """Look-ahead limiter: quick to catch a peak, slow to let go."""
    peak = np.abs(x).max(1)
    n = int(0.004 * SR)
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    need = np.minimum(1, ceiling / np.maximum(1e-9, maximum_filter1d(peak, 2 * n + 1)))
    g = uniform_filter1d(need, n)
    # release
    slow = np.empty_like(g)
    k = np.exp(-1 / (0.09 * SR))
    last = 1.0
    for i in range(0, len(g), 32):
        block = g[i:i + 32].min()
        last = min(block, 1 - (1 - last) * k ** 32)
        slow[i:i + 32] = last
    return np.clip(x * np.minimum(uniform_filter1d(slow, 64), g)[:, None], -ceiling, ceiling)


# ---------------------------------------------------------------- synthetic voices

def _t(d):
    return np.arange(int(d * SR)) / SR


def wide(mono):
    return np.repeat(mono[:, None], 2, 1)


def noise(d):
    return rng.standard_normal((int(d * SR), 2)) * 0.3


def kick(d=0.32, top=165, low=47, click=0.35):
    t = _t(d)
    f = low + (top - low) * np.exp(-t * 34)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9.5)
    x[: int(0.004 * SR)] += click * rng.standard_normal(int(0.004 * SR))
    return fade(wide(np.tanh(x * 1.6)), 0, 0.05)


def clap(d=0.2):
    x = noise(d)
    t = _t(d)
    e = sum(np.where(t >= o, np.exp(-(t - o) * 260), 0) for o in (0, 0.011, 0.022)) * 0.7 + np.where(t >= 0.03, np.exp(-(t - 0.03) * 26), 0)
    x = band(x * e[:, None], 750, 5200)
    return fade(x / np.abs(x).max(), 0, 0.03)


def hat(d=0.05, tone=7500):
    x = band(noise(d + 0.02), lo=tone) * np.exp(-_t(d + 0.02) * (5 / d))[:, None]
    return fade(x / np.abs(x).max(), 0, 0.01)


def sweep(d, f0, f1, shape="swell", q=0.55):
    """Filtered noise gliding from f0 to f1 Hz."""
    n = int(d * SR)
    x = noise(d)
    out = np.zeros((n, 2))
    hop, size = 512, 2048
    win = np.hanning(size)[:, None]
    f = np.fft.rfftfreq(size, 1 / SR)
    pad = np.vstack([x, np.zeros((size, 2))])
    acc = np.zeros((n + size, 2))
    for i in range(0, n, hop):
        c = f0 * (f1 / f0) ** (i / n)
        g = np.exp(-0.5 * (np.log2(np.maximum(f, 1) / c) / q) ** 2)[:, None]
        acc[i:i + size] += np.fft.irfft(np.fft.rfft(pad[i:i + size] * win, axis=0) * g, size, 0) * win
    out = acc[:n]
    t = np.linspace(0, 1, n)
    e = {"swell": np.sin(np.pi * t) ** 1.4, "rise": t ** 2.2, "fall": (1 - t) ** 1.6}[shape]
    out = out * e[:, None]
    return fade(out / np.abs(out).max(), 0.004, 0.01)


def tone(f, d, shape="sine", attack=0.005, decay=3.0, to=None, vib=0.0):
    t = _t(d)
    freq = f * ((to or f) / f) ** (t / d) * (1 + vib * np.sin(2 * np.pi * 5.6 * t))
    p = 2 * np.pi * np.cumsum(freq) / SR
    x = {"sine": np.sin(p), "tri": 2 / np.pi * np.arcsin(np.sin(p)), "saw": sum(np.sin(p * k) / k for k in range(1, 14)) * 0.6, "square": sum(np.sin(p * k) / k for k in (1, 3, 5, 7, 9))}[shape]
    return fade(wide(x * np.minimum(1, t / attack) * np.exp(-t * decay)), 0, min(0.02, d / 4))


# ---------------------------------------------------------------- sampled instruments

class Instrument:
    """Note samples named like `…_C#4_…`. `tune` = how far the real pitch is from the name, in semitones."""

    def __init__(self, pattern, tune=12.0, length=None, soft=None):
        self.map = {}
        for p in find(pattern):
            m = re.search(r"_([A-G]#?)(-?\d)[_.]", os.path.basename(p))
            if m:
                self.map.setdefault(midi(m[1] + m[2]) + tune, p)
        self.length, self.soft, self.cache = length, soft, {}

    def note(self, name, dur=None, vel=1.0):
        n = midi(name) if isinstance(name, str) else name
        if n not in self.cache:
            base = min(self.map, key=lambda k: abs(k - n))
            x = trim(_read(self.map[base]))
            x = x[: int(4 * SR)]
            r = 2 ** ((n - base) / 12)
            if abs(r - 1) > 1e-4:
                x = resample(x, int(len(x) / r))
            if self.soft:
                x = band(x, hi=self.soft)
            self.cache[n] = x / np.abs(x).max()
        x = self.cache[n]
        d = dur if dur is not None else self.length
        if d is not None and d * SR < len(x):
            x = fade(x[: int((d + 0.06) * SR)], 0, 0.06 if d > 0.1 else 0.03)
        return x * vel


class Mix:
    """A strip of tape: drop sounds on it by time."""

    def __init__(self, seconds):
        self.x = np.zeros((int(seconds * SR), 2))

    def add(self, at, x, gain=1.0, p=0.0):
        i = int(at * SR)
        if i < 0: x, i = x[-i:], 0
        n = min(len(x), len(self.x) - i)
        if n > 0: self.x[i:i + n] += (pan(x[:n], p) if p else x[:n]) * gain
        return self

    def cut(self, tail=0.05):
        loud = np.nonzero(np.abs(self.x).max(1) > 0.0012)[0]
        return fade(self.x[: min(len(self.x), (loud[-1] if len(loud) else 0) + int(tail * SR))], 0, tail)
