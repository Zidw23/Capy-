import { beat, clamp, envelope, other, sides, snap } from './mix.ts'
import type { Plan, Side, Track } from './mix.ts'

export const eqNames = ['gain', 'high', 'mid', 'low', 'filter'] as const
export type Eq = typeof eqNames[number]
export const effects = ['Echo', 'Space', 'Flanger', 'Crush'] as const
export type Effect = typeof effects[number]
export const samples = ['Fah Fah Fah', 'Siren', 'Airhorn', 'Laser', 'Impact', 'Rise', 'Clap', 'Vinyl stop']

function smooth(param: AudioParam, value: number, t: number, tau = 0.009) {
  param.cancelScheduledValues(t)
  param.setTargetAtTime(value, t, tau)
}

function meter(ctx: AudioContext) {
  const node = ctx.createAnalyser()
  node.fftSize = 1024
  const data = new Float32Array(node.fftSize)
  let peak = 0
  return {
    node,
    level: () => {
      node.getFloatTimeDomainData(data)
      let sum = 0
      for (const v of data) sum += v * v
      const db = 10 * Math.log10(sum / data.length + 1e-8)
      peak = Math.max(peak * 0.9, clamp((db + 50) / 48))
      return peak
    },
  }
}

function delayBus(ctx: AudioContext, input: AudioNode, output: AudioNode, feedback: number) {
  const send = new GainNode(ctx, { gain: 0 })
  const delay = new DelayNode(ctx, { maxDelayTime: 3, delayTime: 0.35 })
  const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 230 })
  const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 5400 })
  const loop = new GainNode(ctx, { gain: feedback })
  input.connect(send).connect(hp).connect(delay).connect(lp).connect(output)
  lp.connect(loop).connect(delay)
  return { send: send.gain, time: delay.delayTime }
}

function fxBus(ctx: AudioContext, input: AudioNode, output: AudioNode, impulse: AudioBuffer) {
  const echo = delayBus(ctx, input, output, 0.43)
  const space = new GainNode(ctx, { gain: 0 })
  const verb = new ConvolverNode(ctx, { buffer: impulse })
  input.connect(space).connect(verb).connect(output)
  const flanger = new GainNode(ctx, { gain: 0 })
  const delay = new DelayNode(ctx, { delayTime: 0.004 })
  const lfo = new OscillatorNode(ctx, { frequency: 0.33 })
  lfo.connect(new GainNode(ctx, { gain: 0.0035 })).connect(delay.delayTime)
  input.connect(flanger).connect(delay).connect(output)
  const crush = new GainNode(ctx, { gain: 0 })
  const curve = Float32Array.from({ length: 2049 }, (_, i) => Math.round(Math.tanh((i - 1024) / 310) * 16) / 16)
  input.connect(crush).connect(new WaveShaperNode(ctx, { curve })).connect(output)
  return { echo, space: space.gain, flanger: flanger.gain, crush: crush.gain, lfo, started: false }
}

type Voice = { src: AudioBufferSourceNode; fade: GainNode }
type Loop = { start: number; size: number }

export class Channel {
  track?: Track
  buffer?: AudioBuffer
  cue = 0
  rate = 1
  loop: Loop | null = null
  loopBeats = 4
  volume = 0.91
  eq = { gain: 0, high: 0, mid: 0, low: 0, filter: 0 }
  effect: Effect | null = null
  wet = 0.42
  private origin = 0
  private offset = 0
  private voice?: Voice
  private ctx: AudioContext
  private readonly input
  private readonly high
  private readonly mid
  private readonly low
  private readonly hp
  private readonly lp
  private readonly fader
  private readonly fx
  readonly bass
  readonly sweepUp
  readonly sweepDown
  readonly meter
  readonly handoff
  readonly cross

