import type { Analysis } from './analysis.ts'

export const sides = ['A', 'B'] as const
export type Side = typeof sides[number]
export const other = (side: Side) => side === 'A' ? 'B' : 'A'

export type Meta = {
  id: string
  title: string
  artist: string
  genre: string
  file: string
  bpm?: number
  key?: string
  art?: string
}
export type Track = Meta & Analysis & { duration: number }
export type Cues = (number | null)[]
export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(value, max))
export const beat = (track: Track) => 60 / track.bpm
export const snap = (track: Track, time: number) =>
  clamp(track.offset + Math.round((time - track.offset) / beat(track)) * beat(track), 0, track.duration)
export function clock(t: number, milliseconds = false) {
  const cs = Math.floor(Math.max(0, t) * 100)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(Math.floor(cs / 6000))}:${two(Math.floor(cs / 100) % 60)}${milliseconds ? '.' + two(cs % 100) : ''}`
}

const major = ['B', 'F#', 'C#', 'G#', 'D#', 'A#', 'F', 'C', 'G', 'D', 'A', 'E']
const minor = ['G#m', 'D#m', 'A#m', 'Fm', 'Cm', 'Gm', 'Dm', 'Am', 'Em', 'Bm', 'F#m', 'C#m']
const flats: Record<string, string> = { Db:'C#', Eb:'D#', Gb:'F#', Ab:'G#', Bb:'A#' }
export function camelot(key: string) {
  const note = key.replace(/^[A-G]b/, n => flats[n] ?? n)
  const isMinor = key.endsWith('m')
  const index = (isMinor ? minor : major).indexOf(note)
  return index === -1 ? '—' : `${index + 1}${isMinor ? 'A' : 'B'}`
}

function harmonics(a: Track, b: Track) {
  const x = camelot(a.key), y = camelot(b.key)
  if (x === '—' || y === '—') return 0.45
  if (x === y) return 1
  const d = Math.abs(parseInt(x) - parseInt(y))
  if (!d || (x.at(-1) === y.at(-1) && (d === 1 || d === 11))) return 0.9
  return 0.25
}

export function affinity(a: Track, b: Track) {
  const tempo = Math.abs(a.bpm - b.bpm)
  const keys = harmonics(a, b)
  const energy = Math.abs(a.energy - b.energy)
  const dot = a.rhythm.reduce((sum, v, i) => sum + v * (b.rhythm[i] || 0), 0)
  const groove = dot / (Math.hypot(...a.rhythm) * Math.hypot(...b.rhythm) || 1)
  const score = 0.38 * (1 - clamp(tempo / 14)) + 0.23 * keys + 0.19 * groove + 0.2 * (1 - energy)
  const reasons = [keys === 1 ? 'same key' : keys > 0.8 ? 'harmonic keys' : '', `${+tempo.toFixed(1)} BPM apart`,
    groove > 0.83 ? 'similar groove' : energy < 0.18 ? 'steady energy' : b.energy > a.energy ? 'energy lift' : 'softer landing']
  return { score, reasons: reasons.filter(Boolean).join(' · ') }
}

export const styles = {
  'Bass swap': 'Layer the percussion, then trade the low end on the downbeat.',
  'Filter sweep': 'Open the incoming highs as the outgoing track thins out.',
  'Echo drop': 'Throw a dotted echo across a clean, fast handoff.',
  'Power cut': 'Tease the new groove in short cuts before the drop.',
  'Long blend': 'A smooth equal-power curve for compatible, spacious tracks.',
} as const
export type Style = keyof typeof styles
export type Plan = { style: Style; bars: number; out: number; into: number }
export type Example = Plan & { from: string; to: string; at: number }
export const lengths = [1, 2, 4, 8, 16, 32]

export function fitPlan(plan: Plan, a: Track, b: Track): Plan {
  const max = Math.min(a.duration * a.bpm, b.duration * b.bpm) / 240
  const bars = lengths.filter(n => n <= Math.min(plan.bars, max + 0.0001)).at(-1) ?? 1
  const limit = (t: Track, cue: number) => {
    const end = Math.max(0, t.duration - bars * beat(t) * 4)
    if (cue <= end + 0.005) return clamp(cue, 0, end)
    const at = t.offset + Math.floor((end - t.offset) / beat(t) + 0.0001) * beat(t)
    return Math.max(0, at)
  }
  return { bars, out: limit(a, plan.out), into: limit(b, plan.into), style: plan.style }
}

function locate(t: Track, bars: number, outgoing: boolean, target: number) {
  const window = bars * beat(t) * 4
  let best = -Infinity
  let time = snap(t, target)
  for (const p of t.phrases) {
    if (p.time + window > t.duration + 0.01) continue
    const distance = Math.abs(p.time - target) / t.duration
    const preference = outgoing ? 1 - p.energy : p.energy
    const score = 0.38 * p.change + 0.2 * preference - distance * 2.6
    if (score > best) {
      best = score
      time = p.time
    }
  }
  return time
}

export function recommend(a: Track, b: Track, history: Example[], library: Record<string, Track>) {
  const exact = history.find(e => e.from === a.id && e.to === b.id)
  if (exact) return { plan: fitPlan(exact, a, b), source: 'Saved cues for this pair' }
  const tempo = (x: Track, y: Track) => Math.abs(x.bpm / y.bpm - 1)
  const gap = tempo(a, b)
  const lift = b.energy - a.energy
  const example = history.find(e => {
    const x = library[e.from], y = library[e.to]
    return x && y && Math.abs(tempo(x, y) - gap) < 0.025 && Math.abs(y.energy - x.energy - lift) < 0.15
      && (harmonics(x, y) > 0.8) === (harmonics(a, b) > 0.8)
  })
  const style = example?.style ?? (gap > 0.08 ? 'Echo drop' : lift > 0.32 ? 'Power cut' :
    harmonics(a, b) < 0.8 ? 'Filter sweep' : 'Bass swap')
  const proposed = example?.bars ?? (gap > 0.08 ? 2 : Math.abs(lift) > 0.32 ? 4 : 8)
  const bars = lengths.filter(n => n <= proposed && n * 4 * beat(a) < a.duration * 0.46
    && n * 4 * beat(b) < b.duration * 0.46).at(-1) ?? 1
  const outro = Math.max(0, a.duration - bars * 4 * beat(a))
  const out = a.id.startsWith('demo') ? snap(a, outro) : locate(a, bars, true, Math.min(a.duration * 0.8, outro))
  const into = b.id.startsWith('demo') ? 0 : locate(b, bars, false, Math.min(32 * beat(b), b.duration * 0.10))
  const source = example ? `Style and length learned from ${library[example.from].title} → ${library[example.to].title}` :
    a.id.startsWith('demo') && b.id.startsWith('demo') ? 'Matched original outro and intro' : 'Phrase and energy analysis'
  return { plan: fitPlan({ style, bars, out, into }, a, b), source }
}

const ramp = (p: number, from: number, to: number) => clamp((p - from) / (to - from))
export function envelope(style: Style, p: number) {
  let blend = p, bassA = 0, bassB = 0, highpass = 18, lowpass = 20000, echo = 0
  if (style === 'Bass swap') {
    const swap = ramp(p, 0.465, 0.5)
    bassA = -24 * swap
    bassB = 24 * swap - 24
    blend = p * 0.74 + 0.26 * swap
  } else if (style === 'Filter sweep') {
    highpass = 18 * 110 ** (p ** 1.55)
    lowpass = 260 * 77 ** (1 - (1 - p) ** 1.75)
    bassB = -18 * (1 - ramp(p, 0.28, 0.52))
  } else if (style === 'Echo drop') {
    echo = 0.52 * ramp(p, 0.22, 0.46) * (1 - ramp(p, 0.48, 0.52))
    highpass = 18 * 60 ** ramp(p, 0.22, 0.6)
    blend = ramp(p, 0.455, 0.51)
  } else if (style === 'Power cut') {
    blend = 0.66 * (ramp(p, 0.245, 0.25) - ramp(p, 0.308, 0.313)) +
      0.8 * (ramp(p, 0.37, 0.375) - ramp(p, 0.432, 0.437)) + ramp(p, 0.494, 0.5)
  }
  return { blend, bassA, bassB, highpass, lowpass, echo }
}
