# Pulse DJ

A browser-based, two-deck performance instrument with editable, beat-timed transitions. No account, server database, external music service, or API key is required.

## Start

Use Node 24 and npm.

```sh
npm ci
npm run dev -- --host 0.0.0.0
```

`npm test` runs signal analysis, planner and playlist tests. `npm run build` type-checks and writes the static application to `dist/`; serve that directory at the site root or run `npm run preview -- --host 0.0.0.0`. Audio playback requires a user gesture. The reference browser is current desktop Chrome.

## Play a set

- **Mix now** with both decks paused to hear the planned handoff from *Mirage* into *After Hours*. Two beats of pre-roll lead to a 32-beat blend. With the outgoing deck already playing, **Mix now** instead launches on its next beat.
- **Edit blend** opens the transition studio. Drag each cue, step by a beat or use the current playhead. **Audition** temporarily replaces master playback, then restores both decks. **Start at cues** plays those exact points and commits the handoff. **Take over** or move the crossfader to go manual.
- **Auto DJ** plays through to each planned exit. After a blend, the incoming deck continues and the next queued song loads onto the freed deck. With an empty queue, Auto DJ turns off. **Auto-queue** can replenish it using tempo distance, Camelot compatibility, energy and drum-pattern similarity.
- **Save pair** remembers a plan. **Save last mix** captures the exit, entry, style and length used in a live transition. An exact pair gets its saved plan. Other pairs can inherit style and length from the most recent example with a similar tempo gap, harmonic relationship and energy change. No audio is sent for training. This does not infer transitions from commercial mixes or learn freehand knob movements.
- Drag a waveform or rotate the platter to scrub. Drag knobs vertically; double-click knobs and faders to reset. Shift-click Cue to set it. Tap an empty hot cue to save, tap a filled one to play, Shift-click or use Del to clear. Loop lengths are beats. Click BPM to correct the tempo or first beat.
- **A / L** toggle the two players, **S / K** return to their cues, **1–8** fire one-shots, **M** starts a blend. **REC** records the master, including samples and auditions. Stop to download a browser-native recording.

## Library and sound

Import multiple browser-decodable audio files or drop them anywhere on the page. Drag tracks to a deck or use the A/B buttons. Use + to enqueue. Reorder by dragging queue rows, using arrow keys on a handle or the mobile move-up buttons. Playlist transfer accepts Spotify-style CSV exports, M3U paths and `Artist – Title` lines. It matches against local audio and reports missing entries; it does not fetch streaming audio. Queue and library can be exported as CSV.

Local files and analysis live in IndexedDB. Queue, saved blends, hot cues and settings live in local storage, scoped to the browser and site origin. Clearing site data removes them. The browser can limit or evict stored data, and very long uncompressed tracks may exceed memory on small devices.

The analyzer runs in a worker. It measures three-band peaks, rhythmic onsets, tempo/phase, four-bar energy changes, and chroma-based key estimates. It assumes steady 4/4; check the grid on syncopated, variable-tempo or quiet material. Web Audio schedules deck starts and gain, filter, bass and delay automation against the hardware clock. Playback-rate sync is limited to ±16% and changes pitch. Wider gaps use free tempo with an echo-drop recommendation. Keep the tab active when using Auto DJ. Audition is on the master, not a separate hardware headphone output.

All seven demo arrangements and eight performance samples are original synthesis. See [tools/music/README.md](tools/music/README.md) for reproducible scores, signal checks and arrangement details.
