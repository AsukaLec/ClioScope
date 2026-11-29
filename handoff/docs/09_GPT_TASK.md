# 09 给 GPT 的直接任务书

你可以把这一页作为“总任务”发给实现者。

---

## 任务

请基于当前 `handoff/` 目录，实现一个可本地运行的完整前后端系统“史镜”。

技术栈：

- 后端：FastAPI + SQLite + Pydantic
- 前端：React + Vite + TypeScript + Tailwind
- 图：Cytoscape.js 或 React Flow
- AI：DeepSeek OpenAI-compatible API
- 可选：Neo4j（不阻塞 MVP）

必须先读：

1. `docs/01_PRODUCT_SPEC.md`
2. `docs/02_ARCHITECTURE.md`
3. `docs/03_DATA_DICTIONARY.md`
4. `docs/04_API_CONTRACT.md`
5. `docs/05_AI_ORCHESTRATION.md`
6. `docs/06_FRONTEND_SPEC.md`
7. `docs/07_ACCEPTANCE.md`

---

## 必须实现

### 数据与后端

- 读取 `data/research_db.sqlite`；
- 家族列表/详情/成员/谱系树/房支/事件/证据；
- 人物详情/仕宦/关系/事件；
- 事件列表/详情/参与者/关联家族；
- 搜索；
- 分页与错误处理；
- 数据统计接口。

### 前端

- 首页；
- 家族列表/详情；
- 谱系图；
- 人物详情 + 仕宦时间线；
- 事件库/详情；
- 证据侧栏；
- 家族对比；
- 文本入戏；
- 事件角色推演；
- 三模式标签：fact/inference/fiction；
- 数据质量页。

### AI

- DeepSeek provider + mock provider；
- 文本抽取；
- 角色推演；
- 罗生门；
- 人物对谈；
- 家族编年；
- 如果线；
- 输出符合 `schemas/narrative.schema.json`；
- evidence_id 白名单校验。

---

## 绝对不能做

- 不要把 `时间重叠` 写成参与；
- 不要伪造史料引文；
- 不要伪造 evidence_id；
- 不要把 3 家外戚的差异说成因果；
- 不要使用旧的 `kg.sqlite`/`dynasty.sqlite`；
- 不要修改源 SQLite 数据；
- 不要让 API Key 出现在前端。

---

## 交付

- 可运行代码；
- `README.md` 启动说明；
- `.env.example`；
- 后端测试；
- 演示路径；
- 截图/录屏可选。

完成标准见 `docs/07_ACCEPTANCE.md`。
