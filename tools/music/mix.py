import subprocess
from pathlib import Path

import numpy as np
import pyloudnorm
from scipy import ndimage, signal

from instruments import SR, band, clock, filt

OUT = Path(__file__).resolve().parents[2] / "public" / "audio"


def db(level):
    return 20 * np.log10(max(1e-10, level))


def rms(x):
    return np.sqrt(np.mean(np.square(x)))


def put(bus, start, x, gain, pan=0):
    end = min(len(bus), start + len(x))
    if end <= 0 or start >= end:
        return
    part = x[max(0, -start):end-start]
    view = bus[max(start, 0):end]
    view[:, 0] += part * (gain * (1 - pan) ** .5)
    view[:, 1] += part * (gain * (1 + pan) ** .5)


def plate(audio, length):
    mono = band(audio.mean(axis=1), 246, 7190)
    t = clock(length)
    rng = np.random.default_rng(901)
    result = np.empty_like(audio)
    for ch in range(2):
        taps = rng.standard_normal(len(t)) * np.exp(-6.9 * t / length)
        taps *= np.clip((t - .018) / .034, 0, 1)
        taps /= np.linalg.norm(taps)
        for delay, gain in ((.016, .28), (.031, -.21), (.049, .18), (.071, .14)):
            taps[round(SR * (delay + rng.uniform(-.004, .004)))] += gain
        result[:, ch] = signal.oaconvolve(mono, taps.astype("f"))[:len(audio)]
    return result


def echoes(audio, tempo):
    src = band(audio.mean(axis=1), 330, 5570)
    result = np.zeros_like(audio)
    for i in range(1, 6):
        put(result, round(i * .75 * SR * 60 / tempo), src, .48 ** (i-1), .79 * (-1) ** i)
    return result


def limit(audio, mix_edges):
    step = 64
    peaks = np.maximum.reduceat(np.max(abs(audio), axis=1), np.arange(0, len(audio), step))
    ceiling = np.full_like(peaks, .766)
    if mix_edges:
        bars = len(peaks) // 8
        ceiling[:bars] = ceiling[-bars:] = .654
    gain = np.minimum(1, ceiling / np.maximum(.001, peaks))
    gain = ndimage.minimum_filter1d(gain, 7)
    for i in range(1, len(gain)):
        gain[i] = min(gain[i], gain[i-1] + .025 * (1 - gain[i-1]))
    gain = ndimage.uniform_filter1d(gain, 5)
    smooth = np.interp(np.arange(len(audio)), np.arange(len(gain)) * step, gain)
    audio *= smooth[:, None].astype("f")
    return db(np.mean(gain)), db(np.min(gain))


def shelf(x, freq, boost):
    a = 10 ** (boost / 40)
    c = np.cos(2 * np.pi * freq / SR)
    s = np.sin(2 * np.pi * freq / SR) * np.sqrt(2 * a)
    p, m = a + 1, a - 1
    b = a * np.array([p + m*c + s, -2*(m + p*c), p + m*c - s], dtype="f")
    d = np.array([p - m*c + s, 2*(m - p*c), p - m*c - s], dtype="f")
    return signal.lfilter(b, d, x, axis=0)


def encode(path, audio, tags, target=-11.7, bitrate=160):
    meter = pyloudnorm.Meter(SR)
    audio = filt(audio, 24, "highpass")
    audio = np.tanh(.84 * audio)
    audio *= 10 ** ((target - meter.integrated_loudness(audio)) / 20)
    reduction, worst = limit(audio, "TBPM" in tags)
    audio[-276:] *= np.linspace(1, 0, 276, dtype="f")[:, None]
    args = ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(SR),
            "-ac", "2", "-i", "-", "-codec:a", "libmp3lame", "-b:a", f"{bitrate}k",
            "-write_xing", "1", "-id3v2_version", "3"]
    for key, value in tags.items():
        args += ["-metadata", f"{key}={value}"]
    subprocess.run(args + [OUT / path], input=audio.astype("<f4", copy=False).tobytes(), check=True)
    print(f"{path}: limiter reduction {reduction:.2f} dB, max {worst:.2f} dB", flush=True)


class Session:
    def __init__(self, track, bpm, beats=256):
        self.track = track
        self.bpm = bpm
        self.beat = 60 / bpm
        self.n = round(beats * self.beat * SR)
        self.duck = np.zeros(self.n, dtype="f")
        self.rng = np.random.default_rng(1202 + track)
        self.buses = {name: np.zeros((self.n, 2), dtype="f") for name in
                      ("drums", "bass", "chords", "lead", "plate", "delay", "fx")}

    def index(self, beat):
        return round(self.beat * beat * SR)

    def send(self, bus, beat, x, gain, pan=0, wet=0, delay=0):
        start = self.index(beat)
        put(self.buses[bus], start, x, gain, pan)
        if wet:
            put(self.buses["plate"], start, x, gain * wet, pan)
        if delay:
            put(self.buses["delay"], start, x, gain * delay, pan)

    def pump(self, beat, amount):
        start = self.index(beat)
        t = clock(min(.347, self.beat * .71))
        impulse = np.cos(np.pi * .5 * np.clip((t - .044) / (t[-1] - .044), 0, 1)) ** 2.9
        n = min(len(impulse), len(self.duck) - start)
        self.duck[start:start+n] = np.maximum(self.duck[start:start+n], amount * impulse[:n])
        if start > 0:
            self.duck[start-230:start] = np.linspace(0, amount, 230)

    def mix(self):
        buses = self.buses
        delayed = echoes(buses.pop("delay"), self.bpm)
        room = plate(buses.pop("plate") + delayed * .31, 2.38 if self.track in (1, 6) else 1.64)
        buses["space"] = 1.41 * room + 1.14 * delayed
        buses["chords"] *= 1.13
        buses["lead"] *= 1.075
        pumping = {"bass": .93, "chords": .49, "lead": .24, "space": .53, "fx": .27}
        output = np.zeros((self.n, 2), dtype="f")
        for key, depth in pumping.items():
            buses[key] *= (1 - depth * self.duck)[:, None]
        levels = []
        for key, audio in buses.items():
            if key in ("chords", "lead"):
                audio = filt(audio, 138, "highpass")
            levels.append(f"{key}:{db(rms(audio)):.1f}")
            output += audio
        print(f"Track {self.track + 1} RMS (dBFS): {', '.join(levels)}", flush=True)
        spread = filt(output[:, 0] - output[:, 1], 153, "highpass") * .243
        output[:, 0] += spread
        output[:, 1] -= spread
        for start, end, cutoff, retain, kind in (
            (96, 111.97, 1370, .4, "lowpass"),
            (112, 127.98, 292, .16, "highpass"),
            (188, 191.95, 298, .27, "highpass"),
        ):
            part = output[self.index(start):self.index(end)]
            sweep = np.linspace(0, 1, len(part), dtype="f")
            if kind == "lowpass":
                sweep = np.sin(np.pi * np.sqrt(sweep))
            else:
                sweep[-441:] *= np.linspace(1, 0, 441, dtype="f")
            weight = (1 - retain) * sweep[:, None]
            part += weight * (filt(part, cutoff, kind) - part)
        output = shelf(output, 126, 2.15)
        output = shelf(output, 1511, 4.48 if self.track != 1 else 5.05)
        return shelf(output, 6120, -2.01) * .804
