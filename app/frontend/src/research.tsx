import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { enc, query, useData, type Branch, type Event, type Evidence, type Family, type Page, type Person, type Posting, type Relation, type Stats } from './api'
import { Bars, Breadcrumb, Data, Empty, EvidenceItems, Field, Head, levels, Metrics, number, Pager, percent, Section, Table, Tag, Tier, Warnings, eventHref, familyHref, years, type Column } from './ui'

const statsPath = '/stats/overview'
const familyLink = (f: Pick<Family,'family_id'|'label'>) => <Link to={familyHref(f.family_id)}>{f.label}</Link>
export const personLink = (p: Person) => <Link to={'/persons/'+p.person_id}>{p.name}</Link>
export const eventLink = (e: Pick<Event,'event_id'|'name'>) => <Link to={eventHref(e.event_id)}>{e.name}</Link>

export function Home() {
  const stats = useData<Stats>(statsPath)
  const core = useData<Page<Family>>('/families?tier=core&sort=rank&order=asc&page_size=30')
  const [all,setAll] = useState(false)
  return <>
    <section className="hero"><div className="hero-copy"><p className="eyeline">历史家族与事件档案</p>
      <h1>史镜</h1><p className="hero-sub">从家族世系，读进历史现场。</p>
      <p className="hero-description">沿着人物、仕宦与史料查阅历史，再从证据出发，推演事件中的不同视角。</p>
      <div className="actions"><Link className="button primary" to="/families">查阅家族 <span>↗</span></Link>
        <Link className="button inverse" to="/text">从一段古籍开始</Link></div>
    </div><div className="hero-decoration" aria-hidden="true"><div className="hero-orbit"/><div className="hero-inscription">以<br/>史<br/>为<br/>镜</div><span>史<br/>鏡</span></div></section>
    <Data state={stats}>{s=><Metrics items={[[ '收录家族',number(s.families)],['入库人物',number(s.persons)],['策展事件',number(s.events)],['文本证据',number(s.text_evidence)]]}/>}</Data>
    <div className="two-col">
      <Section title="朝代分布"><Data state={stats}>{s=><Bars items={s.dynasties.map(x=>({label:x.dynasty || '未详',count:x.count}))}/>}</Data></Section>
      <Section title="研究入口"><div className="stack shortcuts">
        <Link to="/inference"><span><strong>事件角色推演</strong><small>从事件记录检索角色与证据</small></span><b>↗</b></Link>
        <Link to="/families?tier=core"><span><strong>家族谱系</strong><small>从家族档案进入代际与房支</small></span><b>↗</b></Link>
        <Link to="/consort"><span><strong>外戚仪表盘</strong><small>查看唐代核心样本的描述性对照</small></span><b>↗</b></Link>
      </div></Section>
    </div>
    <Section title="核心家族" action={<button onClick={()=>setAll(x=>!x)}>{all?'收起':'查看全部 30 家'}</button>}>
      <Data state={core}>{d=><FamilyCards items={all?d.items:d.items.slice(0,6)}/>}</Data>
    </Section>
    <Warnings items={['首批扩族 50 家的事件层覆盖有限，直接参与记录覆盖其中 2 家。']}/>
  </>
}
function FamilyCards({items}:{items:Family[]}) {
  return items.length ? <div className="card-grid">{items.map(f=><Link className="paper family-card" to={familyHref(f.family_id)} key={f.family_id}>
    <div className="line"><span className="muted">{f.dynasty}</span><Tier family={f}/></div><h3>{f.label}</h3>
    <span>{number(f.n_persons)} 位人物 · {number(f.n_officials)} 位官员</span><span aria-hidden="true" className="card-arrow">↗</span>
  </Link>)}</div> : <Empty/>
}
const familyColumns: Column<Family>[] = [
  ['家族',familyLink],['朝代',f=>f.dynasty],['人物',f=>number(f.n_persons)],['官员',f=>number(f.n_officials)],
  ['有官员代数',f=>number(f.n_generations_with_official)],['中央占比',f=>percent(f.central_share)],
  ['直接事件',f=>number(f.n_direct_events)],['层级',f=><Tier family={f}/>],
]
export function Families() {
  const [params,setParams] = useSearchParams()
  const [cards,setCards] = useState(false)
  const stats = useData<Stats>(statsPath)
  const path = '/families?' + params.toString()
  const state = useData<Page<Family>>(path)
  const get = (key:string) => params.get(key) || ''
  function apply(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const next = new URLSearchParams()
    new FormData(e.currentTarget).forEach((v,k)=>{if(v) next.set(k,String(v))})
    setParams(next)
  }
  return <><Head title="家族档案" lead="检索 250 个深挖家族的成员、仕宦与事件证据。">
    <button aria-pressed={!cards} onClick={()=>setCards(false)}>表格</button><button aria-pressed={cards} onClick={()=>setCards(true)}>卡片</button>
  </Head><form className="filter" onSubmit={apply} key={path.replace(/([?&])page=\d+&?/, '$1')}>
    <Field label="家族名、姓氏或籍贯"><input name="q" defaultValue={get('q')} placeholder="如 苏氏、眉山"/></Field>
    <Field label="朝代"><select name="dynasty" defaultValue={get('dynasty')}><option value="">全部</option>
      {stats.value?.dynasties.map(d=><option key={d.dynasty}>{d.dynasty}</option>)}</select></Field>
    <Field label="姓氏"><input name="surname" defaultValue={get('surname')} size={5}/></Field>
    <Field label="地域"><input name="addr" defaultValue={get('addr')} size={8}/></Field>
    <Field label="层级"><select name="tier" defaultValue={get('tier')}><option value="">全部</option>
      <option value="core">核心</option><option value="reserve">储备</option><option value="candidate">候选</option></select></Field>
    <Field label="直接事件"><select name="has_direct" defaultValue={get('has_direct')}><option value="">不限</option><option value="true">有</option><option value="false">无</option></select></Field>
    <Field label="房支"><select name="has_subfamily" defaultValue={get('has_subfamily')}><option value="">不限</option><option value="true">有</option><option value="false">无</option></select></Field>
    <Field label="官员数下限"><input name="min_officials" type="number" min={0} defaultValue={get('min_officials')}/></Field>
    <Field label="官员数上限"><input name="max_officials" type="number" min={0} defaultValue={get('max_officials')}/></Field>
    <Field label="排序"><select name="sort" defaultValue={get('sort') || 'quality'}>{Object.entries({quality:'质量分',officials:'官员数',persons:'人物数',generations:'代数',central_share:'中央占比',yin_share:'恩荫',direct_events:'直接事件',events:'事件数'}).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
    <Field label="方向"><select name="order" defaultValue={get('order') || 'desc'}><option value="desc">从高到低</option><option value="asc">从低到高</option></select></Field>
    <button className="primary">应用筛选</button><button type="button" onClick={()=>setParams({})}>清除</button>
  </form><Data state={state}>{d=><>{cards?<FamilyCards items={d.items}/>:<Table items={d.items} columns={familyColumns} itemKey={f=>f.family_id}/>}
    <Pager data={d} onPage={p=>setParams(prev=>{const next=new URLSearchParams(prev);next.set('page',String(p));return next})}/></>}</Data></>
}

interface FamilyDetailData { family:Family; quality:{tier:string; reason:string}; metric_quality?:{yin_status:string; recommend_status:string};
  warnings:string[]; expansion:boolean; event_counts: Record<string,number>; evidence_summary:Record<string,number> }
const familyTabs = { members:'成员',branches:'房支',events:'事件',evidence:'证据' } as const
const branchColumns: Column<Branch>[] = [['房支',b=>b.label],['人数',b=>number(b.n_persons)],['官员',b=>number(b.n_officials)],
  ['代际',b=>years(b.min_generation,b.max_generation)],['占家族人数',b=>percent(b.share)]]
const eventColumns: Column<Event>[] = [['事件',eventLink],['领域',e=>e.domain],['时间',e=>years(e.start_year,e.end_year)],['记录说明',e=>e.review_note || '—']]
export function FamilyDetail() {
  const {id=''} = useParams()
  return <FamilyRecord key={id} id={id}/>
}
function FamilyRecord({id}:{id:string}) {
  const path = '/families/'+enc(id)
  const state = useData<FamilyDetailData>(path)
  const [tab,setTab] = useState<keyof typeof familyTabs>('members')
  const [page,setPage] = useState(1)
  const [level,setLevel] = useState<keyof typeof levels>('direct')
  const people = useData<Page<Person>>(tab==='members'?path+'/members'+query({page}):null)
  const branches = useData<Page<Branch>&{largest_share:number|null}>(tab==='branches'?path+'/branches'+query({page}):null)
  const events = useData<Page<Event>>(tab==='events'?path+'/events'+query({level,page}):null)
  const evidence = useData<Page<Evidence>>(tab==='evidence'?path+'/evidence'+query({page}):null)
  return <><Breadcrumb to="/families">家族档案</Breadcrumb><Data state={state}>{d=><>
    <Head title={d.family.label} lead={[d.family.dynasty,d.family.addr].filter(Boolean).join(' · ')}>
      <Tier family={d.quality}/>{d.expansion && <Tag>首批扩族</Tag>}
      <Link className="button primary" to={familyHref(id)+'/tree'}>查看谱系</Link>
      <Link className="button" to={'/chronicle'+query({family_id:id})}>家族编年</Link>
      <Link className="button" to={'/compare'+query({ids:id})}>加入对比</Link>
    </Head>
    <Metrics items={[[ '人物',number(d.family.n_persons)],['官员',number(d.family.n_officials)],['有官员代数',number(d.family.n_generations_with_official)],
      ['中央占比',percent(d.family.central_share)],['恩荫',percent(d.metric_quality?.yin_status==='missing'?null:d.family.yin_share)],
      ['亲属荐举',number(d.family.kin_recommend)],['同时任官峰值',number(d.family.co_tenure_max)],['直接事件',number(d.event_counts.direct)]]}/>
    {d.family.note && <p className="reading">{d.family.note}</p>}<Warnings items={d.warnings}/>
    <div className="tabs" aria-label="家族资料">{Object.entries(familyTabs).map(([k,v])=><button key={k} aria-pressed={tab===k}
      onClick={()=>{setTab(k as keyof typeof familyTabs);setPage(1)}}>{v}</button>)}</div>
    {tab==='members' && <Data state={people}>{data=><><div className="generation-groups">
      {Array.from(new Set(data.items.map(p=>p.generation))).map(g=><section className="paper" key={g ?? 'unknown'}><h3>{g==null?'代际未详':'第 '+g+' 代'}</h3>
      <div className="chips">{data.items.filter(x=>x.generation===g).map(p=><span key={p.person_id}>{personLink(p)} <small>{p.is_official?'有任职':'无实质任职记录'}</small></span>)}</div></section>)}</div>
      {!data.items.length && <Empty/>}<Pager data={data} onPage={setPage}/></>}</Data>}
    {tab==='branches' && <Data state={branches}>{data=><><p>最大房支占比 {percent(data.largest_share)}</p>
      <Table items={data.items} itemKey={b=>b.subfamily_id} columns={branchColumns}/><Pager data={data} onPage={setPage}/></>}</Data>}
    {tab==='events' && <><LevelTabs active={level} onPick={x=>{setLevel(x);setPage(1)}} counts={d.event_counts}/>
      <Data state={events}>{data=><><Table items={data.items} columns={eventColumns} itemKey={e=>e.event_id}/><Pager data={data} onPage={setPage}/></>}</Data></>}
    {tab==='evidence' && <Data state={evidence}>{data=><><p>整理证据 {number(d.evidence_summary.curated)} · 年谱条目 {number(d.evidence_summary.chronology)} · 通用证据 {number(d.evidence_summary.generic)}</p>
      <EvidenceItems items={data.items}/><Pager data={data} onPage={setPage}/></>}</Data>}
    <div className="actions downloads"><a className="button" href={'/api/export'+path.replace('/families/','/family/')+'.json'}>家族 JSON</a>
      <a className="button" href={'/api/export'+path.replace('/families/','/family/')+'.csv'}>家族 CSV</a></div>
  </>}</Data></>
}
type Level = keyof typeof levels
function LevelTabs({active,onPick,counts}:{active:Level;onPick:(value:Level)=>void;counts?:Record<string,number>}) {
  return <div className="tabs" aria-label="关联级别">{(Object.keys(levels) as Level[]).map(x=>
    <button key={x} className={'level-'+x} aria-pressed={x===active} onClick={()=>onPick(x)}>
      {levels[x]} {counts?.[x]===undefined?'':number(counts[x])}</button>)}</div>
}

export function Events() {
  const [params,setParams] = useSearchParams()
  const state = useData<Page<Event>>('/events?'+params)
  const filters = useData<{domains:{domain:string}[]}>('/quality/overview')
  const stats = useData<Stats>(statsPath)
  function apply(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const next = new URLSearchParams()
    new FormData(e.currentTarget).forEach((v,k)=>{if(v)next.set(k,String(v))})
    setParams(next)
  }
  return <><Head title="事件库" lead="查看策展事件、直接参与者和家族关联。"/><form className="filter" onSubmit={apply}>
    <Field label="事件或地点"><input name="q" defaultValue={params.get('q') || ''} placeholder="如 乌台诗案"/></Field>
    <Field label="领域"><select name="domain" defaultValue={params.get('domain') || ''}><option value="">全部</option>
      {filters.value?.domains.map(x=><option key={x.domain}>{x.domain}</option>)}</select></Field>
    <Field label="关联家族朝代"><select name="dynasty" defaultValue={params.get('dynasty') || ''}><option value="">全部</option>
      {stats.value?.dynasties.map(x=><option key={x.dynasty}>{x.dynasty}</option>)}</select></Field>
    <Field label="起始年"><input name="start_year" type="number" defaultValue={params.get('start_year') || ''}/></Field>
    <Field label="结束年"><input name="end_year" type="number" defaultValue={params.get('end_year') || ''}/></Field>
    <Field label="直接参与者"><select name="has_participants" defaultValue={params.get('has_participants') || ''}><option value="">不限</option><option value="true">有</option><option value="false">无</option></select></Field>
    <button className="primary">应用筛选</button>
  </form><Data state={state}>{d=><><Table items={d.items} itemKey={e=>e.event_id} columns={[
    ['事件',eventLink],['领域',e=>e.domain],['类型',e=>e.event_type],['时间',e=>years(e.start_year,e.end_year)],
    ['地点',e=>e.place || '—'],['关联家族',e=>number(e.family_count)],['直接参与者',e=>number(e.participant_count)]]}/>
    <Pager data={d} onPage={p=>{const next=new URLSearchParams(params);next.set('page',String(p));setParams(next)}}/></>}</Data></>
}
type Participant = Person & { role:string; role_weight:number; certainty:number; evidence:string }
type LinkedFamily = Family & { score:number; level:string; best_year?:number }
interface EventDetailData { event:Event; participants:Participant[]; families:Record<Level,LinkedFamily[]>; evidence:Evidence[]; warnings:string[]; sources:string[] }
export function EventDetail() {
  const {id=''} = useParams()
  const state = useData<EventDetailData>('/events/'+enc(id))
  const [level,setLevel] = useState<Level>('direct')
  return <><Breadcrumb to="/events">事件库</Breadcrumb><Data state={state}>{d=><>
    <Head title={d.event.name} lead={[d.event.domain,years(d.event.start_year,d.event.end_year),d.event.place].filter(Boolean).join(' · ')}>
      <Link className="button primary" to={'/inference'+query({event_id:id})}>角色推演</Link>
      <Link className="button" to={'/roshomon'+query({event_id:id})}>多视角</Link>
    </Head><div className="paper reading"><p>{d.event.description}</p>{d.event.significance && <p>{d.event.significance}</p>}
      {!!d.sources.length && <p className="muted">资料来源 · {d.sources.join('、')}</p>}</div>
    <Section title="直接参与者">{d.participants.length?<div className="card-grid">{d.participants.map(p=><article className="paper" key={p.person_id+'-'+p.role}>
      <h3>{p.family_id?personLink(p):p.name}</h3><Tag value="direct">{p.role}</Tag>
      <p>{p.evidence}</p><small>角色权重 {percent(p.role_weight)} · 确定性 {percent(p.certainty)}</small>
    </article>)}</div>:<Empty>事件库暂未记录直接参与者。</Empty>}</Section>
    <Section title="关联家族"><Warnings items={d.warnings}/><LevelTabs active={level} onPick={setLevel}
      counts={{direct:d.families.direct.length,network:d.families.network.length,temporal:d.families.temporal.length}}/>
      <Table items={d.families[level]} itemKey={f=>f.family_id} columns={[[ '家族',familyLink],['朝代',f=>f.dynasty],
        ['层级',f=><Tier family={f}/>],['最佳重叠年',f=>number(f.best_year)],['关联分',f=>f.score?.toFixed(2) ?? '—']]}/></Section>
    <Section title="文本证据"><EvidenceItems items={d.evidence}/></Section>
  </>}</Data></>
}

interface PersonDetailData {
  person:Person; family:Family; branch:Branch|null; postings:Posting[]; entries:{entry_code:number;entry_desc:string;is_yin:number}[];
  events:Record<Level,Event[]> & { totals:Record<Level,number>; page:number; page_size:number }; warnings:string[]; evidence:Evidence[]
}
export function Persons() {
  const [params,setParams] = useSearchParams()
  const term=params.get('q') || ''
  const state=useData<{persons:Person[]}>(term?'/search'+query({q:term}):null)
  return <><Head title="人物检索" lead="按姓名查找人物档案，使用家族和人物编号区分同名。"/><form className="filter" onSubmit={e=>{e.preventDefault();setParams({q:String(new FormData(e.currentTarget).get('q')).trim()})}}>
    <Field label="人物姓名"><input name="q" defaultValue={term} placeholder="如 苏轼、李晟" maxLength={100}/></Field>
    <button className="primary">检索</button></form>{!term && <Empty>输入姓名开始检索。</Empty>}<Data state={state}>{d=><Table items={d.persons}
    itemKey={(p,i)=>p.person_id+'-'+i} columns={[[ '人物',personLink],['编号',p=>p.person_id],['家族',p=>p.family_label],['朝代',p=>p.dynasty]]}/>}</Data></>
}
export function PersonDetail() {
  const {id=''}=useParams()
  return <PersonRecord key={id} id={id}/>
}
function PersonRecord({id}:{id:string}) {
  const base='/persons/'+enc(id)
  const state=useData<PersonDetailData>(base)
  const [non,setNon]=useState(false)
  const [track,setTrack]=useState('')
  const [central,setCentral]=useState('')
  const [page,setPage]=useState(1)
  const [eventPage,setEventPage]=useState(1)
  const [relationshipPage,setRelationshipPage]=useState(1)
  const [level,setLevel]=useState<Level>('direct')
  const postings=useData<Page<Posting>>(base+'/postings'+query({substantive_only:!non,track,central,page}))
  const grouped=useData<PersonDetailData['events']>(base+'/events'+query({page:eventPage}))
  const relations=useData<Page<Relation>>(base+'/relations'+query({page:relationshipPage}))
  return <><Breadcrumb to="/persons">人物检索</Breadcrumb><Data state={state}>{d=><>
    <Head title={d.person.name} lead={[d.person.dynasty_label,d.person.addr,d.person.generation==null?'代际未详':'第 '+d.person.generation+' 代',d.branch?.label].filter(Boolean).join(' · ')}>
      <Link className="button" to={familyHref(d.family.family_id)}>{d.family.label}</Link>
      <Link className="button primary" to={'/dialogue'+query({person_id:id})}>人物对谈</Link>
    </Head><Warnings items={d.warnings}/>
    <Section title="仕宦时间线"><div className="filter"><Field label="任职范围"><select value={String(non)} onChange={e=>{setNon(e.target.value==='true');setPage(1)}}>
      <option value="false">实质任职</option><option value="true">含赠官与荣誉职</option></select></Field>
      <Field label="任职轨道"><select value={track} onChange={e=>{setTrack(e.target.value);setPage(1)}}><option value="">全部</option>
        {[...new Set(d.postings.map(p=>p.track).filter((x):x is string=>!!x))].map(x=><option key={x}>{x}</option>)}</select></Field>
      <Field label="中央 / 地方"><select value={central} onChange={e=>{setCentral(e.target.value);setPage(1)}}><option value="">全部</option>
        <option value="true">中央</option><option value="false">地方 / 其他</option></select></Field></div>
      <Data state={postings}>{p=><>{p.items.length?<ol className="timeline">{p.items.map(x=><li key={x.id}>
        <time>{years(x.start_year,x.end_year)}</time><div><h3>{x.office}</h3><div className="actions"><Tag>{x.track || '轨道未详'}</Tag>
          <Tag value={x.substantive?'direct':'temporal'}>{x.substantive?'实质任职':'非实质任职'}</Tag><Tag>{x.central?'中央':'地方 / 其他'}</Tag></div>
          {x.appt && <p>{x.appt}</p>}</div></li>)}</ol>:<Empty/>}<Pager data={p} onPage={setPage}/></>}</Data>
    </Section>
    <Section title="入仕记录"><div className="chips">{d.entries.map(x=><Tag key={x.entry_code}>{x.entry_desc || x.entry_code}{x.is_yin?' · 恩荫':''}</Tag>)}</div>
      {!d.entries.length && <Empty>未收录入仕记录。</Empty>}</Section>
    <Section title="人物关系"><Data state={relations}>{r=><><Table items={r.items} itemKey={(x,i)=>x.related_id+'-'+i} columns={[
      ['关联人物',x=>x.related_name || String(x.related_id)],['关系',x=>x.relation_type],['说明',x=>x.description || '—'],
      ['范围',x=>x.in_family?'家族内':'家族外'],['资料来源',x=>x.source]]}/><Pager data={r} onPage={setRelationshipPage}/></>}</Data>
      <Link className="button" to={'/network'+query({person_id:id})}>查看关系网络</Link></Section>
    <Section title="事件"><LevelTabs active={level} counts={d.events.totals} onPick={x=>{setLevel(x);setEventPage(1)}}/>
      <Data state={grouped}>{g=><><Table items={g[level]} itemKey={(x,i)=>x.event_id+i} columns={[...eventColumns.slice(0,3),['登记角色',e=>e.role || '—']]}/>
        <Pager data={{items:g[level],page:g.page,page_size:g.page_size,total:g.totals[level]}} onPage={setEventPage}/></>}</Data></Section>
    <Section title="文本证据"><EvidenceItems items={d.evidence}/></Section>
  </>}</Data></>
}

