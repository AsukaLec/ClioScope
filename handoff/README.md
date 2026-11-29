# ClioScope / 史镜 — GPT 全栈实现交接包

> 版本：2026-11-28  
> 目的：把已经整理好的历史家族研究数据、产品需求、API 契约、AI 协议、前端规范和验收标准打包，交给 GPT 直接实现一个完整的前后端系统。

---

## 0. 先读什么

建议按这个顺序：

1. `docs/01_PRODUCT_SPEC.md`：产品是什么、三种模式、页面和用户流程；
2. `docs/02_ARCHITECTURE.md`：推荐技术栈、目录、数据访问方式；
3. `docs/03_DATA_DICTIONARY.md`：SQLite 每张表/视图、字段、口径；
4. `docs/04_API_CONTRACT.md`：前后端接口契约；
5. `docs/05_AI_ORCHESTRATION.md`：DeepSeek API、RAG、提示词、JSON 输出协议；
6. `docs/06_FRONTEND_SPEC.md`：页面布局、组件、视觉方向；
7. `docs/07_ACCEPTANCE.md`：验收清单与测试标准；
8. `docs/08_BUILD_PLAN.md`：建议实现顺序。

---

## 1. 一句话产品定义

**史镜是一个“可考据、可推演、可架空”的历史叙事工作台。**

它既能让用户查询家族谱系、人物仕宦、事件关系，也能：

- 从一段古籍文本中识别人物与事件；
- 调用 DeepSeek 等 LLM，结合数据库证据，推测人物在事件中可能起的作用；
- 生成多视角叙事、人物对谈、家族编年、反事实“如果线”；
- 明确区分 **史料 / 合理推测 / 纯虚构**，不把小说当历史。

---

## 2. 数据现状

应用主数据文件：`app/data/research_db.sqlite`（约 20.8 MB）。

| 项目 | 数值 |
|---|---:|
| 家族 | 250 |
| 人物 | 24,387 |
| 任职 | 34,384 |
| 事件 | 250 |
| 事件参与者 | 140 |
| 家族 × 事件 | 11,394 |
| 文本证据 | 2,199 |
| 房支 | 460 |
| 房支成员 | 14,742 |
| 父—子边 | 24,383 |
| 候选家族池 | 4,511 |
| 表 / 视图 | 23 / 17 |
| 核心 / 储备 / 候选家族 | 30 / 56 / 164 |

关键分层：

- **核心 30 家**：curated ≥5、直接事件 ≥1；
- **扩族批次 1 的 50 家**：curated ≥5，但只有 2 家有直接事件，全部未进核心；
- **其余候选**：数据覆盖较弱，不能与核心 30 家同等级比较。

---

## 3. 目录结构

```text
handoff/
├── README.md
├── docs/                  # 产品、数据、API、AI、前端、验收、构建文档
├── data/json/             # 应用运行所需的扩族名单与数据快照
├── prompts/               # 提示词参考
└── schemas/               # 运行用叙事 JSON Schema
```

本交付包中的 `handoff/` 是应用运行所需的资料子集；完整 CSV/Cypher/原型不随应用包分发。

---

## 4. 推荐启动方式

### 4.1 环境

- Python 3.11+
- Node.js 20+
- DeepSeek API Key（没有 key 时系统必须能进入 mock 模式）

### 4.2 推荐技术栈

- 后端：FastAPI + SQLite（只读）+ Pydantic
- 前端：React + Vite + TypeScript + Tailwind
- 图可视化：Cytoscape.js 或 React Flow
- 图表：Recharts / ECharts
- AI：DeepSeek OpenAI-compatible API
- 可选：Neo4j（仅作为图查询增强，不是 MVP 必需）

### 4.3 环境变量

```bash
DEEPSEEK_API_KEY=...
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-flash
DATABASE_PATH=./data/research_db.sqlite
```

---

## 5. 必须遵守的数据口径

实现时不要把这些规则改掉：

1. `research_db.sqlite` 是唯一事实源；不要使用旧的 `kg.sqlite`、`dynasty.sqlite`。
2. `family_event.level`：
   - `直接参与`：必须有 `event_participant`；
   - `网络关联`：只有社会关系路径；
   - `时间重叠`：只表示任职窗口与事件窗口相交，**不是参与**。
3. `text_evidence.quote_type`：
   - `direct`：原文；
   - `paraphrase`：节要/转述；
   - `chronology`：年谱条目，可能含多年/多句。
4. 不要声称 2,199 条都是独立原文：其中约 1,604 条是年谱，595 条是 curated。
5. 外戚样本只有 3 家，所有比较只能描述，不能做因果/显著性推断。
6. 扩族 50 家中只有 2 家有直接事件；其余只能标为语境关联。
7. 所有 AI 叙事必须逐句标注：`fact` / `inference` / `fiction`。

---

## 6. 交付目标

GPT 应实现一个可本地运行的完整系统，至少包含：

- 首页 / 总览；
- 家族列表、家族详情、谱系图、房支；
- 人物详情、仕宦时间线；
- 事件库、事件详情、家族 × 事件证据；
- 家族对比；
- 社会关系网络；
- 外戚/任人唯亲仪表盘；
- 古籍文本“入戏”；
- 事件角色推演；
- 多视角“罗生门”；
- 人物对谈；
- 家族编年；
- 反事实“如果线”；
- 创作工坊与导出；
- 数据质量与证据面板。

详细页面与优先级见 `docs/01_PRODUCT_SPEC.md` 和 `docs/06_FRONTEND_SPEC.md`。

---

## 7. 验收

GPT 完成后，按 `docs/07_ACCEPTANCE.md` 验收。

最低硬门槛：

- 后端所有列表/详情/搜索接口可用；
- 前端所有页面可访问、无控制台错误；
- AI 输出严格符合 `schemas/narrative.schema.json`；
- 事实/推测/虚构标签不能缺失；
- 不允许伪造 `evidence_id`；
- 无 API Key 时 mock 模式可用；
- 核心数据计数与 `data/json/research_db_stats.json` 一致。

---

## 8. 备注

`prototypes/` 里的两个 HTML 是**视觉/交互参考**，不是要复用的生产代码。

`data/research_graph.cypher` 可导入 Neo4j，但 SQLite 已经足够支撑 MVP；不要为了 Neo4j 阻塞主流程。
