import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { query, save, useData, type Count, type Event, type Family, type Page, type Stats } from './api'
import { Bars, Data, Empty, Field, Guide, Head, Metrics, Pager, Picker, Section, Table, Tier, Warnings, eventHref, familyHref, number, percent, quotes, tiers } from './ui'

const familyLink=(f:Pick<Family,'family_id'|'label'>)=><Link to={familyHref(f.family_id)}>{f.label}</Link>
const measures = {
  n_persons:'人物',n_officials:'官员',n_generations_with_official:'有官员代数',central_share:'中央占比',
  yin_share:'恩荫',kin_recommend:'亲属荐举',co_tenure_max:'同时任官峰值',n_direct_events:'直接事件',
  n_subfamilies:'房支数',quality_score:'质量评分',
} as const
type Measure=keyof typeof measures
const familyMeasures=Object.keys(measures) as Measure[]
const show=(k:string,value?:number|null)=>k.endsWith('share')?percent(value):number(value)

export function Compare() {
  const [params,setParams]=useSearchParams()
  const ids=(params.get('ids') || '').split(',').filter(Boolean)
  const [metric,setMetric]=useState<Measure>('n_officials')
  const [picker,setPicker]=useState(0)
  const state=useData<{items:Family[];warnings:string[]}>(ids.length>=2?'/families/compare'+query({ids:ids.join(',')}):null)
  const [selection,setSelection]=useState<Record<string,string>>({})
  const initial=useData<{family:Family}>(ids[0]?'/families/'+encodeURIComponent(ids[0]):null)
  return <><Head title="家族对比" lead="选取 2–4 个家族并排查阅规模、仕宦与证据覆盖。"/>
    <Guide title="怎么用 · 家族对比" steps={[
      '在“检索家族”输入框点一下，会看到核心家族的推荐列表；也可输入名称搜索。',
      '选 2–4 个家族，表格会并排显示人物、官员、代数、中央占比、恩荫和事件覆盖。',
      '“指标分布”可以切换指标，看几个家族的相对位置；样本小，不做显著性推断。',
    ]} example="苏氏（眉山） vs 韩氏（安阳） → 比较中央占比与恩荫"/>
    <div className="chips">{ids.map(id=><span className="selection" key={id}>
      {selection[id] ?? state.value?.items.find(x=>x.family_id===id)?.label ?? (initial.value?.family.family_id===id?initial.value.family.label:id)}
      <button aria-label={'移除家族 '+id} onClick={()=>setParams({ids:ids.filter(x=>x!==id).join(',')})}>×</button></span>)}</div>
    {ids.length<4 && <div className="filter"><Picker key={picker} kind="families" onPick={(id,label)=>{
      if(id && !ids.includes(id)){ setSelection(prev=>({...prev,[id]:label}));setParams({ids:[...ids,id].join(',')}) }
      setPicker(x=>x+1)
    }}/></div>}
    {ids.length<2 && <Empty>至少选择两个家族。</Empty>}
    <Data state={state}>{d=><><Warnings items={d.warnings}/>
      <Section title="指标对照"><Table items={familyMeasures} itemKey={x=>x} columns={[
        ['指标',x=>measures[x]],...d.items.map(f=>[f.label,(x:Measure)=>show(x,f[x])] as const).map(([k,v]):[string,(x:Measure)=>string]=>[k,v]),
      ]}/></Section>
      <Section title="指标分布" action={<Field label="选择指标"><select value={metric} onChange={e=>setMetric(e.target.value as Measure)}>
        {familyMeasures.map(k=><option key={k} value={k}>{measures[k]}</option>)}</select></Field>}>
        <Bars percentValues={metric.endsWith('share')} items={d.items.map(f=>({label:f.label,count:f[metric]??null}))}/></Section>
    </>}</Data>
  </>
}

type Cohort='consort'|'tang_non_consort'|'exclude_largest'|'exclude_top3'
interface ConsortFamily extends Family {consort:boolean;top1_share:number|null;top3_share:number|null;hhi:number|null}
interface ConsortData {items:ConsortFamily[]; summary:Record<Cohort,{n:number;metrics:Record<string,{n:number;mean:number|null;weighted:number|null}>}>;warnings:string[]}
const cohorts:Record<Cohort,string>={consort:'外戚',tang_non_consort:'唐代非外戚',exclude_largest:'剔除最大非外戚家族',exclude_top3:'剔除前三大非外戚家族'}
const consortMetrics={central_share:'中央占比',yin_share:'恩荫',kin_recommend:'亲属荐举',co_tenure_max:'同时任官峰值',
  n_direct_events:'直接事件',top1_share:'首位人物占比',top3_share:'前三位人物占比',hhi:'HHI'}
