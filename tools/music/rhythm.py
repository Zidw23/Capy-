from instruments import clock, drum, edge, fx


PATTERNS = (
    (("tumba", (0, 10, 15)), ("mute", (2, 6, 12)), ("conga", (3, 7, 14)), ("rim", (6, 11))),
    (("log", (3, 6, 14)), ("tumba", (0, 9, 15)), ("bongo", (2, 7, 10, 13)),
     ("mute", (1, 4, 8, 12)), ("bell", (0, 6, 10))),
    (("mute", (0, 3, 11)), ("rim", (7, 14)), ("slap", (10, 15))),
    (("tom", (3, 10, 15)), ("rim", (2, 6, 13)), ("tick", (1, 7, 11, 14))),
    (("tumba", (0, 6, 11)), ("conga", (3, 10, 14)), ("bongo", (5, 8, 15)),
     ("mute", (2, 4, 7, 12)), ("clave", (0, 6, 12))),
    (("bongo", (3, 7, 10, 14)), ("tumba", (2, 11)), ("rim", (6, 15))),
    (("mute", (1, 11, 15)), ("rim", (3, 6, 13)), ("tom", (10,))),
)

ACCENTS = {
    "log": .25, "tumba": .213, "conga": .207, "bongo": .138, "slap": .16, "mute": .116,
    "rim": .114, "clave": .094, "bell": .093, "tom": .163, "tick": .112,
}

SWING = (.071, .12, .096, .057, .119, .085, .042)
ENDINGS = {15: 14, 23: 12, 31: 11, 39: 14, 47: 12, 55: 14}


def rhythm(s, bar):
    j = s.track
    rng = s.rng
    soft = 24 <= bar < 28
    lift = 28 <= bar < 32
    full = 16 <= bar < 24 or 32 <= bar < 48
    last = bar % 8 == 7
    strip = bar < 4 or bar >= 60
    stop = ENDINGS.get(bar, 16)
    base = bar * 4

    def hit(name, step, gain, pan=0, wet=.07, delay=0, loose=True):
        if step >= stop:
            return
        offset = (SWING[j] * (step % 2) + rng.uniform(-.023, .023)) if loose else 0
        s.send("drums", base + (step + offset) / 4, drum(name, int(rng.integers(0, 6))),
               gain * rng.uniform(.921, 1.061), pan, wet, delay)

    for q in range(4):
        beat = base + q
        if 4 * q >= stop:
            continue
        if soft and (bar > 24 or q):
            s.pump(beat, .29)
            continue
        gain = (.43 + .108 * (bar - 28)) if lift else .792
        s.pump(beat, .69 if lift else 1)
        s.send("drums", beat, drum("kick", j), gain * (1 if q == 0 else .968))
        if q in (1, 3) and not soft and not (j == 1 and q == 1 and not full):
            strength = (.394, .289, .414, .438, .372, .427, .361)[j]
            hit("clap", q * 4 + .034, strength, -.11, .159, loose=False)
            hit("clap", q * 4 + .108, strength * .51, .67, .12, loose=False)
            if j in (1, 4):
                hit("slap", q * 4 + .007, .229, -.21, .117)
            elif not strip or j in (2, 5):
                hit("snare", q * 4, .26 if j in (2, 5) else .216, -.12, .12, loose=False)
        if not soft:
            opened = not strip or q in (1, 3)
            if j == 1:
                opened = q in (1, 2) or full
            if j == 3:
                opened = full and q in (0, 2)
            hit("open" if opened else "hat", 4 * q + 2, .17 if opened else .208, .16, .083)
            if full and bar % 8 >= 4:
                hit("ride", 4 * q, .067 if q % 2 else .089, -.26, .12)

    for step in range(16):
        if soft and step % 4 != 2:
            continue
        accent = (.071, .112, .146, .093)[step % 4]
        if j in (1, 4) and step in (0, 3, 6, 8, 11, 14):
            accent *= 1.36
        if step % 2 or j in (0, 1, 2, 4, 5):
            hit("shake" if j != 3 else "tick", step, accent * (.54 if soft else 1),
                -.34 + .095 * (step % 3), .049)
        if not soft and (step % 4 == 0 or (step % 4 == 3 and not strip)):
            hit("hat", step, .144 if step % 4 == 0 else .09, .34)
        if j in (0, 4, 5) and step % 8 in (3, 6) and not strip:
            hit("sand", step + .02, .099, .45, .072)

    for i, (name, steps) in enumerate(PATTERNS[j]):
        if j == 4 and name == "clave" and bar % 2:
            steps = (4, 8)
        elif j == 1 and name == "log" and bar % 2:
            steps = (2, 7, 11, 14)
        elif bar % 4 == 3 and i == 0:
            steps = (0, 7, 11, 14)
        if name == "bell" and bar % 4 >= 2:
            continue
        for step in steps:
            if (step >= 12 and last) or (soft and step not in (3, 10, 14)):
                continue
            pan = (-.08, .39, -.32, .18, -.52)[i]
            strength = .67 if soft else 1 if step % 4 else .78
            hit(name, step, strength * ACCENTS[name], pan, .134, .23 if bar % 4 == 2 and step == 14 else 0)
    if bar % 4 == 3 and stop == 16:
        fill = ("slap", "bongo", "conga", "tumba") if last else ("rim", "mute", "slap")
        for i, name in enumerate(fill):
            hit(name, 12 + i, .12 + i * .033, -.44 + .26 * i, .143, .173)
    elif bar % 4 == 1 and full:
        hit("snare", 11, .122, .23)
        if j in (1, 4):
            for i, name in enumerate(("bongo", "conga", "tumba")):
                hit(name, 12 + 4 * i / 3, .151 + .031 * i, .35 - .21 * i, .16)
        if j in (0, 3, 6):
                t = clock(.1)
                s.send("drums", base + 3.75, drum("kick", j)[:len(t)] * edge(t, .001, .031), .164)

    if lift or bar in (15, 47):
        step = {28: 4, 29: 2, 30: 1, 31: .5, 15: 1, 47: 1}[bar]
        pos = 0 if lift else 8
        while pos < stop:
            gain = (.064 + (bar - 28) * .054 + pos * .002) if lift else .175
            hit("snare", pos, gain * (.79 if pos % 2 else 1), -.23 + .028 * pos, .224)
            pos += step


def transitions(s, bar):
    base = bar * 4
    if bar % 8 == 0:
        for side in (-1, 1):
            s.send("fx", base, drum("crash", 3 + side), .117 if bar in (16, 32, 48) else .073,
                   side * .78, .192)
            s.send("fx", base, fx("fall", s.beat * 5, side), .114, side * .87)
    if bar in (24, 32, 48):
        s.send("fx", base, fx("boom", 2.6), .193 if bar == 24 else .147, wet=.28)
    if bar in (6, 14, 22, 28, 38, 46, 54):
        beats = 15 if bar == 28 else 7.75
        for side in (-1, 1):
            s.send("fx", base, fx("rise", beats * s.beat, side), .21 if bar == 28 else .141, side * .82, .08)
    if bar % 8 == 7 and bar != 63:
        s.send("fx", base + 4 - 2.7 / s.beat, drum("crash", 1)[::-1], .122, .26)
    if bar in (15, 31, 47):
        s.send("fx", base + 4 - .54 / s.beat, drum("kick", s.track)[::-1], .265)
