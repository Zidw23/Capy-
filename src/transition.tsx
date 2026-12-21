import { useRef, useState } from 'react'
import { ArrowRight, ArrowRightLeft, Bookmark, BookmarkCheck, Headphones, Minus, Plus, RotateCcw, SlidersHorizontal, Sparkles, Square, Trash2, X } from 'lucide-react'
import { affinity, beat, clamp, clock, envelope, lengths, snap, styles } from './mix.ts'
import type { Side, Style } from './mix.ts'
import { Cover, dj, Modal, Select, Switch, useFrame } from './ui.tsx'
import { Overview } from './waves.tsx'

function Direction() {
  return <button className="direction" title="Reverse transition direction" disabled={!!dj.running} onClick={() => dj.reverse()}>
    <b className={dj.from}>{dj.from}</b><ArrowRight size={14} /><b className={dj.to}>{dj.to}</b>
  </button>
}

function Choices() {
  return <div className="choices">
    <Select value={dj.plan.style} label="Transition style" disabled={!!dj.running} change={style => dj.edit({ style: style as Style })}>
      {Object.keys(styles).map(name => <option key={name}>{name}</option>)}
    </Select>
    <Select value={dj.plan.bars} label="Blend duration" disabled={!!dj.running} change={bars => dj.edit({ bars: +bars })}>
      {lengths.map(n => <option key={n} value={n}>{n} {n === 1 ? 'bar' : 'bars'}</option>)}
    </Select>
  </div>
}

function Progress() {
  const fill = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLSpanElement>(null)
  useFrame(() => {
    if (!dj.running || !text.current || !fill.current) return
    const now = dj.audio.ctx.currentTime
    const { start, end, preview } = dj.running
    const progress = clamp((now - start) / (end - start))
    fill.current.style.width = `${100 * progress}%`
    text.current.textContent = `${preview ? 'Audition' : 'Mixing'} · ${Math.max(0, end - now).toFixed(1)}s`
  }, 20)
  return <div className="mix-progress"><span ref={text} /><div><div ref={fill} /></div></div>
}

function MixButtons({ editor = false }: { editor?: boolean }) {
  if (dj.running) return <div className="mix-actions active">
    <Progress />
    <button className="primary" onClick={() => dj.takeOver()}><Square size={14} fill="currentColor" />
      {dj.running.preview ? 'End audition' : 'Take over'}</button>
  </div>
  return <div className="mix-actions">
    <button className="audition soft" title="Audition the planned blend, then return to your decks"
      disabled={!dj.ready} onClick={() => dj.run('preview')}><Headphones size={16} /><span>Audition</span></button>
    <button className="primary" disabled={!dj.ready}
      title={editor ? 'Start at both selected cues' : 'Use next beat if playing, or start at selected cues'}
      onClick={() => dj.run(editor ? 'cue' : 'live')}>{editor ? 'Start at cues' : 'Mix now'}<ArrowRight size={16} /></button>
  </div>
}

function TransitionLane({ id, outgoing }: { id: Side; outgoing: boolean }) {
  const t = dj.decks[id].track!
  const plan = dj.running?.plan ?? dj.plan
  const cue = outgoing ? plan.out : plan.into
  const edit = (v: number) => {
    const p = dj.saved.quantize ? snap(t, v) : v
    dj.edit(outgoing ? { out: p } : { into: p })
  }
  return <div className={`lane ${id}`}>
    <div className="lane-head">
      <Cover track={t} />
      <div className="track-name">
        <strong>{t.title}</strong><span>{id} · {outgoing ? 'Blend out' : 'Blend in'} · {t.bpm} BPM · {t.key}</span>
      </div>
      <button title="Back one beat" className="soft" disabled={!!dj.running} onClick={() => edit(cue - beat(t))}><Minus size={14} /></button>
      <span className="lane-time">{clock(cue, true)}</span>
      <button title="Forward one beat" className="soft" disabled={!!dj.running} onClick={() => edit(cue + beat(t))}><Plus size={14} /></button>
      <button className="soft" disabled={!!dj.running} onClick={() => edit(dj.decks[id].position())}>Use playhead</button>
    </div>
    <Overview id={id} edit={edit} />
  </div>
}

function Saved() {
  if (!dj.examples.length) return <p>No saved pairs yet. Save a successful blend to reuse the exact cues and favor this style for tracks with similar tempo, energy shift and key compatibility.</p>
  return <div className="saved-examples">{dj.examples.map((e, i) => {
    const a = dj.tracks[e.from], b = dj.tracks[e.to]
    if (!a || !b) return null
    return <div key={e.at}>
      <div className="track-name"><strong>{a.title} → {b.title}</strong>
        <span>{e.style} · {e.bars} bars · {clock(e.out)} → {clock(e.into)}</span></div>
      <button className="soft" disabled={!!dj.running}
        onClick={() => dj.edit({ style: e.style, bars: e.bars })}>Use style</button>
      <button title="Forget transition" onClick={() => {
        dj.examples.splice(i, 1); dj.persist()
      }}><Trash2 size={16} /></button>
    </div>
  })}</div>
}

