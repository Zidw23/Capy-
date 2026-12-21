import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Download, FileMusic, GripVertical, Library, ListEnd, ListMusic, Plus, Search, Sparkles, Square, Trash2, Upload, X } from 'lucide-react'
import { samples } from './audio.ts'
import { hit } from './decks.tsx'
import { affinity, camelot, clock, sides } from './mix.ts'
import type { Track } from './mix.ts'
import { exportPlaylist, matchPlaylist } from './playlist.ts'
import { Cover, dj, Modal, padColors, Switch, vars } from './ui.tsx'

function Queue() {
  const best = dj.suggestions[0]
  const [target, set] = useState(-1)
  const suggestion = best && dj.tracks[best.id]
  return <section className="queue" aria-label="Up next">
    <header className="browser-bar"><ListEnd size={18} /><h3>Up next</h3><span className="count">{dj.queue.length}</span>
      <Switch label="Auto-queue" value={dj.saved.fill} change={v => { dj.saved.fill = v; dj.fillQueue(); dj.persist() }} />
    </header>
    <div className="queue-scroll" onDragOver={e => {
      if (e.dataTransfer.types.includes('text/pulse')) e.preventDefault()
    }} onDrop={e => {
      const id = e.dataTransfer.getData('text/pulse')
      if (dj.tracks[id]) { e.preventDefault(); dj.enqueue(id) }
    }}>
      {dj.queue.map((id, i) => {
        const t = dj.tracks[id]
        if (!t) return null
        return <div key={`${id}-${i}`} className={`queue-row ${target === i ? 'target' : ''}`} draggable
          onDragStart={e => e.dataTransfer.setData('text/queue', `${i}`)}
          onDragEnd={() => set(-1)}
          onDragOver={e => { if (e.dataTransfer.types.includes('text/queue')) { e.preventDefault(); set(i) } }}
          onDrop={e => {
            const start = e.dataTransfer.getData('text/queue')
            if (start) { e.preventDefault(); dj.move(+start, i); set(-1) }
          }}>
          <button className="drag" title="Drag to reorder · Arrow keys move"
            aria-label={`Reorder ${t.title}`} onKeyDown={e => {
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                dj.move(i, i + (e.key === 'ArrowUp' ? -1 : 1))
              }
            }} onClick={() => { if (i > 0) dj.move(i, 0); else if (dj.queue.length > 1) dj.move(i, 1) }}>
            <GripVertical size={16} /></button>
          <Cover track={t} />
          <button className="track-name" title={`Load ${t.title} on deck ${dj.to}`} onClick={() => dj.pull(i, dj.to)}>
            <strong>{t.title}</strong><span>{t.artist}</span>
          </button>
          <span className="numeric">{t.bpm}</span>
          <span className="key-text">{camelot(t.key)}</span>
          <button className="q-up" aria-label={`Move ${t.title} up`} disabled={i === 0} onClick={() => dj.move(i, i - 1)}><ArrowUp size={13} /></button>
          <button title="Remove from queue" aria-label={`Remove ${t.title} from queue`} onClick={() => dj.move(i)}><X size={15} /></button>
        </div>
      })}
      {!dj.queue.length && <p className="empty-state">Add a track with + or drag it here.</p>}
    </div>
    {suggestion && <button className="suggestion" onClick={() => dj.enqueue(suggestion.id)}
      title={`Recommended after the last queued track: ${best.reasons}`}>
      <Sparkles size={16} /><div className="track-name"><strong>Try {suggestion.title}</strong>
        <span>{best.reasons}</span></div><Plus size={16} />
    </button>}
  </section>
}

function Energy({ t }: { t: Track }) {
  return <span className="energy" title={`Energy ${Math.round(t.energy * 100)}%`}>
    {Array.from({ length: 12 }, (_, i) => {
      const p = t.phrases[Math.floor(i / 12 * t.phrases.length)]
      return <i key={i} style={{ height: `${Math.max(2, (p?.energy ?? 0) * 20)}px`, opacity: i / 12 < t.energy ? 1 : 0.25 }} />
    })}
  </span>
}

