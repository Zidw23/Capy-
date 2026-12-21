import { useLayoutEffect, useRef } from 'react'
import { Minus, Plus } from 'lucide-react'
import { beat, clamp, clock } from './mix.ts'
import type { Side, Track } from './mix.ts'
import { dj, drag, padColors, useFrame, vars } from './ui.tsx'

const colors = {
  A: ['#164ebe', '#178cea', '#19d4ff', '#bffeff', '#44e4ff'],
  B: ['#c32720', '#f55522', '#ff9a36', '#fff3b0', '#ff923e'],
}

function size(canvas: HTMLCanvasElement) {
  const ratio = Math.min(2, devicePixelRatio)
  const w = canvas.clientWidth, h = canvas.clientHeight
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h }
}

function wave(ctx: CanvasRenderingContext2D, w: number, h: number, t: Track, id: Side,
  start: number, span: number, overview = false) {
  const [low, body, mid, high, accent] = colors[id]
  const data = t.peaks
  const samples = data.length / 3
  const density = span / t.duration * samples / w
  const central = h * 0.5
  const left = start / t.duration * samples
  const buffer = !overview && dj.decks[id].buffer
  const pcm = buffer && buffer.getChannelData(0)
  const stride = buffer ? buffer.sampleRate * span / w : 0
  const origin = buffer ? start * buffer.sampleRate : 0
  const gradient = ctx.createLinearGradient(0, 0, 0, h)
  for (const [i, color] of [low,body,mid,body,low].entries()) gradient.addColorStop(i / 4, color)
  ctx.fillStyle = accent + '60'
  ctx.fillRect(0, central, w, 0.75)
  for (let x = 0; x < w; x++) {
    const index = left + x * density
    if (index < 0 || index >= samples) continue
    const first = Math.floor(index)
    const frac = index - first
    let l = 0, m = 0, r = 0
    if (density > 1) {
      const end = Math.min(samples, Math.ceil(index + density))
      for (let i = first; i < end; i++) {
        l += data[i * 3] ** 2
        m += data[i * 3 + 1] ** 2
        r += data[i * 3 + 2] ** 2
      }
      l = Math.sqrt(l / (end - first))
      m = Math.sqrt(m / (end - first))
      r = Math.sqrt(r / (end - first))
    } else {
      const base = first * 3
      l = data[base] * (1 - frac) + (data[base + 3] || 0) * frac
      m = data[base + 1] * (1 - frac) + (data[base + 4] || 0) * frac
      r = data[base + 2] * (1 - frac) + (data[base + 5] || 0) * frac
    }
    if (!pcm) {
      const amp = Math.min(1, (0.83 * l + m * 0.74 + r * 0.61) ** 1.45) * (central - 1)
      ctx.fillStyle = accent
      ctx.fillRect(x, central - amp, 1, 2 * amp)
    } else {
      const begin = Math.max(0, Math.floor(origin + x * stride))
      const end = Math.min(pcm.length, Math.ceil(origin + (x + 1) * stride))
      let peak = 0, sum = 0
      for (let i = begin; i < end; i++) {
        peak = Math.max(peak, Math.abs(pcm[i]))
        sum += pcm[i] * pcm[i]
      }
      const rms = Math.sqrt(sum / Math.max(1, end - begin))
      const transient = Math.max(0, peak - rms)
      const amp = Math.min(1, peak * 0.91 + 0.35 * rms + 0.11 * Math.max(l, m, r)) * (central - 1)
      ctx.fillStyle = gradient
      ctx.fillRect(x, central - amp, 1, amp * 2)
      const core = amp * Math.min(1, 0.19 + m * 0.65 + r * 0.92)
      ctx.fillStyle = mid
      ctx.fillRect(x, central - core, 1, core * 2)
      const spark = core * Math.min(1, 0.08 + (r * 0.7 + transient * 0.9) ** 2)
      ctx.fillStyle = high
      ctx.fillRect(x, central - spark, 1, spark * 2)
    }
  }
}

