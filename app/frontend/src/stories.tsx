import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, enc, query, saveStory, useData, type Branch, type Claim, type Event, type Evidence, type Family, type Mode, type Page, type Person, type Story } from './api'
import { Data, Empty, EvidenceItems, Field, Guide, Head, labels, modes, percent, Picker, Ref, Section, Tag, Warnings, eventHref, familyHref, years } from './ui'

type Parse = {
  persons:(Person & {confidence:number;matched_text:string;alternatives:Person[]})[];
  events:(Event & {confidence:number})[]; offices:string[]; places:string[];
  unlinked:{text:string;reason:string}[]; warnings:string[]; source_title?:string
}
type Linked = {persons:Person[];events:Event[];families:Family[];evidence:Evidence[];warnings:string[];source_title?:string;
  paths:{family_id:string;event_id:string;level:string}[]}
const sample='元丰二年，苏轼以乌台诗案下御史台狱，苏辙上书为兄请罪。'
const sampleSource='《宋史·苏轼传》'
export function TextEntry() {
  const [source,setSource]=useState('')
  const [input,setInput]=useState('')
  const [parsed,setParsed]=useState<Parse>()
  const [people,setPeople]=useState<number[]>([])
  const [events,setEvents]=useState<string[]>([])
  const [linked,setLinked]=useState<Linked>()
  const [status,setStatus]=useState('')
  const [error,setError]=useState('')
  async function parse(e:FormEvent) {
    e.preventDefault();setStatus('正在检索候选…');setError('');setParsed(undefined);setLinked(undefined)
    try {
      const value=await api<Parse>('/text/parse',{text:input.trim(),source_title:source.trim()})
      setParsed(value)
      setPeople(value.persons.filter(x=>!x.alternatives.length).map(x=>x.person_id))
      setEvents(value.events.filter(x=>x.confidence>=0.9).map(x=>x.event_id))
    } catch(e) {setError((e as Error).message)} finally {setStatus('')}
  }
  async function link() {
    setStatus('正在汇集相关证据…');setError('');setLinked(undefined)
    try {setLinked(await api<Linked>('/text/link',{text:input,source_title:source.trim(),person_ids:people,event_ids:events}))}
    catch(e){setError((e as Error).message)} finally {setStatus('')}
  }
  return <><Head title="文本入戏" lead="先交代史料出处，再粘贴原文；史镜从文本中识别人物、事件、官职和地点，供你逐项确认。"/>
    <Guide open title="怎么用 · 文本入戏" steps={[
      '先填写史料名称或出处，例如《宋史·苏轼传》《资治通鉴》卷二百；这会作为模型理解文本的上下文。',
      '粘贴一段古籍原文，或点“填入示例”看一个完整案例。',
      '点“识别候选”后，勾选需要保留的人物与事件，再点“确认并关联”。',
      '关联结果可直接进入角色推演；所有推断都保留证据编号和“有据/推测”标签。',
    ]} example="《宋史·苏轼传》 + “元丰二年，苏轼以乌台诗案下御史台狱……”"/>
    <div className="two-col text-layout"><form className="paper" onSubmit={parse}>
      <div className="intake-note"><strong>第 1 步</strong><span>交代出处</span><strong>第 2 步</strong><span>粘贴原文</span></div>
      <Field label="史料名称 / 出处">
        <input value={source} maxLength={200} disabled={!!status} onChange={e=>{setSource(e.target.value);setParsed(undefined);setLinked(undefined)}}
          placeholder="如《宋史·苏轼传》、cnkgraph《苏轼年谱》"/>
      </Field>
      <div className="source-suggestions" aria-label="出处示例">
        {[sampleSource,'《宋史·苏轼传》','cnkgraph《苏轼年谱》'].filter((x,i,a)=>a.indexOf(x)===i).map(x=>
          <button type="button" key={x} disabled={!!status} onClick={()=>{setSource(x);setParsed(undefined);setLinked(undefined)}}>{x}</button>)}
      </div>
      <Field label="古籍文本"><textarea required maxLength={20000} rows={10} value={input} disabled={!!status}
        onChange={e=>{setInput(e.target.value);setParsed(undefined);setLinked(undefined)}} placeholder="粘贴一段古籍或历史笔记…"/></Field>
      <p className="muted">{input.length.toLocaleString('zh-CN')} / 20,000 字</p>
      <div className="actions"><button className="primary" disabled={!!status || !input.trim()}>识别候选</button>
        <button type="button" disabled={!!status} onClick={()=>{setSource(sampleSource);setInput(sample);setParsed(undefined);setLinked(undefined)}}>填入乌台诗案示例</button></div>
    </form><section className="paper"><h2>候选实体</h2>{!parsed && <div className="empty-guide">
      <Empty>识别后可逐项确认候选。</Empty>
      <p className="muted">建议先填出处，再粘贴 50–500 字的原文。示例会识别出苏轼、苏辙、乌台诗案和御史台。</p>
    </div>}
      {parsed && <><Warnings items={parsed.warnings}/>
        <h3>人物</h3>{parsed.persons.length ? parsed.persons.map(x=><label className="candidate" key={x.person_id}>
          <input type="checkbox" checked={people.includes(x.person_id)} disabled={!!status}
            onChange={e=>{setPeople(e.target.checked?[...people,x.person_id]:people.filter(id=>id!==x.person_id));setLinked(undefined)}}/>
          <span><strong>{x.name}</strong><small>{x.family_label} · {x.person_id} · {percent(x.confidence)}</small></span></label>)
          : <p>未识别到入库人物。</p>}
        <h3>事件</h3>{parsed.events.length ? parsed.events.map(x=><label className="candidate" key={x.event_id}>
          <input type="checkbox" checked={events.includes(x.event_id)} disabled={!!status}
            onChange={e=>{setEvents(e.target.checked?[...events,x.event_id]:events.filter(id=>id!==x.event_id));setLinked(undefined)}}/>
          <span><strong>{x.name}</strong><small>{percent(x.confidence)}</small></span></label>) : <p>未识别到入库事件。</p>}
        <p>官职 · {parsed.offices.join('、') || '未匹配'}</p><p>地点 · {parsed.places.join('、') || '未匹配'}</p>
        {!!parsed.unlinked.length && <><h3>未收录候选</h3><ul>{parsed.unlinked.map(x=><li key={x.text}>{x.text} · {x.reason}</li>)}</ul></>}
        <button className="primary" onClick={link} disabled={!!status || people.length+events.length===0}>确认并关联</button>
      </>}
    </section></div>
    {status && <p className="notice" role="status">{status}</p>}{error && <p className="notice error" role="alert">{error}</p>}
    {linked && <Section title="关联档案"><Warnings items={linked.warnings}/>
      {!!linked.source_title && <p className="muted">出处 · {linked.source_title}</p>}
      <div className="chips">{linked.persons.map(x=><Link className="button" to={'/persons/'+x.person_id} key={'p'+x.person_id}>{x.name}</Link>)}
        {linked.families.map(x=><Link className="button" to={familyHref(x.family_id)} key={x.family_id}>{x.label}</Link>)}
        {linked.events.map(x=><Link className="button" to={eventHref(x.event_id)} key={x.event_id}>{x.name}</Link>)}</div>
      {linked.paths.map(p=><p key={p.family_id+p.event_id}>{linked.families.find(f=>f.family_id===p.family_id)?.label} · {linked.events.find(e=>e.event_id===p.event_id)?.name} <Tag>{p.level}</Tag></p>)}
      {linked.events[0] && <Link className="button primary" to={'/inference'+query({event_id:linked.events[0].event_id,person_id:linked.persons[0]?.person_id})}>进入角色推演</Link>}
      <details className="paper"><summary>查看检索证据 · {linked.evidence.length} 条</summary><EvidenceItems items={linked.evidence}/></details>
    </Section>}
  </>
}

