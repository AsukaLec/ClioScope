import { useEffect, useMemo, useRef, useState } from 'react'
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { enc, query, useData, type Branch, type Family, type Page, type Person, type Relation } from './api'
import { Breadcrumb, Data, Empty, Field, Guide, Head, Pager, Picker, Ref, Section, Table, Tag, Warnings, familyHref } from './ui'

function Graph({ elements, onNode, onEdge, label, download = false }: {
  elements: ElementDefinition[]; onNode: (id:string)=>void; onEdge?: (id:string)=>void; label:string; download?:boolean
}) {
  const container=useRef<HTMLDivElement>(null)
  const instance=useRef<Core>()
  const actions=useRef({onNode,onEdge})
  actions.current={onNode,onEdge}
  useEffect(()=>{
    if (!container.current) return
    const cy=cytoscape({container:container.current,elements,layout:{name:'preset',padding:38},
      minZoom:0.06,maxZoom:3,
      style:[
        {selector:'node',style:{'label':'data(label)','font-size':10,'text-valign':'bottom','text-margin-y':4,
          'background-color':'data(color)','color':'#332b22','width':23,'height':23}},
        {selector:'node.official',style:{width:28,height:28}},
        {selector:'node.female',style:{shape:'diamond'}},
        {selector:'node.direct',style:{'border-width':3,'border-color':'#a63a2b'}},
        {selector:'edge',style:{width:1.5,'line-color':'#9a8976','target-arrow-color':'#9a8976','target-arrow-shape':'triangle',
          'curve-style':'bezier'}},
        {selector:':selected',style:{'overlay-opacity':0.18,'overlay-color':'#a63a2b'}}
      ]})
    instance.current=cy
    cy.on('tap','node',e=>actions.current.onNode(e.target.id()))
    cy.on('tap','edge',e=>actions.current.onEdge?.(e.target.id()))
    const ro=new ResizeObserver(()=>cy.resize())
    ro.observe(container.current)
    return ()=>{ro.disconnect();cy.destroy();instance.current=undefined}
  },[elements])
  function zoom(factor:number) {
    const cy=instance.current
    if (cy) cy.zoom({level:cy.zoom()*factor,renderedPosition:{x:cy.width()/2,y:cy.height()/2}})
  }
  function exportGraph() {
    const cy=instance.current
    if (!cy) return
    const a=document.createElement('a')
    a.href=cy.png({full:true,scale:2,bg:'#faf7f0'})
    a.download='史镜谱系.png';a.click()
  }
  return <div className="graph-shell"><div className="actions graph-tools">
    <button onClick={()=>zoom(1.25)} aria-label="放大">＋</button><button onClick={()=>zoom(0.8)} aria-label="缩小">−</button>
    <button onClick={()=>instance.current?.fit(undefined,38)}>适应画布</button>
    {download && <button onClick={exportGraph}>导出 PNG</button>}
  </div><div className="graph" ref={container} role="img" aria-label={label}/></div>
}

