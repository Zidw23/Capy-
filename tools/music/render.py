import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

os.environ["OPENBLAS_NUM_THREADS"] = "1"

import numpy as np

from instruments import SR, band, bass, chant, clock, drum, edge, fx, noise, tone
from mix import OUT, echoes, encode, plate, put
from score import TRACKS, arrange


PADS = (
    ("Fah Fah Fah", 1.74),
    ("Siren", 2.41),
    ("Airhorn", 1.97),
    ("Laser", 1.48),
    ("Impact", 2.82),
    ("Rise", 2.14),
    ("Clap", .94),
    ("Vinyl Stop", 1.53),
)


def brake():
    t = clock(1.42)
    mix = np.zeros((len(t), 2), dtype="f")
    for i in range(3):
        start = round(i * .48 * SR)
        put(mix, start, drum("kick", 2), .61)
        put(mix, start + 9100, drum("open", i), .26, .41)
        put(mix, start + 4500, bass(2, 33, .24), .45)
        for k, note in enumerate((57, 60, 64, 67)):
            put(mix, start, tone("brass", note, .44, k-2), .163, -.6 + k * .4)
    hiss = band(noise(t), 823, 11900)
    mix += hiss[:, None].astype("f") * .025
    speed = np.clip((1.19 - t) / .937, 0, 1) ** 1.58
    for ch in range(2):
        mix[:, ch] = np.interp(np.cumsum(speed), np.arange(len(t)), mix[:, ch])
    return mix * np.minimum(1, speed[:, None] * 9)


def pad(index):
    name, length = PADS[index]
    stereo = np.zeros((round(length * SR), 2), dtype="f")
    echo, room = .119, .2

    def add(x, start=0, gain=1, pan=0):
        put(stereo, round(start * SR), x, gain, pan)

    if index == 0:
        for i, (n, duration) in enumerate(((55, .157), (57, .171), (55, .293))):
            for v in (0, -1, 1):
                add(chant("fah", n + v * .11, duration, v), i * .24 + .012 * abs(v),
                    .72 if v == 0 else .36, v * .723)
            add(chant("fah", n + 12, duration, i), i * .24 + .019, .257, .17)
        echo, room = .174, .229
    elif index == 1:
        for v in (-1, 1):
            add(fx("siren", 1.86, v), 0, .48, v * .64)
        echo = .238
    elif index == 2:
        for start, duration in ((0, .167), (.23, .174), (.48, .818)):
            for v in (-1, 1):
                add(fx("horn", duration, v), start, .53, v * .45)
        echo = .19
    elif index == 3:
        add(fx("laser", .648))
        add(fx("laser", .439), .113, .56, .79)
        echo = .34
    elif index == 4:
        add(fx("boom", 2.68))
        add(drum("kick", 4), 0, .67)
        for v in (-1, 1):
            add(drum("crash", v + 1), 0, .34, v * .79)
        room = .387
    elif index == 5:
        add(fx("fall", .385), 0, .076)
        for v in (-1, 1):
            add(fx("rise", 240 / 124, v), 0, .574, v * .81)
            add(drum("crash", v + 1)[::-1][-round(SR * 240 / 124):], 0, .24, v * .52)
        echo, room = 0, .073
    elif index == 6:
        for v in range(5):
            add(drum("clap", v), .004 * v, .59, -.8 + v * .4)
        add(drum("snare", 2), 0, .39)
        echo, room = 0, .287
    else:
        source = brake()
        stereo[:len(source)] = source
        echo, room = 0, .13
    stereo += plate(stereo, 1.12) * room + echoes(stereo, 125) * echo
    stereo *= edge(clock(length), .001, .16)[:, None]
    encode(f"pad{index+1}.mp3", stereo, {"title": name}, target=-12.7, bitrate=192)


def render(task):
    if task == "pads":
        for index in range(len(PADS)):
            pad(index)
        return
    j = int(task) - 1
    title, artist, genre, bpm, key = TRACKS[j]
    tags = dict(title=title, artist=artist, genre=genre, TBPM=bpm, TKEY=key)
    encode(f"{task}.mp3", arrange(j), tags)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    catalog = [
        dict(id=f"demo{i}", title=title, artist=artist, genre=genre, bpm=bpm, key=key,
             file=f"/audio/{i}.mp3", bars=64)
        for i, (title, artist, genre, bpm, key) in enumerate(TRACKS, 1)
    ]
    (OUT / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n")
    tasks = sys.argv[1:] or ["1", "2", "3", "4", "5", "6", "7", "pads"]
    with ProcessPoolExecutor(max_workers=3) as pool:
        list(pool.map(render, tasks))
