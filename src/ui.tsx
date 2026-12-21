import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { clamp } from './mix.ts'
import type { Track } from './mix.ts'
import { Station } from './station.ts'

export const dj = new Station()
export const vars = (values: Record<string, string | number>) => values as CSSProperties
export const padColors = ['#fd646c', '#ffbd55', '#44e5ae', '#56bdff', '#b994ff', '#fc74be', '#c9ef59', '#ff854b']

export function useFrame(update: () => void, fps = 60) {
  const callback = useRef(update)
  useLayoutEffect(() => { callback.current = update })
  useEffect(() => {
    let raf = 0, last = 0
    const frame = (time: number) => {
      if (time - last >= 1000 / fps - 1) {
        last = time
        callback.current()
      }
      raf = requestAnimationFrame(frame)
    }
    frame(performance.now())
    return () => cancelAnimationFrame(raf)
  }, [fps])
}

export function drag(e: ReactPointerEvent<HTMLElement>, move: (event: PointerEvent) => void, end?: () => void) {
  if (e.button !== 0) return
  const el = e.currentTarget
  el.setPointerCapture(e.pointerId)
  const stop = () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('lostpointercapture', stop)
    end?.()
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('lostpointercapture', stop)
}

export function Dial({ value, label, change, reset = 0, unipolar = false, caption }: {
  value: number; label: string; change: (v: number) => void; reset?: number; unipolar?: boolean; caption?: string
}) {
  const [active, set] = useState(false)
  const min = unipolar ? 0 : -1
  const fraction = (value - min) / (1 - min)
  const start = unipolar ? 0 : 0.5
  const startAngle = Math.min(start, fraction) * 270
  const endAngle = Math.max(start, fraction) * 270
  const step = (v: number) => change(clamp(v, min, 1))
  const text = caption ?? `${Math.round(value * 100)}%`
  return <button className={`dial ${active ? 'turning' : ''}`} role="slider" aria-label={label} title={`${label}: ${text} · Drag, double-click to reset`}
    aria-valuemin={min} aria-valuemax={1} aria-valuenow={+value.toFixed(2)} aria-valuetext={text}
    onPointerDown={e => {
      if (e.button) return
      set(true)
      drag(e, ev => step(value + (e.clientY - ev.clientY + ev.clientX - e.clientX) / (ev.shiftKey ? 550 : 93)), () => set(false))
    }}
    onKeyDown={e => {
      if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        step(value + (['ArrowUp', 'ArrowRight'].includes(e.key) ? 0.04 : -0.04))
      } else if (e.key === 'Home') change(reset)
    }}
    onDoubleClick={() => change(reset)}
    style={vars({ '--angle': `${fraction * 270 - 135}deg`, '--start': `${startAngle}deg`, '--end': `${endAngle}deg` })}>
    <span className="dial-ring" />
    <span className="dial-cap"><i /></span>
    {active && <span className="control-value">{text}</span>}
  </button>
}

export function Fader({ v, label, change, vertical, reset, live }: {
  v: number; label: string; change: (value: number) => void; vertical?: boolean; reset: number; live?: () => number
}) {
  const [active, set] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    ref.current?.style.setProperty('--v', `${(live ? live() : v) * 100}%`)
  }, [v, live])
  useFrame(() => {
    if (live) ref.current?.style.setProperty('--v', `${live() * 100}%`)
  }, live ? 30 : 2)
  return <div ref={ref} role="slider" aria-label={label} aria-orientation={vertical ? 'vertical' : 'horizontal'}
    aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100} tabIndex={0}
    className={`fader ${vertical ? 'vertical' : ''} ${active ? 'active' : ''}`} style={vars({ '--v': `${v * 100}%` })}
    title={`${label} · Double-click to reset`} onDoubleClick={() => change(reset)}
    onPointerDown={e => {
      if (e.button) return
      set(true)
      const rect = e.currentTarget.getBoundingClientRect()
      const update = (ev: PointerEvent) => change(clamp(vertical ?
        1 - (ev.clientY - rect.top) / rect.height : (ev.clientX - rect.left) / rect.width))
      update(e.nativeEvent)
      drag(e, update, () => set(false))
    }} onKeyDown={e => {
      if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        change(clamp(v + (['ArrowUp', 'ArrowRight'].includes(e.key) ? 0.01 : -0.01)))
      } else if (e.key === 'Home') change(reset)
    }}>
    <span className="slot" /><span className="fader-cap"><b /></span>
  </div>
}