interface TreeNode { id:string; name:string; generation:number; is_official:boolean; female:boolean; branch_id:string|null; has_direct_event:boolean }
interface TreeData { nodes:TreeNode[]; edges:{source:string;target:string;evidence_id:number|null;type:string}[]; warnings:string[]; first_generation:number }
const colors=['#525e49','#997240','#4f715f','#825640','#66557c','#5b7083']
function branchColor(id:string|null) {
  if (!id) return colors[0]
  let i=0
  for (const c of id) i=(i*31+c.charCodeAt(0))%colors.length
  return colors[i]
}
export function Tree() {
  const {id=''}=useParams()
  return <TreeRecord key={id} id={id}/>
}
function TreeRecord({id}:{id:string}) {
  const [first,setFirst]=useState('')
  const [count,setCount]=useState('6')
  const [branch,setBranch]=useState('')
  const [official,setOfficial]=useState(false)
  const [picked,setPicked]=useState('')
  const path='/families/'+enc(id)
  const family=useData<{family:Family}>(path)
  const branches=useData<Page<Branch>>(path+'/branches?page_size=100')
  const tree=useData<TreeData>(path+'/tree'+query({min_generation:first,max_generations:count,branch_id:branch,official_only:official}))
  const node=tree.value?.nodes.find(x=>x.id===picked)
  const person=useData<{person:Person}>(node?'/persons/'+node.id:null)
  const elements=useMemo(()=>{
    const d=tree.value
    if (!d) return []
    const gens=[...new Set(d.nodes.map(n=>n.generation))]
    const result:ElementDefinition[]=[]
    let start=0
    for (const generation of gens) {
      const group=d.nodes.filter(x=>x.generation===generation)
      const lines=Math.ceil(group.length/12)
      for (const [i,n] of group.entries()) {
        const css=[n.is_official?'official':'',n.female?'female':'',n.has_direct_event?'direct':''].join(' ')
        result.push({data:{id:n.id,label:n.name || n.id,color:n.is_official?branchColor(n.branch_id):'#b0a595'},classes:css,
          position:{x:(i%12)*80,y:start+Math.floor(i/12)*52}})
      }
      start+=lines*52+42
    }
    for (const e of d.edges) result.push({data:{id:e.source+'-'+e.target,source:e.source,target:e.target}})
    return result
  },[tree.value])
  return <><Breadcrumb to={familyHref(id)}>{family.value?.family.label ?? '家族档案'}</Breadcrumb>
    <Head title="家族谱系" lead="按代际与房支查阅成员，点击节点打开人物资料。"/>
    <Guide title="怎么用 · 家族谱系" steps={[
      '节点按数据库代际排列；颜色和标签区分官员、女性和有直接事件的人物。',
      '连线只画已导入的父子关系（来自 CBDB KIN_DATA），不按姓氏或代际猜测。',
      '可以调起始代际、显示跨度、房支，或只看官员。',
      '点节点看人物摘要；展开下方成员列表，可在长家族中快速定位。',
    ]} example="苏氏（眉山）：第 0–6 代 → 苏轼 → 人物档案"/>
    <div className="filter">
      <Field label="起始代际"><input type="number" value={first} placeholder={String(tree.value?.first_generation ?? 0)}
        onChange={e=>{setFirst(e.target.value);setPicked('')}}/></Field>
      <Field label="显示跨度"><select value={count} onChange={e=>{setCount(e.target.value);setPicked('')}}>
        {[3,6,10,20,50].map(x=><option key={x} value={x}>{x} 代</option>)}</select></Field>
      <Field label="房支"><select value={branch} onChange={e=>{setBranch(e.target.value);setPicked('')}}><option value="">全部</option>
        {branches.value?.items.map(b=><option key={b.subfamily_id} value={b.subfamily_id}>{b.label}</option>)}</select></Field>
      <label className="check"><input type="checkbox" checked={official} onChange={e=>{setOfficial(e.target.checked);setPicked('')}}/>只看官员</label>
    </div><Data state={tree}>{d=><><Warnings items={d.warnings}/>
      {!!elements.length ? <><div className="graph-layout"><Graph elements={elements} onNode={setPicked} label="按代际排布的家族成员图" download/>
        {node && <aside className="paper node-details" aria-label="人物资料"><h2>{node.name}</h2><p>{node.generation<0?'代际未详':'第 '+node.generation+' 代'}</p>
          <div className="actions"><Tag>{node.is_official?'有实质任职':'无实质任职记录'}</Tag>{node.has_direct_event && <Tag value="direct">有直接事件</Tag>}</div>
          {person.value?.person.index_year && <p>索引年 {person.value.person.index_year}</p>}<Link className="button" to={'/persons/'+node.id}>打开人物档案</Link>
          {d.edges.filter(e=>e.source===node.id || e.target===node.id).map(e=><p key={e.source+e.target}>父子连线 {e.evidence_id ? <Ref id={e.evidence_id}/> : <span className="muted">数据库世系</span>}</p>)}</aside>}</div>
      <details className="paper"><summary>成员文字列表 · {d.nodes.length} 位</summary><div className="chips">{d.nodes.map(n=><button key={n.id} onClick={()=>setPicked(n.id)}>
        {n.name} · {n.generation<0?'代际未详':'第 '+n.generation+' 代'}</button>)}</div></details></> : <Empty/>}
    </>}</Data>
  </>
}

