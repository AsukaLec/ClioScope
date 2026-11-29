# 04 API 契约

## 1. 基础约定

- Base URL：`http://localhost:8000/api`
- Content-Type：`application/json`
- 字符集：UTF-8
- 认证：MVP 无
- 分页：`page` 从 1 开始，`page_size` 默认 20，最大 100
- 错误格式：

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "family not found",
    "details": null
  }
}
```

- 时间：年份用整数，未知为 `null`
- ID：字符串原样返回，不要转成数字

---

## 2. 系统

### `GET /health`

```json
{"status":"ok","db":"research_db.sqlite","version":"2026-11-28"}
```

### `GET /stats/overview`

```json
{
  "families": 250,
  "persons": 24387,
  "postings": 34384,
  "events": 250,
  "event_participants": 140,
  "text_evidence": 2199,
  "family_events": 11394,
  "subfamilies": 460,
  "core_families": 30,
  "reserve_families": 56,
  "candidate_families": 164,
  "candidate_pool": 4511
}
```

---

## 3. 家族

### `GET /families`

Query：

| 参数 | 说明 |
|---|---|
| `q` | 家族名/姓氏/籍贯 |
| `dynasty` | 朝代 |
| `tier` | core/reserve/candidate |
| `has_direct` | true/false |
| `has_subfamily` | true/false |
| `min_officials` / `max_officials` | 官员数范围 |
| `sort` | officials / persons / generations / central_share / direct_events / quality |
| `order` | asc/desc |
| `page` / `page_size` | 分页 |

响应：

```json
{
  "items": [
    {
      "family_id": "F:61b7bf0a79",
      "label": "苏氏（眉山）",
      "dynasty": "宋",
      "n_persons": 59,
      "n_officials": 26,
      "n_generations_with_official": 8,
      "central_share": 0.2,
      "n_direct_events": 13,
      "tier": "core",
      "core_rank": 3
    }
  ],
  "total": 250,
  "page": 1,
  "page_size": 20
}
```

### `GET /families/{family_id}`

返回家族详情：

```json
{
  "family": {},
  "quality": {},
  "metric_quality": {},
  "branches": [],
  "top_members": [],
  "event_counts": {"direct": 13, "network": 4, "temporal": 60},
  "evidence_summary": {"total": 12, "curated": 6, "chronology": 6, "generic": 0}
}
```

### `GET /families/{family_id}/members`

Query：`generation`、`branch_id`、`official_only`、`page`、`page_size`。

### `GET /families/{family_id}/tree`

Query：`max_generations`、`branch_id`、`official_only`。

响应：

```json
{
  "nodes": [
    {"id": "3767", "name": "蘇軾", "generation": 5, "is_official": true,
     "branch_id": "SF:...", "has_direct_event": true}
  ],
  "edges": [
    {"source": "3762", "target": "3767", "type": "father_son"}
  ]
}
```

### `GET /families/{family_id}/events`

Query：`level=direct|network|temporal|all`、`domain`。

### `GET /families/{family_id}/branches`

返回 `subfamily` 列表与集中度：

```json
{"items":[{"subfamily_id":"...","label":"...","n_persons":124,"n_officials":59,"share":0.43}],
 "largest_share":0.43}
