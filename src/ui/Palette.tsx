import { motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SPECS } from '../engine/kinds.ts'
import type { Kind } from '../engine/types.ts'
import type { Spot } from './geometry.ts'
import { KindIcon } from './icons.tsx'
import { quick } from './motion.ts'

const GROUPS = [['do', 'Do something'], ['steer', 'Decide, prepare or wait']] as const
/** The list of steps you can add, opened where you asked for it. */
export function Palette({ at, sheet, onPick, onClose }: { at: Spot; sheet: boolean; onPick(k: Kind): void; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null), back = useRef(document.activeElement as HTMLElement | null), [put, setPut] = useState<Spot>(at)
  useLayoutEffect(() => { const b = box.current!; if (!sheet) setPut({ x: Math.max(12, Math.min(at.x + 6, innerWidth - b.offsetWidth - 12)), y: Math.max(76, Math.min(at.y - 40, innerHeight - b.offsetHeight - 12)) }); b.querySelector('button')?.focus({ preventScroll: true }) }, [at.x, at.y, sheet])
  useEffect(() => { const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose() }; const t = setTimeout(() => addEventListener('pointerdown', away)); return () => { clearTimeout(t); removeEventListener('pointerdown', away) } }, [onClose])
  const keys = (e: React.KeyboardEvent) => { const all = [...box.current!.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement); if (e.key === 'Escape') { e.stopPropagation(); onClose(); back.current?.focus({ preventScroll: true }) } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]!.focus() } else if (e.key === 'Tab') { e.preventDefault(); onClose(); back.current?.focus({ preventScroll: true }) } }
  return (
    <motion.div className={`palette ${sheet ? 'sheet' : ''}`} ref={box} role="dialog" aria-label="Add a step" style={sheet ? {} : { left: put.x, top: put.y }} onKeyDown={keys} initial={sheet ? { y: '100%' } : { opacity: 0, scale: 0.97 }} animate={sheet ? { y: 0 } : { opacity: 1, scale: 1 }} exit={sheet ? { y: '100%' } : { opacity: 0, scale: 0.98 }} transition={sheet ? { duration: 0.32, ease: [0.2, 0, 0, 1] } : quick}>
      {GROUPS.map(([g, title]) => <section key={g}><h2>{title}</h2>{SPECS.filter((s) => s.group === g).map((s) => <button key={s.kind} type="button" onClick={() => onPick(s.kind)}><i className="tile"><KindIcon kind={s.kind} size={18} /></i><span><b>{s.title}</b><small>{s.about}</small></span></button>)}</section>)}
    </motion.div>
  )
}