export function Meter({ level, horizontal }: { level: () => number; horizontal?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useFrame(() => {
    const percent = 100 - Math.round(level() * 20) * 5
    if (ref.current) ref.current.style.clipPath = horizontal ? `inset(0 ${percent}% 0 0)` : `inset(${percent}% 0 0 0)`
  }, 30)
  return <span className={`meter ${horizontal ? 'horizontal' : ''}`}><span ref={ref} /></span>
}

const palettes = [
  ['#016883','#83fbef','#edffb7','#064948','#00181e'],
  ['#be2430','#ff852a','#fff4bb','#9a271d','#210f20'],
  ['#5328ad','#cc66f7','#ffbdff','#45168c','#101433'],
  ['#f15c70','#ffcda4','#fff3c7','#e75654','#381c46'],
  ['#1392b5','#d8f579','#fff0bd','#1e6561','#051d1a'],
  ['#1732a2','#45b7ff','#eee4ff','#1f53ad','#101831'],
  ['#a40041','#fb446e','#ffb892','#811342','#210b2e'],
]
function paintCover(canvas: HTMLCanvasElement, seed: number) {
  const ctx = canvas.getContext('2d')!
  const [sky, horizon, sun, mid, shadow] = palettes[seed % palettes.length]
  const gradient = ctx.createLinearGradient(0, 0, 0, 120)
  gradient.addColorStop(0, sky)
  gradient.addColorStop(0.68, horizon)
  gradient.addColorStop(1, shadow)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 120, 120)
  const x = 75 - seed * 29 % 38
  ctx.fillStyle = sun
  ctx.beginPath()
  ctx.arc(x, 50, 23 + seed % 4 * 5, 0, Math.PI * 2)
  ctx.fill()
  let state = seed + 190
  const rand = () => ((state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 2 ** 32)
  if (seed % 3 === 2) {
    for (let i = 0; i < 15; i++) {
      ctx.strokeStyle = i % 2 ? sun : shadow
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.ellipse(60, 72 + i * 5, 64, 24, -0.6, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else {
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = j === 0 ? mid : shadow
      ctx.globalAlpha = j === 1 ? 0.48 : 1
      ctx.beginPath()
      ctx.moveTo(-1, 120)
      let change = 0
      for (let i = 0; i <= 120; i++) {
        change = 0.95 * change + rand() * 4 - 2
        const y = 66 + j * 15 + 13 * Math.sin(i * 0.055 + seed + j * 3) + change
        ctx.lineTo(i, y)
      }
      ctx.lineTo(120, 120)
      ctx.fill()
    }
    if (seed % 3 === 0) {
      ctx.strokeStyle = shadow
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.moveTo(6, 124)
      ctx.quadraticCurveTo(10, 40, 34, 25)
      ctx.stroke()
      for (let i = 0; i < 11; i++) {
        const a = 2 * Math.PI * i / 11
        ctx.beginPath()
        ctx.moveTo(34, 25)
        const x1 = 34 + 38 * Math.cos(a), y1 = 25 + 20 * Math.sin(a)
        ctx.quadraticCurveTo(x1, y1 - 10, x1, y1 + 13)
        ctx.quadraticCurveTo(x1 - 5, y1, 34, 30)
        ctx.fill()
      }
    }
  }
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#ffffff1b' : '#0000001b'
    ctx.fillRect(rand() * 120, rand() * 120, 1, 1)
  }
}

export function Cover({ track }: { track?: Track }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (!track || !ref.current) return
    const seed = track.id.startsWith('demo') ? Number(track.id.slice(4)) - 1 :
      [...track.title].reduce((sum, c) => sum + c.charCodeAt(0), 0)
    paintCover(ref.current, seed)
  }, [track])
  if (track?.art) return <img className="art" src={track.art} alt="" draggable="false" />
  return <canvas className="art" width="120" height="120" ref={ref} aria-hidden />
}

export function Switch({ value, change, label }: { value: boolean; change: (v: boolean) => void; label: string }) {
  return <button className="switch-label" role="switch" aria-checked={value} onClick={() => change(!value)}>
    {label}<span className="switch-track"><i /></span>
  </button>
}

export function Select({ label, children, value, change, disabled }: {
  label: string; children: ReactNode; value: string | number; change: (v: string) => void; disabled?: boolean
}) {
  return <label className="select"><select aria-label={label} disabled={disabled} value={value} onChange={e => change(e.target.value)}>
    {children}
  </select><ChevronDown size={14} /></label>
}

export function Modal({ title, children, close, icon }: { title: string; children: ReactNode; close: () => void; icon?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} onCancel={close} onClick={e => { if (e.target === ref.current) close() }} aria-label={title}>
    <div className="modal-content">
      <header><h2>{icon}{title}</h2><button title="Close" onClick={close}><X size={20} /></button></header>
      {children}
    </div>
  </dialog>
}