const tasks={
  inference:{endpoint:'role-inference',title:'事件角色推演',lead:'将事件原有记录与可能的角色解读放在一起阅读。'},
  roshomon:{endpoint:'roshomon',title:'罗生门',lead:'选择同一事件的三至五个视角，比较各自的解读。'},
  dialogue:{endpoint:'dialogue',title:'人物对谈',lead:'围绕一位人物提问，打开回答中引到的记录。'},
  chronicle:{endpoint:'family-chronicle',title:'家族编年',lead:'按家族、房支及时间整理材料，生成纪录或小说段落。'},
  counterfactual:{endpoint:'counterfactual',title:'如果线',lead:'改变一个条件，查看架空分支。'},
  scene:{endpoint:'scene',title:'场景写作',lead:'选择事件并描述要写的场景。'}
} as const
export type Task=keyof typeof tasks
const examples:Record<Task,{label:string;event?:string;person?:string;family?:string;question?:string;focus?:string}>={
  inference:{label:'乌台诗案 · 苏轼',event:'E:wutai_1079',person:'3767',family:'F:61b7bf0a79',focus:'政治'},
  roshomon:{label:'乌台诗案 · 多视角',event:'E:wutai_1079'},
  dialogue:{label:'问苏轼 · 乌台诗案',person:'3767',question:'你如何看待乌台诗案？'},
  chronicle:{label:'眉山苏氏 · 家族编年',family:'F:61b7bf0a79'},
  counterfactual:{label:'如果苏轼未被贬黄州',event:'E:wutai_1079',question:'苏轼没有被贬黄州'},
  scene:{label:'黄州江边夜谈',event:'E:wutai_1079',question:'黄州江边，苏轼与苏辙夜谈'},
}
const DRAFT_KEY='history-mirror-drafts-v1'
type Draft={id:string;story:Story}
function drafts():Draft[] {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '[]') as Draft[] }
  catch { return [] }
}
function setDrafts(value:Draft[]) { localStorage.setItem(DRAFT_KEY,JSON.stringify(value)) }
function draftStory(story:Story) {
  const item={id:crypto.randomUUID(),story}
  setDrafts([item,...drafts()].slice(0,24))
  return item.id
}
function technicalWarning(value:string) {
  return /时间重叠|模型返回|证据包之外|已移除|本地模板|mock|未通过叙事协议|服务不可用|未入库|可推荐/.test(value)
}
function cleanClaimText(value:string) {
  return value.replace(/^\s*【[^】]{1,20}】\s*/,'').trim()
}
function StoryParagraph({claim,text:override}:{claim:Claim;text?:string}) {
  const text=override ?? cleanClaimText(claim.text)
  return <p className={'story-p '+claim.type}>
    <span className={'story-mark '+claim.type}>{labels[claim.type]}</span>
    {claim.type==='inference' && <span className="story-confidence">置信度 {percent(claim.confidence)}</span>}
    <span className="story-text">{text}</span>
    {!!claim.evidence_ids.length && <span className="story-refs">{claim.evidence_ids.map(id=><Ref id={id} key={id}/>)}</span>}
  </p>
}
function StoryView({story,task}:{story:Story;task?:Task}) {
  const visible=story.warnings.filter(w=>!technicalWarning(w))
  const voices=task==='roshomon'
  const voiceRows=story.claims.map(claim=>{
    const match=cleanClaimText(claim.text).match(/^\s*([^：:]{1,30})视角[：:]\s*/)
    return {claim,voice:match?.[1]?.trim()||'',text:match?cleanClaimText(claim.text).slice(match[0].length):cleanClaimText(claim.text)}
  })
  const sceneRows=voiceRows.filter(x=>!x.voice && !x.text.startsWith('合观'))
  const reflectionRows=voiceRows.filter(x=>!x.voice && x.text.startsWith('合观'))
  const grouped=new Map<string,typeof voiceRows>()
  for (const row of voiceRows.filter(x=>x.voice)) {
    grouped.set(row.voice,[...(grouped.get(row.voice)||[]),row])
  }
  return <article className={'story-reader mode-'+story.mode+(voices?' story-voices':'')}>
    <header className="story-head">
      <p className="story-kicker">{task==='counterfactual'?'IF / 分岔之后':task==='roshomon'?'同一事件 · 多种视角':task==='chronicle'?'家族纪年':task==='scene'?'场景':'史料与推演'}</p>
      <h2>{story.title}</h2>
      <Tag value={story.mode}>{modes[story.mode]}模式</Tag>
    </header>
    {!!visible.length && <Warnings items={visible}/>}
    {!!story.cast.length && <div className="story-cast" aria-label="叙事人物">
      {story.cast.map((p,index)=><span key={p.person_id+'-'+String(index)}><strong>{p.name}</strong>{p.role && <small>{p.role}</small>}</span>)}
    </div>}
    <div className="story-body">{voices ? <>
      {!!sceneRows.length && <div className="story-scene">{sceneRows.map((row,i)=><StoryParagraph key={i} claim={row.claim} text={row.text}/>)}</div>}
      {[...grouped].map(([name,rows])=><section className="story-voice" key={name}>
        <h3>{name}</h3>{rows.map((row,i)=><StoryParagraph key={i} claim={row.claim} text={row.text}/>)}</section>)}
      {!!reflectionRows.length && <div className="story-reflection">{reflectionRows.map((row,i)=><StoryParagraph key={i} claim={row.claim} text={row.text}/>)}</div>}
    </> : story.claims.map((c,i)=><StoryParagraph key={i} claim={c}/>)}</div>
    {!!story.cast.some(p=>p.alternatives.length) && <details className="story-footnotes"><summary>其他可能的解释</summary>
      {story.cast.filter(p=>p.alternatives.length).map(p=><p key={p.person_id}><strong>{p.name}</strong>：{p.alternatives.join('；')}</p>)}</details>}
  </article>
}
function Waiting() {
  const [seconds,setSeconds]=useState(0)
  useEffect(()=>{const timer=setInterval(()=>setSeconds(v=>v+1),1000);return()=>clearInterval(timer)},[])
  return <p className="notice" role="status">{seconds<2?'正在检索证据…':seconds<8?'正在组织角色和证据…':'正在生成并校验叙事…'} <small>{seconds} 秒</small></p>
}
export function Narrative({task}:{task:Task}) {
  const [params]=useSearchParams()
  const descriptor=tasks[task]
  const [event,setEvent]=useState(params.get('event_id') || '')
  const [person,setPerson]=useState(params.get('person_id') || '')
  const [family,setFamily]=useState(params.get('family_id') || '')
  const [branch,setBranch]=useState('')
  const [focus,setFocus]=useState('')
  const [question,setQuestion]=useState('')
  const [mode,setMode]=useState<Mode>(task==='counterfactual' || task==='scene'?'fiction':task==='chronicle' || task==='dialogue'?'evidence':'inference')
  const [picked,setPicked]=useState<Person[]>([])
  const [story,setStory]=useState<Story>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [draft,setDraft]=useState('')
  const [history,setHistory]=useState<{question:string;story:Story}[]>([])
  const eventTask=['inference','roshomon','counterfactual','scene'].includes(task)
  const eventRecord=useData<{event:Event}>(event&&task==='counterfactual'?'/events/'+enc(event):null)
  const cast=useData<Page<Person & {role?:string;level?:string}>>(event&&task==='roshomon'?'/events/'+enc(event)+'/cast?page_size=40':null)
  const branches=useData<Page<Branch>>(family&&task==='chronicle'?'/families/'+enc(family)+'/branches?page_size=100':null)
  const chronicle=useData<Page<{generation:number|null;first_year:number|null;last_year:number|null;members:number}>>(
    family&&task==='chronicle'?'/families/'+enc(family)+'/chronology'+query({branch_id:branch,page_size:100}):null)
  const modesAvailable:Mode[]=task==='counterfactual'||task==='scene'?['fiction']:task==='chronicle'?['evidence','fiction']:['evidence','inference','fiction']
  const showInput=['dialogue','counterfactual','scene'].includes(task)
  const canGenerate=(!eventTask||!!event) && (task!=='chronicle'||!!family) && (task!=='dialogue'||!!person) &&
    (!showInput||!!question.trim()) && (task!=='roshomon'||picked.length===0||picked.length>=3)
  const example=examples[task]
  function clean(){setStory(undefined);setError('');setDraft('')}
  function useExample(){
    clean();setHistory([]);setPicked([])
    setEvent(example.event || '')
    setPerson(example.person || '')
    setFamily(example.family || '')
    setBranch('')
    setFocus(example.focus || '')
    setQuestion(example.question || '')
    setMode(task==='counterfactual'||task==='scene'?'fiction':task==='chronicle'?'evidence':'inference')
  }
  async function generate(e:FormEvent) {
    e.preventDefault();if(!canGenerate || busy)return
    setBusy(true);clean()
    const body={
      mode,event_id:event||undefined,person_id:person?Number(person):undefined,family_id:family||undefined,
      branch_id:branch||undefined,focus:focus||undefined,
      perspective_person_ids:task==='roshomon'?picked.map(x=>x.person_id):undefined,
      question:task==='dialogue'?question.trim():undefined,change:task==='counterfactual'?question.trim():undefined,
      scene_goal:task==='scene'?question.trim():undefined,style:task==='chronicle'?(mode==='fiction'?'novel':'documentary'):undefined,
    }
    try {
      const response=await api<Story>('/narrative/'+descriptor.endpoint,body)
      setStory(response)
      if(task==='dialogue'){setHistory(previous=>[...previous,{question,story:response}]);setQuestion('')}
    } catch(e){setError((e as Error).message)} finally {setBusy(false)}
  }
  async function exportAs(format:'md'|'json') {
    if(!story)return
    try {await saveStory(story,format)} catch(e){setError((e as Error).message)}
  }
  return <><Head title={descriptor.title} lead={descriptor.lead}><Tag value={mode}>{modes[mode]}模式</Tag></Head>
    <Guide open title={'怎么用 · '+descriptor.title} steps={task==='inference'?[
      '先选一个事件；再从事件相关人物中选一个，或检索任意入库人物。',
      '选填家族和关注点，帮助模型把证据收窄到某一支系或某一类角色。',
      '选择“考据/推演/架空”，点“生成叙事”。建议先看“推演”，再对照“考据”。',
      '每条段落都标有“有据/推测/虚构”；点 E 编号可打开证据侧栏。',
    ]:task==='roshomon'?[
      '先选事件，系统会从直接参与者和事件角色中推荐视角人物。',
      '选择 3–5 位视角人物；留空则由系统推荐。',
      '生成后每位人物会得到独立的“姓名视角”段落，便于比较同一事件的不同解释。',
    ]:task==='dialogue'?[
      '先选人物，再输入一个具体问题；问题越具体，证据收窄越准确。',
      '回答中的“有据”段落来自数据库，“推测”段落会带置信度。',
      '可以连续追问，历史会保留在当前页面。',
    ]:task==='chronicle'?[
      '先选家族；可选房支，进一步收窄到某一支。',
      '“纪录片”偏向有据材料，“小说”允许虚构叙事。',
      '生成前会显示按代际汇总的时间线，方便核对材料覆盖。',
    ]:task==='counterfactual'?[
      '先选事件，再写一个明确的改动条件。',
      '输出全部标为“虚构”，不引用真实 evidence_id。',
      '事件档案会与架空分支并排显示，方便对照。',
    ]:[
      '先选事件，再描述人物、地点或场景目标。',
      '场景写作全部为“虚构”，但人物和事件仍来自数据库。',
      '可以先用“角色推演”看有据材料，再来写场景。',
    ]} example={example.label}/>
    {task==='dialogue' && !!history.length && <div className="stack chat">{history.map((turn,i)=><div key={i}><p className="bubble">{turn.question}</p>
      <StoryView story={turn.story}/></div>)}</div>}
    <form className="paper workflow" onSubmit={generate}>
      <fieldset disabled={busy}><legend>生成条件</legend><div className="filter">
        {eventTask && <Picker kind="events" value={event} onPick={id=>{setEvent(id);setPicked([]);clean()}}/>}
        {(task==='inference'||task==='dialogue') && <Picker kind="persons" value={person} onPick={id=>{setPerson(id);clean();setHistory([])}}/>}
        {(task==='chronicle'||task==='inference') && <Picker kind="families" value={family} onPick={id=>{setFamily(id);setBranch('');clean()}}/>}
        {branches.value && <Field label="房支"><select value={branch} onChange={e=>{setBranch(e.target.value);clean()}}><option value="">整个家族</option>
          {branches.value.items.map(b=><option key={b.subfamily_id} value={b.subfamily_id}>{b.label}</option>)}</select></Field>}
        {task==='inference' && <Field label="关注点"><select value={focus} onChange={e=>{setFocus(e.target.value);clean()}}><option value="">综合</option>
          {['政治','军事','财政','文化','家族利益'].map(x=><option key={x}>{x}</option>)}</select></Field>}
      </div>
      {modesAvailable.length>1 && <div className="tabs" aria-label="叙事模式">{modesAvailable.map(x=><button key={x} type="button"
        aria-pressed={mode===x} className={x} onClick={()=>{setMode(x);clean();setHistory([])}}>{task==='chronicle'?(x==='evidence'?'纪录片':'小说'):modes[x]}</button>)}</div>}
      {task==='roshomon' && event && <><h3>视角人物</h3><p className="muted">留空将从直接参与者中推荐，也可检索其他人物。</p>
        <div className="chips">{picked.map(x=><button type="button" key={x.person_id} onClick={()=>{setPicked(picked.filter(p=>p.person_id!==x.person_id));clean()}}>{x.name} ×</button>)}</div>
        <Data state={cast}>{d=><div className="chips">{d.items.filter((x,i,all)=>all.findIndex(y=>y.person_id===x.person_id)===i).slice(0,10).map(x=>
          <button type="button" key={x.person_id} disabled={picked.length>=5 || picked.some(p=>p.person_id===x.person_id)}
            onClick={()=>{setPicked([...picked,x]);clean()}}>{x.name} · {x.role || x.level}</button>)}</div>}</Data>
        {picked.length<5 && <Picker key={picked.length} kind="persons" onPick={(id,name)=>{if(id&&!picked.some(p=>p.person_id===Number(id))){
          setPicked([...picked,{person_id:Number(id),name}]);clean()
        }}}/>}</>}
      {showInput && <Field label={task==='dialogue'?'要问的问题':task==='counterfactual'?'改变一个条件':'场景目标'}>
        <textarea required rows={3} maxLength={task==='dialogue'?2000:1000} value={question} onChange={e=>setQuestion(e.target.value)}
          placeholder={task==='dialogue'?'如 你如何看待乌台诗案？':task==='counterfactual'?'如 苏轼没有被贬黄州':'写明人物、地点或场景目标'}/></Field>}
      <div className="actions">
        <button type="button" disabled={busy} onClick={useExample}>填入示例：{example.label}</button>
        <button className="primary" disabled={!canGenerate || busy}>{task==='dialogue'?'发送问题':'生成叙事'}</button>
      </div>
      </fieldset>
    </form>
    {task==='counterfactual' && eventRecord.value && <section className="branch-hero">
      <p className="branch-kicker">分岔点 · IF</p>
      <h2>{question.trim() ? '如果' + question.trim() : '如果……'}</h2>
      <div className="branch-grid">
        <div className="branch-origin"><span className="branch-label">事件档案</span>
          <h3>{eventRecord.value.event.name} · {years(eventRecord.value.event.start_year,eventRecord.value.event.end_year)}</h3>
          <p>{eventRecord.value.event.description}</p></div>
        <div className="branch-offshoot"><span className="branch-label">架空分支 · THEN</span>
          <p>{story?.summary ? cleanClaimText(story.summary) : '输入一个改动条件，生成这条分岔之后的连锁反应。'}</p></div>
      </div>
    </section>}
    {family && task==='chronicle' && <Section title="代际时间线"><Data state={chronicle}>{d=>d.items.length ?
      <ol className="timeline">{d.items.map(g=><li key={g.generation ?? 'unknown'}><time>{years(g.first_year,g.last_year)}</time>
        <div><h3>{g.generation==null?'代际未详':'第 '+g.generation+' 代'}</h3><p>{g.members} 位成员 · 依据人物索引年</p></div>
      </li>)}</ol>:<Empty/>}</Data></Section>}
    {busy && <Waiting/>}{error && <p className="notice error" role="alert">{error}</p>}
    {story && <>{task!=='dialogue' && <StoryView
      story={task==='counterfactual' && story.claims.length>1 ? {...story,claims:story.claims.slice(1)} : story}
      task={task}/>}
      <div className="actions">
        <button onClick={()=>exportAs('md')}>导出 Markdown</button><button onClick={()=>exportAs('json')}>导出 JSON</button>
        {draft ? <Link className="button" to={'/studio'+query({draft})}>打开工坊草稿</Link> :
          <button onClick={()=>{try{setDraft(draftStory(story))}catch(e){setError((e as Error).message)}}}>保存到工坊</button>}
      </div></>}
  </>
}

