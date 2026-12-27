import { useEffect } from 'react'
import type { App as Which } from '../engine/types.ts'
import { Apps } from './Apps.tsx'
import { Editor, unsaved } from './Editor.tsx'
import { Mark } from './icons.tsx'
import { Lines } from './Lines.tsx'
import { useRoute, useYard } from './yard.tsx'

export function App() {
  const [a, b, c, e] = useRoute(), { state } = useYard()
  const title = a === 'line' ? state.lines.find((l) => l.id === b)?.name : a === 'apps' ? 'Trial apps' : 'Lines'
  useEffect(() => { document.title = title ? `${title} | Branchline` : 'Branchline' }, [title])
  useEffect(() => { const f = (x: BeforeUnloadEvent) => { if (unsaved()) x.preventDefault() }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f) }, [])
  return (
    <>
      <header className="head"><a href="#/" className="logo"><Mark />Branchline</a><nav aria-label="Main"><a href="#/" aria-current={a === undefined || a === 'line' ? 'page' : undefined}>Lines</a><a href="#/apps/mail" aria-current={a === 'apps' ? 'page' : undefined}>Trial apps</a></nav></header>
      {a === 'line' && b ? <Editor key={b} id={b} runId={c === 'run' ? e : undefined} first={c === 'step' ? e : undefined} /> : a === 'apps' ? <Apps tab={(['mail', 'sheet', 'slack', 'courier'].includes(b ?? '') ? b : 'mail') as Which} /> : <Lines />}
    </>
  )
}
