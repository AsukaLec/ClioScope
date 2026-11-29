# ClioScope（史镜）

史镜是基于交接包的历史叙事工作台。本应用位于工作区的 `app/`。运行所需的 SQLite 副本在 `app/data/`，叙事协议和批次名单从同级的 `handoff/` 读取。

## 启动

在工作区根目录运行以下命令。需要 Python 3.11+ 与 Node.js 20.19+ 或 22.12+。

```powershell
python -m venv app/.venv
app/.venv/Scripts/python.exe -m pip install -r app/requirements.txt
npm.cmd --prefix app/frontend ci
npm.cmd --prefix app/frontend run build
app/.venv/Scripts/python.exe -m uvicorn app.backend.main:app --host 127.0.0.1 --port 8000
```

打开 [史镜](http://127.0.0.1:8000/) 或 [API 文档](http://127.0.0.1:8000/docs)。开发前端时可另开终端运行 `npm.cmd --prefix app/frontend run dev`，从 [开发页面](http://localhost:5173/) 访问。改过前端后可重新构建，再重启后端以加载构建产物。

## 叙事

默认无需密钥，使用本地模板。若要调用 DeepSeek，将 `.env.example` 复制为 `app/.env` 并填写 `DEEPSEEK_API_KEY`。模型及兼容接口地址可通过 `DEEPSEEK_MODEL` 和 `DEEPSEEK_BASE_URL` 设置。使用线上模型时，用户的叙事问题和检索证据会发送至配置的服务端。

叙事引用只接受本次检索包中的证据编号。界面按有据、推测、虚构展示段落，可点编号查看来源。

## 验收

```powershell
app/.venv/Scripts/python.exe -m pytest app/backend/tests -q
npm.cmd --prefix app/frontend run build
```

启动服务后，可用 Playwright 走查演示路径。在 PowerShell 中将 `HISTORY_MIRROR_BROWSER` 环境变量设为本机 Chrome 或 Chromium 的可执行文件路径，再运行 `npm.cmd --prefix app/frontend run smoke`。测试默认访问 `http://127.0.0.1:8000`。

从总览打开眉山苏氏，查看谱系并进入苏轼的仕宦时间线。在事件库打开乌台诗案，查看三种关联级别。到文本入戏填入示例，确认人物和事件后进入推演，分别生成考据、推演、架空版本。最后可对比苏氏、韩氏，查看外戚样本与首批扩族复核。

交接库带有派生的父子边表 `parent_child`：边来自 CBDB `KIN_DATA` 的 F/S 关系，只保留同一家族内、双方都入库的关系。谱系图显示这些已核实的父子连线；没有连线的成员仍按代际展示，不凭姓氏或代际推测关系。首批扩族名单来自交接快照，事件、人物与证据均查询 SQLite。

