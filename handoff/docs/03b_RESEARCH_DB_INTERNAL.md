# 家族—事件研究数据库（Research DB）

> 目的：把“250 个深挖家族 + 250 个策展事件 + 4,511 个候选家族”从零散 JSON 整理成可查询、可复核、可导出的 SQLite 研究库。
> 当前阶段不追求最终展示效果，先把**数据模型、证据级别、来源和口径**固定下来。

## 1. 文件

| 文件 | 内容 |
|---|---|
| `out/research_db.sqlite` | 研究主库（约 20.8 MB） |
| `out/research_db_stats.json` | 表/视图行数、构建时间、CBDB SHA |
| `out/research_csv/*.csv` | 每张表的 CSV 导出（UTF-8 BOM） |
| `kg/research_schema.sql` | 建表/视图/索引 SQL |
| `scripts/build_research_db.py` | 从 JSON + CBDB 重建数据库 |

重建：

```powershell
python prototype/scripts/build_research_db.py
python prototype/scripts/build_subfamilies.py
```

## 2. 规模

| 表 | 行数 | 说明 |
|---|---:|---|
| `family` | 250 | 深挖家族 |
| `family_member` | 24,387 | 250 家父系成员 |
| `posting` | 34,384 | 成员任职（含实质/非实质标记） |
| `event` | 250 | 策展事件 |
| `event_participant` | 146 | 事件直接参与者 |
| `event_source` | 600 | 事件来源 |
| `event_keyword` | 872 | 事件关键词 |
| `family_event` | 11,395 | 家族 × 事件关联（全部，不只 top 8） |
| `family_domain` | 1,372 | 家族 × 领域汇总 |
| `assoc_edge` | 22,915 | 家族成员社会关系边 |
| `marriage_edge` | 1,161 | 配偶边（来自 `KIN_DATA` 的 W/H 码） |
| `entry` | 3,070 | 入仕记录（含恩荫标记） |
| `text_evidence` | 2,199 | 正史/文集/世系表 + 14 位人物年谱条目 |
| `family_candidate` | 4,511 | 全量 CBDB 候选家族 |
| `slot_coverage` | 19 | 朝代槽位覆盖 |
| `subfamily` | 460 | 大于 150 人的家族按房支/世代切分 |
| `subfamily_member` | 14,742 | 子房支成员 |
| `family_quality` | 250 | 家族质量评分/核心层级 |
| `event_link_review` | 2,198 | 核心 30 家事件逐条复核 |

## 3. 核心表

### `family`

一个深挖家族一行：

- `family_id`、`label`、`surname`、`addr`、`dynasty`；
- `consort_group`：1 = 外戚（武氏/杨氏/韦氏），0 = 非外戚；
- 指标：`n_persons`、`n_officials`、`n_generations_with_official`、`n_postings`、`central_share`、`yin_share`、`co_tenure_max`；
- 事件：`n_events_total`、`n_direct_events`、`n_network_events`、`n_temporal_events`；
- `note`、`related_json`。

### `family_member`

`family_id + person_id` 唯一；`generation` 是父—子图 BFS 代际；`is_official` 表示是否有实质任职。

### `posting`

每个成员每条任职一行：

- `office`、`start_year`、`end_year`、`appt`；
- `tier`/`tier_label`：1 宰执、2 部堂/侍从、3 监司/州郡、4 州郡佐贰、5 幕职/县、6 武职、7 其他；
- `track`：差遣 / 寄禄官品 / 贴职 / 文官 / 武职 / 使职 / 散官勋爵；
- `rank_order`、`power_tier`、`prestige_tier`：来自 `office_map.json` 的宋官规则；
- `substantive`：是否实质任职（排除赠官/追封/爵位等）；
- `central`：是否中央机构 token。

### `event` + `event_participant` + `event_source` + `event_keyword`

- `event`：250 个事件的元数据（领域、类型、起止年、地点、描述、意义）；
- `event_participant`：目前 146 条；其中 28 条来自 `event_participants_extra.json`，另有 6 条来自 `verified_participants_2026-12-14.json` 的文献复核；仍有大量事件是“语境事件”，没有直接人物；
- `event_source`/`event_keyword`：来源与关键词，便于日后接文本证据。

