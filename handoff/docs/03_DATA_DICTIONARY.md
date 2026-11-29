# 03 数据字典与口径

## 1. 数据文件

| 文件 | 说明 |
|---|---|
| `data/research_db.sqlite` | 唯一事实源（约 20.8 MB） |
| `data/schema/research_schema.sql` | 表/视图/索引定义 |
| `data/csv/` | 所有基础表 CSV |
| `data/csv/views/` | 关键视图 CSV |
| `data/json/` | 质量、事件复核、扩族、指标快照 |
| `data/samples/` | 家族/人物/事件 demo bundle |
| `data/research_graph.cypher` | Neo4j 导出（可选） |

**不要使用** `kg.sqlite`、`dynasty.sqlite` 等旧文件。

---

## 2. 实体关系

```text
family 1 ── n family_member ── n posting
   │              │
   │              ├── n entry
   │              ├── n assoc_edge
   │              └── n marriage_edge
   │
   ├── n subfamily ── n subfamily_member
   ├── 1 family_quality
   ├── 1 family_metric_quality
   └── n family_event ── event
                        ├── n event_participant
                        └── n text_evidence
```

---

## 3. 核心表

### 3.1 `family`

一行一个深挖家族。

| 字段 | 含义 |
|---|---|
| `family_id` | 合成家族 ID，如 `F:61b7bf0a79` |
| `label` | 展示名，如 `苏氏（眉山）` |
| `surname` / `addr` | 姓氏 / 地域 |
| `dynasty` | 朝代 |
| `consort_group` | 1 = 外戚，0 = 非外戚 |
| `n_persons` / `n_officials` | 人物数 / 有实质任职人数 |
| `n_generations_with_official` | 有官员的代数 |
| `n_postings` / `n_dated` | 任职数 / 有年份任职数 |
| `first_year` / `last_year` | 时间跨度 |
| `central_share` | 中央任职占比（代理指标） |
| `yin_share` | 恩荫占比（代理指标） |
| `kin_recommend` | 亲属荐举代理计数 |
| `co_tenure_max` | 同时在朝峰值 |
| `n_events_total` | 事件关联总数 |
| `n_direct_events` / `n_network_events` / `n_temporal_events` | 三级事件数 |
| `note` / `related_json` | 备注 / 关联家族 |

注意：`family_id` 是项目合成 ID，不是 CBDB 原生家族 ID。家族成员来自父—子图的连通分量，可能包含姻亲/旁系，详见 `subfamily`。

### 3.2 `family_member`

| 字段 | 含义 |
|---|---|
| `family_id` / `person_id` | 家族 / CBDB 人物 ID |
| `generation` | 父—子图 BFS 代际（0 为根附近） |
| `name` / `surname` / `female` | 姓名 / 姓 / 女性标记 |
| `index_year` | CBDB 索引年 |
| `dynasty` / `addr_id` | 朝代 / 地址 ID |
| `is_official` | 是否有实质任职 |

代际不是绝对生物学代际；跨房支合并时可能有偏移。

### 3.3 `posting`

| 字段 | 含义 |
|---|---|
| `id` | 任职记录 ID |
| `family_id` / `person_id` | 所属家族 / 人物 |
| `office` | 官职名 |
| `start_year` / `end_year` | 起止年 |
| `appt` | 任命方式/备注 |
| `tier` / `tier_label` | 官阶层级 |
| `track` | 差遣 / 寄禄 / 贴职 / 文官 / 武职等 |
| `rank_order` | 排序（可能为空） |
| `power_tier` / `prestige_tier` | 权力/声望层级（可能为空） |
| `substantive` | 1 = 实质任职；0 = 荣誉/赠官/非实质 |
| `central` | 1 = 中央；0 = 地方 |

前端展示仕宦时间线时，默认只展示 `substantive=1`；荣誉/赠官要单独标记。

### 3.4 `event`

| 字段 | 含义 |
|---|---|
| `event_id` | 事件 ID，如 `E:tang_anshi_755` |
| `name` | 事件名 |
| `event_type` / `domain` / `scale` | 类型 / 领域 / 规模 |
| `start_year` / `end_year` | 起止年 |
| `place` | 地点 |
| `description` / `significance` | 描述 / 意义 |
| `sources_json` / `keywords_json` | 来源 / 关键词 JSON |