export function Network() {
  const [params]=useSearchParams()
  const [person,setPerson]=useState(params.get('person_id') || '')
  const [family,setFamily]=useState('')
  const [type,setType]=useState('')
  const [scope,setScope]=useState('')
  const [minimum,setMinimum]=useState(1)
  const [page,setPage]=useState(1)
  const [edge,setEdge]=useState('')
  const [node,setNode]=useState('')
  const people=useData<Page<Person>>(family?'/families/'+enc(family)+'/members?page_size=100':null)
  const identity=useData<{person:Person}>(person?'/persons/'+enc(person):null)
  const state=useData<Page<Relation>>(person?'/persons/'+enc(person)+'/relations'+query({type,in_family:scope,page,page_size:50}):null)
  const relationGroups=useMemo(()=>{
    const map=new Map<number,Relation[]>()
    for(const r of state.value?.items ?? []) map.set(r.related_id,[...(map.get(r.related_id) ?? []),r])
    return [...map.entries()].filter(([,v])=>v.length>=minimum)
  },[state.value,minimum])
  const elements=useMemo(()=>{
    if (!person || !relationGroups.length) return []
    const result:ElementDefinition[]=[{data:{id:person,label:identity.value?.person.name ?? person,color:'#a63a2b'},position:{x:0,y:0}}]
    relationGroups.forEach(([id,records],i)=>{
      if(String(id)===person)return
      const theta=(i/Math.max(relationGroups.length,1))*2*Math.PI
      const radius=Math.max(120,Math.min(400,relationGroups.length*12))
      result.push({data:{id:String(id),label:records[0].related_name ?? String(id),color:'#4f715f'},
        position:{x:radius*Math.cos(theta),y:radius*Math.sin(theta)}})
      result.push({data:{id:'edge-'+id,source:person,target:String(id)}})
    })
    return result
  },[identity.value,person,relationGroups])
  const active=relationGroups.find(([id])=>'edge-'+id===edge || String(id)===node)?.[1]
  function selectPerson(id:string) {setPerson(id);setPage(1);setEdge('');setNode('')}
  return <><Head title="社会关系网络" lead="从一个人物出发，查阅同僚、荐举、姻亲与其他关系记录。"/>
    <Guide title="怎么用 · 社会关系" steps={[
      '先选中心人物；也可以先选家族，再从家族成员下拉中挑人。',
      '点节点查看该人物的关系来源；点连线查看一类关系的明细。',
      '“最少关系记录”可以过滤只有单条记录的弱关系。',
      '关系来自数据库记录，不等同于政治同盟；需要回到证据原文判断。',
    ]} example="苏轼 → 苏辙 / 王安石 / 黄庭坚 → 关系来源"/>
    <div className="filter"><Picker kind="persons" value={person} onPick={selectPerson}/>
      <Picker kind="families" value={family} onPick={id=>{setFamily(id);selectPerson('')}}/>
      {people.value && <Field label="从家族成员中选择"><select value={person} onChange={e=>selectPerson(e.target.value)}><option value="">请选择</option>
        {people.value.items.map(p=><option key={p.person_id} value={p.person_id}>{p.name}</option>)}</select></Field>}
      <Field label="关系类型"><select value={type} onChange={e=>{setType(e.target.value);setPage(1);setEdge('');setNode('')}}><option value="">全部</option>
        {['同僚','荐举','姻亲','师承','其他'].map(x=><option key={x}>{x}</option>)}</select></Field>
      <Field label="关系范围"><select value={scope} onChange={e=>{setScope(e.target.value);setPage(1);setEdge('');setNode('')}}><option value="">全部</option>
        <option value="true">家族内</option><option value="false">家族外</option></select></Field>
      <Field label="本页最少关系记录"><input type="number" min={1} max={50} value={minimum} onChange={e=>setMinimum(Math.max(1,Number(e.target.value)))}/></Field></div>
    {!person && <Empty>请选择中心人物。</Empty>}
    <Data state={state}>{d=><>{elements.length ? <Graph elements={elements} label="人物关系网络图"
        onNode={id=>{setNode(id);setEdge('')}} onEdge={id=>{setEdge(id);setNode('')}}/>:<Empty/>}
      {active && <Section title={'关系来源 · '+(active[0].related_name ?? active[0].related_id)}><Table items={active}
        itemKey={(r,i)=>r.related_id+'-'+i} columns={[[ '类型',r=>r.relation_type],['说明',r=>r.description],['来源',r=>r.source]]}/></Section>}
      <details className="paper"><summary>关系文字列表</summary><Table items={relationGroups.flatMap(([,v])=>v)}
        itemKey={(r,i)=>r.related_id+'-'+i} columns={[[ '人物',r=>r.related_name || r.related_id],['类型',r=>r.relation_type],['说明',r=>r.description],['来源',r=>r.source]]}/></details>
      <Pager data={d} onPage={p=>{setPage(p);setNode('');setEdge('')}}/></>}</Data>
  </>
}
