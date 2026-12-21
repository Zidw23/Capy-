from instruments import bass, chant, tone
from mix import Session
from rhythm import ENDINGS, SWING, rhythm, transitions


TRACKS = (
    ("Mirage", "Sol Verde", "Latin Tech House", 124, "Am"),
    ("After Hours", "Kairo", "Afro House", 126, "Am"),
    ("Velvet Radio", "Luma Rue", "French House", 122, "Dm"),
    ("Obsidian", "Ren Atlas", "Bass House", 128, "Em"),
    ("Maré Alta", "Isa Lua", "Latin Dance", 120, "Dm"),
    ("Solar Club", "Club Miel", "Disco House", 124, "F"),
    ("Night Bloom", "Eira Vale", "Melodic House", 127, "Am"),
)

CHORDS = {
    "Am": (33, (55, 60, 64, 71)),
    "G":  (31, (55, 59, 62, 64)),
    "F":  (29, (53, 57, 60, 64)),
    "Dm": (38, (53, 57, 60, 64)),
    "Em": (28, (55, 59, 62, 64)),
    "E7": (28, (56, 59, 62, 64)),
    "Gm": (31, (53, 58, 62, 69)),
    "C7": (36, (52, 58, 62, 69)),
    "Bb": (34, (53, 57, 62, 65)),
    "A7": (33, (55, 61, 64, 69)),
    "C":  (36, (55, 59, 60, 64)),
    "D":  (38, (54, 57, 59, 62)),
}

PROGRESSIONS = (
    "Am Am G G F Dm Am E7",
    "Am Am F G Am Am Dm Em",
    "Dm Gm C7 F Bb Gm Dm A7",
    "Em Em C D Em Em G D",
    "Dm Gm A7 Dm Bb Gm A7 A7",
    "F Am Bb C7 Dm Gm Bb C7",
    "F G Am Am F G C Em",
)

TONICS = ("Am", "Am", "Dm", "Em", "Dm", "F", "Am")
NEXT = 99

BASS_LINES = (
    (
        ((1.5, 0, 1.8), (3.5, 0, 1.5), (6, 0, 1.4), (7, 12, .8), (9.5, 0, 2.1), (12, 7, 1), (14, 0, 1.59)),
        ((.75, 0, 2.4), (4, 12, .95), (5.5, 0, 1.26), (7, 0, 2.5), (10, 7, 1.23), (12.5, 0, 1), (14, NEXT, 1.82)),
    ),
    (
        ((0, 0, 3), (3.5, 0, 2.21), (7, 7, 1.39), (9, 0, 2.03), (11.5, 12, 1.42), (14, 0, 1.67)),
        ((0, 0, 2.7), (3, 7, 1.5), (5.5, 0, 2.1), (9, 0, 2.5), (12, 7, .9), (14, NEXT, 1.74)),
    ),
    (
        ((0, 0, 2.57), (3, 12, .81), (4, 0, 1.55), (6, 7, .9), (7, 12, 1.46), (9, 0, 1.1), (11, 7, 1.1), (12, 12, 1.43), (14, 7, .96), (15, 0, .92)),
        ((0, 0, 1.8), (2, 12, .9), (3, 7, .99), (5, 0, 1.6), (7, 12, 1.38), (9, 0, 1.99), (11.5, 12, 1.12), (14, NEXT, 1.58)),
    ),
    (
        ((1.5, 0, 2), (5.5, 0, 1.6), (8, 12, 1.28), (10, 0, 2.78), (14, 7, 1.36)),
        ((1, 0, 2.2), (4, 0, 1.7), (6, 12, 1.3), (9, 0, 1.46), (11, 0, 2.35), (14, NEXT, 1.86)),
    ),
    (
        ((0, 0, 2.55), (3, 7, 1.99), (6, 0, 3), (10, 12, 1.2), (11.5, 7, 1.25), (14, NEXT, 1.82)),
        ((.5, 0, 2.33), (4, 7, 1.56), (6, 0, 2.26), (9, 12, .95), (11, 7, 1.42), (13, 0, 1.61), (15, NEXT, .84)),
    ),
    (
        ((0, 0, 1.58), (2, 12, 1.25), (4, 0, 1.58), (6, 12, .87), (7, 7, .9), (8, 0, 1.5), (10, 12, 1.2), (12, 0, 1.34), (14, 7, .81), (15, 12, .86)),
        ((0, 0, 2.57), (3, 12, .85), (4, 7, 1.66), (6, 0, 1.43), (8, 0, 2.41), (11, 12, 1.36), (13, 7, .95), (14, NEXT, 1.71)),
    ),
    (
        ((1, 0, 1.1), (2, 0, 1.7), (5, 0, .93), (6, 0, 1.74), (9, 0, 1), (10, 12, 1.4), (13, 0, .91), (14, 0, 1.6)),
        ((1, 0, 1), (2, 0, 1.71), (5, 0, 1.12), (6, 7, 1.65), (9, 0, .91), (10, 0, 1.58), (13, 0, 1), (14, 12, 1.35)),
    ),
)

