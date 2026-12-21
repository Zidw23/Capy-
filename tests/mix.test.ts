import assert from 'node:assert/strict'
import test from 'node:test'
import { affinity, beat, camelot, envelope, fitPlan, recommend, snap, styles } from '../src/mix.ts'
import type { Example, Style, Track } from '../src/mix.ts'
import { matchPlaylist } from '../src/playlist.ts'

function track(id: string, bpm = 120, key = 'Am', energy = 0.7): Track {
  const duration = 64 * 240 / bpm
  return {
    id, duration, bpm, key, energy, offset: 0, confidence: 1, artist: 'Kairo', title: id, genre: 'House',
    file: id + '.mp3', peaks: new Float32Array(), rhythm: [1, 0, 0, 1],
    phrases: Array.from({ length: 16 }, (_, i) => ({ time: duration * i / 16, energy, change: i === 12 ? 0.9 : 0 })),
  }
}

test('original pair trades the low end over the last eight bars, starting at beat 224', () => {
  const a = track('demo1', 124), b = track('demo2', 126)
  const { plan } = recommend(a, b, [], {})
  assert.equal(plan.style, 'Bass swap')
  assert.equal(plan.bars, 8)
  assert.equal(plan.into, 0)
  assert.ok(Math.abs(plan.out / beat(a) - 224) < 1e-6)
  assert.equal(envelope(plan.style, 0.5).bassB, 0)
  assert.equal(envelope(plan.style, 0.5).bassA, -24)
})

test('local cue ranking favors a late phrase change, compatible keys and groove', () => {
  const a = track('a'), b = track('b', 122, 'Dm'), c = track('c', 151, 'F#m')
  const { plan } = recommend(a, b, [], {})
  assert.equal(plan.out, 96)
  assert.ok(b.phrases.some(p => p.time === plan.into))
  assert.ok(affinity(a, b).score > affinity(a, c).score)
  assert.equal(recommend(a, c, [], {}).plan.style, 'Echo drop')
  assert.equal(camelot('Abm'), '1A')
  assert.equal(camelot('C'), '8B')
})

test('a saved pair reuses exact edits, but similar pairs inherit only style and length', () => {
  const a = track('a'), b = track('b', 123), c = track('c', 124)
  const ex: Example = { style: 'Power cut', bars: 2, out: 43, into: 27, from: 'a', to: 'b', at: 1 }
  const original = recommend(a, b, [ex], { a, b, c })
  assert.equal(original.plan.into, 27)
  assert.equal(original.plan.out, 43)
  const related = recommend(a, c, [ex], { a, b, c })
  assert.equal(related.plan.style, 'Power cut')
  assert.equal(related.plan.bars, 2)
  assert.notEqual(related.plan.into, 27)
  assert.notEqual(related.plan.out, 43)
  assert.notEqual(recommend(a, track('d', 154, 'G'), [ex], { a, b }).plan.style, 'Power cut')
})

test('editing length and grid constrains cues to valid audio', () => {
  const a = track('a'), b = { ...track('b'), duration: 9, offset: 0.15 }
  const x = fitPlan({ bars: 32, out: 5000, into: 10, style: 'Filter sweep' }, a, b)
  assert.equal(x.bars, 4)
  assert.ok(x.out + x.bars * 4 * beat(a) <= a.duration)
  assert.ok(x.into + x.bars * 4 * beat(b) <= b.duration)
  assert.equal(snap(b, x.into), x.into)
})

test('every mix style stays in range and finishes on the incoming channel', () => {
  for (const style of Object.keys(styles) as Style[]) {
    assert.equal(envelope(style, 0).blend, 0)
    assert.equal(envelope(style, 1).blend, 1)
    for (let i = 0; i < 256; i++) {
      const { blend } = envelope(style, i / 256)
      assert.ok(blend >= 0 && blend <= 1)
      const power = Math.cos(blend * Math.PI / 2) ** 2 + Math.sin(blend * Math.PI / 2) ** 2
      assert.ok(Math.abs(1 - power) < 1e-9)
    }
  }
})

test('playlist matching preserves order, duplicates, accents, CSV quotes and missing tracks', () => {
  const tracks = [{ ...track('track1'), title: 'Aquí, ahora', artist: 'Río Duo' }, track('Sol')]
  const csv = 'Track URI,Track Name,Artist Name(s)\r\n1,"Aqui, ahora",Rio Duo;Kai\r\n2,Sol,Kairo\r\n3,Missing,Someone'
  assert.deepEqual(matchPlaylist(csv, tracks), { matches: ['track1', 'Sol'], missing: ['Someone — Missing'] })
  assert.deepEqual(matchPlaylist('#EXTM3U\n#EXTINF:90,Sol\nmusic/Sol.mp3\nKairo - Sol', tracks),
    { matches: ['Sol', 'Sol'], missing: [] })
})
