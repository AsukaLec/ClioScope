# ClioScope（史镜）Render 单服务部署说明

## 1. 部署形态

一个 Render **Web Service** 同时提供：

- `/`：React 构建产物；
- `/api/*`：FastAPI；
- `/api/docs`：API 文档；
- `/api/health`：健康检查。

```text
浏览器
  ↓
Render Web Service
  ├── FastAPI /api
  ├── frontend/dist
  ├── app/data/research_db.sqlite（只读）
  └── DeepSeek API（服务端 Key）
```

前端与后端同源，因此不需要 `CORS_ORIGINS`，也不需要 `VITE_API_BASE`。

---

## 2. 我需要你准备/确认的东西

请准备：

1. **GitHub 仓库**
   - 新建空仓库即可；
   - 告诉我仓库 URL；
   - 公开/私有由你决定，但 Render 免费服务本身是一个公开 URL。

2. **Render 账号**
   - 用 GitHub 登录最方便；
   - 不需要先买付费计划，先用 Free。

3. **服务名**
   - 默认 `clioscope`；
   - 如果被占用，改成 `clioscope-你的后缀`。

4. **区域**
   - 选离组员最近的区域即可；
   - 不指定就默认。

5. **DeepSeek Key**
   - 不要发在聊天里，也不要提交到 GitHub；
   - 部署时在 Render 的 Environment 里填 `DEEPSEEK_API_KEY`；
   - 你给我的 `online_key` 直接填这里，用于线上；
   - 一旦发现异常，在 Render 改 key 或删除 key，然后 Restart/Redeploy。

6. **是否公开**
   - 已内置可选 HTTP Basic Auth；需要同时保留 `APP_BASIC_AUTH_USER`、`APP_BASIC_AUTH_PASS`，并把 `APP_BASIC_AUTH_ENABLED` 设为 `1`（或 `true`）才会启用；
   - 当前默认 `APP_BASIC_AUTH_ENABLED=false`，用户名与密码变量先保留，后续要恢复访问保护时把开关改为 `true` 并重启服务即可；
   - 任何人拿到 Render URL 都能调用 AI，消耗你的 key；
   - 组内审阅请务必设置 Basic Auth，再把用户名/密码小范围发给组员；
   - 如果要公开，至少保留 Basic Auth + rate limit。

---

## 3. 部署步骤

### 3.1 推送代码

```bash
git init
git add .
git commit -m "clioscope prototype"
git branch -M main
git remote add origin <你的仓库URL>
git push -u origin main
```

确认 `.keys/`、`app/.env`、`app/.venv/` 没有被提交。

### 3.2 Render 创建服务

1. Render Dashboard → **New** → **Blueprint**（或 Web Service）；
2. 连接 GitHub 仓库；
3. Render 会读取根目录 `render.yaml`；
4. 服务名、区域按需修改；
5. Plan 选 **Free**；
6. 在 Environment 填：
   - `DEEPSEEK_API_KEY` = 你的线上 key；
   - `DEEPSEEK_BASE_URL` = `https://api.deepseek.com`；
   - `DEEPSEEK_MODEL` = `deepseek-flash`；
   - `AI_RATE_LIMIT_PER_HOUR` = `60`；
   - `APP_BASIC_AUTH_USER` = 组内用户名；
   - `APP_BASIC_AUTH_PASS` = 组内密码（不要用弱密码）。
   - `APP_BASIC_AUTH_ENABLED` = `false`（暂不启用登录；恢复保护时改为 `true`）。
7. Create / Deploy。

如果不用 Blueprint，也可以手动：

- Type: Web Service
- Runtime: Docker
- Dockerfile Path: `./Dockerfile`
- Health Check Path: `/api/health`
- Plan: Free

### 3.3 部署后检查

打开：

```text
https://<service>.onrender.com/api/health
https://<service>.onrender.com/
https://<service>.onrender.com/api/docs
```

然后走一遍：

1. 首页 KPI；
2. 苏氏谱系；
3. 文本入戏；
4. 角色推演；
5. 数据质量。

---

## 4. 免费层限制

- 750 实例小时/月；
- 15 分钟无流量休眠；
- 冷启动约 1 分钟；
- 0.1 CPU / 512 MB RAM；
- 我们的 SQLite 约 20 MB，只读，不需要持久磁盘。

组内审阅足够；答辩现场建议提前打开一次唤醒。

---

## 5. 安全建议

- 不要把 `DEEPSEEK_API_KEY` 写进前端、Dockerfile、`render.yaml` 的 `value` 或 GitHub；
- 只在 Render Environment 设置 `sync: false`；
- 公开 URL 前，至少加：
  - 访问口令；
  - AI 接口 rate limit；
  - 或 Render 前面的访问控制；
- 发现异常：删除/轮换 key，Restart 服务；
- 当前版本已内置简单的按 IP、按小时的 AI 调用上限（`AI_RATE_LIMIT_PER_HOUR`，默认 60；进程内内存计数）；
- 公开 URL 前，仍建议加：
  - 访问口令；
  - 反向代理/平台级 rate limit；
  - 或 Render 前面的访问控制；
- 发现异常：删除/轮换 key，Restart 服务。

---

## 6. 如果以后拆成 GitHub Pages 前端

需要额外改：

- `app/frontend/src/api.ts`：`VITE_API_BASE`；
- `vite.config.ts`：`base`；
- `BrowserRouter` → `HashRouter` 或 `404.html` fallback；
- Render 后端 `CORS_ORIGINS` 加 Pages 域名；
- GitHub Actions 部署 `dist`。

单服务方案不需要这些。