function Detail({ id }: { id: Side }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const deck = dj.decks[id]
  const t = deck.track
  const zoom = dj.saved.zoom
  const last = useRef('')
  const cues = t ? dj.hotCues(t) : []
  useLayoutEffect(() => { last.current = '' })
  useFrame(() => {
    const canvas = ref.current
    if (!canvas || !t) return
    const position = deck.position()
    const key = `${position}:${canvas.clientWidth}:${canvas.clientHeight}`
    if (last.current === key) return
    last.current = key
    const { ctx, w, h } = size(canvas)
    const period = beat(t), span = period * zoom
    const start = position - span / 2
    const px = (v: number) => w * (v - start) / span
    const grid = Math.floor((start - t.offset) / period)
    ctx.fillStyle = id === 'A' ? '#1ea7f105' : '#ff720005'
    ctx.fillRect(0, 0, w, h)
    ctx.font = '500 10px "JetBrains Mono Variable", monospace'
    ctx.textBaseline = 'top'
    wave(ctx, w, h, t, id, start, span)
    for (let i = grid; i < grid + zoom + 1; i++) {
      const x = Math.round(px(t.offset + i * period))
      const bar = i % 4 === 0
      if (bar && i >= 0 && t.offset + i * period < t.duration) {
        ctx.fillStyle = '#0d111ba8'
        ctx.fillRect(x + 1, 0, 21, 14)
        ctx.fillStyle = '#d1d6e1'
        ctx.fillText(`${i / 4 + 1}`, x + 5, 4)
      }
      ctx.fillStyle = bar ? '#d2dfef69' : '#8a99b335'
      ctx.fillRect(x, 0, 1, h)
      ctx.fillStyle = bar ? '#f0f5ffa6' : '#8f95a7b0'
      ctx.fillRect(x, 0, 1, bar ? 10 : 5)
      ctx.fillRect(x, h - (bar ? 8 : 4), 1, bar ? 8 : 4)
    }
    ctx.fillStyle = '#02060928'
    ctx.fillRect(0, 0, w / 2, h)
    if (deck.loop) {
      ctx.fillStyle = '#e7eeff2c'
      ctx.fillRect(px(deck.loop.start), 0, w * deck.loop.size / span, h)
    }
    cues.forEach((cue, i) => {
      if (cue === null || cue < start || cue > start + span) return
      const x = px(cue)
      ctx.fillStyle = padColors[i]
      ctx.fillRect(x, 0, 1, h)
      ctx.fillRect(x, h - 13, 14, 13)
      ctx.fillStyle = '#13151b'
      ctx.fillText(`${i + 1}`, x + 4, h - 12)
    })
  }, 45)
  return <div className={`detail ${id}`}>
    <span className="wave-badge">{id}</span>
    <canvas ref={ref} aria-label={`Deck ${id} beat waveform`} title="Drag the waveform to scrub"
      onPointerDown={e => {
        if (!t) return
        const p = deck.position()
        const scale = beat(t) * zoom / e.currentTarget.clientWidth
        drag(e, ev => dj.scrub(id, p - (ev.clientX - e.clientX) * scale))
      }} />
  </div>
}

export function Waves() {
  const zoom = dj.saved.zoom
  const set = (v: number) => {
    dj.saved.zoom = v
    dj.persist()
  }
  return <section className="waves" aria-label="Beat display">
    <div className="wave-stack"><Detail id="A" /><Detail id="B" /><div className="playhead" /></div>
    <div className="zoom">
      <button title="Zoom in" disabled={zoom <= 4} onClick={() => set(zoom / 2)}><Plus size={15} /></button>
      <button title="Zoom out" disabled={zoom >= 64} onClick={() => set(zoom * 2)}><Minus size={15} /></button>
    </div>
  </section>
}

export function Overview({ id, edit }: { id: Side; edit?: (v: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const cursor = useRef<HTMLDivElement>(null)
  const track = dj.decks[id].track
  const plan = dj.running?.plan ?? dj.plan
  const at = id === dj.from ? plan.out : plan.into
  useLayoutEffect(() => {
    const c = ref.current!
    if (!track) return
    const update = () => {
      const { ctx, w, h } = size(c)
      wave(ctx, w, h, track, id, 0, track.duration, true)
    }
    update()
    const resize = new ResizeObserver(update)
    resize.observe(c)
    return () => resize.disconnect()
  }, [id, track])
  useFrame(() => {
    if (track && !edit) cursor.current?.style.setProperty('--pos', `${dj.decks[id].position() / track.duration * 100}%`)
  }, 30)
  return <div className={`overview ${id} ${edit ? 'editing' : ''}`} title={edit ? 'Click or drag to place the blend' : 'Seek in track'}
    onPointerDown={e => {
      if (!track) return
      const rect = e.currentTarget.getBoundingClientRect()
      const update = (ev: PointerEvent) => {
        const v = clamp((ev.clientX - rect.left) / rect.width) * track.duration
        if (edit) edit(v)
        else dj.scrub(id, v)
      }
      update(e.nativeEvent)
      drag(e, update)
    }}>
    <canvas ref={ref} aria-label={`${id} track overview`} />
    {track && <>
      {edit ? <>
        {track.phrases.map((p, i) => <i className="section-tick" key={i} style={{ left: `${100 * p.time / track.duration}%` }} />)}
        <div className="blend-zone" style={{ left: `${100 * at / track.duration}%`,
          width: `${100 * beat(track) * plan.bars * 4 / track.duration}%` }}><b>{clock(at, true)}</b></div>
      </> : <>
        <div className="overview-cursor" ref={cursor} />
        {dj.hotCues(track).map((v, i) => v !== null && <i key={i} className="cue-tick"
          style={vars({ left: `${v / track.duration * 100}%`, '--cue': padColors[i] })} />)}
      </>}
    </>}
  </div>
}
