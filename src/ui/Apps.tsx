import type { App as Which, Data, Effect } from '../engine/types.ts'
import { text } from '../engine/fill.ts'
import { CourierSwitch } from './bits.tsx'
import { ago, count } from './words.ts'
import { useNow, useYard } from './yard.tsx'

const TABS: [Which, string][] = [['mail', 'Outbox'], ['sheet', 'Sheets'], ['slack', 'Slack'], ['courier', 'Courier']]
/** Where the trial steps leave what they did. Nothing here goes to anybody. */
export function Apps({ tab }: { tab: Which }) {
  const { state } = useYard(), now = useNow(30_000), of = (a: Which) => state.effects.filter((e) => e.app === a), all = of(tab)
  return (
    <main className="page apps">
      <h1>Trial apps</h1><p className="lead">Emails, rows and messages land here instead of going to anybody, so you can see exactly what a line would do.</p>
      <nav className="tabs" aria-label="Trial apps">{TABS.map(([k, t]) => <a key={k} href={`#/apps/${k}`} aria-current={k === tab ? 'page' : undefined}>{t}<small>{of(k).length}</small></a>)}</nav>
      {tab === 'courier' && <section className="mood"><CourierSwitch /></section>}
      {!all.length ? <p className="empty">{tab === 'courier' ? 'No pickups booked yet.' : 'Nothing has landed here yet. Run a line and look again.'}</p>
        : tab === 'mail' ? <ul className="mails">{all.map((e) => <li key={e.key}><header><b>{text(e.data.subject)}</b><small>{ago(e.at, now)}</small></header><p className="to">To {text(e.data.to)}</p><p className="body">{text(e.data.text)}</p><From e={e} /></li>)}</ul>
          : tab === 'slack' ? <Channels all={all} now={now} /> : tab === 'sheet' ? <Sheets all={all} /> : <Table rows={all.map((e) => e.data)} name="Pickups" />}
    </main>
  )
}
const From = ({ e }: { e: Effect }) => { const { state } = useYard(), r = state.runs.find((x) => x.id === e.runId); return r ? <a className="from" href={`#/line/${r.lineId}/run/${r.id}`}>From {e.line}</a> : <span className="from">From {e.line}</span> }
function Channels({ all, now }: { all: Effect[]; now: number }) { const by = Map.groupBy(all, (e) => text(e.data.channel)); return <div className="channels">{[...by].map(([c, l]) => <section key={c}><h2>{c}</h2><ul>{l.map((e) => <li key={e.key}><i className="face" aria-hidden="true">B</i><div><b>Branchline</b> <small>{ago(e.at, now)}</small><p>{text(e.data.text)}</p><From e={e} /></div></li>)}</ul></section>)}</div> }
function Sheets({ all }: { all: Effect[] }) { const by = Map.groupBy(all, (e) => text(e.data.sheet)); return <>{[...by].map(([n, l]) => <Table key={n} name={n} rows={l.map((e) => e.data.cells as Data)} />)}</> }
function Table({ rows, name }: { rows: Data[]; name: string }) { const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]; return <section className="sheetbox"><h2>{name}<small>{count(rows.length, 'row')}</small></h2><div className="scroll" tabIndex={0} role="region" aria-label={name}><table><thead><tr>{cols.map((c) => <th key={c} scope="col">{c.replace(/^./, (x) => x.toUpperCase())}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} className={typeof r[c] === 'number' ? 'num' : ''}>{text(r[c])}</td>)}</tr>)}</tbody></table></div></section> }
