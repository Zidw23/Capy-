import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze } from '../src/analysis.ts'

const tau = 2 * Math.PI

function drums(rate: number, seconds: number, bpm: number, offset: number, pattern = [0, 1, 2, 3]) {
  const samples = new Float32Array(Math.round(rate * seconds))
  for (let beat = 0; beat * 60 / bpm < seconds; beat += 0.5) {
    const start = Math.round(rate * (offset + beat * 60 / bpm))
    const kick = pattern.includes(beat % 4)
    for (let i = 0; i < 0.15 * rate && start + i < samples.length; i++) {
      const t = i / rate
      const bass = kick ? 0.8 * Math.exp(-20 * t) * Math.sin(tau * 65 * t) : 0
      const hat = 0.18 * Math.exp(-70 * t) * Math.sin(tau * 5177 * t)
      samples[start + i] = bass + hat
    }
  }
  return samples
}

test('locks onto kick attacks instead of the eighth-note hats across sample rates', () => {
  for (const [rate, tempo, offset] of [[22050, 92, 0.29], [44100, 127.4, 0.173], [48000, 174, 0]]) {
    const result = analyze(drums(rate, 24, tempo, offset), rate)
    assert.ok(Math.abs(result.bpm - tempo) < 0.04, `${tempo} BPM measured as ${result.bpm}`)
    assert.ok(Math.abs(result.offset - offset) < 0.01)
    assert.ok(result.offset >= 0 && result.offset < 60 / result.bpm)
    assert.ok(result.confidence > 0.7 && result.confidence <= 1)
    assert.ok(result.energy > 0 && result.energy <= 1)
    assert.ok(result.phrases.length >= 2)
    for (const [i, phrase] of result.phrases.entries()) {
      assert.ok(Math.abs(phrase.time - result.offset - i * 16 * 60 / result.bpm) < 1e-6)
    }
  }
})

test('keeps a fractional beat grid aligned at the far end of a full track', () => {
  const rate = 22050, tempo = 123.45, offset = 0.121, duration = 180
  const { bpm, offset: phase, peaks } = analyze(drums(rate, duration, tempo, offset), rate)
  const last = Math.floor((duration - offset) * tempo / 60)
  assert.ok(Math.abs(phase + last * 60 / bpm - offset - last * 60 / tempo) < 0.015)
  assert.equal(peaks.length, 3 * 100 * duration)
})

test('identifies major and minor chords without inventing strong beats', () => {
  const rate = 22050
  for (const [midi, key] of [[48, 'C'], [57, 'Am'], [54, 'F#m'], [58, 'A#']] as const) {
    const frequencies = [0, key.endsWith('m') ? 3 : 4, 7].map(n => 440 * 2 ** ((midi + n - 69) / 12))
    const samples = new Float32Array(rate * 6)
    for (let i = 0; i < samples.length; i++) {
      for (const hz of frequencies) samples[i] += 0.2 * Math.sin(tau * hz * i / rate)
    }
    const result = analyze(samples, rate)
    assert.equal(result.key, key)
    assert.ok(result.confidence < 0.4, `${key}: ${result.confidence}`)
  }
})

test('separates a sustained chord from the underlying drum grid', () => {
  const rate = 22050
  const samples = drums(rate, 24, 126, 0.19)
  for (let i = 0; i < samples.length; i++) {
    const t = tau * i / rate
    samples[i] += 0.07 * (Math.sin(t * 220) + Math.sin(t * 261.63) + Math.sin(t * 329.63))
  }
  const result = analyze(samples, rate)
  assert.equal(result.bpm, 126)
  assert.ok(Math.abs(result.offset - 0.19) < 0.01)
  assert.equal(result.key, 'Am')
  assert.ok(result.confidence > 0.7)
})

test('reports low grid confidence for tempo drift, and no key for broadband clicks', () => {
  const rate = 22050
  const samples = new Float32Array(rate * 30)
  let time = 0.212
  for (let i = 0; time < 30; i++) {
    samples[Math.round(time * rate)] = 1
    time += 0.45 + i / 600
  }
  const result = analyze(samples, rate)
  assert.ok(result.confidence < 0.3)
  assert.equal(result.key, '—')
})

test('maps evenly spaced waveform triples to bass, mids and treble in time order', () => {
  const rate = 22050
  const samples = new Float32Array(rate * 3 + 37)
  const notes = [72, 740, 6100]
  for (let i = 0; i < rate * 3; i++) {
    samples[i] = 0.7 * Math.sin(tau * notes[Math.floor(i / rate)] * i / rate)
  }
  const { peaks } = analyze(samples, rate)
  assert.equal(peaks.length, 301 * 3)
  assert.ok(peaks.every(value => value >= 0 && value <= 1))
  assert.ok(Math.max(...peaks) > 0.95)
  for (let band = 0; band < 3; band++) {
    const bin = 3 * (50 + 100 * band)
    assert.ok(peaks[bin + band] > 3 * peaks[bin + (band + 1) % 3])
    assert.ok(peaks[bin + band] > 3 * peaks[bin + (band + 2) % 3])
  }
})

test('honors a supplied grid and key while measuring the level change and retaining quiet cues', () => {
  const rate = 12000
  const samples = new Float32Array(rate * 32)
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (i < 16 * rate ? 0.04 : 0.65) * Math.sin(tau * 440 * i / rate)
  }
  const result = analyze(samples, rate, { bpm: 120, key: 'F#m' })
  assert.equal(result.key, 'F#m')
  assert.equal(result.offset, 0)
  assert.equal(result.bpm, 120)
  assert.equal(result.confidence, 1)
  assert.deepEqual(result.phrases.map(phrase => phrase.time), [0, 8, 16, 24])
  const [intro, quiet, drop, outro] = result.phrases
  assert.ok(quiet.energy < result.energy && result.energy < drop.energy)
  assert.ok(drop.change > 0.7)
  assert.ok(intro.change < 0.05 && quiet.change < 0.05 && outro.change < 0.05)
  assert.ok(result.phrases.every(p => p.energy >= 0 && p.energy <= 1 && p.change >= 0 && p.change <= 1))
})

test('compares drum patterns independent of tempo and bar rotation', () => {
  const signature = (bpm: number, pattern: number[]) => analyze(
    drums(22050, 64 * 60 / bpm, bpm, 0, pattern), 22050, { bpm, key: 'A' },
  ).rhythm
  const straight = signature(120, [0, 1, 2, 3])
  const faster = signature(144, [0, 1, 2, 3])
  const syncopated = signature(120, [0, 1.5, 2.5, 3.5])
  const rotated = signature(120, [1, 2.5, 3.5, 0.5])
  const similarity = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i], 0)
  assert.equal(straight.length, 48)
  assert.ok(Math.abs(Math.hypot(...straight) - 1) < 1e-6)
  assert.ok(similarity(straight, faster) > 0.93)
  assert.ok(similarity(syncopated, rotated) > 0.99)
  assert.ok(similarity(straight, syncopated) < 0.65)
})

test('handles empty buffers and silence without spurious analysis', () => {
  for (const length of [0, 1, 22050 * 18]) {
    const result = analyze(new Float32Array(length), 22050)
    assert.equal(result.confidence, 0)
    assert.equal(result.energy, 0)
    assert.equal(result.key, '—')
    assert.ok(result.peaks.every(x => x === 0))
    assert.ok(result.rhythm.every(x => x === 0))
    assert.ok(result.phrases.every(x => x.energy === 0 && x.change === 0))
  }
  assert.throws(() => analyze(new Float32Array(), 0), RangeError)
})