STABS = (
    ("organ", .115, ((2, 1.31), (7, 1.46), (10, 1.1), (15, .74))),
    ("tine", .132, ((0, 4.33), (6, 2.6), (11, 3.48))),
    ("guitar", .174, ((0, 1.8), (3, .8), (6, 1.4), (7.5, .77), (10, 1.7), (14, 1.23))),
    ("pluck", .146, ((0, 1.27), (3, 1.31), (7, 1.17), (12, 2.18))),
    ("guitar", .177, ((0, 2.38), (3, 1.41), (6, 1.31), (10, 1.29), (12, .74), (14, 1.3))),
    ("piano", .154, ((0, 2.56), (3, 2.28), (6, 1.69), (10, 2.2), (14, 1.34))),
    ("tine", .116, ((0, 5.2), (7, 2.7), (11, 3.2))),
)

HOOKS = (
    (
        ((0, 76, 1.34), (3, 76, 1.12), (5, 74, .86), (6, 72, 2.28), (10, 69, 1.12), (12, 72, 1.15), (14, 71, .89)),
        ((1, 69, 2.52), (6, 64, .92), (7, 67, 1.47), (10, 69, 3.11)),
        ((0, 74, 1.34), (3, 74, 1.12), (5, 72, .86), (6, 71, 2.28), (10, 67, 1.12), (12, 71, .93), (14, 69, .89)),
        ((1, 67, 2.56), (6, 62, .83), (7, 64, 1.47), (10, 67, 3.11)),
        ((0, 69, 2.6), (3, 72, 1.13), (6, 76, 2.28), (9, 74, .86), (10, 72, 2.71), (15, 69, 1.07)),
        ((1, 74, 2.33), (6, 69, 1.05), (8, 72, .84), (10, 69, 2.71)),
        ((0, 76, 1.34), (3, 76, 1.12), (5, 74, .86), (6, 72, 2.28), (10, 69, 1.12), (12, 72, 1.15), (14, 71, .89)),
        ((1, 68, 2.52), (5, 71, .82), (6, 69, .91), (7, 68, 1.7), (10, 64, 1.3)),
    ),
    (
        ((0, 69, 2.1), (3, 72, 1.4), (6, 76, 2.1), (9, 79, 1.34), (11, 76, 2.21), (14, 72, 1.24)),
        ((2, 69, 2.12), (5, 67, 1.39), (8, 64, 2.41), (11, 67, 1.3), (14, 69, 1.4)),
        ((0, 69, 2.1), (3, 72, 1.4), (6, 76, 2.1), (9, 77, 1.34), (11, 76, 2.21), (14, 72, 1.24)),
        ((2, 71, 2.12), (5, 69, 1.39), (8, 67, 2.41), (13, 62, 1.74)),
        ((0, 69, 2.1), (3, 72, 1.4), (6, 76, 2.1), (9, 79, 1.34), (11, 76, 2.21), (14, 81, 1.24)),
        ((2, 79, 2.12), (5, 76, 1.39), (8, 72, 2.41), (11, 67, 1.3), (14, 69, 1.4)),
        ((0, 69, 1.23), (3, 72, 1.4), (6, 74, 2.1), (9, 76, 1.34), (11, 74, 2.21), (14, 72, 1.24)),
        ((2, 71, 2.12), (5, 67, 1.39), (8, 64, 2.41)),
    ),
    (
        ((2, 69, 1.67), (4, 72, .91), (5, 74, 3.6), (10, 72, 1.48), (13, 69, 1.69)),
        ((1, 67, 2.47), (5, 65, 1.01), (6, 67, 2.1), (11, 70, 2.13), (14, 74, 1.1)),
        ((2, 70, 1.67), (4, 72, .91), (5, 76, 3.6), (10, 74, 1.48), (13, 72, 1.69)),
        ((1, 69, 3.37), (6, 65, 2.1), (10, 64, 1.3), (12, 65, 2.79)),
        ((2, 65, 1.67), (4, 69, .9), (5, 70, 3.6), (10, 69, 1.48), (13, 65, 1.69)),
        ((1, 62, 2.47), (5, 65, 1), (6, 67, 2.1), (11, 70, 2.13), (14, 74, 1.1)),
        ((2, 69, 1.67), (4, 72, .91), (5, 74, 3.6), (10, 77, 1.48), (13, 76, 1.69)),
        ((1, 73, 3.37), (6, 69, 2.1), (10, 64, 1.3)),
    ),
    (
        ((0, 64, 1.3), (3, 67, 1.1), (6, 71, 1.3), (11, 64, 1.53), (14, 67, .93)),
        ((1, 66, 2.23), (6, 64, .93), (7, 64, 1.3), (12, 59, 1.7)),
        ((0, 64, 1.3), (3, 67, 1.1), (6, 72, 1.3), (11, 64, 1.53), (14, 67, .93)),
        ((1, 66, 2.23), (6, 69, .93), (7, 69, 1.3), (12, 62, 1.7)),
        ((0, 76, 1.3), (3, 71, 1.1), (6, 67, 1.3), (11, 64, 1.53), (14, 67, .93)),
        ((1, 66, 2.23), (6, 64, .93), (7, 64, 1.3), (12, 59, 1.7)),
        ((0, 67, 1.3), (3, 71, 1.1), (6, 74, 1.3), (11, 67, 1.53), (14, 71, .93)),
        ((1, 69, 2.23), (6, 66, .93), (7, 66, 1.3)),
    ),
    (
        ((0, 74, 2.4), (3, 77, .89), (4, 76, .84), (5, 74, 1.1), (7, 69, 2.16), (10, 65, 1.4), (14, 69, 1.1)),
        ((1, 70, 2.31), (4, 69, 1.08), (6, 67, 2.6), (11, 62, 1.3), (14, 65, .94)),
        ((0, 69, 2.4), (3, 73, .89), (4, 74, .84), (5, 76, 1.1), (7, 73, 2.16), (10, 69, 1.4), (14, 67, 1.1)),
        ((1, 65, 2.31), (4, 64, 1.08), (6, 62, 4.9), (13, 69, .89), (14, 72, 1.01)),
        ((0, 74, 2.4), (3, 77, .89), (4, 76, .84), (5, 74, 1.1), (7, 70, 2.16), (10, 65, 1.4), (14, 69, 1.1)),
        ((1, 70, 2.31), (4, 69, 1.08), (6, 67, 2.6), (11, 74, 1.3), (14, 76, .94)),
        ((0, 76, 1.48), (2, 79, .9), (3, 77, 1), (5, 76, 1.1), (7, 73, 2.16), (10, 69, 1.4), (14, 73, 1.1)),
        ((1, 74, .95), (2, 73, 1.16), (4, 69, 1.08), (6, 64, 3.8)),
    ),
    (
        ((0, 72, 2.35), (3, 69, 1.54), (6, 65, 2.41), (11, 69, .96), (12, 72, 1.45)),
        ((0, 76, 3.29), (5, 74, 1.31), (7, 72, 2.47), (12, 69, 1.76)),
        ((0, 70, 2.35), (3, 74, 1.54), (6, 77, 2.41), (11, 74, .96), (12, 70, 1.45)),
        ((0, 69, 3.29), (5, 67, 1.31), (7, 64, 2.47), (12, 67, 1.76)),
        ((0, 72, 2.35), (3, 69, 1.54), (6, 65, 2.41), (11, 69, .96), (12, 72, 1.45)),
        ((0, 74, 3.29), (5, 72, 1.31), (7, 70, 2.47), (12, 67, 1.76)),
        ((0, 70, 2.35), (3, 74, 1.54), (6, 77, 2.41), (11, 74, .96), (12, 70, 1.45)),
        ((0, 76, 3.29), (5, 74, 1.31), (7, 72, 2.47)),
    ),
    (
        ((0, 69, 5.1), (6, 72, 1.7), (8, 76, 3.3), (12, 74, 2.6)),
        ((0, 71, 4.9), (6, 67, 3.0), (10, 69, 2.41), (14, 71, 1.69)),
        ((0, 72, 4.83), (6, 71, 1.7), (8, 69, 6.8)),
        ((2, 64, 3.6), (6, 67, 1.53), (8, 69, 4.76)),
        ((0, 69, 5.1), (6, 72, 1.7), (8, 76, 3.3), (12, 81, 2.6)),
        ((0, 79, 5.53), (6, 74, 3.0), (10, 71, 2.41), (14, 74, 1.69)),
        ((0, 76, 4.83), (6, 74, 1.7), (8, 72, 6.8)),
        ((2, 71, 3.6), (6, 67, 1.53), (8, 64, 3.9)),
    ),
)


