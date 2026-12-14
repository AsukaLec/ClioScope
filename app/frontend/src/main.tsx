import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { query, useData, type Search } from './api'
import { About, Compare, Consort, Quality } from './analysis-pages'
import { EventDetail, Events, Families, FamilyDetail, Home, PersonDetail, Persons } from './research'
import { Narrative, Studio, TextEntry, type Task } from './stories'
import { Method } from './method'
import { Data, Empty, EvidenceContext, EvidenceRail, Guide, Head, Section, eventHref, familyHref } from './ui'
import './styles.css'

const Tree = lazy(async()=>({default:(await import('./graphs')).Tree}))
const Network = lazy(async()=>({default:(await import('./graphs')).Network}))

const groups=[
  {title:'研究',items:[['/families','家族档案'],['/persons','人物检索'],['/events','事件库'],['/compare','家族对比'],
    ['/network','社会关系'],['/consort','外戚仪表盘']]},
  {title:'叙事',items:[['/text','文本入戏'],['/inference','角色推演'],['/roshomon','罗生门'],['/dialogue','人物对谈'],
    ['/chronicle','家族编年'],['/counterfactual','如果线'],['/studio','创作工坊']]},
  {title:'档案说明',items:[['/method','方法与案例'],['/quality','数据质量'],['/about','关于史镜']]},
]
const tasks:Task[]=['inference','roshomon','dialogue','chronicle','counterfactual','scene']

function SearchPage() {
  const [params]=useSearchParams()
  const term=params.get('q') || ''
  const state=useData<Search>(term?'/search'+query({q:term}):null)
  return <><Head title="全局检索" lead={term?'检索词 · '+term:'在顶部输入人物、家族、事件或官职。'}/>
    <Guide title="怎么用 · 全局检索" steps={[
      '在顶部搜索框输入家族名、人物名、事件名或官职；简繁和常见别名会一起匹配。',
      '结果分成家族、人物、事件和官职四栏；人物结果用家族和编号区分同名。',
      '想按条件筛选，去“家族档案”或“事件库”；想做叙事，从结果点进人物/事件再进入叙事页。',
    ]} example="搜索“苏轼” → 人物 3767 → 事件 / 对谈"/>
    <Data state={state}>{d=><div className="two-col search-results">
      <Section title="家族">{d.families.length?<ul>{d.families.map(f=><li key={f.family_id}><Link to={familyHref(f.family_id)}>{f.label}</Link> · {f.dynasty}</li>)}</ul>:<Empty/>}</Section>
      <Section title="人物">{d.persons.length?<ul>{d.persons.map((p,i)=><li key={p.person_id+'-'+i}>
        <Link to={'/persons/'+p.person_id}>{p.name}</Link> · {p.family_label} · {p.person_id}</li>)}</ul>:<Empty/>}</Section>
      <Section title="事件">{d.events.length?<ul>{d.events.map(e=><li key={e.event_id}><Link to={eventHref(e.event_id)}>{e.name}</Link> · {e.domain}</li>)}</ul>:<Empty/>}</Section>
      <Section title="官职">{d.offices.length?<ul>{d.offices.map(o=><li key={o.office}>{o.office} · {o.count} 条任职</li>)}</ul>:<Empty/>}</Section>
    </div>}</Data>
  </>
}
function Shell() {
  const {pathname,search}=useLocation()
  const navigate=useNavigate()
  const [navigation,setNavigation]=useState(false)
  const [searchTerm,setSearch]=useState('')
  const [evidence,setEvidence]=useState('')
  const close=useCallback(()=>setEvidence(''),[])
  useEffect(()=>{setNavigation(false);setEvidence('');window.scrollTo(0,0)},[pathname])
  useEffect(()=>{if(pathname==='/search')setSearch(new URLSearchParams(search).get('q') || '')},[pathname,search])
  function submit(e:FormEvent) {
    e.preventDefault()
    if(searchTerm.trim()) navigate('/search'+query({q:searchTerm.trim()}))
  }
  return <EvidenceContext.Provider value={id=>setEvidence(String(id))}>
    <a className="skip" href="#content">跳到主要内容</a>
    <header className="topbar"><div className="brand-row">
      <button className="nav-toggle" onClick={()=>setNavigation(x=>!x)} aria-expanded={navigation} aria-controls="sidebar" aria-label="打开主导航">☰</button>
      <Link className="brand" to="/"><span className="seal" aria-hidden="true">史</span><strong>史镜</strong><small>CLIOSCOPE</small></Link>
    </div><form className="global-search" role="search" onSubmit={submit}><label className="sr-only" htmlFor="global-search">全局检索</label>
      <input id="global-search" placeholder="检索家族、人物、事件、官职" maxLength={100} value={searchTerm} onChange={e=>setSearch(e.target.value)}/>
      <button aria-label="检索">检索</button></form></header>
    <div className="layout"><aside id="sidebar" className={'sidebar'+(navigation?' open':'')}><nav aria-label="主导航">
      <NavLink end to="/">总览</NavLink>
      {groups.map(group=><div className="nav-group" key={group.title}><p>{group.title}</p>
        {group.items.map(([href,label])=><NavLink key={href} to={href}>{label}</NavLink>)}</div>)}
    </nav></aside>
    {navigation && <button className="nav-backdrop" aria-label="关闭主导航" onClick={()=>setNavigation(false)}/>}
    <main id="content" className="content"><Suspense fallback={<div className="empty" role="status">正在打开页面…</div>}><Routes>
      <Route path="/" element={<Home/>}/><Route path="/families" element={<Families/>}/><Route path="/families/:id" element={<FamilyDetail/>}/>
      <Route path="/families/:id/tree" element={<Tree/>}/><Route path="/persons" element={<Persons/>}/><Route path="/persons/:id" element={<PersonDetail/>}/>
      <Route path="/events" element={<Events/>}/><Route path="/events/:id" element={<EventDetail/>}/><Route path="/search" element={<SearchPage/>}/>
      <Route path="/compare" element={<Compare/>}/><Route path="/network" element={<Network/>}/><Route path="/consort" element={<Consort/>}/>
      <Route path="/text" element={<TextEntry/>}/>{tasks.map(task=><Route key={task} path={'/'+task} element={<Narrative key={task} task={task}/>}/>)}
      <Route path="/studio" element={<Studio/>}/><Route path="/quality" element={<Quality/>}/><Route path="/about" element={<About/>}/>
      <Route path="/method" element={<Method/>}/>
      <Route path="*" element={<><Head title="页面未找到"/><Link className="button" to="/">返回总览</Link></>}/>
    </Routes></Suspense></main></div>
    <nav className="mobile-tabs" aria-label="快捷导航">{[['/','总览'],['/families','家族'],['/events','事件'],['/text','入戏']].map(([href,label])=>
      <NavLink key={href} to={href} end={href==='/'}>{label}</NavLink>)}</nav>
    {evidence && <EvidenceRail id={evidence} onClose={close}/>}
  </EvidenceContext.Provider>
}
createRoot(document.getElementById('root')!).render(
  <BrowserRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><Shell/></BrowserRouter>
)