### `family_event`

家族 × 事件关联的**完整**表（957 条）：

- `level`：`直接参与` / `网络关联` / `时间重叠`；
- `score`：当前公式的综合分；
- `best_overlap`、`best_posting`、`best_year`；
- `direct_count`、`network_count`、`network_types`（同僚/荐举/姻亲/师承/其他）。

### `family_domain`

家族 × 领域汇总（76 条）：事件数、直接/网络/时间计数、最高分、代表事件。

### `assoc_edge` / `entry`

- `assoc_edge`：成员的社会关系边，`relation_type` 是粗分类，`in_family` 标记对方是否也在本家族；
- `marriage_edge`：配偶边，来自 `KIN_DATA` 的 `W`/`H` 系列码，记录 `spouse_id`、`spouse_name`、`relation`、`in_family`；
- `entry`：入仕记录，`is_yin` 标记恩荫 code；
- `text_evidence`：文本证据表，记录家族/事件/人物、`source_title`、`chapter`、`quote`、`quote_type`（direct/paraphrase/chronology）、`confidence`、`notes`。

### `family_candidate`

全量 4,511 个“两代及以上为官”候选家族；只存指标与标签，不存全部成员。用于后续扩大样本、按槽位筛选。

### `slot_coverage`

19 个朝代槽位的本地 CBDB 覆盖：人物、有任职、任职条数、亲属边、入仕、事件、候选家族数。

### `subfamily` / `subfamily_member`

对 150 人以上的 27 个家族，按父—子图的房支递归切分；分支仍大于 150 人时按 3 代一段切分。当前 460 个子房支、14,742 个成员，最大分支 671 人。用于避免成纪李氏、开封赵氏等巨型分量拉偏统计。

### `family_quality`

200 家的质量评分：文本证据、curated/年谱/通用证据数、直接/网络/时间事件数、房支数、质量分、层级（core / reserve / candidate）。核心 30 家由“至少 1 条 real curated 证据或 1 个直接事件”的家族按分数与朝代多样性选出；未达标前不再扩家族。明细见 `out/family_quality.json`、`out/core_family_backlog.md`。

### `event_link_review`

核心 30 家的 2,198 条家族 × 事件关联逐条分级：

- `direct_confirmed` 93 条：有 `event_participant` 记录；
- `network_only` 237 条：只有社会关系路径；
- `temporal_only` 1,868 条：只有任职窗口与事件窗口重叠，明确不视为参与。

`review_note` 记录理由，`v_core_event_review` 提供可查询视图。阶段 3 的核心事件审计以此表为准。

### `expansion_event_review`

扩族批次 1 的 50 家共有 1,753 条事件关联：

- `direct_confirmed` 2 条（仅 2 家）；
- `network_only` 108 条；
- `temporal_only` 1,643 条（93.7%）。

与核心表分开存放，避免把新候选直接混入核心 30 的事件口径。视图 `v_expansion_event_review` 可查。

### `family_metric_quality`

核心 30 家的指标质量：

- `yin_status`：`positive` 21、`zero` 7、`missing` 2；
- `recommend_status`：`positive` 20、`zero` 10；
- `central_per_official`、`central_per_posting`、`postings_per_official` 用于消除家族规模/小分母影响。

`missing` 表示无入仕记录，不能当真实 0；`zero` 表示有入仕记录但无恩荫记录。视图 `v_family_metric_quality` 可直接查。

## 4. 视图

| 视图 | 用途 |
|---|---|
| `v_family_summary` | 250 家指标总表 |
| `v_family_domain` | 家族 × 领域 |
| `v_family_direct_events` | 只看直接参与事件 |
| `v_family_network_events` | 只看网络关联事件 |
| `v_family_spouse` | 家族成员配偶边 |
| `v_family_text_evidence` | 家族文本证据 |
| `v_event_text_evidence` | 事件文本证据 |
| `v_family_track` | 家族 × 轨道任职数 |
| `v_event_domain` | 事件领域分布 |
| `v_candidate_summary` | 候选家族按槽位汇总 |
| `v_slot_summary` | 19 槽位覆盖 |
| `v_family_subfamily` | 大族房支切分 |
| `v_family_quality` | 200 家质量评分 |
| `v_core_family` | 30 个核心家族 |
| `v_core_event_review` | 核心事件逐条复核 |

