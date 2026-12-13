import { useEffect, useState } from 'react'

export async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch('/api' + path, {
    signal,
    ...(body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
  })
  if (!res.ok) {
    const error = await res.json().catch(() => null)
    throw new Error(error?.error?.message ?? '服务暂时不可用')
  }
  return res.json()
}

export function useData<T>(path: string | null) {
  const [state, set] = useState<{ path: string; value?: T; error?: string }>()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api<T>(path, undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) set({ path, value })
    }).catch((error: Error) => {
      if (!controller.signal.aborted) set({ path, error: error.message })
    })
    return () => controller.abort()
  }, [path, retry])
  const current = state?.path === path ? state : undefined
  return { value: current?.value, error: current?.error, loading: !!path && !current,
    retry: () => { set(undefined); setRetry(n => n + 1) } }
}

export function query(params: Record<string, string | number | boolean | undefined>) {
  const result = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') result.set(key, String(value))
  }
  return '?' + result
}
export const enc = encodeURIComponent

export async function saveStory(story: Story, format: 'md' | 'json') {
  const result = await fetch('/api/export/story?format=' + format, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(story),
  })
  if (!result.ok) {
    const error = await result.json().catch(() => null)
    throw new Error(error?.error?.message ?? '导出失败')
  }
  save(await result.blob(), '史镜叙事.' + format)
}
export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export interface Page<T> { items: T[]; page: number; page_size: number; total: number }
export interface Count { count: number }
export interface Stats {
  families: number; persons: number; events: number; text_evidence: number;
  dynasties: Array<Count & { dynasty: string }>
}
export interface Family {
  family_id: string; label: string; dynasty: string; surname?: string; addr?: string; tier?: string;
  n_persons: number; n_officials: number; n_generations_with_official: number; central_share: number | null;
  yin_share: number | null; n_direct_events: number; n_events_total: number; n_subfamilies?: number;
  quality_score?: number; kin_recommend: number | null; co_tenure_max: number | null; note?: string;
}
export interface Person {
  person_id: number; name: string; family_id?: string; family_label?: string; dynasty_label?: string; dynasty?: string;
  generation?: number; is_official?: number; index_year?: number | null; addr?: string;
}
export interface Branch {
  subfamily_id: string; label: string; n_persons: number; n_officials: number; min_generation: number;
  max_generation: number; share?: number | null
}
export interface Event {
  event_id: string; name: string; domain: string; start_year: number | null; end_year: number | null;
  place?: string; event_type?: string; family_count?: number; participant_count?: number;
  network_count?: number; temporal_count?: number;
  description?: string; significance?: string; level?: string; review_note?: string; role?: string;
  label?: string; family_id?: string
}
export interface Evidence {
  evidence_id: number; source_title: string; quote: string; quote_type: string; chapter?: string;
  confidence?: number | null; method?: string; notes?: string; year?: number | null
}
export interface Posting {
  id: number; office: string; start_year: number | null; end_year: number | null;
  track: string | null; substantive: number; central: number; appt: string | null; tier_label?: string
}
export interface Relation {
  source_id: number; target_id: number; related_id: number; related_name?: string; in_family: number;
  description?: string; relation_type: string; source: string; family_id: string
}
export interface Search { families: Family[]; persons: Person[]; events: Event[]; offices: { office: string; count: number }[] }
export type Mode = 'evidence' | 'inference' | 'fiction'
export type ClaimType = 'fact' | 'inference' | 'fiction'
export interface Claim { text: string; type: ClaimType; confidence: number | null; evidence_ids: string[] }
export interface Cast extends Person { role: string; role_type: string; confidence: number; evidence_ids: string[]; alternatives: string[] }
export interface Story { title: string; mode: Mode; narrative: string; summary: string; claims: Claim[]; cast: Cast[]; warnings: string[] }