### 3.5 `event_participant`

| 字段 | 含义 |
|---|---|
| `event_id` / `person_id` | 事件 / 人物 |
| `role` | 角色 |
| `role_weight` | 角色权重 0—1 |
| `certainty` | 确定性 0—1 |
| `evidence` | 证据说明 |

只有 140 条参与者记录，很多事件没有直接参与者；这是“角色推演”需要处理的核心不确定性。

### 3.6 `family_event`

| 字段 | 含义 |
|---|---|
| `family_id` / `event_id` | 家族 / 事件 |
| `level` | `直接参与` / `网络关联` / `时间重叠` |
| `score` | 关联分数（代理） |
| `best_overlap` | 最佳任职—事件重叠 |
| `best_posting` / `best_year` | 最佳重叠任职 / 年份 |
| `direct_count` / `network_count` | 直接/网络人数 |
| `network_types` | 网络关系类型 |

`时间重叠` **不是参与**，前端必须分开展示。

### 3.7 `text_evidence`

| 字段 | 含义 |
|---|---|
| `evidence_id` | 证据 ID |
| `family_id` / `event_id` / `person_id` | 关联对象（可空） |
| `evidence_type` | 正史/文集/世系表/年谱等 |
| `source_title` / `chapter` | 来源 / 章节 |
| `quote` | 引文或节要 |
| `quote_type` | `direct` / `paraphrase` / `chronology` |
| `year` | 年份 |
| `confidence` | 置信度 0—1 |
| `method` | 生成/整理方法 |
| `notes` | 说明 |

统计：2,199 条，其中约 1,604 条 `chronology`，595 条非年谱。不要声称都是独立原文。

### 3.8 `subfamily` / `subfamily_member`

| 字段 | 含义 |
|---|---|
| `subfamily_id` | 房支 ID |
| `family_id` / `label` | 家族 / 房支名 |
| `root_person_id` / `root_name` | 房支根人物 |
| `parent_subfamily_id` / `depth` | 父房支 / 深度 |
| `n_persons` / `n_officials` | 人数 / 官员数 |
| `min_generation` / `max_generation` | 代际范围 |
| `first_year` / `last_year` | 时间范围 |

`subfamily_member` 是房支成员映射。460 个房支，覆盖 27 个家族（>=150 人的家族）。

### `parent_child`

应用数据库新增的父—子边表（来自 CBDB `KIN_DATA` 的 F/S 码，只保留同一家族内、双方都入库的关系）：

| 字段 | 含义 |
|---|---|
| `family_id` | 家族 |
| `parent_id` / `child_id` | 父 / 子 |
| `relation` | `father_son` |
| `evidence_id` | 可选，已核实的证据编号 |
| `source` | `CBDB KIN_DATA` |

当前 24,383 条边，覆盖 250 个家族；苏氏 59 条、李氏（李晟房）45 条。  
家族谱系图只使用此表，不凭姓氏/代际推断父子关系。

### 3.9 `family_quality`

| 字段 | 含义 |
|---|---|
| `family_id` | 家族 |
| `n_text_evidence` / `n_curated` / `n_chronology` / `n_generic` | 证据数 |
| `n_direct_events` / `n_network_events` / `n_temporal_events` | 事件数 |
| `n_subfamilies` / `max_subfamily_persons` | 房支数 / 最大房支 |
| `n_officials` / `n_generations` | 官员数 / 代数 |
| `quality_score` | 质量分 |
| `tier` | `core` / `reserve` / `candidate` |
| `core_rank` / `reason` | 核心排名 / 理由 |

当前：core 30、reserve 56、candidate 164。

### 3.10 `event_link_review` / `expansion_event_review`

核心 30 家与扩族 50 家的事件逐条复核：

- `level`：原始三级；
- `review_status`：`direct_confirmed` / `network_only` / `temporal_only`；
- `review_note`：理由；
- `direct_count` / `network_count` / `score`。

