import { useLayoutEffect, useRef } from 'react'
import { hole, pieces } from '../engine/fill.ts'
import { label } from './words.ts'

export interface SlotHand { put(step: string, path: string): void }
function chip(step: string, path: string, from: string | null) { const e = document.createElement('span'); e.contentEditable = 'false'; e.className = `chip ${from ? '' : 'lost'}`; e.dataset.hole = hole(step, path); e.textContent = label(path); e.title = from ? `From “${from}”` : 'This step isn’t before this one any more'; return e }
const read = (n: Node): string => [...n.childNodes].map((c, i) => (c instanceof HTMLElement ? c.dataset.hole ?? (c.tagName === 'BR' ? (c === n.lastChild ? '' : '\n') : (i ? '\n' : '') + read(c)) : c.textContent ?? '')).join('').replace(/\u200b/g, '')

/** A text box where data from earlier steps sits as a chip you can't misspell. */
export function Slot({ id, value, long, names, onChange, onHold, placeholder, describedBy, labelledBy }: { id: string; value: string; long?: boolean; names: Record<string, string>; onChange(v: string): void; onHold(h: SlotHand): void; placeholder?: string; describedBy?: string; labelledBy: string }) {
  const el = useRef<HTMLDivElement>(null), said = useRef<string | null>(null), spot = useRef<Range | null>(null), known = Object.entries(names).flat().join('|')
  useLayoutEffect(() => {
    if (said.current === value && el.current!.dataset.known === known) return
    el.current!.replaceChildren(...pieces(value).map((p) => (typeof p === 'string' ? document.createTextNode(p) : chip(p.step, p.path, names[p.step] ?? null)))); el.current!.dataset.known = known; said.current = value; spot.current = null
  }, [value, known])
  const tell = () => { const v = read(el.current!).replace(/\n$/, long ? '\n' : ''); if (!v) el.current!.replaceChildren(); said.current = v; onChange(v) }
  const keep = () => { const s = getSelection(); if (s?.rangeCount && el.current!.contains(s.getRangeAt(0).startContainer)) spot.current = s.getRangeAt(0).cloneRange() }
  const put = (step: string, path: string) => {
    const box = el.current!, c = chip(step, path, names[step] ?? null); let r = spot.current
    if (!r || !box.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(box); r.collapse(false) }
    r.deleteContents(); r.insertNode(c)
    const after = document.createRange(); after.setStartAfter(c); after.collapse(true); spot.current = after
    box.focus({ preventScroll: true }); const s = getSelection(); s?.removeAllRanges(); s?.addRange(after); tell()
  }
  return <div ref={el} id={id} className={`slot ${long ? 'long' : ''}`} contentEditable="plaintext-only" suppressContentEditableWarning role="textbox" aria-multiline={!!long} aria-labelledby={labelledBy} aria-describedby={describedBy} data-placeholder={placeholder} spellCheck={false} onFocus={() => onHold({ put })} onInput={() => { keep(); tell() }} onKeyUp={keep} onPointerUp={() => setTimeout(keep)} onBlur={keep} onKeyDown={(e) => { if (e.key === 'Enter' && !long) e.preventDefault() }} onPaste={(e) => { if (long) return; e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' ')) }} />
}
