import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, enc, query, useData, type ClaimType, type Evidence, type Family, type Mode, type Page, type Search } from './api'

export const tiers: Record<string,string> = { core:'核心', reserve:'储备', candidate:'候选' }
export const levels = { direct:'直接参与', network:'网络关联', temporal:'时间重叠' }
export const modes: Record<Mode,string> = { evidence:'考据', inference:'推演', fiction:'架空' }
export const labels: Record<ClaimType,string> = { fact:'有据', inference:'推测', fiction:'虚构' }
export const quotes: Record<string,string> = { direct:'原文', paraphrase:'节要 / 转述', chronology:'年谱条目' }

export function number(value?: number | null) { return value == null ? '—' : value.toLocaleString('zh-CN') }
export function percent(value?: number | null) { return value == null ? '缺失' : (value * 100).toFixed(1) + '%' }
export function years(start?: number | null, end?: number | null) {
  if (start == null && end == null) return '时间未详'
  if (start === end) return String(start)
  return (start ?? '起年未详') + '—' + (end ?? '止年未详')
}
export function familyHref(id: string) { return '/families/' + enc(id) }
export function eventHref(id: string) { return '/events/' + enc(id) }

export function Breadcrumb({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="breadcrumb" to={to}>‹ {children}</Link>
}
export function Head({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1>{lead && <p>{lead}</p>}</div>
    {children && <div className="actions">{children}</div>}</header>
}
export function Guide({ title = '使用方法', steps, example, open = false, children }: {
  title?: string; steps: ReactNode[]; example?: ReactNode; open?: boolean; children?: ReactNode
}) {
  return <details className="paper guide" open={open}><summary>{title}</summary>
    <ol>{steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
    {example && <div className="guide-example"><span>示例</span><p>{example}</p></div>}
    {children}
  </details>
}
export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <section className="section"><div className="section-head"><h2>{title}</h2>{action}</div>{children}</section>
}
export function Warnings({ items }: { items?: string[] }) {
  return items?.length ? <aside className="notice">{items.map(item => <p key={item}>{item}</p>)}</aside> : null
}
export function Empty({ children = '没有符合条件的记录。' }: { children?: ReactNode }) {
  return <div className="empty">{children}</div>
}
export function Data<T>({ state, children }: { state: ReturnType<typeof useData<T>>; children: (value: T) => ReactNode }) {
  if (state.error) return <div className="empty" role="alert"><p>{state.error}</p><button onClick={state.retry}>重试</button></div>
  if (state.loading) return <div className="empty" role="status">正在读取档案…</div>
  return state.value === undefined ? null : children(state.value)
}
export function Tag({ value, children }: { value?: string; children: ReactNode }) {
  return <span className={'tag ' + (value ?? '')}>{children}</span>
}
export function Tier({ family }: { family: Pick<Family,'tier'> }) {
  return family.tier ? <Tag value={family.tier}>{tiers[family.tier] ?? family.tier}</Tag> : null
}
export function Metrics({ items }: { items: [string, ReactNode][] }) {
  return <dl className="metrics">{items.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}
export type Column<T> = [string,(item: T) => ReactNode]
export function Table<T>({ items, columns, itemKey }: { items: T[]; columns: Column<T>[]; itemKey: (item: T, index: number) => string|number }) {
  return items.length ? <div className="table-scroll" tabIndex={0}><table><thead><tr>{columns.map(([label]) => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{items.map((item,i) => <tr key={itemKey(item,i)}>{columns.map(([label,render]) => <td key={label}>{render(item)}</td>)}</tr>)}</tbody>
  </table></div> : <Empty/>
}
export function Pager<T>({ data, onPage }: { data: Page<T>; onPage: (n: number) => void }) {
  const last = Math.max(1, Math.ceil(data.total / data.page_size))
  return <div className="pager"><span>共 {number(data.total)} 条 · {data.page} / {last} 页</span>
    <button disabled={data.page <= 1} onClick={() => onPage(data.page-1)}>上一页</button>
    <button disabled={data.page >= last} onClick={() => onPage(data.page+1)}>下一页</button></div>
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}
export function Bars({ items, percentValues = false }: { items: { label: string; count: number | null }[]; percentValues?: boolean }) {
  const max = Math.max(1, ...items.map(item => item.count ?? 0))
  return <ul className="bars">{items.map(({ label, count }) => <li key={label} title={label + ' · ' + (percentValues ? percent(count) : number(count))}>
    <span>{label}</span><span className="bar-track" aria-hidden="true"><span style={{ width: ((count ?? 0) / max * 100) + '%' }}/></span>
    <b>{percentValues ? percent(count) : number(count)}</b></li>)}</ul>
}
export const EvidenceContext = createContext<(id: number | string) => void>(() => undefined)
export function Ref({ id }: { id: number | string }) {
  const open = useContext(EvidenceContext)
  return <button className="cite" onClick={() => open(id)} aria-label={'查看证据 E' + id}>E{id}</button>
}
export function EvidenceItems({ items }: { items: Evidence[] }) {
  return items.length ? <div className="stack">{items.map(e => <article className="paper evidence" key={e.evidence_id}>
    <div className="line"><Tag>{quotes[e.quote_type] ?? e.quote_type}</Tag><Ref id={e.evidence_id}/></div>
    <h3>{e.source_title}</h3><p className="muted">{[e.chapter,e.year].filter(Boolean).join(' · ')}</p>
    {e.quote && <blockquote>{e.quote}</blockquote>}
  </article>)}</div> : <Empty>未找到已收录的文本证据。</Empty>
}
export function EvidenceRail({ id, onClose }: { id: string; onClose: () => void }) {
  const state = useData<Evidence>('/evidence/' + enc(id))
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown',escape)
    return () => document.removeEventListener('keydown',escape)
  }, [onClose])
  return <aside className="evidence-rail" aria-label="证据侧栏"><header><h2>证据 E{id}</h2><button autoFocus onClick={onClose} aria-label="关闭证据侧栏">×</button></header>
    <Data state={state}>{e => <><Tag>{quotes[e.quote_type] ?? e.quote_type}</Tag><h3>{e.source_title}</h3>
      <p className="muted">{[e.chapter,e.year].filter(Boolean).join(' · ')}</p>
      <blockquote>{e.quote || '引文未录'}</blockquote><dl className="details">
        <dt>置信度</dt><dd>{percent(e.confidence)}</dd><dt>整理方法</dt><dd>{e.method || '未录'}</dd>
        <dt>备注</dt><dd>{e.notes || '—'}</dd></dl></>}</Data>
  </aside>
}

type Kind = 'families' | 'persons' | 'events'
const names = { families:'家族',persons:'人物',events:'事件' }
function options(search: Search, kind: Kind) {
  if (kind==='families') return search.families.map(x=>({id:x.family_id,label:x.label, extra:x.dynasty}))
  if (kind==='events') return search.events.map(x=>({id:x.event_id,label:x.name,extra:String(x.start_year ?? '')}))
  return search.persons.map(x=>({id:String(x.person_id),label:x.name,extra:[x.family_label,x.person_id].filter(Boolean).join(' · ')}))
}
export function Picker({ kind, value, onPick, clear = true }: { kind: Kind; value?: string; onPick: (id: string, label: string) => void; clear?: boolean }) {
  const [input,setInput] = useState('')
  const [label,setLabel] = useState('')
  const [term,setTerm] = useState('')
  const [focused,setFocused] = useState(false)
  const id = useId()
  useEffect(() => {
    const timer = setTimeout(() => setTerm(input.trim()),180)
    return () => clearTimeout(timer)
  },[input])
  const data = useData<Search>(term ? '/search'+query({q:term})
    : !value && focused ? '/suggest'+query({kind,limit:8}) : null)
  const record = useData<{family?:{label:string};person?:{name:string};event?:{name:string}}>(
    value && !label ? '/'+kind+'/'+enc(value) : null)
  const display = label || record.value?.family?.label || record.value?.person?.name ||
    record.value?.event?.name || value
  const items = data.value ? options(data.value,kind) : []
  const showResults = !value && focused && (term ? term === input.trim() : true)
  return <div className="picker"><label htmlFor={id}>{value ? '已选' : '检索'}{names[kind]}</label>
    {value ? <div className="picked" id={id}><span>{display}</span>{clear && <button type="button" onClick={()=>{setInput('');setLabel('');setFocused(false);onPick('','')}}>更换</button>}</div>
      : <input id={id} value={input} onChange={e=>setInput(e.target.value)} onFocus={()=>setFocused(true)}
          onBlur={()=>window.setTimeout(()=>setFocused(false),150)}
          placeholder={'输入'+names[kind]+'名称，或点击看推荐'} maxLength={100}/>}
    {showResults && <div className="picker-results" onMouseDown={e=>e.preventDefault()}>
      {data.error && <p role="alert">{data.error}</p>}{data.loading && <p>{input.trim()?'检索中…':'正在读取推荐…'}</p>}
      {data.value && !items.length && <p>没有匹配条目</p>}
      {!data.loading && !!items.length && <p className="picker-caption">{input.trim()?'匹配结果':'推荐入口'}</p>}
      {items.map(item=><button type="button" key={item.id} onClick={()=>{setLabel(item.label);setInput('');setFocused(false);onPick(item.id,item.label)}}>
        <strong>{item.label}</strong><small>{item.extra}</small></button>)}</div>}
  </div>
}
export async function loadGroups<T>(paths: string[], signal?: AbortSignal) {
  return Promise.all(paths.map(path => api<T>(path,undefined,signal)))
}