```

### `GET /families/{family_id}/evidence`

Query：`quote_type`、`min_confidence`、`page`。

### `GET /families/compare?ids=...`

2—4 个 ID，返回指标数组与差异。

---

## 4. 人物

### `GET /persons/{person_id}`

```json
{
  "person": {},
  "family": {},
  "branch": {},
  "postings": [],
  "entries": [],
  "relations": [],
  "marriages": [],
  "events": [],
  "evidence": []
}
```

### `GET /persons/{person_id}/postings`

Query：`substantive_only=true`、`central`、`track`。

### `GET /persons/{person_id}/relations`

Query：`type`、`in_family`。

### `GET /persons/{person_id}/events`

返回 direct/network/temporal 分组。

---

## 5. 事件

### `GET /events`

Query：`q`、`domain`、`start_year`、`end_year`、`has_participants`、`page`。

### `GET /events/{event_id}`

```json
{
  "event": {},
  "participants": [],
  "families": {"direct": [], "network": [], "temporal": []},
  "evidence": [],
  "counts": {"direct_families": 4, "network_families": 10, "temporal_families": 30}
}
```

### `GET /events/{event_id}/cast`

返回事件直接参与者 + 相关家族成员候选，供角色推演使用。

---

## 6. 搜索

### `GET /search?q=...`

```json
{
  "families": [],
  "persons": [],
  "events": [],
  "offices": []
}
```

规则：

- 姓名/别名/家族名/官职/地名；
- 每个类别最多 10 条；
- 找不到时返回空数组，不报错；
- 同名人物要显示 `person_id` 和家族，避免歧义。

---

## 7. 文本入戏

### `POST /text/parse`

请求：

```json
{
  "text": "元丰二年，苏轼以乌台诗案下御史台狱……",
  "max_candidates": 10
}
```

响应：

```json
{
  "persons": [
    {"name": "苏轼", "person_id": 3767, "confidence": 0.96,
     "family_id": "F:61b7bf0a79", "family_label": "苏氏（眉山）",
     "alternatives": []}
  ],
  "events": [
    {"name": "乌台诗案", "event_id": "E:wutai_1079", "confidence": 0.95}
  ],
  "offices": [],
  "places": [],
  "unlinked": [{"text": "某未收录人物", "reason": "not found"}]
}
```

### `POST /text/link`

请求：用户确认后的实体。

```json
{
  "person_ids": [3767],
  "event_ids": ["E:wutai_1079"],
  "text": "..."
}
```

响应：

```json
{
  "families": [],
  "persons": [],
  "events": [],
  "paths": [],
  "evidence": [],
  "warnings": ["苏轼与某人的关系仅有间接证据"]
}
```

---

## 8. AI 叙事

所有叙事接口共享：

请求：

```json
{
  "mode": "evidence|inference|fiction",
  "language": "zh-CN",
  "max_tokens": 2000
}
```

响应必须符合 `schemas/narrative.schema.json`：

```json
{
  "mode": "inference",
  "title": "...",
  "summary": "...",
  "cast": [],
  "claims": [
    {"text": "...", "type": "fact", "confidence": 1.0, "evidence_ids": ["..."]},
    {"text": "...", "type": "inference", "confidence": 0.62, "evidence_ids": []},
    {"text": "...", "type": "fiction", "confidence": null, "evidence_ids": []}
  ],
  "narrative": "...",
  "warnings": ["外戚样本仅 3 家，不能推断"]
}
```

### `POST /narrative/role-inference`

```json
{
  "event_id": "E:tang_anshi_755",
  "person_id": 3529,
  "mode": "inference"
}
```

### `POST /narrative/roshomon`

```json
{
  "event_id": "E:tang_anshi_755",
  "perspective_person_ids": [3529, 31123, 32847],
  "mode": "inference"
}
```

### `POST /narrative/dialogue`

```json
{
  "person_id": 3767,
  "question": "你如何看待乌台诗案？",
  "mode": "evidence"
}
```

### `POST /narrative/family-chronicle`

```json
{
  "family_id": "F:61b7bf0a79",
  "branch_id": null,
  "mode": "evidence",
  "style": "documentary"
}
```

### `POST /narrative/counterfactual`

```json
{
  "event_id": "E:tang_anshi_755",
  "change": "如果李晟没有收复长安",
  "mode": "fiction"
}
```

### `POST /narrative/scene`

```json
{
  "event_id": "E:wutai_1079",
  "person_ids": [3767],
  "mode": "fiction",
  "scene_goal": "写一场御史台狱中的独白"
}
```

---

## 9. 数据质量

### `GET /quality/overview`

返回 tier 分布、证据覆盖、事件覆盖、扩族状态。

### `GET /quality/families`

Query：`tier`、`min_generic`、`max_curated`、`has_direct`。

### `GET /quality/events`

返回 direct/network/temporal 统计与缺口列表。

---

## 10. 导出

### `GET /export/family/{id}.json`

完整家族 bundle。

### `GET /export/family/{id}.csv`

成员/任职/事件/证据四张 CSV 的 zip 或分文件。

### `POST /export/story`

请求：`narrative` 响应对象；返回 Markdown/JSON 下载。

---

## 11. 错误码

| code | HTTP | 说明 |
|---|---:|---|
| `NOT_FOUND` | 404 | 家族/人物/事件不存在 |
| `BAD_REQUEST` | 400 | 参数错误 |
| `AI_UNAVAILABLE` | 503 | 无 API Key / 超时 |
| `AI_INVALID_OUTPUT` | 502 | 模型输出不符合 schema |
| `RATE_LIMITED` | 429 | 限流 |
| `INTERNAL` | 500 | 未预期错误 |

---

## 12. 实现要求

- 每个列表接口必须分页；
- 每个详情接口返回 `warnings` 数据边界；
- AI 接口失败时返回明确错误，不要返回半截 JSON；
- 所有 ID 原样返回；
- 前端不得直接访问 SQLite；
- 不要把 `temporal_only` 显示成参与。