## 5. 常用查询

```sql
-- 250 家指标
SELECT label, n_persons, n_officials, n_generations_with_official,
       central_share, yin_share, co_tenure_max
FROM v_family_summary
ORDER BY central_share DESC;

-- 某家的直接参与事件
SELECT name, domain, score, best_overlap, best_posting
FROM v_family_direct_events
WHERE family_id = 'F:61b7bf0a79'
ORDER BY score DESC;

-- 某家的领域结构
SELECT domain, count, direct_count, network_count, temporal_count, max_score
FROM v_family_domain
WHERE family_id = 'F:61b7bf0a79'
ORDER BY count DESC;

-- 家族 × 轨道
SELECT f.label, t.track, t.n_postings, t.n_central
FROM v_family_track t JOIN family f USING (family_id)
ORDER BY f.label, t.n_postings DESC;

-- 候选家族按槽位
SELECT slot, tier, COUNT(*) AS n
FROM family_candidate
GROUP BY slot, tier
ORDER BY n DESC;

-- 事件领域
SELECT * FROM v_event_domain ORDER BY n_events DESC;

-- 文本证据
SELECT family_label, event_name, source_title, quote_type, confidence
FROM v_family_text_evidence
ORDER BY confidence DESC;
```

## 6. 口径与限制

- **父系图**：只沿 `F`/`S` 边；母亲、女儿、姻亲不参与连通分量。外戚女性（武则天、杨玉环、韦后）作为 leaf 补入，不改变父系代际。
- **事件证据**：`直接参与` 来自 `event_participant`；`网络关联` 来自 `ASSOC_DATA` 的成员—参与者关系；`时间重叠` 只表示任职窗口与事件窗口相交。**时间重叠不是参与**。
- **事件参与很稀疏**：250 个事件只有 112 条参与者记录；很多事件是作为时代背景加入的。
- **文本证据分布仍不均**：2,199 条里约 1,604 条是 14 位人物（三苏、王安石、欧阳修、韩琦、陆游、文天祥、颜真卿、张九龄、黄庭坚、晁补之、叶适、吕祖谦）的年谱条目，且是 `chronology` 类型、含多年/多句，不是独立原文；其余 595 条才是跨家族正史/文集/世系表证据。不能把 2,199 当成 2,199 条独立史料。
- **恩荫记录不全**：`ENTRY_DATA` 的恩荫 code 只覆盖部分人物，0 不能解释为“没有恩荫”。
- **婚姻边仍不完整**：已从 `KIN_DATA` 提取 185 条配偶边（`W`/`H` 码），但 CBDB 中大量婚姻没有记录；墓志/家谱中的婚姻仍需另补。
- **官阶是分层代理**：唐用职级/文武/使职分层；宋用寄禄/差遣/贴职规则映射；不是严格九品三十阶。
- **候选家族不是族谱**：标签是“姓氏 + 籍贯众数”，不是已核验家族名。

## 7. Neo4j / 图数据库导出

`prototype/scripts/export_research_cypher.py` 从研究库生成：

- `out/research_graph.cypher`（约 25.9 MB，129k 行）；
- 节点：`Family`（250）、`Person`（成员）、`Event`（250）、`Office`、`TextEvidence`；
- 关系：`MEMBER_OF`、`PARENT_OF`（来自 `parent_child`，24,383 条）、`POSTED_AS`、`PARTICIPATED_IN`、`FAMILY_EVENT`、`ASSOCIATED_WITH`、`MARRIED_TO`、`EVIDENCED_BY`。

```powershell
python prototype/scripts/export_research_cypher.py
```

后续换 Neo4j/React/Vis 展示时，可以直接用这份图数据，不需要再从 HTML 里抠数据。

## 8. 下一步

1. 继续扩年谱到更多家族，并把年谱条目切成“年—事—人”；跨家族 curated 证据从 595 扩到 700+；
2. 把 `family_candidate` 里的候选家族扩到 50—80 个深挖样本；
3. 继续补婚姻边（墓志、家谱、外戚传）；
4. 展示层最后再单独做，不跟数据库耦合。
