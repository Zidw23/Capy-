export type Analysis = {
  bpm: number
  offset: number
  confidence: number
  key: string
  energy: number
  phrases: { time: number; energy: number; change: number }[]
  peaks: Float32Array
  rhythm: number[]
}

type Hit = { time: number; low: number; mid: number; high: number; weight: number }

const unit = (value: number) => Math.max(0, Math.min(1, value))
const mod = (value: number, period: number) => ((value % period) + period) % period

function measureBands(samples: Float32Array, rate: number) {
  const columns = Math.ceil(samples.length * 100 / rate)
  const frames = columns * 2
  const bands = new Float32Array(frames * 3)
  const peaks = new Float32Array(columns * 3)
  const maxima = new Float32Array(columns)
  const dcRate = Math.min(1, 2 * Math.PI * 15 / rate)
  const bass = Math.tan(Math.PI * Math.min(185 / rate, 0.2))
  const treble = Math.tan(Math.PI * Math.min(2600 / rate, 0.4))
  const a = 1 / (1 + bass * (Math.SQRT2 + bass))
  const b = 1 / (1 + treble * (Math.SQRT2 + treble))
  let dc = 0, l1 = 0, l2 = 0, h1 = 0, h2 = 0
  let cursor = 0
  for (let f = 0; f < frames; f++) {
    const end = Math.floor((f + 1) * samples.length / frames)
    const count = Math.max(1, end - cursor)
    let lowPower = 0, midPower = 0, highPower = 0
    let lowPeak = 0, midPeak = 0, highPeak = 0
    for (; cursor < end; cursor++) {
      const x = (Number.isFinite(samples[cursor]) ? samples[cursor] : 0) - dc
      dc += dcRate * x
      const lp = a * (l1 + bass * (x - l2))
      const low = l2 + bass * lp
      l1 = 2 * lp - l1
      l2 = 2 * low - l2
      const rest = x - Math.SQRT2 * lp - low
      const hp = b * (h1 + treble * (rest - h2))
      const mid = h2 + treble * hp
      h1 = 2 * hp - h1
      h2 = 2 * mid - h2
      const high = rest - Math.SQRT2 * hp - mid
      lowPower += low * low
      midPower += mid * mid
      highPower += high * high
      lowPeak = Math.max(lowPeak, Math.abs(low))
      midPeak = Math.max(midPeak, Math.abs(mid))
      highPeak = Math.max(highPeak, Math.abs(high))
    }
    const i = f * 3
    bands[i] = Math.sqrt(lowPower / count)
    bands[i + 1] = Math.sqrt(midPower / count)
    bands[i + 2] = Math.sqrt(highPower / count)
    const col = f >> 1
    const p = col * 3
    peaks[p] = Math.max(peaks[p], (lowPeak + bands[i]) * 0.5)
    peaks[p + 1] = Math.max(peaks[p + 1], (midPeak + bands[i + 1]) * 0.58)
    peaks[p + 2] = Math.max(peaks[p + 2], (highPeak + bands[i + 2]) * 0.9)
    maxima[col] = Math.max(peaks[p], peaks[p + 1], peaks[p + 2])
  }
  maxima.sort()
  const scale = columns ? Math.max(1e-5, 0.9 * maxima[Math.floor(columns * 0.995)] + 0.1 * maxima[columns - 1]) : 1
  for (let i = 0; i < peaks.length; i++) peaks[i] = Math.min(1, peaks[i] / scale) ** 0.8
  return { bands, peaks, fps: frames ? frames * rate / samples.length : 200 }
}

