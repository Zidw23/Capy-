import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { AudioLines, Disc3, Grid2x2, Keyboard, Library as LibraryIcon, Maximize, Minimize, Settings2, SlidersHorizontal, Square, Upload } from 'lucide-react'
import { Browser, Playlist, Sampler } from './browser.tsx'
import { Deck, hit, Mixer } from './decks.tsx'
import { clock } from './mix.ts'
import type { Side } from './mix.ts'
import { Editor, MixStrip } from './transition.tsx'
import { Dial, dj, Meter, Modal, Switch, useFrame } from './ui.tsx'
import { Waves } from './waves.tsx'
import './style.css'

const tabs = ['Performance', 'Library', 'Sampler'] as const
const icons = [AudioLines, LibraryIcon, Grid2x2]
type Tab = typeof tabs[number]
type Panel = 'editor' | 'settings' | 'playlist' | 'shortcuts' | Side | null

function Header({ tab, choose, show }: { tab: Tab; choose: (t: Tab) => void; show: (p: Panel) => void }) {
  const record = useRef<HTMLSpanElement>(null)
  const [fullscreen, set] = useState(false)
  useFrame(() => {
    if (record.current && dj.recording) record.current.textContent = clock((Date.now() - dj.recording) / 1000)
  }, 2)
  useEffect(() => {
    const toggle = () => set(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', toggle)
    return () => document.removeEventListener('fullscreenchange', toggle)
  }, [])
  return <header className="topbar">
    <div className="brand">
      <svg width="33" height="32" viewBox="0 0 43 36" aria-hidden="true">
        <path stroke="currentColor" strokeWidth="4.7" strokeLinecap="round" d="M3 21l2-6m4 12 6-18m0 24L25 3m0 24 6-18m4 12 2-6" />
      </svg>
      <span>PULSE</span>
    </div>
    <nav>{tabs.map((item, i) => {
      const Icon = icons[i]
      return <button key={item} aria-label={item} title={item} aria-pressed={tab === item} onClick={() => choose(item)}>
        <Icon size={16} /><span>{item}</span></button>
    })}</nav>
    <div className="top-tools">
      <button className={`rec ${dj.recording ? 'active' : ''}`} title={dj.recording ? 'Stop and download recording' : 'Record the master output'} onClick={() => dj.record()}>
        {dj.recording ? <Square size={10} fill="currentColor" /> : <i />}<span ref={record}>{dj.recording ? '00:00' : 'REC'}</span>
      </button>
      <div className="master">
        <span>Master</span>
        <div>{dj.audio.meters.map(({ level }, i) => <Meter key={i} level={level} horizontal />)}</div>
        <Dial unipolar label="Master level" value={dj.audio.volume} reset={0.86}
          change={v => { dj.audio.setMaster(v); dj.saved.master = v; dj.persist() }} />
      </div>
      <button className="shortcuts" title="Keyboard shortcuts" onClick={() => show('shortcuts')}><Keyboard size={19} /></button>
      <button title="Settings" onClick={() => show('settings')}><Settings2 size={19} /></button>
      {document.fullscreenEnabled && <button className="full" title="Toggle fullscreen" onClick={async () => {
        try {
          if (fullscreen) await document.exitFullscreen()
          else await document.documentElement.requestFullscreen()
        } catch { dj.notify('Fullscreen is unavailable in this view') }
      }}>{fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}</button>}
    </div>
  </header>
}

function GridEditor({ id, close }: { id: Side; close: () => void }) {
  const deck = dj.decks[id], t = deck.track!
  const [bpm, setBpm] = useState(t.bpm)
  const [offset, setOffset] = useState(Math.round(t.offset * 1000))
  return <Modal title={`Deck ${id} · Beat grid`} icon={<Disc3 />} close={close}>
    <h4>{t.title} · {t.artist}</h4>
    <p>{t.key} · {Math.round(t.energy * 100)}% energy · {t.phrases.length} phrase windows · {Math.round(t.confidence * 100)}% pulse confidence</p>
    <div className="grid-editor">
      <label>BPM<input type="number" step="0.01" min="40" max="260" value={bpm} onChange={e => setBpm(+e.target.value)} /></label>
      <button className="soft" onClick={() => setBpm(bpm / 2)}>½</button>
      <button className="soft" onClick={() => setBpm(bpm * 2)}>×2</button>
      <label>First beat (ms)<input type="number" step="1" value={offset} onChange={e => setOffset(+e.target.value)} /></label>
      <button className="soft" disabled={bpm < 40 || bpm > 260}
        onClick={() => setOffset(Math.round(1000 * (deck.position() % (60 / bpm))))}>Align here</button>
    </div>
    <p>Tempo is constant across the track. Small changes can correct half-time estimates and drift. Pitch follows speed.</p>
    <footer>
      <button className="soft" onClick={() => { dj.control(id, 'setCue'); close() }}>Set cue at playhead</button>
      <button className="primary" disabled={!Number.isFinite(offset) || !(bpm >= 40 && bpm <= 260)}
        onClick={() => { dj.grid(t, bpm, offset / 1000); close() }}>Save grid</button>
    </footer>
  </Modal>
}

const keymap = [
  ['A / L', 'Play or pause deck A / B'],
  ['S / K', 'Return to cue A / B'],
  ['1 – 8', 'Trigger sampler pads'],
  ['M', 'Mix now'],
  ['Esc', 'Close panel or take over a mix'],
  ['Shift + cue', 'Set cue at the playhead'],
  ['Shift + pad', 'Clear a hot cue'],
  ['Double-click', 'Reset a knob or fader'],
]
function Help({ shortcuts, close }: { shortcuts: boolean; close: () => void }) {
  return <Modal title={shortcuts ? 'Keyboard & controls' : 'Performance settings'}
    icon={shortcuts ? <Keyboard /> : <SlidersHorizontal />} close={close}>
    {shortcuts ? <div className="keymap">{keymap.map(([key, text]) =>
      <div key={key}><kbd>{key}</kbd><span>{text}</span></div>)}</div> : <div className="settings">
      <Switch label="Snap hot cues and blend edits to beats" value={dj.saved.quantize}
        change={v => { dj.saved.quantize = v; dj.persist() }} />
      <Switch label="Auto-queue compatible tracks" value={dj.saved.fill}
        change={v => { dj.saved.fill = v; dj.fillQueue(); dj.persist() }} />
      <p>Auto DJ plays the planned blend at the selected exit, then loads the next queued track. Move the crossfader to take over. Auto-queue keeps up to three suggestions ready.</p>
      <p>Drag a knob up to turn it. Hold Shift for fine adjustments. Click a deck’s BPM to edit its grid. Loop sizes are in beats.</p>
      <p>Analysis, local audio, hot cues, queue and saved mixes stay in this browser. Saved pairs inform future recommendations, not a remote model.</p>
      <p>Audio output: {dj.audio.ctx.sampleRate / 1000} kHz · Stereo</p>
    </div>}
  </Modal>
}

function App() {
  useSyncExternalStore(dj.subscribe, dj.snapshot)
  const [tab, choose] = useState<Tab>('Performance')
  const [panel, show] = useState<Panel>(null)
  const [dropping, drop] = useState(false)
  const close = () => show(null)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || panel || (e.target as HTMLElement).matches('input, select, textarea')) return
      const k = e.key.toLowerCase()
      if (k === 'a' || k === 'l') dj.control(k === 'a' ? 'A' : 'B', 'play')
      else if (k === 's' || k === 'k') dj.control(k === 's' ? 'A' : 'B', 'cue')
      else if (/^[1-8]$/.test(k)) hit(+k - 1)
      else if (k === 'm') dj.run('live')
      else if (k === 'escape') dj.takeOver()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [panel])
  return <main className={tab.toLowerCase()}
    onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); drop(true) } }}
    onDragLeave={e => { if (!e.relatedTarget) drop(false) }}
    onDrop={e => {
      if (!e.dataTransfer.files.length) return
      e.preventDefault()
      drop(false)
      choose('Library')
      dj.import([...e.dataTransfer.files])
    }}>
    <Header tab={tab} choose={choose} show={show} />
    <div className="workstation">
      <Waves />
      {tab !== 'Library' && <div className="console">
        <Deck id="A" options={() => show('A')} />
        <Mixer />
        <Deck id="B" options={() => show('B')} />
      </div>}
      <MixStrip open={() => show('editor')} />
      {tab === 'Sampler' ? <Sampler /> : <Browser playlist={() => show('playlist')} />}
    </div>
    {panel === 'editor' && dj.decks.A.track && dj.decks.B.track && <Editor close={close} />}
    {panel === 'playlist' && <Playlist close={close} />}
    {(panel === 'settings' || panel === 'shortcuts') && <Help shortcuts={panel === 'shortcuts'} close={close} />}
    {(panel === 'A' || panel === 'B') && dj.decks[panel].track && <GridEditor id={panel} close={close} />}
    {!!dj.notice && <div className="toast" role="status">{dj.notice}</div>}
    {dropping && <div className="drop-overlay"><Upload />Drop audio files to import</div>}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
void dj.init()