export function Consort() {
  const data=useData<ConsortData>('/consort')
  const [cohort,setCohort]=useState<Cohort>('tang_non_consort')
  const [weighted,setWeighted]=useState(false)
  return <><Head title="外戚与仕宦" lead="唐代核心家族中的外戚和非外戚样本对照。"/>
    <Guide title="怎么用 · 外戚仪表盘" steps={[
      '先看外戚样本只有 3 家，任何差异都只能描述，不能做因果或显著性推断。',
      '选择对照样本（唐代非外戚 / 剔除最大 / 剔除前三），切换是否按官员人数加权。',
      '看“样本均值”时同时留意 n；n 很小的指标应视为缺失或待补，而不是零。',
    ]} example="外戚 3 家 vs 唐代非外戚 12 家 → 只在描述层面比较"/>
    <Data state={data}>{d=><><Warnings items={d.warnings}/>
      <Metrics items={[[ '外戚家族',d.summary.consort.n],['唐代非外戚家族',d.summary.tang_non_consort.n],['当前对照样本',d.summary[cohort].n]]}/>
      <div className="filter"><Field label="对照样本"><select value={cohort} onChange={e=>setCohort(e.target.value as Cohort)}>
        {(Object.keys(cohorts) as Cohort[]).filter(x=>x!=='consort').map(x=><option key={x} value={x}>{cohorts[x]}</option>)}</select></Field>
        <label className="check"><input type="checkbox" checked={weighted} onChange={e=>setWeighted(e.target.checked)}/>按官员人数加权</label></div>
      <Section title="样本均值"><Table items={Object.entries(consortMetrics)} itemKey={x=>x[0]} columns={[
        ['指标',x=>x[1]],...(['consort',cohort] as Cohort[]).map((c):[string,(x:[string,string])=>string]=>[cohorts[c],([key])=>{
          const m=d.summary[c].metrics[key]
          const value=m[weighted?'weighted':'mean']
          return (value==null?'缺失':key==='hhi'?value.toFixed(3):show(key,value))+' · n='+m.n
        }]) ]}/></Section>
      <Section title="家族明细"><Table items={d.items} itemKey={f=>f.family_id} columns={[
        ['家族',familyLink],['分组',f=>f.consort?'外戚':'唐代非外戚'],['中央占比',f=>percent(f.central_share)],
        ['恩荫',f=>percent(f.yin_share)],['亲属荐举',f=>number(f.kin_recommend)],['同时任官峰值',f=>number(f.co_tenure_max)],
        ['直接事件',f=>number(f.n_direct_events)],['首位人物占比',f=>percent(f.top1_share)],['前三位人物占比',f=>percent(f.top3_share)],
        ['HHI',f=>f.hhi?.toFixed(3) ?? '缺失']]}/></Section>
    </>}</Data>
  </>
}
interface QualityData {
  tiers:(Count & {tier:string})[]; evidence:(Count & {quote_type:string})[];
  events:(Count & {level:string})[]; warnings:string[]; evidence_quality:Record<string,number>;
  expansion:{family_id:string;label:string;tier:string;n_curated:number;event_coverage:Record<string,number>}[];
  expansion_reviews:(Count & {review_status:string})[]
}
interface Gap extends Family {n_curated:number;n_generic:number;n_chronology:number;reason:string}
function exportQuality(data:QualityData, kind:'json'|'csv') {
  if(kind==='json') return save(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'史镜数据质量.json')
  const csv=[['家族','层级','整理证据','直接复核','网络复核','时间重叠复核'],...data.expansion.map(f=>[
    f.label,f.tier,f.n_curated,f.event_coverage.direct_confirmed ?? 0,f.event_coverage.network_only ?? 0,
    f.event_coverage.temporal_only ?? 0,
  ])].map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n')
  save(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}),'史镜扩族质量.csv')
}
export function Quality() {
  const state=useData<QualityData>('/quality/overview')
  const stats=useData<Stats>('/stats/overview')
  const [page,setPage]=useState(1)
  const [eventPage,setEventPage]=useState(1)
  const [tier,setTier]=useState('')
  const gaps=useData<Page<Gap>>('/quality/families'+query({tier,page}))
  const events=useData<Page<Event>>('/quality/events'+query({page:eventPage}))
  return <><Head title="数据质量" lead="查阅证据类型、事件分级、家族覆盖和扩族复核缺口。">
    {state.value && <><button onClick={()=>exportQuality(state.value!,'json')}>导出 JSON</button>
      <button onClick={()=>exportQuality(state.value!,'csv')}>扩族 CSV</button></>}
  </Head><Guide title="怎么用 · 数据质量" steps={[
    '先看“事件关联级别”和“证据类型”，理解直接参与、网络关联、时间重叠的区别。',
    '“无直接参与者的事件”不是空事件：很多事件还能从家族成员的任职与时间窗找到候选线索。',
    '扩族家的“事件复核”只到语境关联；不要把它和核心 30 家的直接参与同等级比较。',
    '需要进一步核对时，点事件或家族进入详情，查看证据和关联级别。',
  ]} example="乌台诗案：有直接参与者；另一些事件只有时间重叠候选"/>
    <Section title="覆盖与偏差提示">
      <Metrics items={[
        ['无直接参与者事件',events.value ? number(events.value.total) : '读取中'],
        ['核心 / 储备 / 候选', '30 / 56 / 164'],
        ['唐 / 宋家族', '166 / 71'],
        ['年谱 / 全部证据', '1,604 / 2,199'],
      ]}/>
      {stats.value && <p className="muted">快照：{number(stats.value.families)} 家 · {number(stats.value.persons)} 人 · {number(stats.value.events)} 事件 · {number(stats.value.text_evidence)} 条证据。</p>}
      <p className="muted">这些数字是当前研究库快照，不是历史真实比例。{events.value ? number(events.value.total) : '—'}/250 个事件没有直接参与者，说明“事件—家族”大多只能作为语境关联；唐、宋样本占比高，不应外推到全部朝代。</p>
    </Section>
    <Data state={state}>{d=><><Warnings items={d.warnings}/>
    <Metrics items={d.tiers.map(x=>[tiers[x.tier] ?? x.tier,number(x.count)])}/>
    <div className="two-col"><Section title="证据类型"><Bars items={d.evidence.map(x=>({label:quotes[x.quote_type] ?? x.quote_type,count:x.count}))}/></Section>
      <Section title="事件关联级别"><Bars items={d.events.map(x=>({label:x.level,count:x.count}))}/></Section></div>
    <Section title="首批扩族复核"><Table items={d.expansion} itemKey={x=>x.family_id} columns={[
      ['家族',familyLink],['层级',x=><Tier family={x}/>],['整理证据',x=>x.n_curated],
      ['直接参与',x=>x.event_coverage.direct_confirmed ?? 0],['网络关联',x=>x.event_coverage.network_only ?? 0],
      ['时间重叠',x=>x.event_coverage.temporal_only ?? 0]]}/></Section>
  </>}</Data>
  <Section title="家族覆盖缺口" action={<Field label="层级"><select value={tier} onChange={e=>{setTier(e.target.value);setPage(1)}}>
    <option value="">全部</option>{Object.entries(tiers).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>}>
    <Data state={gaps}>{d=><><Table items={d.items} itemKey={x=>x.family_id} columns={[
      ['家族',familyLink],['层级',x=><Tier family={x}/>],['整理',x=>x.n_curated],['年谱',x=>x.n_chronology],
      ['通用',x=>x.n_generic],['直接事件',x=>x.n_direct_events],['说明',x=>x.reason]]}/><Pager data={d} onPage={setPage}/></>}</Data></Section>
  <Section title="无直接参与者的事件 · 时间重叠候选"><p className="muted">这些事件没有登记直接参与者，但可以看家族成员任职与事件时间窗的候选重叠；它不等于参与。</p>
    <Data state={events}>{d=><><Table items={d.items} itemKey={x=>x.event_id} columns={[
    ['事件',x=><Link to={eventHref(x.event_id)}>{x.name}</Link>],['领域',x=>x.domain],['关联家族数',x=>number(x.family_count)],
    ['网络候选',x=>number(x.network_count)],['时间重叠候选',x=>number(x.temporal_count)]]}/>
    <Pager data={d} onPage={setEventPage}/></>}</Data></Section>
  </>
}

export function About() {
  return <><Head title="关于史镜" lead="家族研究与历史叙事工作台。"/>
    <div className="paper reading"><h2>资料口径</h2><p>档案查询使用交接包中的研究数据库，人物、家族与事件使用原始记录编号。</p>
      <p>直接参与来自参与者记录，网络关联来自关系路径，时间重叠表示任职窗口相交。年谱条目可能跨越多句或多年。</p>
      <h2>研究路径</h2><p>查家族：家族档案 → 家族详情 → 谱系 / 成员 / 房支 / 事件 / 证据。查人物：人物检索 → 人物档案 → 仕宦时间线 / 关系 / 事件。查事件：事件库 → 事件详情 → 直接参与者 / 关联家族 / 文本证据。</p>
      <h2>叙事路径</h2><p>从一段古籍开始：文本入戏 → 填写出处和原文 → 识别候选 → 确认并关联 → 角色推演。也可以从事件详情直接进入角色推演或多视角；每个叙事页都有“填入示例”。</p>
      <h2>从哪里开始</h2><p>第一次使用，建议打开“文本入戏”，填写《宋史·苏轼传》，点“填入乌台诗案示例”，再依次识别、关联、推演。这样能一次看到人物、事件、证据和三种叙事标签。</p>
      <h2>叙事标签</h2><p>有据条目附数据库引用；推测带置信度；虚构内容标明架空。</p>
      <p>无 DeepSeek 密钥时，叙事由本地模板生成。外戚样本为三家，仅用于描述性比较。</p>
    </div></>
}
