import { AudioEngine } from './audio.ts'
import { Crate, restoreLibrary } from './library.ts'
import { affinity, beat, clamp, fitPlan, other, recommend, sides, snap } from './mix.ts'
import type { Cues, Example, Meta, Plan, Side, Track } from './mix.ts'
import { download } from './playlist.ts'

const storageKey = 'pulse-session:1'
const defaults = {
  queue: ['demo3', 'demo4'],
  cues: {} as Record<string, Cues>,
  examples: [] as Example[],
  fill: false,
  quantize: true,
  zoom: 16,
  master: 0.86,
}

function settings() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(storageKey) || '{}') } as typeof defaults
  } catch {
    return { ...defaults }
  }
}

export class Station {
  readonly audio = new AudioEngine()
  readonly decks = this.audio.channels
  readonly saved = settings()
  readonly crate = new Crate(this.audio.ctx, () => this.notify('Storage unavailable. Changes are for this session only.'))
  readonly tracks = this.crate.tracks
  private listeners = new Set<() => void>()
  private revision = 0
  private toastTimer?: number
  private loadToken = { A: 0, B: 0 }
  private transportState = ''
  private recorder?: MediaRecorder
  private jobs: Promise<void> = Promise.resolve()
  private importing = 0
  order: string[] = []
  busy: Partial<Record<Side, string>> = {}
  indexing = ''
  notice = ''
  last?: Example
  from: Side = 'A'
  plan: Plan = { style: 'Bass swap', bars: 8, out: 0, into: 0 }
  reason = ''
  auto = false
  recording = 0
  get to() { return other(this.from) }
  get ready() { return !!(this.decks.A.track && this.decks.B.track && !this.busy.A && !this.busy.B) }
  get running() { return this.audio.running }
  get queue() { return this.saved.queue }
  get examples() { return this.saved.examples }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  snapshot = () => this.revision
  emit = () => {
    this.revision++
    this.listeners.forEach(f => f())
  }
  persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(this.saved))
    } catch {
      this.notify('Session storage unavailable')
    }
    this.emit()
  }
  notify(text: string, timeout = 3500) {
    clearTimeout(this.toastTimer)
    this.notice = text
    this.emit()
    this.toastTimer = window.setTimeout(() => { this.notice = ''; this.emit() }, timeout)
  }

  async init() {
    this.audio.setMaster(this.saved.master)
    window.setInterval(this.tick, 75)
    let catalog: Meta[]
    try {
      const { demos, local } = await restoreLibrary()
      catalog = demos
      for (const track of local) {
        this.tracks[track.id] = track
        if (!this.order.includes(track.id)) this.order.push(track.id)
      }
    } catch {
      this.notify('Could not load the demo library. Try reloading.')
      return
    }
    const index = async (meta: Meta, i: number) => {
      try {
        const track = await this.crate.index(meta)
        const before = this.order.findIndex(id => id.startsWith('demo') && id > track.id)
        this.order.splice(before < 0 ? this.order.length : before, 0, track.id)
        if (i < 2 && !this.decks[sides[i]].track) await this.load(sides[i], track.id, true)
      } catch {
        this.notify(`Could not read ${meta.title}`)
      }
    }
    this.indexing = 'Preparing decks'
    this.emit()
    await Promise.all(catalog.slice(0, 2).map(index))
    for (let i = 2; i < catalog.length; i++) {
      this.indexing = `Analyzing ${i + 1} / ${catalog.length}`
      this.emit()
      await index(catalog[i], i)
    }
    this.indexing = ''
    this.saved.queue = this.queue.filter(id => this.tracks[id])
    this.fillQueue()
    this.persist()
  }

  import(files: File[]) {
    this.importing += files.length
    this.jobs = this.jobs.then(async () => {
      const added: string[] = [], failed: string[] = []
      for (const file of files) {
        this.indexing = `Analyzing · ${this.importing} left`
        this.emit()
        try {
          const t = await this.crate.add(file)
          if (!this.order.includes(t.id)) {
            this.order.unshift(t.id)
            added.push(t.id)
          }
        } catch {
          failed.push(file.name)
        }
        this.importing--
      }
      this.indexing = ''
      this.notify(`${added.length} added${failed.length ? ` · ${failed.length} unreadable: ${failed[0]}` : ''}` +
        (files.length - added.length - failed.length ? ' · Duplicates skipped' : ''))
    })
  }

  async remove(id: string) {
    if (sides.some(s => this.decks[s].track?.id === id || this.busy[s] === id)) {
      this.notify('Load another track before removing this one')
      return
    }
    try {
      await this.crate.remove(id)
    } catch {
      this.notify('Could not remove this file from storage')
      return
    }
    this.order = this.order.filter(t => t !== id)
    this.saved.queue = this.queue.filter(t => t !== id)
    this.saved.examples = this.examples.filter(e => e.from !== id && e.to !== id)
    if (this.last?.from === id || this.last?.to === id) this.last = undefined
    delete this.saved.cues[id]
    this.persist()
  }

  async load(side: Side, id: string, initial = false) {
    const deck = this.decks[side]
    if (!this.tracks[id] || this.running || deck.playing) {
      this.notify(this.running ? 'Take over before loading a deck' : `Pause deck ${side} to load a track`)
      return false
    }
    const token = ++this.loadToken[side]
    this.busy[side] = id
    this.emit()
    try {
      const track = this.tracks[id]
      const buffer = await this.crate.decode(track)
      if (token !== this.loadToken[side] || deck.playing) return false
      deck.load(track, buffer, initial ? beat(track) * 32 : track.offset)
      if (!initial && this.decks[other(side)].playing) this.from = other(side)
      this.suggest()
      return true
    } catch {
      this.notify('Track unavailable. Try importing it again.')
      return false
    } finally {
      if (token === this.loadToken[side]) delete this.busy[side]
      this.emit()
    }
  }

  get suggestions() {
    const base = this.tracks[this.queue.at(-1) ?? ''] || this.decks[this.to].track
    if (!base) return []
    return this.order.filter(id => !this.queue.includes(id) && !sides.some(s => this.decks[s].track?.id === id))
      .map(id => ({ id, ...affinity(base, this.tracks[id]) })).sort((x, y) => y.score - x.score)
  }
  fillQueue() {
    if (!this.saved.fill) return
    while (this.queue.length < 3) {
      const best = this.suggestions[0]
      if (!best) break
      this.queue.push(best.id)
    }
  }
  enqueue(...ids: string[]) {
    this.queue.push(...ids)
    this.persist()
  }
  move(index: number, dest?: number) {
    if (index < 0 || index >= this.queue.length) return
    const [id] = this.queue.splice(index, 1)
    if (dest !== undefined) this.queue.splice(clamp(dest, 0, this.queue.length), 0, id)
    this.persist()
  }
  async pull(index: number, side: Side) {
    const id = this.queue[index]
    if (!id || !await this.load(side, id)) return false
    const at = this.queue[index] === id ? index : this.queue.indexOf(id)
    if (at !== -1) this.queue.splice(at, 1)
    this.fillQueue()
    this.persist()
    return true
  }

  suggest() {
    const a = this.decks[this.from].track, b = this.decks[this.to].track
    if (!a || !b) return
    const { plan, source } = recommend(a, b, this.examples, this.tracks)
    this.plan = plan
    this.reason = source
    this.emit()
  }
  edit(change: Partial<Plan>) {
    if (!this.ready || this.running) return
    this.plan = fitPlan({ ...this.plan, ...change }, this.decks[this.from].track!, this.decks[this.to].track!)
    this.reason = 'Custom plan'
    this.emit()
  }
  reverse() {
    if (this.running) return
    if (this.auto) {
      this.auto = false
      this.notify('Direction changed · Auto DJ off')
    }
    this.from = this.to
    this.suggest()
  }
  save(example?: Example) {
    if (!example && !this.ready) return
    const e = example ?? { ...this.plan, from: this.decks[this.from].track!.id, to: this.decks[this.to].track!.id, at: Date.now() }
    this.saved.examples = [e, ...this.examples.filter(x => x.from !== e.from || x.to !== e.to)].slice(0, 100)
    if (example) this.last = undefined
    this.persist()
    this.notify('Saved cues for this pair and a style preference for similar mixes')
  }
  run(mode: 'live' | 'cue' | 'auto' | 'preview') {
    if (!this.ready || this.running) return
    if (mode === 'preview') this.auto = false
    this.audio.transition(this.from, this.plan, mode)
    this.emit()
  }
  takeOver() {
    this.auto = false
    this.audio.finish(!this.running?.preview)
    this.emit()
  }
  setAuto(value: boolean) {
    if (value && !this.ready) {
      this.notify('Wait for both decks to load')
      return
    }
    this.auto = value
    const deck = this.decks[this.from]
    if (value && deck.track && !this.running) {
      this.audio.wake()
      if (!deck.playing) {
        this.audio.setCross(this.from === 'A' ? 0 : 1)
        deck.play()
      }
      if (deck.loop) deck.setLoop(false)
    }
    this.emit()
  }
  private tick = () => {
    const run = this.running
    if (run) {
      const pair = `${this.decks.A.playing}:${this.decks.B.playing}`
      if (this.transportState !== pair) {
        this.transportState = pair
        this.emit()
      }
      if (this.audio.ctx.currentTime < run.end + (run.preview ? 0.6 : 0)) return
      this.audio.finish()
      if (!run.preview) {
        const from = this.decks[run.side].track!, to = this.decks[other(run.side)].track!
        this.last = { from: from.id, to: to.id, ...run.plan, at: Date.now() }
        this.from = other(run.side)
        this.fillQueue()
        if (this.queue.length) {
          void this.pull(0, run.side).then(ok => { if (!ok) this.setAuto(false) })
        } else {
          if (this.auto) this.notify('End of queue · Auto DJ off')
          this.auto = false
          this.suggest()
        }
      }
      this.emit()
      this.transportState = ''
      return
    }
    const a = this.decks[this.from]
    if (this.auto && this.ready && a.position() >= this.plan.out - 1.1 * a.rate) this.run('auto')
    for (const deck of Object.values(this.decks)) {
      if (deck.started && !deck.playing && !this.running) {
        deck.pause()
        this.emit()
      }
    }
  }

  control(side: Side, action: 'play' | 'cue' | 'sync' | 'loop' | 'setCue') {
    const deck = this.decks[side], ref = this.decks[other(side)]
    if (!deck.track || this.busy[side]) return
    this.audio.wake()
    if (this.running || this.auto) this.takeOver()
    const pos = deck.position()
    if (action === 'play') {
      if (deck.playing) deck.pause()
      else {
        if (!ref.playing) {
          if (this.from !== side) this.reverse()
          if (this.audio.cross === (side === 'A' ? 1 : 0)) this.audio.setCross(0.5)
        }
        deck.play()
      }
    } else if (action === 'cue') {
      deck.pause()
      deck.seek(deck.cue)
    } else if (action === 'setCue') {
      deck.cue = this.saved.quantize ? snap(deck.track, pos) : pos
      this.notify(`Deck ${side} cue set`)
    } else if (action === 'sync' && ref.track) {
      const ratio = ref.bpm / deck.track.bpm
      if (ratio < 0.84 || ratio > 1.16) this.notify('Outside ±16% tempo range')
      else {
        deck.speed(ratio)
        if (ref.playing && deck.playing) {
          const phase = ((ref.position() - ref.track.offset) / beat(ref.track)) % 1
          const adjusted = pos - phase * beat(deck.track)
          deck.seek(snap(deck.track, adjusted) + phase * beat(deck.track))
        }
      }
    } else if (action === 'loop') deck.setLoop(!deck.loop)
    this.emit()
  }
  scrub(side: Side, position: number) {
    if (this.running) this.takeOver()
    this.decks[side].seek(position)
    this.emit()
  }
  hotCues(t: Track): Cues {
    const bars = t.duration / (beat(t) * 4)
    const step = Math.max(1, Math.min(8, Math.floor(bars / 4)))
    return this.saved.cues[t.id] ?? Array.from({ length: 8 }, (_, i) => {
      const pos = t.offset + i * step * 4 * beat(t)
      return i < 4 && pos < t.duration ? pos : null
    })
  }
  hot(side: Side, index: number, clear = false) {
    const deck = this.decks[side], t = deck.track
    if (!t) return
    const cues = this.hotCues(t)
    const pos = cues[index]
    if (clear || pos === null) {
      cues[index] = clear ? null : this.saved.quantize ? snap(t, deck.position()) : deck.position()
      this.saved.cues[t.id] = cues
      this.persist()
    } else {
      this.audio.wake()
      if (this.running || this.auto) this.takeOver()
      deck.seek(pos, true)
      this.emit()
    }
  }
  grid(t: Track, bpm: number, offset: number) {
    if (this.running) this.takeOver()
    const old = beat(t)
    t.bpm = clamp(bpm, 40, 260)
    t.offset = ((offset % beat(t)) + beat(t)) % beat(t)
    t.phrases = t.phrases.map(p => ({ ...p, time: snap(t, Math.round(p.time / old) * beat(t) + t.offset) }))
    this.crate.update(t)
    this.suggest()
  }
  record() {
    if (this.recorder?.state === 'recording') {
      this.recorder.stop()
      this.recording = 0
      this.emit()
      return
    }
    try {
      this.audio.wake()
      const recorder = this.recorder = new MediaRecorder(this.audio.sink.stream)
      const chunks: Blob[] = []
      recorder.ondataavailable = e => chunks.push(e.data)
      recorder.onstop = () => {
        const ext = recorder.mimeType.includes('mp4') ? 'm4a' : recorder.mimeType.includes('ogg') ? 'ogg' : 'webm'
        download(new Blob(chunks, { type: recorder.mimeType }), `pulse-${Date.now()}.${ext}`)
      }
      recorder.start(1000)
      this.recording = Date.now()
      this.notify('Recording master · Stop to download')
    } catch {
      this.notify('Audio recording is not supported in this browser')
    }
  }
}