function detectHits(bands: Float32Array, fps: number) {
  const flux = new Float32Array(bands.length)
  const strength = new Float32Array(bands.length / 3)
  let max = 0
  for (let i = 0; i < bands.length; i++) {
    let prior = 0
    for (let j = i - 3; j >= 0 && j >= i - 18; j -= 3) prior = Math.max(prior, bands[j])
    const attack = 0.5 * bands[i] + 0.3 * (bands[i + 3] || 0) + 0.2 * (bands[i + 6] || 0)
    flux[i] = Math.max(0, attack - prior * 1.06)
    if (i % 3 === 2) {
      const value = flux[i - 2] + 0.64 * flux[i - 1] + 0.25 * flux[i]
      strength[(i - 2) / 3] = value
      max = Math.max(max, value)
    }
  }
  const hits: Hit[] = []
  const threshold = Math.max(0.00001, max * 0.025)
  for (let f = 0; f < strength.length; f++) {
    if (strength[f] < threshold) continue
    let best = f
    for (let j = Math.max(0, f - 6); j <= Math.min(strength.length - 1, f + 6); j++) {
      if (strength[j] > strength[best] || (j < best && strength[j] === strength[best])) best = j
    }
    if (best !== f) continue
    const i = f * 3
    const low = Math.sqrt(flux[i])
    const mid = 0.8 * Math.sqrt(flux[i + 1])
    const high = 0.5 * Math.sqrt(flux[i + 2])
    hits.push({ time: f / fps, low, mid, high, weight: strength[f] })
  }
  return hits
}

function pulsePeriod(hits: Hit[]) {
  const hz = 200
  const intervals = new Float64Array(hz * 8 + 1)
  let total = 0
  for (let i = 0; i < hits.length; i++) {
    const a = hits[i]
    total += a.weight
    for (let j = i + 1; j < hits.length; j++) {
      const b = hits[j]
      const index = Math.round((b.time - a.time) * hz)
      if (index >= intervals.length) break
      const sameBand = a.low * b.low + a.mid * b.mid + a.high * b.high
      intervals[index] += 0.4 * sameBand + 0.6 * Math.sqrt(a.weight * b.weight)
    }
  }
  const smooth = new Float64Array(intervals.length)
  for (let k = -6; k <= 6; k++) {
    const weight = Math.exp(-k * k / 8)
    for (let i = 0; i < intervals.length; i++) {
      if (i + k >= 0 && i + k < intervals.length) smooth[i] += weight * intervals[i + k]
    }
  }
  const baseline = smooth.reduce((sum, value) => sum + value, 0) / smooth.length
  function match(lag: number) {
    const i = Math.floor(lag)
    return smooth[i] + (lag - i) * ((smooth[i + 1] ?? 0) - smooth[i]) - baseline
  }
  let best = 0, bpm = 120, confidence = 0
  for (let n = 600; n <= 1950; n++) {
    const lag = 600 * hz / n
    const one = match(lag)
    const two = match(2 * lag)
    const score = one + 0.6 * two + 0.35 * match(3 * lag) + 0.45 * match(4 * lag)
      + 0.25 * match(6 * lag) + 0.35 * match(8 * lag) - 0.25 * Math.max(0, match(lag / 2))
    const prior = 1 - 0.14 * Math.exp(-(((n - 600) / 240) ** 2)) + 0.04 * Math.exp(-(((n - 1330) / 370) ** 2))
    const weighted = score * prior
    if (weighted > best) {
      best = weighted
      bpm = n / 10
      confidence = unit((one + 0.6 * two) / (1.6 * (total - baseline)))
    }
  }
  return { bpm, confidence }
}