  constructor(ctx: AudioContext, output: AudioNode, impulse: AudioBuffer) {
    this.ctx = ctx
    this.input = ctx.createGain()
    this.high = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 5200 })
    this.mid = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 1100, Q: 0.6 })
    this.low = new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 210 })
    this.hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 18, Q: -2 })
    this.lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: -2 })
    this.bass = new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 230 })
    this.sweepUp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 18, Q: -2 })
    this.sweepDown = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: -2 })
    this.fader = new GainNode(ctx, { gain: this.volume ** 1.5 })
    this.meter = meter(ctx)
    this.cross = ctx.createGain()
    this.input.connect(this.high).connect(this.mid).connect(this.low).connect(this.hp).connect(this.lp)
      .connect(this.bass).connect(this.sweepUp).connect(this.sweepDown).connect(this.fader)
    this.fx = fxBus(ctx, this.sweepDown, this.fader, impulse)
    this.handoff = delayBus(ctx, this.fader, output, 0.49)
    this.fader.connect(this.meter.node).connect(this.cross).connect(output)
  }

  get started() { return !!this.voice }
  get playing() { return this.started && this.origin <= this.ctx.currentTime && this.position() < (this.buffer?.duration ?? 0) }
  get bpm() { return (this.track?.bpm ?? 0) * this.rate }

  load(track: Track, buffer: AudioBuffer, cue: number) {
    this.pause()
    this.track = track
    this.buffer = buffer
    this.cue = this.offset = cue
    this.rate = 1
    this.loop = null
    this.setEffect(null)
  }

  position(time = this.ctx.currentTime) {
    let p = this.offset
    if (this.voice) p += Math.max(0, time - this.origin) * this.rate
    if (this.loop && p >= this.loop.start + this.loop.size)
      p = this.loop.start + (p - this.loop.start) % this.loop.size
    return clamp(p, 0, this.buffer?.duration ?? 0)
  }

  pause() {
    if (!this.voice) return
    this.offset = this.position()
    const { src, fade } = this.voice
    const now = this.ctx.currentTime
    fade.gain.cancelScheduledValues(now)
    fade.gain.setTargetAtTime(0, now, 0.002)
    src.stop(now + 0.014)
    this.voice = undefined
  }

  play(position = this.position(), time = this.ctx.currentTime) {
    if (!this.buffer) return
    this.pause()
    if (position >= this.buffer.duration - 0.005) position = 0
    const src = new AudioBufferSourceNode(this.ctx, { buffer: this.buffer, playbackRate: this.rate })
    const fade = new GainNode(this.ctx, { gain: 0 })
    src.connect(fade).connect(this.input)
    fade.gain.setValueAtTime(0, time)
    fade.gain.linearRampToValueAtTime(1, time + 0.004)
    if (this.loop) {
      src.loop = true
      src.loopStart = this.loop.start
      src.loopEnd = this.loop.start + this.loop.size
    }
    this.offset = position
    this.origin = time
    this.voice = { src, fade }
    src.start(time, position)
  }

  seek(pos: number, forcePlay = false) {
    this.loop = null
    const p = clamp(pos, 0, this.buffer?.duration ?? 0)
    if (this.started || forcePlay) this.play(p)
    else this.offset = p
  }

  speed(rate: number) {
    this.offset = this.position()
    this.origin = this.ctx.currentTime
    this.rate = clamp(rate, 0.84, 1.16)
    if (this.voice) this.voice.src.playbackRate.value = this.rate
    this.setEffect(this.effect)
  }

  setLoop(active: boolean, size = this.loopBeats) {
    if (!this.track) return
    this.loopBeats = clamp(size, 0.25, 32)
    const previous = this.loop
    if (!active && !previous) return
    const pos = this.position()
    const length = Math.min(beat(this.track) * this.loopBeats, this.track.duration)
    const first = previous?.start ?? snap(this.track, Math.max(0, pos - beat(this.track) * 0.48))
    this.loop = active ? { start: Math.min(first, this.track.duration - length), size: length } : null
    const next = this.loop && pos >= this.loop.start + length ? this.loop.start : pos
    if (this.started) this.play(next)
    else if (this.loop && !previous) this.play(this.loop.start)
    else this.offset = next
  }

  setEq(name: Eq, v: number) {
    this.eq[name] = v
    const now = this.ctx.currentTime
    if (name === 'gain') smooth(this.input.gain, 10 ** (v * 12 / 20), now)
    else if (name === 'filter') {
      smooth(this.hp.frequency, 18 * 400 ** Math.max(v, 0), now)
      smooth(this.lp.frequency, 20000 * 160 ** Math.min(v, 0), now)
    } else smooth(this[name].gain, v * (v < 0 ? 28 : 9), now)
  }

  setVolume(v: number) {
    this.volume = v
    smooth(this.fader.gain, v ** 1.5, this.ctx.currentTime)
  }

  setEffect(effect: Effect | null, wet = this.wet) {
    this.effect = effect
    this.wet = wet
    const t = this.ctx.currentTime
    const fx = this.fx
    if (effect === 'Flanger' && !fx.started) {
      fx.started = true
      fx.lfo.start()
    }
    smooth(fx.echo.time, 45 / (this.bpm || 120), t)
    smooth(fx.echo.send, effect === 'Echo' ? wet * 0.95 : 0, t)
    smooth(fx.space, effect === 'Space' ? wet * 1.8 : 0, t)
    smooth(fx.flanger, effect === 'Flanger' ? wet : 0, t)
    smooth(fx.crush, effect === 'Crush' ? wet * 0.6 : 0, t)
  }
}

