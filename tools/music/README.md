# Demo club edits

The seven scores and eight one-shots are original. All sound sources are synthesized locally, including the formant-voiced “fah” shout. There are no recordings, soundfonts, sample packs or remote services in the renderer.

## Rebuild

From the repository root, use Python 3.12 and FFmpeg/ffprobe with libmp3lame (tested with FFmpeg 6.1.1).

```sh
uv venv --python 3.12 /tmp/music-env
uv pip install --python /tmp/music-env/bin/python numpy==2.2.6 scipy==1.15.3 pyloudnorm==0.1.1
/tmp/music-env/bin/python -B tools/music/render.py
/tmp/music-env/bin/python -B tools/music/validate.py
```

`render.py 1 2 pads` rebuilds just the first two edits and the pad bank. Rendering writes `public/audio/catalog.json` and stereo 44.1 kHz MP3s: tracks at 160 kbps, pads at 192 kbps. Use the **decoded** length, not the MP3 container duration: the Xing header accounts for encoder delay and end padding.

## Mix points

Each track starts on beat one and runs 64 bars in 4/4. Bars 1–8 introduce the groove, 9–24 develop the hook, 25–28 break down, 29–32 build, 33–48 carry the main drop, 49–56 reprise the theme, and 57–64 leave room for the next deck. The first pair share an A-minor vamp and kick tuning at their mix points. To try the handoff, launch *After Hours* at beat 224 of *Mirage* with playback rate `124/126`, then crossfade over 32 beats.

`score.py` uses MIDI note numbers and sixteenth-note offsets. `rhythm.py` sequences the drums and fills; `instruments.py` synthesizes the voices. `mix.py` handles beat-aligned sidechain envelopes, stereo space, filter automation, loudness and peak control. `validate.py` decodes all 15 files, checks tags, channel count, levels and timing, compares break and drop energy, and simulates the first eight-bar handoff.