def chord(track, bar):
    if 8 <= bar < 56:
        return CHORDS[PROGRESSIONS[track].split()[bar % 8]]
    return CHORDS[TONICS[track]]


def bottom(s, bar, end):
    j = s.track
    root, _ = chord(j, bar)
    next_root, _ = chord(j, bar + 1)
    if 24 <= bar < 28:
        s.send("bass", bar * 4, bass(1, root, 3.32 * s.beat), .234)
        return
    gain = (.524, .498, .562, .548, .517, .561, .48)[j]
    if bar >= 60:
        gain *= .71
    elif bar < 4 and j == 1:
        gain *= .59
    if 28 <= bar < 32:
        gain *= .42 + .129 * (bar - 28)
    for i, (step, interval, length) in enumerate(BASS_LINES[j][bar % 2]):
        if step >= end or (bar >= 62 and i % 2) or (28 <= bar < 30 and i % 2):
            continue
        if bar % 8 == 6 and step >= 14:
            interval = 12
        note = next_root if interval == NEXT else root + interval
        volume = gain * (.768 if interval == 12 else .908 if interval == 7 else 1)
        slide = .328 if i == 0 and bar % 4 == 0 and j in (0, 3, 6) else 0
        offset = SWING[j] * .56 if step % 2 == 1 else 0
        wave = bass(j, note, min(length, end - step) * s.beat / 4, slide)
        s.send("bass", bar * 4 + (step + offset) / 4, wave, volume)