核心：2,198 条（92 / 238 / 1,868）。  
扩族：1,753 条（2 / 108 / 1,643）。

### 3.11 `family_metric_quality`

| 字段 | 含义 |
|---|---|
| `entry_count` / `yin_count` / `yin_share_calc` | 入仕数 / 恩荫数 / 恩荫占比 |
| `yin_status` | `positive` / `zero` / `missing` |
| `recommend_count` / `recommend_status` | 荐举数 / `zero`/`positive` |
| `posting_total` / `central_postings` | 任职总数 / 中央任职 |
| `central_per_official` / `central_per_posting` / `postings_per_official` | 标准化指标 |

`missing` 不等于真实 0；前端必须区分。

---

## 4. 关键视图

| 视图 | 用途 |
|---|---|
| `v_family_summary` | 家族列表 |
| `v_family_quality` | 250 家质量 |
| `v_core_family` | 核心 30 |
| `v_family_subfamily` | 房支 |
| `v_family_spouse` | 配偶 |
| `v_family_domain` | 家族×领域 |
| `v_family_direct_events` | 直接事件 |
| `v_family_network_events` | 网络事件 |
| `v_family_text_evidence` | 家族证据 |
| `v_event_text_evidence` | 事件证据 |
| `v_core_event_review` | 核心事件复核 |
| `v_expansion_event_review` | 扩族事件复核 |
| `v_family_metric_quality` | 指标质量 |
| `v_candidate_summary` | 候选池按槽位 |
| `v_slot_summary` | 19 槽位覆盖 |

---

## 5. 重要口径

1. 不要用姓氏合并家族；家族来自父—子图分量。
2. 家族分量可能包含姻亲/旁系，房支才是更细的分析单位。
3. `family_member.generation` 是 BFS 代际，不是绝对历史代际。
4. `posting.substantive=0` 不能当实职。
5. `family_event.level='时间重叠'` 不能当参与。
6. `event_participant` 只有 140 条，角色推演必须允许“不确定”。
7. `text_evidence.quote_type='paraphrase'` 不是原文。
8. `yin_status='missing'` 不能当“没有恩荫”。
9. 外戚仅 3 家，仅描述。
10. 扩族 50 家只有 2 家有直接事件。

---

## 6. 示例查询

### 家族列表

```sql
SELECT f.family_id, f.label, f.dynasty, f.n_persons, f.n_officials,
       f.n_generations_with_official, f.central_share, f.n_direct_events,
       q.tier, q.core_rank
FROM family f JOIN family_quality q USING (family_id)
ORDER BY q.quality_score DESC
LIMIT 50 OFFSET 0;
```

### 家族成员

```sql
SELECT person_id, name, generation, index_year, is_official
FROM family_member
WHERE family_id = ?
ORDER BY generation, index_year;
```

### 人物仕宦

```sql
SELECT office, start_year, end_year, track, tier_label, central, substantive
FROM posting
WHERE person_id = ? AND substantive = 1
ORDER BY start_year, id;
```

### 事件家族关联

```sql
SELECT fe.level, f.label, fe.score, fe.direct_count, fe.network_count
FROM family_event fe JOIN family f USING (family_id)
WHERE fe.event_id = ?
ORDER BY fe.score DESC;
```

### 证据

```sql
SELECT source_title, quote, quote_type, confidence, method, notes
FROM text_evidence
WHERE family_id = ?
ORDER BY confidence DESC;
```

---

## 7. 可用示例 ID

| 对象 | ID |
|---|---|
| 家族：苏氏（眉山） | `F:61b7bf0a79` |
| 家族：李氏（狄道，李晟房） | `F:692298b216` |
| 家族：武氏（文水，武后房） | `F:f89bb07ece` |
| 人物：苏轼 | `3767` |
| 人物：李晟 | `3529` |
| 事件：乌台诗案 | `E:wutai_1079` |
| 事件：泾原兵变 | `E:tang_jingyuan_783` |
| 事件：安史之乱 | `E:tang_anshi_755` |

`samples/` 中已有这些对象的完整 bundle，可直接做前端 mock 和 AI 输入。
