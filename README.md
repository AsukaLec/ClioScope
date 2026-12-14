# ClioScope（史镜）项目交付说明

史镜是《基于知识图谱的中国古代家族官职代际传承分析与可视化系统设计与实现》的本地演示项目。它把家族、人物、任职、事件和文本证据串联起来，支持查询档案、浏览谱系和时间线，以及根据已有证据推演历史情境。

## 先从哪里开始

| 想做什么 | 打开哪里 |
|---|---|
| 了解课题、建模和验收 | [结题报告（Word）](结题材料/史镜-结题报告.docx) |
| 准备答辩或先看演示 | [答辩 PPT](结题材料/史镜-结题答辩.pptx)，放映时点击第 8 页视频 |
| 运行或修改系统 | 见下方启动步骤和 [应用说明](app/README.md) |
| 对照开题目标、接口和数据口径 | [交接规范](handoff/README.md) 与同目录的 `docs/` |

PPT 已内嵌约 16 秒的实际浏览器录屏，可离线播放。第 9–10 页提供静态关键帧，也可单独打开 [演示视频（MP4）](结题材料/史镜-Demo演示.mp4)。提交前可在报告和 PPT 封面补齐个人信息。

## 解压后启动

下面的命令从 ZIP 解压后的根目录执行。Windows 需要 Python 3.11 或更高版本。若机器装了多个 Python，可用 `py -3.12` 代替第一条命令中的 `python`。

```powershell
python -m venv app/.venv
app/.venv/Scripts/python.exe -m pip install -r app/requirements.txt
app/.venv/Scripts/python.exe -m uvicorn app.backend.main:app --host 127.0.0.1 --port 8000
```

执行后打开 [史镜首页](http://127.0.0.1:8000/) 或 [API 文档](http://127.0.0.1:8000/docs)。Linux 或 macOS 将虚拟环境的解释器路径换成 `app/.venv/bin/python`。压缩包包含前端构建产物，直接演示只需安装 Python 依赖。

若要使用真实模型，将 `app/.env.example` 复制为 `app/.env`，填写 `DEEPSEEK_API_KEY` 后重启服务。默认使用本地模板，可完成演示与引用核验。当前模型名仍为 `deepseek-flash`，2026-12-14 起服务端版本为 DeepSeek-V4.1-Flash-1214；已用真实 Key 验证六种叙事接口和文本抽取，Key 不随包分发。

## 五分钟演示路线

1. 从总览打开「苏氏（眉山）」→「查看谱系」，找到苏轼并打开仕宦时间线。
2. 到「文本入戏」先填或点选史料出处，再点「填入乌台诗案示例」→「识别候选」→「确认并关联」。
3. 点击「进入角色推演」，可直接点「填入示例」→「生成叙事」，再打开 E1 查看引用来源、类型和整理方法。
4. 切换考据或架空模式后重新生成，可将结果导出为 Markdown 或 JSON。
5. 如需展示研究口径，可在「数据质量」查看事件三级关联，在「外戚仪表盘」查看样本范围。

各研究页和叙事页都有可展开的「怎么用」说明；事件、人物、家族选择框点开后会给出推荐入口，不必先知道具体名称。没有直接参与者的事件会显示「时间重叠候选」，仅作为线索，不当作参与证据。

## 修改前端与重复验收

前端源代码需要 Node.js 20.19+ 或 22.12+。解压目录下执行以下命令。

```powershell
npm.cmd --prefix app/frontend ci
npm.cmd --prefix app/frontend run build
app/.venv/Scripts/python.exe -m pytest app/backend/tests -q
```

改完前端并重新构建后，重启后端即可查看。开发时可在后端运行期间另开终端执行 `npm.cmd --prefix app/frontend run dev`，访问 [Vite 开发页](http://localhost:5173/)。

浏览器验收使用 Playwright。将 PowerShell 的 `HISTORY_MIRROR_BROWSER` 环境变量设为本机 Chrome 或 Chromium 的可执行文件路径，然后在服务运行时执行 `npm.cmd --prefix app/frontend run smoke`。此前通过了 53 项后端测试、生产构建、浏览器演示及 7 个页面的 375px 布局检查。

## 包内目录

```text
README.md                       同伴阅读和启动说明
app/
  backend/                      FastAPI、SQLite 查询、叙事服务和测试
  frontend/                     React 源码、锁定依赖、浏览器验收脚本和 dist/
  data/research_db.sqlite       应用使用的只读研究数据副本
  .env.example                  环境变量示例
  requirements.txt              Python 依赖
  README.md                     应用细节和启动说明
handoff/
  docs/                         开题、数据字典、API 契约、验收等参考资料
  prompts/                      交接提示词参考
  schemas/                      运行用叙事 JSON Schema
  data/json/                    必需的扩族名单和验收数据快照
结题材料/
  史镜-结题报告.docx
  史镜-结题答辩.pptx
  史镜-Demo演示.mp4
```

交接目录是本应用使用的资料子集。交接说明中涉及的旧原型、全量 CSV、图导出等独立材料未放入此包。ZIP 使用依赖清单和锁文件，排除了本机虚拟环境、下载缓存、临时录屏帧及真实密钥。请保留 `app/` 与 `handoff/` 的相对位置。

## 数据与解释边界

- 数据来自交接研究库；应用副本保留原表，并新增用于谱系图的 `parent_child` 派生边表。其余表逐表内容与源库一致；文件级 SHA-256 会因 SQLite 复制/布局不同而不同，不能作为唯一校验。
- 家族事件分为直接参与、网络关联和时间重叠。时间重叠表示任职窗口与事件窗口相交。
- 谱系节点按有记录的代际展示，父子连线限于可核实的关系。
- 外戚样本为 3 家，指标只用于描述性比较。史料、有据节要、推测与虚构按相应口径显示。
