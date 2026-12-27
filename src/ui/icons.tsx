import { ArrowLeftRight, CalendarClock, Hash, Hourglass, Mail, MousePointerClick, PencilLine, Split, Table2, Webhook, type LucideIcon } from 'lucide-react'
import type { Kind, RunState, StopState } from '../engine/types.ts'

const ICON: Record<Kind, LucideIcon> = { hook: Webhook, clock: CalendarClock, hand: MousePointerClick, http: ArrowLeftRight, email: Mail, sheet: Table2, slack: Hash, if: Split, set: PencilLine, wait: Hourglass }
export function KindIcon({ kind, size = 20 }: { kind: Kind; size?: number }) { const I = ICON[kind]; return <I size={size} strokeWidth={2} aria-hidden="true" /> }
/** Red, amber, green, or dark. The words beside it say the same, for whoever doesn't see the colour. */
export const Signal = ({ state }: { state: StopState | RunState }) => <span className={`signal ${state}`} aria-hidden="true" />
export const Mark = () => <svg className="mark" viewBox="0 0 64 40" width="40" height="25" aria-hidden="true"><path d="M4 30h14c10 0 10-20 20-20h10" fill="none" stroke="#8F86E0" strokeWidth="7" /><path d="M4 30h56" fill="none" stroke="#fff" strokeWidth="7" /><circle cx="50" cy="10" r="7" fill="#5AD79B" /></svg>
