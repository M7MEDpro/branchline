/** One hand for everything: it leaves gently, settles slowly, and nothing bounces. A train doesn't. */
export const settle = { type: 'spring', stiffness: 340, damping: 36, mass: 0.9 } as const
export const quick = { duration: 0.18, ease: [0.2, 0, 0, 1] } as const
/** Out of a station, along, and slowing into the next. */
export const RAIL = [0.5, 0.05, 0.25, 1] as const
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