def harmony(s, bar, notes, end):
    j = s.track
    base = bar * 4
    air = 24 <= bar < 32
    peak = 16 <= bar < 24 or 32 <= bar < 48
    name, gain, hits = STABS[j]
    if 40 <= bar < 48 or 16 <= bar < 20:
        name = ("piano", "tine", "guitar", "pluck", "guitar", "piano", "bell")[j]
    if 48 <= bar < 56:
        name = ("guitar", "mallet", "tine", "organ", "tine", "organ", "pluck")[j]
    if bar < 4 or bar >= 60:
        gain *= .73
    if not 24 <= bar < 28:
        for i, (step, length) in enumerate(hits):
            if step >= end or (i % 2 and (air or bar >= 60 or (bar < 4 and j in (1, 6)))):
                continue
            if bar % 4 == 3 and step >= 12:
                continue
            at = base + (step + SWING[j] * (step % 2)) / 4
            level = gain * (1 if i % 2 == 0 else .802)
            for k, note in enumerate(notes):
                strum = k if i % 2 == 0 else 3 - k
                delta = (.009 if name == "guitar" else .003) * strum
                wave = tone(name, note, length * s.beat / 4, (i + k) % 3 - 1)
                s.send("chords", at + delta / s.beat, wave, level, (-.55, .39, -.21, .57)[k], .141, .054)
    if air or peak or j in (1, 6) or (j in (2, 5) and 8 <= bar < 56):
        volume = .078 if air else .061 if j in (1, 6) else .052
        if bar < 4 or bar >= 60:
            volume *= .66
        choir = "strings" if j in (2, 5) and not air else "pad"
        for i, note in enumerate(notes):
            s.send("chords", base, tone(choir, note, s.beat * (end / 4 - .37), i % 2 * 2 - 1),
                   volume, (-.72, .49, -.39, .81)[i], .226)
    if air:
        for i in (0, 1, 3):
            s.send("chords", base + i * .363, tone("tine", notes[i] + 12, s.beat * 1.75),
                   .104, -.44 + .29 * i, .367, .314)