export type Running = {
  side: Side; plan: Plan; start: number; end: number; preview: boolean
  restore: () => void; synced: boolean
}

const crossGain = (v: number) => Math.cos(v * Math.PI / 2)
export class AudioEngine {
  readonly ctx = new AudioContext({ latencyHint: 'interactive' })
  readonly master = this.ctx.createGain()
  readonly meters = [meter(this.ctx), meter(this.ctx)]
  readonly channels: Record<Side, Channel>
  readonly sink = this.ctx.createMediaStreamDestination()
  private pads: Record<number, Promise<AudioBuffer>> = {}
  private padVoices = new Map<number, AudioBufferSourceNode>()
  sampleVolume = 0.77
  volume = 0.86
  cross = 0.5
  running: Running | null = null

  constructor() {
    const ctx = this.ctx
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -3, ratio: 18, knee: 4, attack: 0.002, release: 0.16 })
    this.master.connect(limiter).connect(ctx.destination)
    limiter.connect(this.sink)
    const splitter = ctx.createChannelSplitter(2)
    limiter.connect(splitter)
    this.meters.forEach((m, i) => splitter.connect(m.node, i))
    const impulse = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate)
    for (const i of [0, 1]) {
      const data = impulse.getChannelData(i)
      for (let n = 0; n < data.length; n++) data[n] = (Math.random() * 2 - 1) * (1 - n / data.length) ** 3.3
    }
    this.channels = { A: new Channel(ctx, this.master, impulse), B: new Channel(ctx, this.master, impulse) }
    this.setMaster(this.volume)
    this.setCross(this.cross)
  }

  wake() {
    if (this.ctx.state !== 'running') void this.ctx.resume()
  }

  setMaster(v: number) {
    this.volume = v
    smooth(this.master.gain, v, this.ctx.currentTime)
  }

  setCross(v: number) {
    this.cross = v
    smooth(this.channels.A.cross.gain, crossGain(v), this.ctx.currentTime)
    smooth(this.channels.B.cross.gain, crossGain(1 - v), this.ctx.currentTime)
  }

  crossPosition() {
    if (!this.running) return this.cross
    const { side, start, end, plan } = this.running
    const v = envelope(plan.style, clamp((this.ctx.currentTime - start) / (end - start))).blend
    return side === 'A' ? v : 1 - v
  }

  async sample(index: number) {
    this.wake()
    const sound = this.pads[index] ??= fetch(`/audio/pad${index + 1}.mp3`).then(r => r.arrayBuffer())
      .then(raw => this.ctx.decodeAudioData(raw))
    const src = new AudioBufferSourceNode(this.ctx, { buffer: await sound })
    this.padVoices.get(index)?.stop()
    src.connect(new GainNode(this.ctx, { gain: this.sampleVolume })).connect(this.master)
    this.padVoices.set(index, src)
    src.start()
  }

  silencePads() {
    this.padVoices.forEach(v => v.stop())
    this.padVoices.clear()
  }

  transition(side: Side, plan: Plan, mode: 'live' | 'cue' | 'preview' | 'auto') {
    this.wake()
    const a = this.channels[side], b = this.channels[other(side)]
    if (!a.track || !b.track || this.running) return
    const before = sides.map(id => {
      const c = this.channels[id]
      return { c, pos: c.position(), rate: c.rate, loop: c.loop, playing: c.playing }
    })
    const restore = () => before.forEach(({ c, pos, rate, loop, playing }) => {
      c.pause()
      c.seek(pos)
      c.speed(rate)
      c.loop = loop
      if (playing) c.play()
    })
    const now = this.ctx.currentTime
    const seconds = 60 / a.bpm
    const ratio = a.bpm / b.track.bpm
    const synced = Math.abs(1 - ratio) <= 0.16
    const bRate = synced ? ratio : 1
    const preview = mode === 'preview'
    const continuing = (mode === 'live' || mode === 'auto') && a.playing && !a.loop
    const pos = a.position(now)
    let out = plan.out
    let start = now + 0.05
    if (continuing) {
      const period = beat(a.track)
      const next = a.track.offset + Math.ceil((pos + 0.05 * a.rate - a.track.offset) / period) * period
      out = mode === 'auto' ? Math.max(next, plan.out) : next
      if (out >= a.track.duration - 0.075) out = pos
      start = now + (out - pos) / a.rate
    } else {
      const lead = Math.min(out / a.rate, seconds * 2)
      a.loop = null
      a.play(out - lead * a.rate, start)
      start += lead
    }
    b.pause()
    b.loop = null
    b.speed(bRate)
    const duration = Math.max(0.05, Math.min(plan.bars * 4 * seconds, (a.track.duration - out) / a.rate,
      (b.track.duration - plan.into) / bRate))
    const end = start + duration
    const bridge = !synced && plan.style === 'Echo drop'
    b.play(plan.into, bridge ? start + duration * 0.5 : start)
    const params = [a.cross.gain, b.cross.gain, a.bass.gain, b.bass.gain, a.sweepUp.frequency,
      b.sweepDown.frequency, a.handoff.send]
    a.handoff.time.setValueAtTime(seconds * 0.75, now)
    params.forEach(param => {
      param.cancelScheduledValues(now)
      param.setValueAtTime(param.value, now)
    })
    for (let i = 0; i <= 256; i++) {
      const p = i / 256
      const { blend, bassA, bassB, highpass, lowpass, echo } = envelope(plan.style, p)
      const values = [crossGain(blend), crossGain(1 - blend), bassA, bassB, highpass, lowpass, echo]
      params.forEach((param, n) => {
        if (i === 0) param.linearRampToValueAtTime(values[n], Math.min(now + 0.045, start))
        param.linearRampToValueAtTime(values[n], start + p * duration)
      })
    }
    this.running = { side, plan: { ...plan, out }, start, end, preview, restore, synced }
  }

  finish(takeOver = false) {
    const run = this.running
    if (!run) return
    const value = this.crossPosition()
    const now = this.ctx.currentTime
    this.running = null
    for (const c of Object.values(this.channels)) {
      smooth(c.bass.gain, 0, now, 0.04)
      smooth(c.sweepUp.frequency, 18, now, 0.04)
      smooth(c.sweepDown.frequency, 20000, now, 0.04)
      smooth(c.handoff.send, 0, now)
    }
    if (run.preview && !takeOver) run.restore()
    else if (!takeOver) {
      const old = this.channels[run.side]
      old.pause()
      old.seek(old.cue)
    } else if (now < run.start) this.channels[other(run.side)].pause()
    this.setCross(run.preview && !takeOver ? this.cross : value)
    return run
  }
}
