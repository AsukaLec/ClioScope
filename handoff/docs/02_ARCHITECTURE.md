# 02 技术架构

## 1. 推荐栈

### 后端

- Python 3.11+
- FastAPI
- Uvicorn
- Pydantic v2
- SQLite（只读，标准库 `sqlite3` 或 SQLAlchemy Core）
- httpx（调用 DeepSeek API）
- pytest

### 前端

- React 18 + Vite + TypeScript
- Tailwind CSS
- React Router
- TanStack Query（或 SWR）
- Cytoscape.js / React Flow（谱系图与网络）
- Recharts 或 ECharts（统计图）
- Zustand（轻量状态，可选）

### AI

- DeepSeek OpenAI-compatible API
- 服务端调用，API Key 不暴露给浏览器
- 无 Key 时 mock provider

### 可选

- Neo4j：仅当需要复杂多跳图查询时使用；MVP 不需要
- SQLite FTS5：用于人物/家族/事件搜索

---

## 2. 目录建议

```text
app/
├── backend/
│   ├── main.py
│   ├── db.py
│   ├── models.py
│   ├── schemas.py
│   ├── routers/
│   │   ├── families.py
│   │   ├── persons.py
│   │   ├── events.py
│   │   ├── search.py
│   │   ├── narrative.py
│   │   └── quality.py
│   ├── services/
│   │   ├── family_service.py
│   │   ├── person_service.py
│   │   ├── event_service.py
│   │   ├── graph_service.py
│   │   ├── retrieval.py
│   │   ├── ai_provider.py
│   │   └── narrative_service.py
│   ├── prompts/
│   └── tests/
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   ├── components/
│   │   ├── api/
│   │   ├── types/
│   │   └── styles/
│   └── package.json
├── data/                  # 从 handoff/data 复制
├── .env.example
└── README.md
```

---

## 3. 数据访问

### 3.1 原则

- `research_db.sqlite` 只读；
- 所有查询参数化，禁止字符串拼接 SQL；
- 列表接口必须分页；
- 大字段（`description`、`quote`）只在详情接口返回；
- 允许创建索引，但不要修改源表数据。

### 3.2 连接

```python
import sqlite3
from contextlib import contextmanager

@contextmanager
def get_db():
    conn = sqlite3.connect("data/research_db.sqlite", check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()
```

建议设置：

```sql
PRAGMA journal_mode=WAL;
PRAGMA query_only=ON;
```

### 3.3 常用查询

- 家族列表：`v_family_summary` + `family_quality`
- 家族详情：`family` + `family_quality` + `family_metric_quality`
- 房支：`subfamily` / `v_family_subfamily`
- 成员：`family_member`
- 仕宦：`posting`（`substantive=1` 为实质任职）
- 事件：`event` + `family_event` + `event_participant`
- 证据：`text_evidence`
- 事件复核：`event_link_review` / `expansion_event_review`

### 3.4 图查询

MVP 不依赖 Neo4j：

- 谱系树：后端从 `family_member` + `subfamily_member` 构建父子边；
- 人物关系：`assoc_edge`、`marriage_edge`；
- 多跳：递归 CTE 或内存图（NetworkX）。

如果使用 Neo4j：

- 导入 `data/research_graph.cypher`；
- 仍以 SQLite 为主，Neo4j 只做路径查询加速；
- 不要复制业务逻辑到两套数据库。

---

## 4. AI 架构

```text
用户输入
  ↓
检索（SQLite）
  ↓
证据包（结构化 JSON）
  ↓
Prompt 模板 + JSON Schema
  ↓
DeepSeek API
  ↓
Pydantic 校验
  ↓
事实/推测/虚构后处理
  ↓
前端展示
```

关键原则：

- 先检索，后生成；
- 证据包必须包含真实 `evidence_id` / `family_id` / `person_id` / `event_id`；
- 生成结果必须符合 `schemas/narrative.schema.json`；
- 后处理检查是否出现未知 ID；
- 失败时降级到确定性摘要，不返回空白。

---

## 5. 环境变量

```bash
DEEPSEEK_API_KEY=
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-flash
DATABASE_PATH=./data/research_db.sqlite
CORS_ORIGINS=http://localhost:5173
```

`.env` 不要提交；提供 `.env.example`。

---

## 6. 开发命令

```bash
# backend
python -m venv .venv
.venv\Scripts\activate     # Windows
pip install fastapi uvicorn pydantic httpx pytest
uvicorn app.backend.main:app --reload --port 8000

# frontend
cd app/frontend
npm install
npm run dev
```

---

## 7. 性能

- 本地 SQLite + 索引，列表接口 < 300ms；
- 家族详情 < 500ms；
- 谱系树：核心家族最多 3,901 人，但前端只展示当前裁剪范围；
- AI 调用 5—30s，必须显示 loading 与可分步结果；
- 对 AI 结果做短期缓存（同一 event/person/mode 可缓存 10 分钟）。

---

## 8. 安全与边界

- API Key 只在服务端；
- 不在前端日志打印 prompt/证据全文；
- 限制请求体大小（古籍文本 ≤ 20,000 字）；
- 限制 AI 并发；
- 所有生成内容带模式标签；
- 不提供“伪造史料来源”的能力。