function PlanGraph() {
  const marker = useRef<SVGLineElement>(null)
  useFrame(() => {
    const run = dj.running
    if (!marker.current || !run) return
    const pos = 600 * clamp((dj.audio.ctx.currentTime - run.start) / (run.end - run.start))
    marker.current.setAttribute('x1', String(pos))
    marker.current.setAttribute('x2', String(pos))
  }, 25)
  return <svg className="graph" viewBox="0 0 600 45" preserveAspectRatio="none" aria-label="Channel gain envelopes">
    {Array.from({ length: dj.plan.bars }, (_, i) => <path key={i} stroke="#ffffff17" d={`M${i * 600 / dj.plan.bars} 0v45`} />)}
    {[dj.from, dj.to].map((id, index) => {
      const points = Array.from({ length: 161 }, (_, i) => {
        const v = envelope(dj.plan.style, i / 160).blend
        return `${i * 600 / 160},${42 - 39 * Math.cos((index ? 1 - v : v) * Math.PI / 2)}`
      }).join(' ')
      return <g key={id} className={id}>
        <polygon points={`0,45 ${points} 600,45`} fill="var(--accent)" opacity=".075" />
        <polyline points={points} stroke="var(--accent)" strokeWidth="1.7" fill="none" />
      </g>
    })}
    {dj.running && <line ref={marker} y1="0" y2="45" stroke="white" strokeWidth="2" />}
  </svg>
}

export function Editor({ close }: { close: () => void }) {
  const [saved, show] = useState(false)
  const a = dj.decks[dj.from], b = dj.decks[dj.to]
  const ratio = a.bpm / b.track!.bpm
  return <Modal title="Transition studio" icon={<Sparkles />} close={close}>
    <div className="editor">
      <div className="editor-top">
        <Direction /><Choices />
        <button title="Restore recommendation" disabled={!!dj.running} onClick={() => dj.suggest()}><RotateCcw size={16} /> Reset</button>
      </div>
      <div className="reason">
        <strong>{dj.reason}</strong>
        <span>{affinity(a.track!, b.track!).reasons} · {Math.abs(1 - ratio) <= 0.16 ? `sync at ${a.bpm.toFixed(1)} BPM` : 'tempo gap over 16% · free tempo'}</span>
      </div>
      <TransitionLane id={dj.from} outgoing />
      <PlanGraph />
      <TransitionLane id={dj.to} outgoing={false} />
      <p>{styles[dj.plan.style]} Drag either highlight to move its cue.</p>
      <div className="editor-tools">
        <Switch label="Snap to beat" value={dj.saved.quantize} change={v => { dj.saved.quantize = v; dj.persist() }} />
        <button disabled={!dj.ready || !!dj.running} onClick={() => dj.save()}><Bookmark size={15} /> Save pair</button>
        <button aria-expanded={saved} onClick={() => show(!saved)}><BookmarkCheck size={15} /> Saved ({dj.examples.length})</button>
      </div>
      {dj.last && <button className="soft" onClick={() => dj.save(dj.last)}><BookmarkCheck size={15} />
        Save last mix: {dj.tracks[dj.last.from]?.title} → {dj.tracks[dj.last.to]?.title}</button>}
      {saved && <Saved />}
      <footer><span>Audition temporarily replaces master playback.</span><MixButtons editor /></footer>
    </div>
  </Modal>
}

export function MixStrip({ open }: { open: () => void }) {
  return <section className="mix-strip" aria-label="Smart mix">
    <div className="mix-identity">
      <div className="mix-title"><Sparkles size={20} /><strong>Smart Mix</strong></div>
      <Direction />
    </div>
    <Choices />
    <button className="edit-plan" aria-label="Edit blend" disabled={!dj.ready} onClick={open} title="Edit cues and transition">
      <SlidersHorizontal size={15} /><span>Edit blend</span>
    </button>
    <div className="cue-summary">
      {dj.last && !dj.running ? <>
        <button title="Remember the previous blend" onClick={() => dj.save(dj.last)}><Bookmark size={15} /> Save last mix</button>
        <button title="Dismiss" onClick={() => { dj.last = undefined; dj.emit() }}><X size={13} /></button>
      </> : <button onClick={open} disabled={!dj.ready} title="Planned exit and entry">
        <span className={dj.from}>{clock(dj.running?.plan.out ?? dj.plan.out)}</span><ArrowRightLeft size={13} />
        <span className={dj.to}>{clock(dj.plan.into)}</span></button>}
    </div>
    <MixButtons />
    <Switch label="Auto DJ" value={dj.auto} change={v => dj.setAuto(v)} />
  </section>
}
