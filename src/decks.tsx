import { useRef, useState } from 'react'
import { AudioLines, ChevronLeft, ChevronRight, Ellipsis, Minus, Pause, Play, Plus, Repeat, RotateCcw } from 'lucide-react'
import { effects, eqNames, samples } from './audio.ts'
import type { Eq } from './audio.ts'
import { beat, camelot, clock, sides } from './mix.ts'
import type { Side } from './mix.ts'
import { Cover, Dial, dj, drag, Fader, Meter, padColors, useFrame, vars } from './ui.tsx'
import { Overview } from './waves.tsx'

function Platter({ id }: { id: Side }) {
  const deck = dj.decks[id]
  const t = deck.track
  const elapsed = useRef<HTMLSpanElement>(null)
  const remaining = useRef<HTMLSpanElement>(null)
  const disc = useRef<HTMLDivElement>(null)
  const [remainingMode, set] = useState(false)
  const moved = useRef(false)
  useFrame(() => {
    if (!t) return
    const p = deck.position()
    const neg = Math.max(0, t.duration - p)
    const setTime = (el: HTMLSpanElement | null, text: string) => {
      if (el && el.textContent !== text) el.textContent = text
    }
    setTime(elapsed.current, `${remainingMode ? '−' : ''}${clock(remainingMode ? neg : p, true)}`)
    setTime(remaining.current, remainingMode ? clock(p) : `−${clock(neg)}`)
    disc.current?.style.setProperty('--progress', `${360 * p / t.duration}deg`)
    disc.current?.style.setProperty('--rotation', `${(p % 1.8) * 200}deg`)
  }, 45)
  return <div className="platter-shell">
    <div ref={disc} className={`platter ${deck.playing ? 'playing' : ''}`}
      aria-label={`Deck ${id} jog wheel`} role="slider" tabIndex={0}
      aria-valuemin={0} aria-valuemax={t?.duration ?? 0} aria-valuenow={Math.round(deck.position())}
      title="Rotate to seek · Click timer to switch elapsed / remaining"
      onKeyDown={e => {
        if (t && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          dj.scrub(id, deck.position() + beat(t) * (e.key === 'ArrowLeft' ? -1 : 1))
        }
      }}
      onPointerDown={e => {
        moved.current = false
        if (!t) return
        const rect = e.currentTarget.getBoundingClientRect()
        const angle = (ev: PointerEvent) => Math.atan2(ev.clientY - rect.y - rect.height / 2, ev.clientX - rect.x - rect.width / 2)
        let last = angle(e.nativeEvent)
        let p = deck.position()
        drag(e, ev => {
          if (!moved.current && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return
          moved.current = true
          const next = angle(ev)
          const delta = Math.atan2(Math.sin(next - last), Math.cos(next - last))
          p = Math.max(0, Math.min(t.duration, p + delta * (ev.shiftKey ? 0.15 : 1.2)))
          dj.scrub(id, p)
          last = next
        })
      }} onClick={() => { if (!moved.current) set(!remainingMode) }}>
      <div className="rim" />
      <div className="grooves" />
      <div className="rotation"><i /></div>
      <div className="platter-screen">
        <div className="ring" />
        <div className="timer">
          <b>{deck.loop ? <Repeat size={14} /> : deck.playing ? <Play fill="currentColor" size={14} /> : id}</b>
          <span ref={elapsed}>00:00.00</span><span ref={remaining}>−00:00</span>
        </div>
      </div>
    </div>
  </div>
}

export function hit(i: number) {
  dj.audio.sample(i).catch(() => dj.notify('Could not play this sample'))
  document.querySelectorAll(`[data-sample="${i}"]`).forEach(el =>
    el.animate([{ filter: 'brightness(2.5)' }, { filter: 'brightness(1)' }], 360))
}

const tools = ['Hot cues', 'Sampler', 'FX']
function PerformancePads({ id }: { id: Side }) {
  const [bank, setBank] = useState(0)
  const [erase, setErase] = useState(false)
  const deck = dj.decks[id]
  const t = deck.track
  const cues = t ? dj.hotCues(t) : Array(8).fill(null)
  return <div className="performance-pads">
    <div className="pad-tabs">{tools.map((tool, i) =>
      <button key={tool} aria-pressed={bank === i} onClick={() => { setBank(i); setErase(false) }}>{tool}</button>)}</div>
    {bank === 2 ? <div className="effects">
      {effects.map(effect => <button className="keycap" key={effect} aria-pressed={deck.effect === effect}
        onClick={() => { deck.setEffect(deck.effect === effect ? null : effect); dj.emit() }}>{effect}</button>)}
      <label>Dry<input aria-label={`Deck ${id} FX wet mix`} type="range" min="0" max="1" step="0.01" value={deck.wet}
        onChange={e => { deck.setEffect(deck.effect, +e.target.value); dj.emit() }} />Wet</label>
    </div> : <div className={`pad-grid ${bank === 1 ? 'samples' : ''}`}>
      {cues.map((time, i) => {
        const empty = bank === 0 && time == null
        return <button key={i} style={vars({ '--pad': padColors[i] })}
          className={`pad ${empty ? 'empty' : ''}`}
          data-sample={bank === 1 ? i : undefined}
          aria-label={bank === 1 ? samples[i] : `${empty ? 'Set' : erase ? 'Clear' : 'Play'} deck ${id} hot cue ${i + 1}`}
          title={bank === 1 ? samples[i] : empty ? 'Set hot cue' : `${clock(time, true)} · Shift-click to clear`}
          onContextMenu={e => { e.preventDefault(); if (bank === 0) dj.hot(id, i, true) }}
          onClick={e => {
            if (bank) hit(i)
            else { dj.hot(id, i, erase || e.shiftKey); setErase(false) }
          }}>{bank === 1 ? samples[i] : empty ? <Plus size={14} /> : erase ? '×' : i + 1}</button>
      })}
    </div>}
    <div className="loop-controls">
      <button className="keycap" title={`Halve loop ${id}`} disabled={deck.loopBeats <= 0.25} onClick={() => {
        deck.setLoop(!!deck.loop, deck.loopBeats / 2); dj.emit()
      }}><ChevronLeft size={16} /></button>
      <button className="keycap loop" aria-pressed={!!deck.loop} onClick={() => dj.control(id, 'loop')}
        title={`Toggle deck ${id} loop · beats`}><Repeat size={14} /> {`Loop ${deck.loopBeats < 1 ? '1/' + (1 / deck.loopBeats) : deck.loopBeats}`}</button>
      <button className="keycap" disabled={deck.loopBeats >= 32} title={`Double loop ${id}`} onClick={() => {
        deck.setLoop(!!deck.loop, deck.loopBeats * 2); dj.emit()
      }}><ChevronRight size={16} /></button>
      {bank === 0 ? <button className="keycap delete-cue" title="Clear a hot cue" aria-pressed={erase} onClick={() => setErase(!erase)}>
        Del</button> : <button className="keycap" title="Reset effects and silence samples" onClick={() => {
          dj.audio.silencePads(); deck.setEffect(null); dj.emit()
        }}><RotateCcw size={14} /></button>}
    </div>
    <div className="transport">
      <button className="keycap sync" aria-pressed={Math.abs(deck.bpm - dj.decks[id === 'A' ? 'B' : 'A'].bpm) < 0.01 && !!deck.track}
        onClick={() => dj.control(id, 'sync')} title="Match tempo and beat phase">Sync</button>
      <button className="keycap cue" onClick={e => dj.control(id, e.shiftKey ? 'setCue' : 'cue')}
        title="Return to cue · Shift-click to set">Cue</button>
      <button className="keycap play" onClick={() => dj.control(id, 'play')} disabled={!t || !!dj.busy[id]}
        aria-label={`${deck.playing ? 'Pause' : 'Play'} deck ${id}`} aria-pressed={deck.playing}>
        {deck.playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
    </div>
  </div>
}

function Tempo({ id }: { id: Side }) {
  const deck = dj.decks[id]
  const speed = (v: number) => {
    if (dj.running) dj.takeOver()
    deck.speed(v)
    dj.emit()
  }
  return <div className="tempo">
    <span>Tempo</span>
    <button title="Decrease tempo" onClick={() => speed(deck.rate - 0.001)}><Minus size={13} /></button>
    <Fader v={(1.16 - deck.rate) / 0.32} label={`Deck ${id} pitch`} vertical reset={0.5} change={v => speed(1.16 - 0.32 * v)} />
    <button title="Increase tempo" onClick={() => speed(deck.rate + 0.001)}><Plus size={13} /></button>
    <button title="Reset tempo" onClick={() => speed(1)}>{`${deck.rate >= 1 ? '+' : ''}${((deck.rate - 1) * 100).toFixed(1)}%`}</button>
  </div>
}

export function Deck({ id, options }: { id: Side; options: () => void }) {
  const deck = dj.decks[id], track = deck.track
  const [over, setOver] = useState(false)
  return <section className={`deck ${id} ${over ? 'over' : ''}`} aria-label={`Deck ${id}`}
    onDragOver={e => { if (e.dataTransfer.types.includes('text/pulse')) { e.preventDefault(); setOver(true) } }}
    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
    onDrop={e => {
      setOver(false)
      const value = e.dataTransfer.getData('text/pulse')
      if (value) { e.preventDefault(); void dj.load(id, value) }
    }}>
    <header className="deck-header">
      <Cover track={track} />
      <div className="track-name"><strong>{dj.busy[id] ? 'Loading…' : track?.title ?? 'Analyzing…'}</strong>
        <span>{track?.artist ?? `Deck ${id}`}</span></div>
      {track && <span className="key-tag" title={`Key: ${track.key}`}>{camelot(track.key)}</span>}
      <button className="bpm" title="Edit beat grid" onClick={options}>
        <strong>{deck.bpm.toFixed(2)}</strong><span>BPM</span>
      </button>
      <button title={`Deck ${id} settings`} onClick={options}><Ellipsis size={20} /></button>
    </header>
    <Overview id={id} />
    <div className="deck-body">
      <Platter id={id} />
      <Tempo id={id} />
      <PerformancePads id={id} />
    </div>
  </section>
}

function eqText(name: Eq, value: number) {
  if (name === 'filter') return value ? `${value < 0 ? 'LP' : 'HP'} ${Math.round(Math.abs(value * 100))}%` : 'Off'
  return `${(value * (name === 'gain' ? 12 : value < 0 ? 28 : 9)).toFixed(1)} dB`
}

export function Mixer() {
  const cross = (v: number) => {
    if (dj.running || dj.auto) dj.takeOver()
    dj.audio.setCross(v)
    dj.emit()
  }
  return <section className="mixer" aria-label="Mixer">
    <header><span className="A">A</span><strong><AudioLines size={14} />Mixer</strong><span className="B">B</span></header>
    <div className="channels">
      {sides.map(id => <div key={id} className={`volume ${id}`}>
        <Fader v={dj.decks[id].volume} vertical label={`Deck ${id} volume`} reset={0.91}
          change={v => { dj.decks[id].setVolume(v); dj.emit() }} />
        <Meter level={dj.decks[id].meter.level} />
      </div>)}
      <div className="eq-stack">
        {eqNames.map(name => <div key={name} className={`eq-row ${name}`}>
          <span>{name}</span>
          {sides.map(id => <div key={id} className={id}><Dial value={dj.decks[id].eq[name]}
            label={`Deck ${id} ${name}`} caption={eqText(name, dj.decks[id].eq[name])}
            change={v => { dj.decks[id].setEq(name, v); dj.emit() }} /></div>)}
        </div>)}
      </div>
    </div>
    <div className="cross">
      <button title="Fade to A" className="A" onClick={() => cross(0)}>A</button>
      <Fader v={dj.audio.cross} live={dj.running ? () => dj.audio.crossPosition() : undefined}
        change={cross} label="Crossfader" reset={0.5} />
      <button title="Fade to B" className="B" onClick={() => cross(1)}>B</button>
    </div>
  </section>
}