def ostinato(s, bar, notes, end):
    j = s.track
    if bar < 4 or bar >= 60 or 24 <= bar < 28:
        return
    patterns = (
        ("guitar", (1.8, 5, 7, 11, 13.82), (2, 1, 0, 1, 2), .163),
        ("mallet", (0, 3, 5.88, 8.1, 11, 14), (0, 2, 1, 0, 3, 2), .147),
        ("strings", (3, 6, 11.8, 14), (1, 3, 2, 0), .141),
        ("tine", (1, 4, 7, 10, 13), (0, 1, 2, 3, 1), .124),
        ("guitar", (1, 4, 5.12, 9, 11, 13, 15), (0, 2, 1, 0, 2, 3, 2), .155),
        ("organ", (2, 5, 7, 10, 14), (2, 0, 3, 1, 3), .089),
        ("pluck", range(16), (0, 1, 3, 2, 0, 3, 1, 2, 0, 1, 3, 2, 3, 2, 1, 0), .123),
    )
    name, steps, order, gain = patterns[j]
    if not (16 <= bar < 24 or 32 <= bar < 48 or j in (1, 6)):
        gain *= .67
    for i, (step, index) in enumerate(zip(steps, order)):
        if step >= end or (bar % 4 == 3 and step >= 10):
            continue
        if bar % 2 and j in (0, 2, 4, 5) and step < 7:
            continue
        octave = 12 if j in (2, 5) or (j == 6 and i % 3 == 2) else 0
        note = notes[index] + octave
        level = gain * (1 if i % 3 == 0 else .697)
        duration = s.beat * (.53 if name == "strings" else .22)
        s.send("chords", bar * 4 + step / 4, tone(name, note, duration, i % 2 * 2 - 1),
               level, (.49 if i % 2 else -.57), .164, .153)


