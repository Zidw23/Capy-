import Papa from 'papaparse'
import type { Meta } from './mix.ts'

export function parsePlaylist(text: string) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  const rows: { title: string; artist: string }[] = []
  const headers = Papa.parse<string[]>(lines[0] || '', { delimiter: ',' }).data[0] ?? []
  const title = headers.findIndex(v => /^(track name|name|title|track)$/i.test(v.trim()))
  if (title >= 0 && headers.length > 1) {
    const artist = headers.findIndex(v => /^artists?( name\(s\)| names?| \(s\))?$/i.test(v.trim()))
    const data = Papa.parse<string[]>(lines.join('\n'), { delimiter: ',' }).data.slice(1)
    for (const row of data) {
      if (row[title]?.trim()) rows.push({ title: row[title].trim(), artist: row[artist]?.split(';')[0].trim() || '' })
    }
  } else {
    for (const line of lines) {
      if (line.startsWith('#')) continue
      const name = line.split(/[\\/]/).at(-1)!.replace(/\.(mp3|m4a|aiff?|aac|ogg|wav|opus|flac|webm)$/i, '')
      const parts = name.split(/\s[-–—]\s/)
      const artist = parts.length > 1 ? parts.shift()! : ''
      rows.push({ title: parts.join(' - '), artist })
    }
  }
  return rows
}

const clean = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\p{M}\p{P}\p{S}\s]/gu, '')
export function matchPlaylist(text: string, tracks: Meta[]) {
  const matches: string[] = [], missing: string[] = []
  for (const { title, artist } of parsePlaylist(text)) {
    const song = clean(title)
    const performer = clean(artist)
    const match = tracks.find(t =>
      (clean(t.title) === song && (!performer || clean(t.artist).includes(performer))) ||
      (performer && clean(t.title) === performer + song) ||
      clean(t.file.split('/').at(-1)!.replace(/\.[^.]+$/, '')) === performer + song,
    )
    if (match) matches.push(match.id)
    else missing.push(artist ? `${artist} — ${title}` : title)
  }
  return { matches, missing }
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

export function exportPlaylist(tracks: Meta[]) {
  const text = Papa.unparse(tracks.map(t => ({ 'Track Name': t.title, 'Artist Name(s)': t.artist, File: t.file })), { escapeFormulae: true })
  download(new Blob([text], { type: 'text/csv;charset=utf-8;' }), 'pulse-set.csv')
}