const sortLabels = { title: 'Track', artist: 'Artist', bpm: 'BPM', key: 'Key', energy: 'Energy', duration: 'Time' }
type Sort = keyof typeof sortLabels
function LibraryTable({ playlist, remove }: { playlist: () => void; remove: (id: string) => void }) {
  const [query, set] = useState('')
  const [match, setMatch] = useState(false)
  const [sort, setSort] = useState<Sort>()
  const [desc, invert] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const ref = dj.decks[dj.from].track
  const rows = dj.order.map(id => dj.tracks[id]).filter(t =>
    `${t.title} ${t.artist} ${t.genre} ${t.bpm} ${camelot(t.key)} ${t.key}`.toLowerCase().includes(query.trim().toLowerCase()))
  if (match && ref) rows.sort((a, b) => affinity(ref, b).score - affinity(ref, a).score)
  else if (sort) rows.sort((a, b) => (desc ? -1 : 1) * (typeof a[sort] === 'string' ?
    String(a[sort]).localeCompare(String(b[sort])) : Number(a[sort]) - Number(b[sort])))
  return <section className="library">
    <header className="browser-bar">
      <Library size={18} /><h3>Library</h3><span className="count">{dj.order.length}</span>
      <label className="search"><Search size={15} />
        <input type="search" placeholder="Search tracks" aria-label="Search tracks" value={query} onChange={e => set(e.target.value)} />
      </label>
      <span className="indexing">{dj.indexing}</span>
      <button className="match" aria-label="Match" title={`Rank by compatibility with deck ${dj.from}`} aria-pressed={match} onClick={() => setMatch(!match)}>
        <Sparkles size={15} /><span>Match</span>
      </button>
      <button className="playlist" aria-label="Playlist" title="Playlist import & export" onClick={playlist}><ListMusic size={16} /><span>Playlist</span></button>
      <button className="soft import" onClick={() => input.current?.click()}><Upload size={15} />Import</button>
      <input hidden type="file" multiple ref={input} aria-label="Import audio files" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.aiff,.opus"
        onChange={e => { dj.import(Array.from(e.target.files ?? [])); e.target.value = '' }} />
    </header>
    <div className="table">
      <div className="library-grid headings">
        <span>#</span>
        {(Object.keys(sortLabels) as Sort[]).map(k =>
          <button className={k} key={k} onClick={() => {
            invert(k === sort && !desc); setSort(k); setMatch(false)
          }}>{sortLabels[k]}{k === sort && !match ? desc ? <ArrowDown size={11} /> : <ArrowUp size={11} /> : <ArrowUpDown size={10} />}</button>)}
        <span className="load-label">Load</span>
      </div>
      {rows.map((t, i) => {
        const refSide = sides.find(s => dj.decks[s].track?.id === t.id)
        const reason = match && ref ? affinity(ref, t).reasons : ''
        return <div key={t.id} className={`library-grid lib-row ${refSide ?? ''}`} draggable
          title={reason || `${t.artist} — ${t.title} · ${t.genre || 'Local'}`}
          onDragStart={e => e.dataTransfer.setData('text/pulse', t.id)}
          onDoubleClick={() => dj.load(dj.to, t.id)}>
          {refSide ? <span className="loaded">{refSide}</span> : <span className="index">{String(i + 1).padStart(2, '0')}</span>}
          <div className="title"><Cover track={t} /><div className="track-name">
            <strong>{t.title}</strong><span className={match ? 'visible' : ''}>{reason || t.artist}</span></div></div>
          <span className="artist">{t.artist}</span><span className="bpm numeric">{t.bpm}</span>
          <span className="key key-text" title={t.key}>{camelot(t.key)}</span>
          <Energy t={t} /><span className="duration numeric">{clock(t.duration)}</span>
          <div className="load">
            {sides.map(s => <button key={s} className={s} title={`Load ${t.title} on ${s}`}
              aria-label={`Load ${t.title} on ${s}`} onClick={() => dj.load(s, t.id)}>{s}</button>)}
            <button title="Add to queue" aria-label={`Queue ${t.title}`} onClick={() => dj.enqueue(t.id)}><Plus size={16} /></button>
            {t.id.startsWith('local:') && <button title="Remove local file" onClick={() => remove(t.id)}><Trash2 size={14} /></button>}
          </div>
        </div>
      })}
      {!rows.length && <p className="empty-state">{dj.indexing || 'No matching tracks'}</p>}
    </div>
  </section>
}

export function Browser({ playlist }: { playlist: () => void }) {
  const [remove, set] = useState('')
  return <div className="browser">
    <LibraryTable playlist={playlist} remove={set} />
    <Queue />
    {remove && <Modal title="Remove local track?" close={() => set('')}>
      <p>Remove {dj.tracks[remove]?.title} and its saved cues and blends from this browser? Your original file stays on disk.</p>
      <footer><button onClick={() => set('')}>Cancel</button>
        <button className="soft" onClick={() => { void dj.remove(remove); set('') }}>Remove</button></footer>
    </Modal>}
  </div>
}

export function Sampler() {
  return <section className="sampler-panel">
    <header className="browser-bar"><FileMusic size={18} /><h3>Sampler</h3>
      <label>Level<input aria-label="Sample volume" type="range" min="0" max="1" step="0.01" value={dj.audio.sampleVolume}
        onChange={e => { dj.audio.sampleVolume = +e.target.value; dj.emit() }} /></label>
      <button className="soft" onClick={() => dj.audio.silencePads()}><Square size={12} fill="currentColor" />Stop all</button>
    </header>
    <div className="sampler-grid">
      {samples.map((name, i) => <button key={name} className="pad" aria-label={name} data-sample={i} style={vars({ '--pad': padColors[i] })}
        onClick={() => hit(i)}><kbd>{i + 1}</kbd>{name}</button>)}
    </div>
  </section>
}

export function Playlist({ close }: { close: () => void }) {
  const [text, set] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { matches, missing } = matchPlaylist(text, Object.values(dj.tracks))
  const queue = dj.queue.map(id => dj.tracks[id]).filter(Boolean)
  return <Modal title="Playlist transfer" icon={<ListMusic />} close={close}>
    <p>Import local audio first, then match a Spotify playlist CSV, M3U or one Artist – Title per line. This uses local files only, not streaming links.</p>
    <div className="playlist-tools">
      <button className="soft" onClick={() => input.current?.click()}><Upload size={15} />Open playlist</button>
      <input type="file" hidden ref={input} accept=".csv,.m3u,.m3u8,.txt" onChange={async e => {
        const file = e.target.files?.[0]
        if (file) set(await file.text())
      }} />
      <button className="soft" disabled={!queue.length} onClick={() => exportPlaylist(queue)}><Download size={15} />Queue CSV</button>
      <button className="soft" onClick={() => exportPlaylist(Object.values(dj.tracks))}><Download size={15} />Library CSV</button>
    </div>
    <textarea placeholder="Sol Verde – Mirage" aria-label="Playlist text" value={text} onChange={e => set(e.target.value)} rows={6} />
    {!!missing.length && <p className="missing">Not matched: {missing.join(' · ')}</p>}
    <footer><span>{matches.length} matched · {missing.length} missing</span>
      <button disabled={!matches.length} className="primary" onClick={() => { dj.enqueue(...matches); close() }}>Add matches to queue</button></footer>
  </Modal>
}
