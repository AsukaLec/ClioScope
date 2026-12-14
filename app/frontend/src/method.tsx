import { Link } from 'react-router-dom'
import { useData, type Page, type Event, type Stats } from './api'
import { Data, Guide, Head, Metrics, Section, Warnings, eventHref, number } from './ui'

interface Quality { events:{level:string;count:number}[]; evidence:{quote_type:string;count:number}[]; tiers:{tier:string;count:number}[] }

export function Method() {
  const stats=useData<Stats>('/stats/overview')
  const quality=useData<Quality>('/quality/overview')
  const noDirect=useData<Page<Event>>('/quality/events?page_size=1')
  const q=quality.value
  const direct=q?.events.find(x=>x.level==='直接参与')?.count ?? 0
  const network=q?.events.find(x=>x.level==='网络关联')?.count ?? 0
  const temporal=q?.events.find(x=>x.level==='时间重叠')?.count ?? 0

  return <>
    <Head title="方法与案例" lead="这个 Demo 展示的不是“历史结论”，而是一套把家族、任职、事件和证据放在一起处理的方法。"/>
    <Guide open title="阅读顺序" steps={[
      '先看“问题”：为什么不能只用人物传记检索？',
      '再看“处理流程”：CBDB 如何变成可查询的家族—任职—事件图谱。',
      '然后看“三级关联”：直接参与、网络关联、时间重叠分别能说明什么。',
      '最后沿“演示路线”打开两个事件，看候选、证据和叙事。',
    ]} example="问题：某事件没有直接参与者，家族还能不能“参与”？"/>

    <Section title="问题：单人物检索不够">
      <div className="paper reading">
        <p>传统检索通常问“这个人做过什么官”。但家族研究要问的是：一个家族在跨代、跨朝代的任职记录如何分布？某个事件没有登记直接参与者时，能否从家族成员的任职时间找到线索？</p>
        <p>更难的是证据层级：直接参与、社会关系路径、任职时间重叠，三种“有关”完全不是一回事。把它们压成同一条“参与”边，会制造虚假结论。</p>
      </div>
    </Section>

    <Section title="处理流程">
      <div className="two-col">
        <div className="paper">
          <h3>1. 从亲属关系得到家族</h3>
          <p>只沿 CBDB 的 F/S 父—子边做连通分量和 BFS 代际；两代以上出现官员的 4,511 个候选，再选出 250 个深挖样本。不按姓氏合并，不补造父子边。</p>
        </div>
        <div className="paper">
          <h3>2. 把任职拆成记录</h3>
          <p>同一人物多次任职不被压成“人—官”一条边；每条任职保留起止年、官职、实质/非实质、中央/地方。时间缺失不自动填。</p>
        </div>
        <div className="paper">
          <h3>3. 用证据级别连接事件</h3>
          <p>直接参与来自 event_participant；网络关联来自社会关系路径；时间重叠来自实质任职窗口与事件窗口的交集。时间重叠明确不写成参与。</p>
        </div>
        <div className="paper">
          <h3>4. 让叙事受证据约束</h3>
          <p>角色推演只给模型证据包；返回 JSON 经过 Schema 和 evidence_id 白名单检查；“有据/推测/虚构”逐条标注，失败时回退本地模板。</p>
        </div>
      </div>
    </Section>

    <Section title="三级关联：一个数字的边界">
      <Data state={quality}>{()=><Metrics items={[
        ['样本家族',stats.value ? number(stats.value.families) : '读取中'],
        ['直接参与家族—事件',number(direct)],
        ['网络关联',number(network)],
        ['时间重叠',number(temporal)],
        ['无直接参与者事件',noDirect.value ? number(noDirect.value.total) : '读取中'],
      ]}/>}</Data>
      <Warnings items={[
        '时间重叠只表示任职窗口与事件窗口相交，不能据此判断参与。',
        '198/250 个事件没有直接参与者；这不是补造参与的理由，而是需要展示“候选”和“不确定”的理由。',
      ]}/>
    </Section>

    <Section title="一个具体问题：没有直接参与者时怎么办？">
      <div className="paper reading">
        <p>以“隋唐科举制建立”为例：event_participant 为空。系统不写“某家参与了”，而是给出两层候选：</p>
        <ol>
          <li><strong>文献候选</strong>：文本证据里同时出现某人物和该事件，但参与者表没有登记；标为“待确认”。</li>
          <li><strong>时间窗候选</strong>：某家族成员的实质任职窗口与该事件时间窗相交；给出任职、起止年和重叠比例。</li>
        </ol>
        <p>候选可以解释“为什么值得查”，但不能替代“直接参与”。这就是本 Demo 处理稀疏历史数据的基本态度。</p>
        <div className="actions"><Link className="button primary" to={eventHref('E:sui_tang_keju_605')}>打开隋唐科举制建立</Link>
          <Link className="button" to={eventHref('E:wutai_1079')}>打开乌台诗案</Link></div>
      </div>
    </Section>

    <Section title="演示路线">
      <div className="paper reading">
        <ol>
          <li><Link to="/families">家族档案</Link> → 苏氏（眉山） → 查看谱系 → 苏轼 → 仕宦时间线。</li>
          <li><Link to="/text">文本入戏</Link> → 《宋史·苏轼传》 → 识别候选 → 确认并关联。</li>
          <li><Link to="/inference">角色推演</Link> → 点击“填入示例：乌台诗案 · 苏轼” → 生成叙事。</li>
          <li><Link to="/quality">数据质量</Link> → 看事件级别、覆盖缺口和“无直接参与者”事件。</li>
          <li><Link to={eventHref('E:sui_tang_keju_605')}>隋唐科举制建立</Link> → 看时间窗人物候选和待确认文献人物。</li>
        </ol>
      </div>
    </Section>

    <Section title="这个 Demo 不做什么">
      <Warnings items={[
        '不把候选当已确认参与；不把时间重叠当直接参与。',
        '不声称已补全所有史料；当前 250 家、198/250 个事件没有直接参与者只是样本现状。',
        '不把 DB 里的 2,199 条证据当独立史料，其中 1,604 条是 14 位人物的年谱条目。',
        '不把 AI 输出当历史定论；有据段落可回到 evidence_id，推测和虚构段落必须由人判断。',
      ]}/>
    </Section>
  </>
}