function beatGrid(hits: Hit[], duration: number) {
  if (hits.length < 3) return { bpm: 120, offset: 0, confidence: 0 }
  const coarse = pulsePeriod(hits)
  const totalWeight = hits.reduce((sum, hit) => sum + hit.weight, 0)
  const phases = new Float64Array(128)
  const steps = Math.max(6, Math.ceil(duration / 10))
  let best = 0, period = 60 / coarse.bpm, offset = 0, support = 0
  for (let i = -steps; i <= steps; i++) {
    const trial = 60 / (coarse.bpm + 0.6 * i / steps)
    phases.fill(0)
    for (const hit of hits) {
      const beat = hit.time / trial
      phases[Math.floor((beat - Math.floor(beat)) * 128)] += hit.weight
    }
    for (let p = 0; p < 128; p++) {
      let score = 0
      for (let j = -6; j <= 6; j++) score += (7 - Math.abs(j)) * phases[(p + j) & 127]
      if (score > best) {
        best = score
        period = trial
        offset = (p + 0.5) * period / 128
      }
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    let weight = 0, x = 0, y = 0, xx = 0, xy = 0
    for (const hit of hits) {
      const beat = Math.round((hit.time - offset) / period)
      const error = hit.time - offset - beat * period
      if (Math.abs(error) >= 0.05) continue
      const w = hit.weight * (1 - (error / 0.05) ** 2) ** 2
      weight += w
      x += w * beat
      y += w * error
      xx += w * beat * beat
      xy += w * beat * error
    }
    support = weight / totalWeight
    const variance = xx * weight - x * x
    if (variance < 1e-8) break
    const slope = (xy * weight - x * y) / variance
    period += slope
    offset += (y - slope * x) / weight
  }
  const tempo = 60 / period
  const bpm = Math.abs(tempo - Math.round(tempo)) < Math.min(0.08, 1.5 / duration)
    ? Math.round(tempo) : Math.round(tempo * 100) / 100
  offset = mod(offset + (period - 60 / bpm) * duration / (2 * period), 60 / bpm)
  if (Math.min(offset, 60 / bpm - offset) < 0.008) offset = 0
  const confidence = coarse.confidence * (0.4 + 0.6 * unit(2 * support))
  return { bpm, offset, confidence }
}

function rhythmPattern(hits: Hit[], beat: number, offset: number) {
  const pattern = new Array<number>(48).fill(0)
  for (const hit of hits) {
    const slot = mod(Math.round(4 * (hit.time - offset) / beat), 16) * 3
    pattern[slot] += hit.low
    pattern[slot + 1] += hit.mid
    pattern[slot + 2] += hit.high
  }
  let first = 0, best = -Infinity
  for (let i = 0; i < 48; i += 12) {
    const kick = pattern[i] + 0.5 * pattern[(i + 24) % 48]
    const backbeat = pattern[(i + 13) % 48] + pattern[(i + 37) % 48]
    const accent = kick + 0.5 * backbeat
    if (accent > best) {
      first = i
      best = accent
    }
  }
  const length = Math.hypot(...pattern) || 1
  return pattern.map((_, i) => pattern[(i + first) % 48] / length)
}

function sections(bands: Float32Array, hits: Hit[], fps: number, beat: number, offset: number) {
  const duration = bands.length / (fps * 3)
  const phrases: Analysis['phrases'] = []
  let previous: number[] | undefined
  let activity = 0, hit = 0, energy = 0, seconds = 0
  for (let time = offset; time < duration; time += 16 * beat) {
    const end = Math.min(duration, time + 16 * beat)
    if (time > offset && end - time < 2 * beat) break
    const start = Math.round(time * fps)
    const stop = Math.round(end * fps)
    const level = [0, 0, 0]
    for (let i = start * 3; i < stop * 3; i++) level[i % 3] += bands[i] ** 2
    for (let i = 0; i < 3; i++) level[i] = Math.sqrt(level[i] / Math.max(1, stop - start))
    const rms = Math.hypot(...level)
    const firstHit = hit
    while (hit < hits.length && hits[hit].time < end) hit++
    const density = unit((hit - firstHit) / ((end - time) * 6))
    const loudness = unit((20 * Math.log10(rms) + 42) / 35)
    const value = loudness * (0.72 + 0.2 * density + 0.08 * unit(3 * level[2] / (rms || 1)))
    let change = 0
    if (previous) {
      let difference = 0, total = 0
      for (let i = 0; i < 3; i++) {
        difference += Math.abs(level[i] - previous[i])
        total += level[i] + previous[i]
      }
      change = unit(1.25 * difference / (0.005 + total) + 0.2 * Math.abs(density - activity))
    }
    phrases.push({ time, energy: value, change })
    energy += value * (end - time)
    seconds += end - time
    previous = level
    activity = density
  }
  return { phrases, energy: unit(energy / (seconds || 1)) }
}

const major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const minor = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

function estimateKey(samples: Float32Array, rate: number) {
  const size = 2048
  const stride = Math.max(1, Math.round(rate / 5500))
  const hz = rate / (size * stride)
  const low = Math.max(1, Math.ceil(60 / hz))
  const high = Math.min(size / 2 - 1, Math.floor(2100 / hz))
  const windows = Math.min(640, Math.ceil(samples.length * 2 / rate))
  const real = new Float64Array(size)
  const imag = new Float64Array(size)
  const cos = new Float64Array(size)
  const sin = new Float64Array(size)
  const reverse = new Uint16Array(size)
  const chroma = new Float64Array(12)
  for (let i = 0; i < size; i++) {
    cos[i] = Math.cos(i * 2 * Math.PI / size)
    sin[i] = Math.sin(i * 2 * Math.PI / size)
    reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * (size >> 1))
  }
  for (let w = 0; w < windows; w++) {
    const fraction = (w + 0.5 + 0.35 * Math.sin(w * 2.4)) / windows
    let pos = Math.floor(fraction * Math.max(0, samples.length - size * stride))
    imag.fill(0)
    for (let i = 0; i < size; i++) {
      let sum = 0
      for (let n = 0; n < stride; n++) sum += samples[pos++] || 0
      real[reverse[i]] = sum * (1 - cos[i]) / (2 * stride)
    }
    for (let half = 1; half < size; half *= 2) {
      const step = size / (half * 2)
      for (let start = 0; start < size; start += 2 * half) {
        for (let j = 0; j < half; j++) {
          const left = start + j, right = left + half
          const c = cos[j * step], s = sin[j * step]
          const re = real[right] * c + imag[right] * s
          const im = imag[right] * c - real[right] * s
          real[right] = real[left] - re
          imag[right] = imag[left] - im
          real[left] += re
          imag[left] += im
        }
      }
    }
    let max = 0, total = 0
    for (let i = low - 1; i <= high + 1; i++) {
      real[i] = real[i] ** 2 + imag[i] ** 2
      max = Math.max(max, real[i])
      total += real[i]
    }
    if (max < 0.001 || max < 0.02 * total) continue
    for (let i = low; i <= high; i++) {
      const power = real[i]
      if (power < 0.002 * max || power <= real[i - 1] || power <= real[i + 1]) continue
      const left = Math.log(Math.max(real[i - 1] / power, 1e-12))
      const right = Math.log(Math.max(real[i + 1] / power, 1e-12))
      const frequency = hz * (i + 0.5 * (left - right) / (left + right))
      const midi = 69 + 12 * Math.log2(frequency / 440)
      const pitch = Math.round(midi)
      const tuning = 1 - 2 * (pitch - midi) ** 2
      chroma[mod(pitch, 12)] += tuning * (power / max) ** 0.4 / (1 + (frequency / 1300) ** 2)
    }
  }
  const avg = chroma.reduce((sum, x) => sum + x, 0) / 12
  const spread = Math.hypot(...chroma.map(x => x - avg))
  let key = '—', best = 0.45
  for (const profile of [major, minor]) {
    const mean = profile.reduce((sum, x) => sum + x, 0) / 12
    const scale = Math.hypot(...profile.map(x => x - mean)) * spread
    for (let root = 0; root < 12; root++) {
      let score = 0
      for (let i = 0; i < 12; i++) score += (chroma[(root + i) % 12] - avg) * (profile[i] - mean)
      if (scale > 0 && score / scale > best) {
        best = score / scale
        key = names[root] + (profile === minor ? 'm' : '')
      }
    }
  }
  return key
}

export function analyze(samples: Float32Array, sampleRate: number, known?: { bpm: number; key: string }): Analysis {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw new RangeError('Invalid audio sample rate')
  if (known && (!Number.isFinite(known.bpm) || known.bpm <= 0)) throw new RangeError('Invalid tempo')
  const { bands, peaks, fps } = measureBands(samples, sampleRate)
  const hits = detectHits(bands, fps)
  const grid = known ? { bpm: known.bpm, offset: 0, confidence: 1 } : beatGrid(hits, samples.length / sampleRate)
  const beat = 60 / grid.bpm
  return {
    ...grid,
    ...sections(bands, hits, fps, beat, grid.offset),
    key: known?.key ?? estimateKey(samples, sampleRate),
    rhythm: rhythmPattern(hits, beat, grid.offset),
    peaks,
  }
}
