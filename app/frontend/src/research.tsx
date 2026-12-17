import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { enc, query, save, useData, type Branch, type Event, type Evidence, type Family, type Page, type Person, type Posting, type Relation, type Stats } from './api'
import { Bars, Breadcrumb, Data, Empty, EvidenceItems, Field, Guide, Head, levels, Metrics, number, Pager, percent, Ref, Section, Table, Tag, Tier, Warnings, eventHref, familyHref, years, type Column } from './ui'
import type { EventGraphData } from './eventgraph'

const EventGraph = lazy(async()=>({default:(await import('./eventgraph')).EventGraph}))

const statsPath = '/stats/overview'
const familyLink = (f: Pick<Family,'family_id'|'label'>) => <Link to={familyHref(f.family_id)}>{f.label}</Link>
export const personLink = (p: Person) => <Link to={'/persons/'+p.person_id}>{p.name}</Link>
export const eventLink = (e: Pick<Event,'event_id'|'name'>) => <Link to={eventHref(e.event_id)}>{e.name}</Link>

export function Home() {
  const stats = useData<Stats>(statsPath)
  const core = useData<Page<Family>>('/families?tier=core&sort=rank&order=asc&page_size=30')
  const [all,setAll] = useState(false)
  return <>
    <section className="hero"><div className="hero-copy"><p className="eyeline">CLIOSCOPE · 历史家族与事件档案</p>
      <h1>史镜</h1><p className="hero-sub">从家族世系，读进历史现场。</p>
      <p className="hero-description">沿着人物、仕宦与史料查阅历史，再从证据出发，推演事件中的不同视角。</p>
      <div className="actions"><Link className="button primary" to="/families">查阅家族 <span>↗</span></Link>
        <Link className="button inverse" to="/text">从一段古籍开始</Link>
        <Link className="button inverse" to="/method">方法与案例</Link></div>
    </div><div className="hero-decoration" aria-hidden="true"><div className="hero-orbit"/><div className="hero-inscription">以<br/>史<br/>为<br/>镜</div><span>史<br/>鏡</span></div></section>
    <Data state={stats}>{s=><Metrics items={[[ '收录家族',number(s.families)],['入库人物',number(s.persons)],['策展事件',number(s.events)],['文本证据',number(s.text_evidence)]]}/>}</Data>
    <Guide title="三条入门路径" steps={[
      <><strong>查家族</strong>：家族档案 → 苏氏（眉山） → 查看谱系 → 点苏轼 → 仕宦时间线。</>,
      <><strong>查事件</strong>：事件库 → 乌台诗案 → 直接参与者 / 关联家族 → 角色推演。</>,
      <><strong>从文本开始</strong>：文本入戏 → 填出处和原文 → 识别候选 → 确认并关联 → 角色推演。</>,
    ]} example="不知道从哪开始？先点“从一段古籍开始”，再点“填入乌台诗案示例”。"/>
    <div className="two-col">
      <Section title="朝代分布"><Data state={stats}>{s=><Bars items={s.dynasties.map(x=>({label:x.dynasty || '未详',count:x.count}))}/>}</Data></Section>
      <Section title="研究入口"><div className="stack shortcuts">
        <Link to="/method"><span><strong>方法与案例</strong><small>先看处理思路，再打开两个事件样例</small></span><b>↗</b></Link>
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
  </Head><Guide title="怎么用 · 家族档案" steps={[
    '用家族名、姓氏、籍贯、朝代或层级筛选；核心 30 家的事件证据最完整。',
    '点家族名进入详情，再切换“成员 / 房支 / 事件 / 证据”。',
    '事件默认展示“直接参与”；没有直接参与者时，可切到“时间重叠”看候选家族。',
    '“直接事件”是已登记参与者的事件数，不等于家族全部政治活动。',
  ]} example="苏氏（眉山） → 查看谱系 → 苏轼 → 仕宦时间线"/>
    <form className="filter" onSubmit={apply} key={path.replace(/([?&])page=\d+&?/, '$1')}>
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
  </form><div className="source-suggestions" aria-label="家族示例">{['苏氏','韩氏','李氏'].map(name=>
    <button type="button" key={name} onClick={()=>setParams({q:name})}>{name}</button>)}</div>
  <Data state={state}>{d=><>{cards?<FamilyCards items={d.items}/>:<Table items={d.items} columns={familyColumns} itemKey={f=>f.family_id}/>}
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
    <Guide title="这一页怎么读" steps={[
      '先看“有官员代数 / 中央占比 / 恩荫 / 直接事件”，它们描述的是数据库覆盖，不是家族兴衰的因果结论。',
      '“成员”按代际排列；“房支”可看某一支的集中度；“事件”有直接参与、网络关联、时间重叠三层。',
      '时间重叠只表示任职窗口与事件窗口相交，不能据此判断参与。',
      '要追溯单个人物，点姓名进入人物档案；要串起一支，点“查看谱系”。',
    ]} example="苏氏（眉山）：59 人、26 位官员、12 代有官、直接事件 13"/>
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
  return <><Head title="事件库" lead="查看策展事件、直接参与者和家族关联。"/>
    <Guide title="怎么用 · 事件库" steps={[
      '按事件名、地点、领域、朝代或年份筛选；也可以只看有无直接参与者。',
      '点事件进入详情，查看直接参与者、关联家族和文本证据。',
      '每个事件页底部都有“事件知识图谱”入口；目前乌台诗案已补充可拖动图谱，其他事件入口已预留。',
      '没有直接参与者的事件，仍可看“网络关联”和“时间重叠”候选；后者不等于参与。',
      '从事件详情可直接进入“事件图谱”“角色推演”或“罗生门”。',
    ]} example="乌台诗案 → 直接参与者 9 人 → 角色推演"/>
    <form className="filter" onSubmit={apply}>
    <Field label="事件或地点"><input name="q" defaultValue={params.get('q') || ''} placeholder="如 乌台诗案"/></Field>
    <Field label="领域"><select name="domain" defaultValue={params.get('domain') || ''}><option value="">全部</option>
      {filters.value?.domains.map(x=><option key={x.domain}>{x.domain}</option>)}</select></Field>
    <Field label="关联家族朝代"><select name="dynasty" defaultValue={params.get('dynasty') || ''}><option value="">全部</option>
      {stats.value?.dynasties.map(x=><option key={x.dynasty}>{x.dynasty}</option>)}</select></Field>
    <Field label="起始年"><input name="start_year" type="number" defaultValue={params.get('start_year') || ''}/></Field>
    <Field label="结束年"><input name="end_year" type="number" defaultValue={params.get('end_year') || ''}/></Field>
    <Field label="直接参与者"><select name="has_participants" defaultValue={params.get('has_participants') || ''}><option value="">不限</option><option value="true">有</option><option value="false">无</option></select></Field>
    <button className="primary">应用筛选</button>
  </form><div className="source-suggestions" aria-label="事件示例">{['乌台诗案','熙宁变法','安史之乱'].map(name=>
    <button type="button" key={name} onClick={()=>setParams({q:name})}>{name}</button>)}</div>
  <Data state={state}>{d=><><Table items={d.items} itemKey={e=>e.event_id} columns={[
    ['事件',eventLink],['领域',e=>e.domain],['类型',e=>e.event_type],['时间',e=>years(e.start_year,e.end_year)],
    ['地点',e=>e.place || '—'],['关联家族',e=>number(e.family_count)],['直接参与者',e=>number(e.participant_count)],
    ['时间重叠候选',e=>number(e.temporal_count)],
    ['图谱',e=><Link to={eventHref(e.event_id)+'#event-graph'}>事件图谱</Link>]]}/>
    <Pager data={d} onPage={p=>{const next=new URLSearchParams(params);next.set('page',String(p));setParams(next)}}/></>}</Data></>
}
type Participant = Person & { role:string; role_weight:number; certainty:number; evidence:string }
type TemporalCandidate = Person & { family_label:string; dynasty:string; office:string; start_year:number|null; end_year:number|null;
  tier_label?:string|null; central?:number; best_year?:number|null; score?:number; overlap:number }
type EvidenceCandidate = Person & { family_label:string; evidence_id:number; source_title:string; quote:string;
  quote_type:string; confidence?:number|null; status:string }
type LinkedFamily = Family & { score:number; level:string; best_year?:number; best_posting?:string }
const REVIEW_KEY='clioscope-review-v1'
function readReviews():Record<string,boolean> {
  try { return JSON.parse(localStorage.getItem(REVIEW_KEY) ?? '{}') as Record<string,boolean> }
  catch { return {} }
}
interface EventDetailData { event:Event; participants:Participant[]; temporal_candidates:TemporalCandidate[];
  evidence_candidates:EvidenceCandidate[]; families:Record<Level,LinkedFamily[]>; evidence:Evidence[];
  graph:EventGraphData; warnings:string[]; sources:string[] }
export function EventDetail() {
  const {id=''} = useParams()
  const state = useData<EventDetailData>('/events/'+enc(id))
  const [level,setLevel] = useState<Level>('direct')
  const [showAll,setShowAll] = useState(false)
  const [evidenceLimit,setEvidenceLimit] = useState(3)
  const [reviewed,setReviewed] = useState<Record<string,boolean>>(readReviews)
  function toggleReview(key:string) {
    const next={...reviewed,[key]:!reviewed[key]}
    setReviewed(next);localStorage.setItem(REVIEW_KEY,JSON.stringify(next))
  }
  function exportCandidates(d:EventDetailData) {
    const rows=[
      ...d.evidence_candidates.map(c=>({type:'文献待确认',event_id:d.event.event_id,person_id:c.person_id,
        person:c.name,family:c.family_label,source:c.source_title,quote:c.quote,evidence_id:c.evidence_id,
        reviewed:!!reviewed['ev:'+d.event.event_id+':'+c.person_id]})),
      ...d.temporal_candidates.map(c=>({type:'时间窗候选',event_id:d.event.event_id,person_id:c.person_id,
        person:c.name,family:c.family_label,office:c.office,start_year:c.start_year,end_year:c.end_year,
        overlap:c.overlap,reviewed:!!reviewed['tw:'+d.event.event_id+':'+c.person_id]})),
    ]
    save(new Blob([JSON.stringify(rows,null,2)],{type:'application/json'}),'候选核对-'+d.event.event_id+'.json')
  }
  useEffect(()=>{
    if(state.value && !state.value.participants.length) {
      if(state.value.families.temporal.length) setLevel('temporal')
      else if(state.value.families.network.length) setLevel('network')
    }
  },[state.value])
  return <><Breadcrumb to="/events">事件库</Breadcrumb><Data state={state}>{d=><>
    <Head title={d.event.name} lead={[d.event.domain,years(d.event.start_year,d.event.end_year),d.event.place].filter(Boolean).join(' · ')}>
      <a className="button" href="#event-graph">事件图谱</a>
      <Link className="button primary" to={'/inference'+query({event_id:id})}>角色推演</Link>
      <Link className="button" to={'/roshomon'+query({event_id:id})}>多视角</Link>
    </Head><Guide title="这一页怎么读" steps={[
      '“直接参与者”来自 event_participant，是有名有姓的参与记录，但未必覆盖所有参与者。',
      '“关联家族”分三层：直接参与、网络关联、时间重叠。没有直接参与者时，页面会优先打开“时间重叠”候选。',
      '时间重叠只说明家族成员的任职窗口与事件时间相交，不等于参与；请把它当线索，不要当下结论。',
      '页面底部的事件知识图谱以当前事件为中心：乌台诗案已补充可拖动图谱，其他事件保留入口、标注待补充。',
      '点家族可进入家族详情，点人物可进入人物档案，再沿证据追到原文。',
    ]} example="乌台诗案：直接参与者 9 人；关联家族可按三层切换"/>
    <div className="paper reading"><p>{d.event.description}</p>{d.event.significance && <p>{d.event.significance}</p>}
      {!!d.sources.length && <p className="muted">资料来源 · {d.sources.join('、')}</p>}</div>
    <Section title="直接参与者">{d.participants.length?<div className="card-grid">{d.participants.map(p=><article className="paper" key={p.person_id+'-'+p.role}>
      <h3>{p.family_id?personLink(p):p.name}</h3><Tag value="direct">{p.role}</Tag>
      <p>{p.evidence}</p><small>角色权重 {percent(p.role_weight)} · 确定性 {percent(p.certainty)}</small>
    </article>)}</div>:<div className="empty-guide"><Empty>未收录明确的直接参与者。</Empty>
      <p>这不等于无人参与，只说明事件参与者表没有登记。可以查看下方向“时间重叠”候选家族：它表示家族成员的任职窗口与事件时间窗相交，可能提供线索，但不能当作参与证据。</p>
      {!!d.families.temporal.length && <button className="primary" onClick={()=>setLevel('temporal')}>查看 {d.families.temporal.length} 个时间重叠候选</button>}</div>}</Section>
    {!d.participants.length && (!!d.evidence_candidates.length || !!d.temporal_candidates.length) && <div className="actions">
      <button onClick={()=>exportCandidates(d)}>导出候选核对清单</button>
    </div>}
    {!d.participants.length && !!d.evidence_candidates.length && <Section title="文献提到的关联人物 · 待确认">
      <p className="muted">这些人物在文本证据中与事件同时出现，但 event_participant 没有登记其参与。引用是线索，不是直接参与；需要人工确认角色。</p>
      <div className="card-grid">{d.evidence_candidates.map(c=><article className="paper" key={c.person_id}>
        <h3><Link to={'/persons/'+c.person_id}>{c.name}</Link></h3>
        <p>{c.quote}</p>
        <small>{c.family_label} · {c.source_title} · {c.quote_type}</small>
        <div className="actions"><Ref id={c.evidence_id}/><Tag>{c.status}</Tag>
          <button onClick={()=>toggleReview('ev:'+d.event.event_id+':'+c.person_id)}>
            {reviewed['ev:'+d.event.event_id+':'+c.person_id]?'已核对':'标记已核对'}</button></div>
      </article>)}</div></Section>}
    {!d.participants.length && !!d.temporal_candidates.length && <Section title="时间窗人物候选 · 不等于参与">
      <p className="muted">下列人物来自“时间重叠”家族，且其任职窗口与事件窗口相交；这是检索线索，不是 event_participant 的参与记录。核对状态只保存在本机浏览器，不会写回数据库。</p>
      <Table items={d.temporal_candidates} itemKey={x=>x.person_id} columns={[
        ['人物',x=><Link to={'/persons/'+x.person_id}>{x.name}</Link>],
        ['家族',x=>x.family_label],
        ['任职',x=>x.office],
        ['任职时间',x=>years(x.start_year,x.end_year)],
        ['重叠',x=>percent(x.overlap)],
        ['核对',x=><button onClick={()=>toggleReview('tw:'+d.event.event_id+':'+x.person_id)}>
          {reviewed['tw:'+d.event.event_id+':'+x.person_id]?'已核对':'标记'}</button>],
      ]}/></Section>}
    <Section title="关联家族"><Warnings items={d.warnings.filter(w=>!/时间重叠只表示/.test(w))}/><LevelTabs active={level} onPick={x=>{setLevel(x);setShowAll(false)}}
      counts={{direct:d.families.direct.length,network:d.families.network.length,temporal:d.families.temporal.length}}/>
      <Table items={showAll?d.families[level]:d.families[level].slice(0,15)} itemKey={f=>f.family_id} columns={[[ '家族',familyLink],['朝代',f=>f.dynasty],
        ['层级',f=><Tier family={f}/>],['最佳重叠年',f=>number(f.best_year)],['最佳任职',f=>f.best_posting || '—'],['关联分',f=>f.score?.toFixed(2) ?? '—']]}/>
      {d.families[level].length>15 && <div className="actions"><button onClick={()=>setShowAll(x=>!x)}>
        {showAll?'收起到前 15 家':'显示全部 '+d.families[level].length+' 家'}</button></div>}</Section>
    <Section title="文本证据" action={d.evidence.length>3 ? <button onClick={()=>setEvidenceLimit(x=>x===3?d.evidence.length:3)}>
      {evidenceLimit===3?'展开全部 '+d.evidence.length+' 条':'收起到前 3 条'}</button> : undefined}>
      <EvidenceItems items={d.evidence.slice(0,evidenceLimit)}/>
    </Section>
    <div id="event-graph">
      <Section title="事件知识图谱" action={<Tag value={d.graph.available?(d.graph.mode==='evidence'?'evidence':'direct'):'temporal'}>
        {d.graph.available?(d.graph.mode==='evidence'?'证据图':'已补充'):'入口已预留'}</Tag>}>
        <p className="muted">{d.graph.available
          ? (d.graph.mode==='evidence'
            ? '该事件没有直接参与者记录；图中展示文献证据与文献候选人物，边标“文献提及”，不写成参与。节点可拖动，画布可缩放。'
            : '以事件为中心：直接参与者、直接家族、关键任职与文本证据；节点可拖动，画布可缩放。图中只展开有明确记录的关系，不把网络关联或时间重叠画成参与。')
          : '以事件为中心：直接参与者、直接家族、关键任职与文本证据；节点可拖动，画布可缩放。'}</p>
        {d.graph.available && d.graph.focus && <p className="muted">图谱焦点：{d.graph.focus}</p>}
        {d.graph.available
          ? <Suspense fallback={<div className="empty">正在加载图谱…</div>}><EventGraph data={d.graph}/></Suspense>
          : <div className="empty-guide"><Empty>该事件的知识图谱尚未补充。</Empty>
              <p>{d.graph.message}</p>
              <p className="muted">已收录数据：{d.participants.length} 位直接参与者 · {d.families.direct.length + d.families.network.length + d.families.temporal.length} 家关联家族 · {d.evidence.length} 条文本证据。</p>
              <Link className="button" to={eventHref('E:wutai_1079')+'#event-graph'}>查看乌台诗案图谱</Link>
            </div>}
      </Section>
    </div>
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
  return <><Head title="人物检索" lead="按姓名查找人物档案，使用家族和人物编号区分同名。"/>
    <Guide title="怎么用 · 人物检索" steps={[
      '输入姓名、别名或人物编号，例如“苏轼”“苏东坡”“3767”。',
      '同名人物会用家族和编号区分；先确认家族，再打开档案。',
      '进入档案后可看仕宦时间线、入仕记录、人物关系、事件和文本证据。',
      '从人物档案可直接发起“人物对谈”，或打开关系网络。',
    ]} example="苏轼 / 苏东坡 → 3767 → 仕宦时间线 → 人物对谈"/>
    <form className="filter" onSubmit={e=>{e.preventDefault();setParams({q:String(new FormData(e.currentTarget).get('q')).trim()})}}>
      <Field label="人物姓名"><input name="q" defaultValue={term} placeholder="如 苏轼、李晟" maxLength={100}/></Field>
      <button className="primary">检索</button></form>
    <div className="source-suggestions" aria-label="人物示例">{['苏轼','李晟','苏辙','王安石'].map(name=>
      <button type="button" key={name} onClick={()=>setParams({q:name})}>{name}</button>)}</div>
    {!term && <Empty>输入姓名开始检索。</Empty>}<Data state={state}>{d=><Table items={d.persons}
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
    </Head><Guide title="这一页怎么读" steps={[
      '先看“仕宦时间线”：可切换实质任职、任职轨道和中央/地方。',
      '“入仕记录”说明入仕方式，恩荫会单独标出；“人物关系”可进入关系网络。',
      '事件按直接参与、网络关联、时间重叠分层；时间重叠不是参与。',
      '“文本证据”里的 E 编号可以打开原文侧栏。',
    ]} example="苏轼：仕宦时间线 → 事件 → 人物对谈"/>
    <Warnings items={d.warnings}/>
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
