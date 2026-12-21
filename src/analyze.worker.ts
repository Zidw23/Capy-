import { analyze } from './analysis.ts'

self.onmessage = ({ data: { samples, rate, known } }) => {
  const analysis = analyze(samples, rate, known)
  self.postMessage(analysis, { transfer: [analysis.peaks.buffer] })
}
