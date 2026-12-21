from functools import lru_cache

import numpy as np
from numpy import exp, pi, sin
from scipy import signal

SR = 44100
TAU = pi * 2


def freq(note):
    return 440 * 2 ** ((note - 69) / 12)


def clock(length):
    return np.arange(round(SR * length)) / SR


def phase(f):
    return np.cumsum(f) * (TAU / SR)


def noise(t, seed=0):
    return np.random.default_rng(79899 + seed).standard_normal(len(t))


def filt(x, hz, kind="lowpass", order=2):
    sos = signal.butter(order, hz, kind, fs=SR, output="sos").astype("f")
    return signal.sosfilt(sos, x.astype("f", copy=False), axis=0)


def band(x, lo, hi):
    return filt(x, (lo, hi), "bandpass")


def norm(x):
    return (x / max(1e-8, abs(x).max())).astype("f")


def edge(t, attack=.001, release=.009):
    return np.clip(t / attack, 0, 1) * np.clip((t[-1] - t) / release, 0, 1)


def decay(t, start, tail):
    return exp(-np.maximum(0, t - start) / tail)


@lru_cache(None)
def drum(name, v=0):
    t = clock(dict(crash=2.7, open=.48, clap=.44, snare=.36, ride=.91,
                   hat=.127, tick=.073, shake=.18, sand=.24).get(name, .54))
    w = noise(t, 53 * v + len(name))
    k = TAU * t
    shift = 1 + ((v * 7) % 5 - 2) * .021
    attack = .00022
    if name == "kick":
        f = [54, 54, 48, 46, 49, 45, 51][v]
        d = [.155, .166, .136, .179, .148, .144, .17][v]
        p = phase(f + 26 * exp(-t / .046) + 125 * exp(-t / .011) + 450 * exp(-t / .0019))
        body = sin(p) + .11 * sin(2 * p + .28) * exp(-t / .096)
        punch = .22 * sin(3.1 * p) * exp(-t / .018)
        click = band(w, 1070, 7500) * exp(-t / .0038) * .444
        knock = sin(phase(143 + 186 * exp(-t / .009))) * exp(-t / .028) * .216
        x = np.tanh(1.75 * (body + punch + click + knock) * decay(t, .016, d)) * decay(t, .105, .154)
        return norm(x * edge(t, attack, .14))
    elif name in ("snare", "clap"):
        e = sum(a * exp(-abs(t - s) / d) for a, s, d in (
            (.76, .0014, .002), (.6, .009, .0026), (.7, .0163, .0024), (1, .023, .005)))
        rasp = norm(band(w, 865, 2240)) + .72 * norm(band(noise(t, v), 3700, 11800))
        snap = np.tanh(2.2 * rasp) * (e + .56 * decay(t, .026, .052))
        rim = sin(phase(198 * shift + 93 * exp(-t / .017))) * exp(-t / .056)
        x = snap + .28 * rim
        if name == "snare":
            x = .56 * np.tanh(w) * exp(-t / .064) + .6 * snap + rim + .3 * sin(341 * k) * exp(-t / .05)
    elif name in ("hat", "open", "tick", "ride", "crash", "shake", "sand"):
        d = dict(hat=.021, open=.104, tick=.011, ride=.25, crash=.56, shake=.029, sand=.063)[name]
        lo = dict(hat=6630, open=5100, tick=4900, ride=5120, crash=2980, shake=7400, sand=4950)[name]
        metal = sum(sin(k * f * shift + 2.82 * sin(k * 1739 * (f / 6192) ** .72))
                    for f in (4121, 5783, 6957, 8321, 9761, 10617))
        x = band(w + (.14 if name == "ride" else .059) * metal, lo, 15600)
        if name in ("shake", "sand"):
            x = band(w, lo, 15100) * (1 + .51 * sin(k * (80 if name == "sand" else 35)))
            attack = .018 if name == "sand" else .011
        if name in ("open", "ride", "crash"):
            x = x + .34 * band(w, 2300, 4700) * exp(-t / .03)
            x *= .68 + .32 * sin(k * 17.4 * shift + 1.51) ** 2
        x = np.tanh(x * .87) * decay(t, attack, d * shift)
    elif name in ("rim", "clave", "bell"):
        f = dict(rim=612, clave=1498, bell=547)[name] * shift
        d = dict(rim=.027, clave=.032, bell=.076)[name]
        p = k * f
        x = (sin(p) + .69 * sin(p * 1.498) + .51 * sin(2.46 * p) * exp(-t / .016))
        x = np.tanh(x + band(w, 920, 8300) * .9 * exp(-t / .008)) * exp(-t / d)
    else:
        f = dict(tumba=146, conga=204, bongo=312, slap=377, log=99, tom=121, mute=263)[name] * shift
        d = dict(tumba=.1, conga=.078, bongo=.055, slap=.036, log=.155, tom=.102, mute=.027)[name]
        p = phase(f * (1 + .19 * exp(-t / .023) + .96 * exp(-t / .0022)))
        skin = sin(p) + .43 * sin(1.497 * p) * exp(-t / .053) + .32 * sin(2.32 * p) * exp(-t / .014)
        tap = band(w, 710, 6800) * (1.4 if name in ("slap", "mute") else .52)
        x = np.tanh(skin + tap * exp(-t / .007)) * exp(-t / d)
    return norm(x * edge(t, attack))


