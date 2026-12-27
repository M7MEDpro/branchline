import { animate, useMotionValue } from 'motion/react'
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import type { Spot } from './geometry.ts'
import { calm } from './motion.ts'

const MIN = 0.35, MAX = 1.6, clamp = (k: number, a = MIN, b = MAX) => Math.min(b, Math.max(a, k))
/** Where you are looking on the canvas: drag to move, pinch or Ctrl and the wheel to come closer. */
export function useView(ref: RefObject<HTMLElement | null>) {
  const x = useMotionValue(0), y = useMotionValue(0), k = useMotionValue(1), going = useRef<{ stop(): void }[]>([])
  const stop = useCallback(() => { going.current.forEach((g) => g.stop()); going.current = [] }, [])
  const to = useCallback((nx: number, ny: number, nk: number, slow = true) => {
    stop()
    if (!slow || calm()) { x.set(nx); y.set(ny); k.set(nk); return }
    const o = { duration: 0.5, ease: [0.3, 0, 0.1, 1] as const }
    going.current = [animate(x, nx, o), animate(y, ny, o), animate(k, nk, o)]
  }, [k, stop, x, y])
  const zoom = useCallback((by: number, cx?: number, cy?: number, slow = true) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return
    const px = cx ?? r.width / 2, py = cy ?? r.height / 2, nk = clamp(k.get() * by), f = nk / k.get()
    to(px - (px - x.get()) * f, py - (py - y.get()) * f, nk, slow)
  }, [k, ref, to, x, y])
  /** All of it, if it can still be read. Otherwise the start of it. */
  const fit = useCallback((b: { x: number; y: number; w: number; h: number }, slow = true, least = 0.7) => {
    const r = ref.current?.getBoundingClientRect(); if (!r || !r.width) return
    const pad = r.width < 720 ? 20 : 48, nk = clamp(Math.min((r.width - pad * 2) / b.w, (r.height - pad * 2 - 20) / b.h), least, 1)
    const put = (size: number, view: number, from: number) => (size * nk <= view - pad ? (view - size * nk) / 2 - from * nk : pad - from * nk)
    to(put(b.w, r.width, b.x), put(b.h, r.height, b.y), nk, slow)
  }, [ref, to])
  /** Brings a spot into sight, moving no more than it has to. */
  const reveal = useCallback((s: Spot, w: number, h: number, under = 0) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return
    const pad = Math.min(56, r.width / 12, (r.height * (1 - under) - h * k.get()) / 2), z = k.get(), l = s.x * z + x.get(), t = s.y * z + y.get(), shift = (a: number, size: number, view: number) => (a < pad ? pad - a : a + size * z > view - pad ? view - pad - a - size * z : 0)
    const dx = shift(l, w, r.width), dy = shift(t, h, r.height * (1 - under))
    if (dx || dy) to(x.get() + dx, y.get() + dy, z)
  }, [k, ref, to, x, y])
  const world = useCallback((cx: number, cy: number): Spot => { const r = ref.current!.getBoundingClientRect(); return { x: (cx - r.left - x.get()) / k.get(), y: (cy - r.top - y.get()) / k.get() } }, [k, ref, x, y])

  useEffect(() => {
    const el = ref.current; if (!el) return
    const wheel = (e: WheelEvent) => { e.preventDefault(); stop(); const r = el.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0035)), e.clientX - r.left, e.clientY - r.top, false); else { const f = e.deltaMode ? 24 : 1; x.set(x.get() - (e.shiftKey ? e.deltaY : e.deltaX) * f); y.set(y.get() - (e.shiftKey ? 0 : e.deltaY) * f) } }
    const down = new Map<number, Spot>(); let apart = 0
    const press = (e: PointerEvent) => { if ((e.target as Element).closest('[data-hold]') || (e.button !== 0 && e.button !== 1)) return; stop(); down.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId); apart = 0; el.dataset.moving = 'true' }
    const move = (e: PointerEvent) => {
      const was = down.get(e.pointerId); if (!was) return
      const now = { x: e.clientX, y: e.clientY }, share = down.size
      x.set(x.get() + (now.x - was.x) / share); y.set(y.get() + (now.y - was.y) / share); down.set(e.pointerId, now)
      if (share === 2) { const [a, b] = [...down.values()] as [Spot, Spot], d = Math.hypot(a.x - b.x, a.y - b.y), r = el.getBoundingClientRect(); if (apart) zoom(d / apart, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, false); apart = d }
    }
    const up = (e: PointerEvent) => { down.delete(e.pointerId); apart = 0; if (!down.size) delete el.dataset.moving }
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', press); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', press); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
  }, [ref, stop, x, y, zoom])
  return { x, y, k, fit, zoom, reveal, world }
}
