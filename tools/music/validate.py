import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor

from render import OUT, PADS, SR, TRACKS

import numpy as np
from scipy import signal

from mix import db, rms
from rhythm import ENDINGS


def meter(path):
    result = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", "ebur128=peak=true",
                             "-f", "null", "-"], capture_output=True, text=True, check=True)
    summary = result.stderr.split("Summary:")[-1]
    return [float(re.search(label + r":\s+([\d.-]+)", summary)[1]) for label in ("I", "Peak", "LRA")]


def decode(path):
    data = subprocess.check_output(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-"])
    return np.frombuffer(data, dtype="<f4").reshape(-1, 2)


def grid(audio, bpm):
    mono = audio.mean(axis=1)
    template = mono[:round(.075 * SR)]
    lags = []
    strength = []
    for beat in range(1, 256):
        bar, q = divmod(beat, 4)
        if (96 < beat < 112) or q * 4 >= ENDINGS.get(bar, 16):
            continue
        sample = round(beat * SR * 60 / bpm)
        window = mono[sample-441:sample+441+len(template)]
        match = signal.correlate(window, template, mode="valid")
        start = np.argmax(match)
        norm = np.linalg.norm(window[start:start+len(template)]) * np.linalg.norm(template)
        lags.append(abs(start-441))
        strength.append(match[start] / norm)
    assert np.percentile(strength, 5) > .6
    return np.percentile(lags, 95) * 1000 / SR


def transition():
    first = decode(OUT / "1.mp3")[-round(32 * 60 * SR / 124):]
    second = decode(OUT / "2.mp3")[:round(32 * 60 * SR / 126)]
    aligned = signal.resample_poly(second, 63, 62, axis=0)[:len(first)]
    theta = np.linspace(0, np.pi / 2, len(first))[:, None]
    blend = np.cos(theta) * first + np.sin(theta) * aligned
    peak = db(abs(blend).max())
    movement = db(rms(blend) / rms(first))
    print(f"Mirage → After Hours, 8 bars at 124 BPM: {peak:.2f} dBFS, {movement:+.2f} dB RMS")
    assert peak < 0 and abs(movement) < 3


def check(entry):
    path = OUT / entry["file"].split("/")[-1]
    probe = json.loads(subprocess.check_output([
        "ffprobe", "-v", "quiet", "-show_format", "-show_streams", "-of", "json", path
    ]))
    stream = probe["streams"][0]
    tags = probe["format"]["tags"]
    assert stream["channels"] == 2 and int(stream["sample_rate"]) == SR
    assert stream["codec_name"] == "mp3" and 160000 <= int(stream["bit_rate"]) <= 192000
    assert entry["title"] == tags["title"]
    audio = decode(path)
    loudness, peak, lra = meter(path)
    side = db(rms(audio[:, 0] - audio[:, 1]) / rms(audio[:, 0] + audio[:, 1]))
    assert peak < -.5 and -20 < loudness < -10
    assert side > -40 and db(rms(audio[:441])) > -47
    line = f"{path.name:>8} {len(audio)/SR:7.3f}s  {loudness:5.1f} LUFS  {peak:5.1f} dBTP  S/M {side:5.1f} dB"
    if "bpm" in entry:
        assert tags["artist"] == entry["artist"] and tags["genre"] == entry["genre"]
        assert int(tags["TBPM"]) == entry["bpm"] and tags["TKEY"] == entry["key"]
        assert len(audio) == round(entry["bars"] * 240 * SR / entry["bpm"])
        assert -12.7 < loudness < -11.4 and peak < -1
        lag = grid(audio, entry["bpm"])
        levels = [db(rms(part)) for part in np.array_split(audio, 16)]
        assert lag < 1 and min(levels) > -26 and levels[8] - levels[6] > 1
        assert db(rms(audio[-882:])) > -47
        line += f"  kick p95 {lag:.2f} ms  LRA {lra:.1f} LU  lift {levels[8]-levels[6]:.1f} dB"
    return line


if __name__ == "__main__":
    catalog = json.loads((OUT / "catalog.json").read_text())
    assert len(catalog) == len(TRACKS) == 7
    for i, entry in enumerate(catalog, 1):
        assert entry["file"] == f"/audio/{i}.mp3" and entry["id"] == f"demo{i}" and entry["bars"] == 64
    items = catalog + [dict(title=name, file=f"pad{i}.mp3") for i, (name, _) in enumerate(PADS, 1)]
    with ThreadPoolExecutor(max_workers=3) as pool:
        for line in pool.map(check, items):
            print(line)
    transition()
    size = sum(p.stat().st_size for p in OUT.iterdir())
    assert size < 18000000
    print(f"Total: {size:,} bytes")