@lru_cache(None)
def bass(track, note, length, bend=0):
    t = clock(length + .05)
    f = freq(note)
    p = phase(f * (1 + .109 * exp(-t / .012) + bend * exp(-t / .041)))
    body = sin(p) + .33 * sin(2 * p + .25)
    bite = exp(-t / .058)
    if track in (2, 5):
        x = body + .18 * sin(3 * p) + .12 * sin(4.003 * p) * exp(-t / .124)
        x += bite * sum(.17 * sin(i * p * 1.002) for i in (3, 5, 6, 7, 9, 11, 13))
        x += band(noise(t, note), 1100, 4700) * .18 * exp(-t / .008)
        x *= .58 + .42 * exp(-t / .173)
    elif track == 3:
        sweep = .62 + 2.92 * exp(-t / .108) + .37 * sin(17 * t)
        reese = sin(2 * p + sweep * sin(2.016 * p)) + .96 * sin(1.986 * p + sweep * sin(3 * p))
        x = .78 * sin(p) + .29 * reese + .25 * sin(3 * p)
        x = .77 * np.tanh(1.9 * x) + .32 * sin(p)
    elif track in (1, 4):
        x = sin(p + .61 * bite * sin(p)) + .21 * sin(2 * p) + .29 * sin(3 * p) * exp(-t / .159)
        x += .17 * sin(5 * p) * bite
    else:
        x = body + .16 * sin(3 * p) + .11 * sin(4 * p) * exp(-t / .088)
        x += .38 * sin(2 * p + 1.2 * bite * sin(3 * p)) * bite
        if track == 6:
            x += .23 * sin(2.012 * p) + .11 * sin(3.994 * p)
    return norm(np.tanh(1.34 * x) * edge(t, .003, .051))


@lru_cache(None)
def tone(name, note, length, v=0):
    f = freq(note) * 2 ** (v * .041 / 12)
    rel = dict(pad=.56, strings=.23, piano=.19, tine=.32, mallet=.291, bell=.39,
               pluck=.184, flute=.136, glow=.219, organ=.048, guitar=.064).get(name, .082)
    t = clock(length + rel)
    w = noise(t, note + 72 * v)
    attack = .0026
    p = TAU * f * t
    if name in ("mallet", "bell", "tine", "piano", "guitar"):
        d = dict(piano=.41, mallet=.131, bell=.241, tine=.51, guitar=.211)[name]
        p += .16 * (1 - exp(-t / .013))
        if name == "mallet":
            x = sin(p + .39 * sin(p * 2.996) * exp(-t / .04)) + .52 * sin(3.93 * p) * exp(-t / .042)
            x += .26 * sin(1.994 * p) + .31 * sin(p * 6.07) * exp(-t / .017)
        elif name in ("bell", "tine"):
            x = sin(p + (.91 if name == "bell" else .46) * sin(2.001 * p) * exp(-t / .139))
            x += .27 * sin(1.998 * p + .46) + .25 * sin(5.932 * p) * exp(-t / .081)
            x *= .9 + .1 * sin(31 * t)
        else:
            x = sin(p) + .53 * sin(2.0008 * p) + .24 * sin(3.002 * p)
            x += sum(1.34 / i * sin(p * (i + (i * .019) ** 2)) * exp(-t * i * 1.99)
                     for i in range(4, min(18, int(13300 / f))))
            if name == "piano":
                x += .6 * sin(p * 1.004) + .42 * sin(2 * p * .997)
            else:
                x += .32 * sin(4.99 * p) * exp(-t / .08)
        x = (x + .62 * band(w, 1172, 5947) * exp(-t / .012)) * exp(-t / d)
    elif name == "flute":
        attack = .031
        p += -.81 * (1 - exp(-t / .026)) + .007 * f * sin(31 * t) * np.minimum(t, .17)
        air = band(w, 1150, 6610) * (.058 + .31 * exp(-t / .036))
        x = sin(p) + .36 * sin(2 * p) + .09 * sin(3 * p) + air
    elif name == "brass":
        attack = .021
        p += -f * .009 * (1 - exp(-t / .017)) + .006 * f * sin(33 * t) * np.minimum(t, .2)
        bright = .39 + .61 * exp(-t / .176)
        x = sin(p) + .76 * sin(2 * p)
        x += bright * sum(2.13 / i * sin(i * p) for i in range(3, min(17, int(12000 / f))))
        x += .24 * sin(1.009 * p) + .124 * band(w, 2200, 6100)
        x = np.tanh(x) * (.71 + .29 * bright)
    elif name == "organ":
        x = sin(p) + .79 * sin(2 * p) + .29 * sin(3 * p) + .19 * sin(4 * p)
        x += (.29 * sin(6 * p) + .22 * sin(8 * p) + .21 * w) * exp(-t / .031)
    else:
        attack = dict(strings=.073, pad=.142, glow=.03, pluck=.003).get(name, .008)
        x = np.zeros_like(t)
        for detune in (-.0061, .0002, .0068):
            q = p * (1 + detune) + .33 * sin(17.9 * t + v * 1.2 + detune * 174)
            x += sum(sin(i * q) / i for i in range(1, min(17, int(9300 / f))))
        if name == "pluck":
            x = (.68 * x + .76 * sin(p)) * exp(-t / .158)
        elif name == "pad":
            x = filt(x + 1.62 * sin(p), 1250 + 53 * v)
        elif name == "strings":
            x = filt(x + .19 * w, 4000)
        else:
            x = filt(x + .4 * sin(p / 2), 5190)
    return norm(x * edge(t, min(length * .38, attack), rel))


