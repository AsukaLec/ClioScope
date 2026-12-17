import { useEffect, useRef } from 'react'
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape'

export interface EventGraphNode {
  id: string; label: string; type: 'family' | 'person' | 'event' | 'posting' | 'evidence'
  x?: number; y?: number; person_id?: number; family_id?: string; role?: string; evidence_id?: number
  candidate?: boolean
}
export interface EventGraphEdge { id: string; source: string; target: string; label: string; kind: string }
export interface EventGraphData {
  event_id: string; event_name: string; available: boolean; message: string
  mode?: 'direct' | 'evidence'; focus?: string
  nodes: EventGraphNode[]; edges: EventGraphEdge[]; counts: Record<string, number>
}

const colors: Record<string, string> = {
  family: '#953b2e', person: '#3a3227', event: '#315f4d', posting: '#9a7a4c', evidence: '#7e5884',
}
const labels: Record<string, string> = {
  family: '家族', person: '人物', event: '事件', posting: '任职', evidence: '文本证据',
}

export function EventGraph({ data }: { data: EventGraphData }) {
  const container = useRef<HTMLDivElement>(null)
  const instance = useRef<Core>()
  useEffect(() => {
    if (!container.current || !data.available) return
    const elements: ElementDefinition[] = [
      ...data.nodes.map(n => ({
        data: { id: n.id, label: n.label, type: n.type, role: n.role },
        classes: n.type + (n.candidate ? ' candidate' : ''),
        position: { x: n.x ?? 800, y: n.y ?? 350 },
      })),
      ...data.edges.map(e => ({
        data: { id: e.id, source: e.source, target: e.target, label: e.label, kind: e.kind },
        classes: e.kind,
      })),
    ]
    const cy = cytoscape({
      container: container.current, elements,
      layout: { name: 'preset', fit: true, padding: 28 },
      minZoom: 0.28, maxZoom: 2.4,
      style: [
        { selector: 'node', style: {
          label: 'data(label)', 'font-family': 'Microsoft YaHei', 'font-size': 12,
          color: '#fffaf0', 'text-valign': 'center', 'text-halign': 'center',
          'text-wrap': 'wrap', 'text-max-width': '110px', width: 86, height: 46,
          'border-width': 2, 'border-color': '#f7f2e8',
        }},
        { selector: 'node.family', style: { 'background-color': colors.family, width: 132, height: 54, 'font-family': 'SimSun', 'font-size': 15, shape: 'round-rectangle' }},
        { selector: 'node.person', style: { 'background-color': colors.person, width: 74, height: 42, 'font-size': 13, shape: 'ellipse' }},
        { selector: 'node.event', style: { 'background-color': colors.event, width: 140, height: 62, 'font-family': 'SimSun', 'font-size': 18, shape: 'round-rectangle' }},
        { selector: 'node.posting', style: { 'background-color': colors.posting, width: 108, height: 46, 'font-size': 10.5, shape: 'round-rectangle' }},
        { selector: 'node.evidence', style: { 'background-color': colors.evidence, width: 138, height: 44, 'font-size': 10.5, shape: 'round-rectangle' }},
        { selector: 'node.candidate', style: { 'border-width': 2, 'border-color': '#c9a25d', 'border-style': 'dashed' }},
        { selector: 'edge', style: {
          label: 'data(label)', width: 1.3, 'line-color': '#b9a68e', 'target-arrow-color': '#b9a68e',
          'target-arrow-shape': 'triangle', 'curve-style': 'bezier', 'control-point-step-size': 20,
          'font-size': 8.5, 'font-family': 'Microsoft YaHei', 'text-rotation': 'none',
          'text-background-color': '#fbf6eb', 'text-background-opacity': 0.94,
          'text-background-padding': '2px', 'text-background-shape': 'roundrectangle',
          color: '#75644f', 'text-margin-y': -6,
        }},
        { selector: 'edge.member', style: { 'line-color': '#b56a57', 'target-arrow-color': '#b56a57', label: '' }},
        { selector: 'edge.parent', style: { 'line-color': '#6b5a43', 'target-arrow-color': '#6b5a43', label: '' }},
        { selector: 'edge.posting', style: { 'line-color': '#b08b55', 'target-arrow-color': '#b08b55', label: '' }},
        { selector: 'edge.part', style: { 'line-color': '#6b8d78', 'target-arrow-color': '#6b8d78' }},
        { selector: 'edge.family-event', style: { 'line-color': '#953b2e', 'target-arrow-color': '#953b2e', width: 2.2 }},
        { selector: 'edge.evidence', style: { 'line-color': '#8b6791', 'target-arrow-color': '#8b6791' }},
        { selector: 'edge.candidate', style: { 'line-color': '#a8884e', 'target-arrow-color': '#a8884e', 'line-style': 'dashed' }},
        { selector: '.dim', style: { opacity: 0.12 }},
        { selector: ':selected', style: { 'overlay-opacity': 0.12, 'overlay-color': '#953b2e' }},
      ],
    })
    instance.current = cy
    cy.on('tap', 'node', evt => {
      const node = evt.target
      cy.elements().removeClass('dim')
      cy.elements().not(node).not(node.connectedEdges()).not(node.connectedEdges().connectedNodes()).addClass('dim')
    })
    cy.on('tap', evt => { if (evt.target === cy) cy.elements().removeClass('dim') })
    const ro = new ResizeObserver(() => { cy.resize(); cy.fit(undefined, 28) })
    ro.observe(container.current)
    return () => { ro.disconnect(); cy.destroy(); instance.current = undefined }
  }, [data])

  function fit() { instance.current?.fit(undefined, 28) }
  function reset() {
    const cy = instance.current
    if (!cy) return
    cy.elements().removeClass('dim')
    cy.layout({ name: 'preset', fit: true, padding: 28 }).run()
  }
  if (!data.available) return null
  return <div className="graph-shell event-graph">
    <div className="graph-tools event-graph-tools">
      <div className="event-graph-legend">
        {Object.entries(labels).map(([kind, text]) => <span key={kind}><i style={{ background: colors[kind] }}/>{text}</span>)}
      </div>
      <div className="actions">
        <button type="button" onClick={fit}>适应画布</button>
        <button type="button" onClick={reset}>重置布局</button>
      </div>
    </div>
    <div className="graph event-graph-canvas" ref={container} role="img" aria-label={data.event_name + ' 事件知识图谱'} />
    <div className="event-graph-foot">
      <span>拖动节点 · 滚轮缩放 · 点击高亮</span>
      <span>{data.nodes.length} 节点 · {data.edges.length} 边 · 关系均可回查研究库</span>
    </div>
  </div>
}
