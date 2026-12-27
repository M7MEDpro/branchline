import { Check, Copy } from 'lucide-react'
import { motion } from 'motion/react'
import { useId, useState } from 'react'
import type { Mood } from '../engine/practice.ts'
import { settle } from './motion.ts'
import { useYard } from './yard.tsx'

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange(v: boolean): void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!on)}><motion.span animate={{ x: on ? 20 : 0 }} initial={false} transition={settle} /></button>
}
export function Pick<T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T; onChange(v: T): void; label: string }) {
  const id = useId()
  return <div className="pick" role="radiogroup" aria-label={label}>{options.map(([k, t]) => <label key={k} className={k === value ? 'on' : ''}><input type="radio" name={id} checked={k === value} onChange={() => onChange(k)} />{k === value && <motion.i layoutId={id} transition={settle} />}<span>{t}</span></label>)}</div>
}
export function CopyLine({ text, label }: { text: string; label: string }) {
  const [done, set] = useState(false)
  return <div className="copy"><code>{text}</code><button type="button" aria-label={label} onClick={() => { void navigator.clipboard?.writeText(text).then(() => { set(true); setTimeout(() => set(false), 1600) }, () => {}) }}>{done ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}</button><span className="hidden" aria-live="polite">{done ? 'Copied' : ''}</span></div>
}
export const MOODS: [Mood, string, string][] = [['well', 'Working', 'It books the pickup and answers.'], ['down', 'Down', 'It answers 503 and books nothing.'], ['cuts', 'Cuts out', 'It books the pickup, then the connection drops before the answer.']]
/** Breaks the practice courier on purpose, to see what a line does about it. */
export function CourierSwitch() { const { yard, state } = useYard(); return <div className="courier"><p className="label">The practice courier</p><Pick label="The practice courier" options={MOODS.map(([k, t]) => [k, t])} value={state.mood} onChange={(m) => void yard.mood(m)} /><p className="hint">{MOODS.find((m) => m[0] === state.mood)![2]}</p></div> }