def solo(s, bar, end):
    j = s.track
    pos = bar % 8
    if bar < 8 or bar >= 56:
        pos = (2 if j == 6 else 0) + pos % 2
    if bar >= 60 or (bar in (2, 3, 58, 59)) or (j == 1 and bar < 4):
        return
    peak = 16 <= bar < 24 or 32 <= bar < 48
    name = ("brass", "mallet", "glow", "pluck", "flute", "organ", "glow")[j]
    response = ("guitar", "bell", "brass", "organ", "guitar", "brass", "pluck")[j]
    if 8 <= bar < 16 or 48 <= bar < 56 or (bar % 2 == 1 and not 32 <= bar < 40):
        name = response
    if 24 <= bar < 32:
        name = "bell" if j in (1, 3, 6) else "tine"
    if bar < 8 and j == 6:
        name = "pluck"
    volume = {"brass": .212, "mallet": .314, "glow": .294, "pluck": .277, "flute": .251,
              "organ": .211, "guitar": .331, "bell": .216, "tine": .207}[name]
    if not peak:
        volume *= .884 if 4 <= bar < 56 or bar == 0 else .749
    phrase = HOOKS[j][pos]
    for i, (step, pitch, length) in enumerate(phrase):
        if step >= end or (24 <= bar < 28 and i % 2) or (bar in (4, 5, 56, 57) and step >= 9):
            continue
        offset = SWING[j] * .64 * (step % 2) + s.rng.uniform(-.028, .028)
        at = bar * 4 + max(0, step + offset) / 4
        if 24 <= bar < 28:
            length *= 1.59
        duration = min(length, end - step) * s.beat / 4
        level = volume * s.rng.uniform(.91, 1.041) * (.792 if length < 1.08 else 1)
        wet = .167 if peak else .232
        echo = .372 if i == len(phrase) - 1 else .17
        wave = tone(name, pitch, duration, i % 3 - 1)
        s.send("lead", at, wave, level, -.074, wet, echo)
        if peak and i % 2 == 0:
            under = ("organ", "tine", "strings", "glow", "guitar", "piano", "strings")[j]
            s.send("lead", at + .019, tone(under, pitch - 12, duration, 1), .11, .31, .093)
        if 32 <= bar < 40 or (peak and j in (2, 6)):
            s.send("lead", at + .026, tone(name, pitch, duration, 1), level * .36, .57, .161)


def vocals(s, bar):
    j = s.track
    if bar >= 60:
        return
    root, notes = chord(j, bar)
    lead = root + (24 if root <= 33 else 12)
    if j == 1 and bar in (4, 5, 9, 13, 20, 21, 24, 25, 26, 27, 32, 33, 36, 37, 41, 45, 52, 53, 56):
        call = ((0, "oh", notes[1], 4.6), (6, "ah", notes[0], 3.3), (11, "eh", lead, 2.9))
        if bar % 2:
            call = ((2, "eh", lead, 3.2), (8, "oh", notes[2] - 12, 5))
    elif j == 5 and bar % 4 == 1 and bar < 56:
        call = ((2, "eh", notes[1], 1.3), (5, "ah", notes[2], 1.82), (10, "oh", notes[1], 3.2))
    elif bar in (3, 11, 19, 27, 35, 43, 51) and j in (0, 4):
        call = ((4, "eh", lead, 2.35), (10, "ah", notes[1], 3.3))
    elif bar in (7, 15, 23, 31, 47, 55):
        call = ((11.5, "eh", notes[1], 1.41), (14, "oh", lead, 1.69))
        if j in (2, 3, 6):
            call = ((12.2, "oo", lead, 2.6),)
    else:
        return
    volume = .218 if j == 1 else .17
    for step, syllable, pitch, duration in call:
        for v in (-1, 0, 1):
            t = 4 * bar + step / 4 + .018 * abs(v)
            note = pitch - 12 if j == 3 else pitch
            s.send("lead", t, chant(syllable, note, duration * s.beat / 4, v),
                   volume * (.49 if v else 1), v * .68, .29, .217)


def arrange(track):
    s = Session(track, TRACKS[track][3])
    for bar in range(64):
        end = ENDINGS.get(bar, 16)
        _, notes = chord(track, bar)
        rhythm(s, bar)
        transitions(s, bar)
        bottom(s, bar, end)
        harmony(s, bar, notes, end)
        ostinato(s, bar, notes, end)
        solo(s, bar, end)
        vocals(s, bar)
    return s.mix()