@lru_cache(None)
def chant(syllable, note, length, v=0):
    t = clock(length + .049)
    stop = .049 if syllable == "fah" else .014
    u = np.maximum(t - stop, 0)
    f = freq(note) * (1 + v * .009)
    contour = 1.079 - .207 * exp(-u / .019) - .144 * (u / length) ** 2 + .009 * sin(37 * u)
    wobble = norm(filt(noise(t, v), 117)) * .024
    p = phase(f * (contour + wobble))
    source = sum(sin(i * (p + 1.84 * v)) / i ** .63 for i in range(1, min(72, int(10500 / f))))
    source += noise(t, 50 + v) * (.128 + .391 * exp(-u / .024))
    formants = {"oh": (525, 910, 2430), "eh": (580, 1815, 2680), "oo": (368, 800, 2260)}
    vowels = formants.get(syllable, (798, 1248, 2490))
    voice = 0
    for c, width, gain in zip((*vowels, 3440, 4310), (124, 154, 212, 237, 271), (1, .72, .29, .18, .092)):
        center = c * (1 + .023 * v)
        b, a = signal.iirpeak(center, center / width, SR)
        voice += gain * signal.lfilter(b, a, source)
    voiced = norm(voice) * np.minimum(1, u / .017)
    breath = norm(band(noise(t, 100 + v), 1573, 10410))
    x = voiced + breath * (.047 + (.39 if syllable == "fah" else .14) * decay(t, stop, .012))
    return norm(np.tanh(x * 1.83) * edge(t, .006, .068))


@lru_cache(None)
def fx(name, length, v=0):
    t = clock(length)
    u = t / length
    w = noise(t, 301 + v)
    if name in ("rise", "fall"):
        a = u if name == "rise" else 1 - u
        wind = norm(band(w, 470, 15422)) * a + norm(band(w, 355, 2290)) * (1 - a)
        x = wind * (a ** 2.4) * (.85 + .15 * sin(36 * t))
        if name == "rise":
            p = phase(109 * 2 ** (3.9 * u ** 1.8) * (1 + v * .009))
            x += (sin(p) + .42 * sin(2 * p)) * .11 * u ** 1.5 * (.72 + .28 * sin(21 * t + 12 * t * u))
    elif name == "boom":
        p = phase(34 + 73 * exp(-t / .126) + 104 * exp(-t / .009))
        x = sin(p) * exp(-t / .491) + .41 * band(w, 800, 10317) * exp(-t / .359)
    elif name == "siren":
        f = 417 + 521 * (.5 - .5 * np.cos(TAU * (t * 1.12 + .246 * t ** 2))) ** .72
        p = phase(f * (1 + v * .011))
        x = np.tanh(1.7 * (sin(p) + .25 * sin(2 * p))) * decay(t, .71 * length, .196)
    elif name == "horn":
        p = phase((437 + v * 4) * (1 - .17 * exp(-t / .019) - .28 * u ** 8 + .004 * sin(58 * t)))
        x = sum((sin(p * i) + .74 * sin(1.264 * p * i) + .48 * sin(1.503 * p * i)) / i for i in range(1, 10))
        x = np.tanh(x * 1.39 + .092 * w)
    else:
        p = phase(110 + 3760 * exp(-t / .067) + 345 * exp(-t / .33))
        x = sin(p + .69 * sin(1.507 * p)) * exp(-t / .24)
    return norm(x * edge(t, .004, .014 if name == "rise" else .057))
