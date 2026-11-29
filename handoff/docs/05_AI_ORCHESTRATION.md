# 05 AI 编排与叙事协议

## 1. 目标

把数据库中的结构化证据交给 DeepSeek/兼容 LLM，生成：

- 古籍文本的人物/事件抽取；
- 事件角色推演；
- 多视角叙事；
- 人物对谈；
- 家族编年；
- 反事实支线；
- 场景写作。

要求：**先检索，后生成；所有结论可标注；不伪造证据。**

---

## 2. 提供商

DeepSeek 使用 OpenAI-compatible API：

```bash
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-flash
DEEPSEEK_API_KEY=...
```

调用方式：

```python
from openai import OpenAI
client = OpenAI(api_key=key, base_url=base_url)
resp = client.chat.completions.create(
    model=model,
    messages=[{"role":"system","content":system},{"role":"user","content":user}],
    temperature=0.7,
    response_format={"type":"json_object"},
)
```

如果 DeepSeek 不支持 `response_format`，仍然要求模型只输出 JSON，并在服务端做 JSON 提取 + Pydantic 校验。

无 API Key 时：

- 返回 `AI_UNAVAILABLE`，或
- 使用 `MockNarrativeProvider` 返回确定性摘要，所有 claim 标 `inference`/`fiction`，并提示“mock 模式”。

---

## 3. RAG 流程

```text
1. 解析用户输入
2. 检索候选实体（人物/家族/事件/官职）
3. 组装 Evidence Bundle
4. 选择 Prompt 模板
5. 调用 LLM（JSON mode）
6. 校验 JSON Schema
7. 校验 evidence_id 白名单
8. 后处理标签/警告
9. 返回前端
```

### 3.1 检索

- 人物：姓名/别名/家族/朝代；
- 事件：名称/年份/领域；
- 家族：名称/姓氏/地域；
- 关系：`assoc_edge`、`marriage_edge`；
- 证据：`text_evidence`；
- 父—子：`family_member` + `subfamily_member`。

### 3.2 Evidence Bundle

```json
{
  "mode": "inference",
  "event": {
    "event_id": "E:tang_anshi_755",
    "name": "安史之乱",
    "start_year": 755,
    "end_year": 763,
    "description": "...",
    "significance": "..."
  },
  "persons": [
    {
      "person_id": 3529,
      "name": "李晟",
      "family_id": "F:692298b216",
      "family_label": "李氏（狄道，李晟房）",
      "generation": 0,
      "offices": [{"office":"...","year":...}],
      "relations": [],
      "events": []
    }
  ],
  "family_events": [],
  "evidence": []
}
```

Evidence Bundle 必须只包含真实 ID。

---

## 4. 模式规则

### `evidence`

- 只能使用 Bundle 中的事实；
- 每条事实必须有 `evidence_ids`；
- 没有证据时输出“史料未载”；
- 不允许出现 `fiction` claim。

### `inference`

- 可以使用官职、亲属、关系、时间做推理；
- 必须给出 `confidence` 和 `alternatives`；
- 不能把推测写成事实；
- 每条 claim 标 `inference`。

### `fiction`

- 可以虚构场景、对话、心理；
- 必须全篇标 `fiction`；
- 不能伪造 `evidence_id`；
- 可以引用真实人物/事件作为背景，但不得冒充史料。

---

## 5. 输出 Schema

见 `schemas/narrative.schema.json`。

核心结构：

```json
{
  "mode": "evidence|inference|fiction",
  "title": "...",
  "summary": "...",
  "cast": [
    {
      "person_id": 3529,
      "name": "李晟",
      "role_type": "military_leader|administrator|...",
      "role": "可能负责...",
      "confidence": 0.72,
      "evidence_ids": ["..."],
      "alternatives": ["..."]
    }
  ],
  "claims": [
    {"text":"...", "type":"fact", "confidence":1.0, "evidence_ids":["..."]},
    {"text":"...", "type":"inference", "confidence":0.6, "evidence_ids":[]},
    {"text":"...", "type":"fiction", "confidence":null, "evidence_ids":[]}
  ],
  "narrative": "...",
  "warnings": []
}
```

服务端必须：

- 用 Pydantic 验证；
- 检查 `evidence_ids` 是否都在 Bundle 中；
- 检查 `type` 是否合法；
- 把未知 evidence 替换为 `[]` 并加警告；
- 拒绝空 narrative。

---

## 6. Prompt 模板

完整模板见 `prompts/PROMPTS.md`，包括：

1. `extract_cast`：古籍文本抽取；
2. `role_inference`：事件角色推演；
3. `roshomon`：多视角；
4. `dialogue`：人物对谈；
5. `family_chronicle`：家族编年；
6. `counterfactual`：如果线；
7. `scene`：场景写作；
8. `claim_audit`：后处理自检。

---

## 7. 关键约束

### 7.1 不伪造证据

模型只能引用 Bundle 中的 `evidence_id`。  
如果模型说“《旧唐书》记载……”，但 Bundle 没有对应证据，必须降级为 `inference` 或删除。

### 7.2 时间重叠不能写成参与

Bundle 中 `family_event.level='时间重叠'` 只能描述为：

> “他的任职时间与事件重叠，但没有直接参与证据。”

### 7.3 外戚样本

Bundle 若含外戚对比，必须带：

```json
{"warnings":["外戚样本仅 3 家，不能做显著性/因果推断"]}
```

### 7.4 扩族家族

50 家扩族家族只有 2 家有直接事件；其他只能写“语境关联/时间重叠”。

### 7.5 语气

- 历史叙事可以有文学性，但事实句必须克制；
- 不使用“必然”“证明了”“历史上一定”；
- 多用“可能”“从……推测”“史料未载”。

---

## 8. 失败与降级

| 情况 | 处理 |
|---|---|
| 无 API Key | `mock` 模式，返回确定性摘要 + 警告 |
| API 超时 | 504 / `AI_UNAVAILABLE` |
| JSON 不合法 | 重试 1 次；仍失败则 502 |
| evidence_id 未知 | 移除并加 warning |
| 模型输出事实无证据 | 降级为 inference 或删除 |
| 文本过长 | 截断/分段，保留前 20,000 字 |

---

## 9. 缓存

- 同一 `(mode,event_id,person_ids,question)` 缓存 10 分钟；
- 缓存键包含 prompt 版本；
- 不缓存包含用户隐私的文本（本期无用户系统，可忽略）。