export function Studio() {
  const [params,setParams]=useSearchParams()
  const [items,setItems]=useState(drafts)
  const [selected,setSelected]=useState(params.get('draft') || items[0]?.id || '')
  const [filter,setFilter]=useState<Mode>('fiction')
  const [error,setError]=useState('')
  const [status,setStatus]=useState('')
  const item=items.find(x=>x.id===selected)
  function update(build:(s:Story)=>Story) {
    const next=items.map(d=>d.id===selected?{...d,story:build(d.story)}:d)
    try {setDrafts(next);setItems(next);setStatus('草稿已保存')}catch(e){setError((e as Error).message)}
  }
  function editClaim(index:number,text:string) {
    update(s=>({...s,claims:s.claims.map((c,i)=>i===index?{...c,text}:c)}))
  }
  async function exportCurrent(format:'md'|'json') {
    if(!item)return
    setError('')
    const story=item.story
    const claims=story.claims.filter(c=>filter==='fiction'||(filter==='inference'?c.type!=='fiction':c.type==='fact'))
    if(!claims.length){setError('所选版本没有符合标签的段落。');return}
    const draft={...story,mode:claims.every(c=>c.type==='fiction')?'fiction':claims.some(c=>c.type!=='fact')?'inference':'evidence',
      summary:claims[0].text,narrative:claims.map(c=>'【'+labels[c.type]+'】'+c.text).join('\n'),claims} as Story
    try {await saveStory(draft,format)}catch(e){setError((e as Error).message)}
  }
  return <><Head title="创作工坊" lead="整理本机保存的叙事草稿、标题和引用。">
    <Link className="button" to="/scene">写新场景</Link>
  </Head><Guide title="怎么用 · 创作工坊" steps={[
    '先在任一叙事页生成内容，再点“保存到工坊”。',
    '草稿只保存在本机浏览器；换设备不会同步。',
    '“导出视图”可以只导出有据条目、有据+推测，或完整草稿。',
    '有据段落不可编辑，推测和虚构段落可以改；导出时仍保留引用编号。',
  ]} example="角色推演 → 保存到工坊 → 编辑标题 → 导出 Markdown"/>
    {!item ? <Empty>在叙事页面生成并保存草稿后，可在此查看。</Empty>:<>
    <div className="filter"><Field label="草稿"><select value={selected} onChange={e=>{setSelected(e.target.value);setParams({draft:e.target.value});setError('');setStatus('')}}>
      {items.map(d=><option key={d.id} value={d.id}>{d.story.title}</option>)}</select></Field>
      <Field label="导出视图"><select value={filter} onChange={e=>setFilter(e.target.value as Mode)}>
        <option value="evidence">考据版 · 有据条目</option><option value="inference">推演版 · 有据与推测</option><option value="fiction">完整草稿</option>
      </select></Field><button onClick={()=>exportCurrent('md')}>导出 Markdown</button><button onClick={()=>exportCurrent('json')}>导出 JSON</button></div>
    <div className="paper"><Field label="标题"><input value={item.story.title} maxLength={200} onChange={e=>update(s=>({...s,title:e.target.value}))}/></Field></div>
    <Section title="段落">{item.story.claims.map((c,i)=><article className={'claim '+c.type} key={i}>
      <Tag value={c.type}>{labels[c.type]}</Tag>
      {c.type==='fact'?<p>{c.text}</p>:<Field label={'编辑段落 '+(i+1)}><textarea rows={3} maxLength={1000} value={c.text} onChange={e=>editClaim(i,e.target.value)}/></Field>}
      <div className="actions">{c.evidence_ids.map(id=><Ref id={id} key={id}/>)}</div></article>)}</Section>
    <Section title="引用清单"><div className="chips">{[...new Set(item.story.claims.flatMap(c=>c.evidence_ids))].map(id=><Ref id={id} key={id}/>)}</div>
      {!item.story.claims.some(c=>c.evidence_ids.length) && <Empty>这份草稿没有文本证据引用。</Empty>}</Section>
    {status && <p className="muted" role="status">{status}</p>}
  </>}{error && <p className="notice error" role="alert">{error}</p>}</>
}
