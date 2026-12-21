import { delMany, get, keys, set, setMany } from 'idb-keyval'
import type { Analysis } from './analysis.ts'
import type { Meta, Track } from './mix.ts'

const trackPrefix = 'track:1:'
const filePrefix = 'file:'

export async function restoreLibrary() {
  const resp = await fetch('/audio/catalog.json')
  if (!resp.ok) throw new Error('Demo catalog unavailable')
  const demos: Meta[] = await resp.json()
  const saved = (await keys<string>().catch(() => [] as string[])).filter(k => k.startsWith(trackPrefix + 'local:'))
  const local = await Promise.all(saved.map(k => get<Track>(k)))
  return { demos, local: local.filter((t): t is Track => !!t) }
}

async function describeFile(file: File, id: string): Promise<Meta> {
  const parts = file.name.replace(/\.[^.]*$/, '').split(/\s[-–—]\s/)
  const artist = parts.length > 1 ? parts.shift()! : 'Local file'
  const meta: Meta = { id, title: parts.join(' - '), artist, genre: '', file: file.name }
  try {
    const { parseBlob } = await import('music-metadata')
    const { common } = await parseBlob(file, { duration: false })
    meta.title = common.title || meta.title
    meta.artist = common.artist || meta.artist
    meta.genre = common.genres?.[0] || ''
    const pic = common.picture?.[0]
    if (pic) {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(pic.data)], { type: pic.format }))
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 144
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0, 144, 144)
      meta.art = canvas.toDataURL('image/jpeg', 0.86)
      bitmap.close()
    }
  } catch {
    return meta
  }
  return meta
}

function analyzeBuffer(buffer: AudioBuffer, meta: Meta) {
  const pcm = buffer.getChannelData(0).slice()
  if (buffer.numberOfChannels > 1) {
    const right = buffer.getChannelData(1)
    for (let i = 0; i < pcm.length; i++) pcm[i] = (pcm[i] + right[i]) * 0.5
  }
  const known = meta.bpm ? { bpm: meta.bpm, key: meta.key } : undefined
  const worker = new Worker(new URL('./analyze.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<Analysis>((resolve, reject) => {
    worker.onmessage = e => resolve(e.data)
    worker.onerror = reject
    worker.postMessage({ samples: pcm, rate: buffer.sampleRate, known }, [pcm.buffer])
  }).finally(() => worker.terminate())
}

export class Crate {
  readonly tracks: Record<string, Track> = {}
  private buffers = new Map<string, Promise<AudioBuffer>>()
  private volatile = new Map<string, File>()
  private ctx: AudioContext
  private failed: () => void

  constructor(ctx: AudioContext, onStorageFailure: () => void) {
    this.ctx = ctx
    this.failed = onStorageFailure
  }

  async decode(meta: Meta, source?: File) {
    const existing = this.buffers.get(meta.id)
    if (existing) return existing
    const pending = (async () => {
      const file = source ?? this.volatile.get(meta.id)
      const data = file ?? (meta.id.startsWith('local:') ? await get<File>(filePrefix + meta.id) : await fetch(meta.file))
      if (!data) throw new Error('Missing file')
      const buffer = await this.ctx.decodeAudioData(await data.arrayBuffer())
      if (buffer.duration < 1) throw new Error('Audio too short')
      return buffer
    })()
    this.buffers.set(meta.id, pending)
    if (this.buffers.size > 2) this.buffers.delete(this.buffers.keys().next().value!)
    try {
      return await pending
    } catch (error) {
      this.buffers.delete(meta.id)
      throw error
    }
  }

  async index(meta: Meta, file?: File) {
    const saved = await get<Track>(trackPrefix + meta.id).catch(() => undefined)
    if (saved) return this.tracks[meta.id] = saved
    const buffer = await this.decode(meta, file)
    const analysis = await analyzeBuffer(buffer, meta)
    const track = { ...meta, ...analysis, duration: buffer.duration }
    this.tracks[meta.id] = track
    const values: [string, Track | File][] = [[trackPrefix + meta.id, track]]
    if (file) values.push([filePrefix + meta.id, file])
    try {
      await setMany(values)
    } catch {
      if (file) this.volatile.set(meta.id, file)
      this.failed()
    }
    return track
  }

  async add(file: File) {
    const id = `local:${file.name}:${file.size}:${file.lastModified}`
    if (this.tracks[id]) return this.tracks[id]
    return this.index(await describeFile(file, id), file)
  }

  async remove(id: string) {
    await delMany([trackPrefix + id, filePrefix + id])
    this.buffers.delete(id)
    this.volatile.delete(id)
    delete this.tracks[id]
  }

  update(track: Track) {
    set(trackPrefix + track.id, track).catch(this.failed)
  }
}
