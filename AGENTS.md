# AGENTS.md — 错题本 · 费曼融合（扣子编程导入版）

本文件供扣子编程（Coze Coding）导入后理解项目、继续开发与部署使用。

## 项目概览

- 名称：错题本 · 费曼融合（`cuoti-feynman-mvp` v0.6.0）
- 形态：全栈 Web 应用（单进程 Fastify 同时托管 API 与前端静态资源）
- 技术栈：React 18 + Vite 5 + TypeScript（`apps/web`）；Fastify 4 + TypeScript（`apps/server`）；存储为本地 JSON 文件（`DATA_DIR/db.json`）+ 本地上传目录；公式渲染 KaTeX。
- 核心流程：拍照上传 → 双通道识别（印刷体 + 手写，调用硅基流动 / 智谱模型）→ 强制确认 → 题库定位 → 首错步诊断 → 艾宾浩斯复习 → 费曼两轮重讲 → 错题台账 / PDF 归档。

## 目录结构

```
apps/web/          前端（Vite 构建，产物 apps/web/dist）
apps/server/       后端（Fastify，tsc 编译到 build/server/dist）
assets/bank/       题库数据 questions.json（只读加载，约 4.2MB）
docs/legal/        用户协议正文（登录前展示）
scripts/build-release.mjs   一键构建：前端 + 后端 + 组装 build/server
scripts/coze-start.mjs      扣子托管启动器（npm start / npm run dev）
```

## 命令（扣子云端沙箱直接用 npm）

```bash
npm install          # 安装依赖（支持 npm / pnpm workspaces）
npm run build        # 构建前端 + 后端，产物在 build/server 与 apps/web/dist
npm start            # 启动 build/server/dist/index.js（监听 0.0.0.0:${PORT:-8790}）
```

- `npm start` / `npm run dev` 都走 `scripts/coze-start.mjs`：缺构建产物会自动构建；缺省 `NODE_ENV=production`、`HOST=0.0.0.0`；未配置 `JWT_SECRET` 时生成临时随机密钥。
- 预览/线上访问：`GET /` 返回前端页面；`GET /api/health` 返回服务状态；`GET /api/meta` 返回模式与题库信息。

## 环境变量

见 `.env.coze.example`。关键项：

- `JWT_SECRET`：生产必须固定配置（否则每次重启登录态失效）。
- `SILICONFLOW_KEY_OCR` / `SILICONFLOW_KEY_DEEPSEEK` / `ZHIPU_KEY_GLM`：模型密钥，只在服务端使用，严禁写入前端代码；未配置时 `PROVIDER_MODE=auto` 自动进入演示模式（mock）。
- `PORT` / `HOST`：平台注入时自动读取。
- `COZE_WORKSPACE_PATH`：扣子平台自动注入，代码已用其解析 `data/`、`assets/`、`docs/` 路径，不要删除该逻辑。
- `PDF_RENDERER=html`：云端无 Chrome，默认降级输出可打印 HTML（正常行为，不是报错）。

## 扣子托管环境约束（继续开发时必须遵守）

1. **单实例**：数据用本地 JSON 文件（`DATA_DIR/db.json`），进程内还有 `.instance.lock` 单实例锁。部署时把最大实例数设为 1（套餐不支持调整时知悉此风险）；不要在多实例下并发写 `db.json`。
2. **文件大小**：部署后单文件上传上限 16MB，题库导入上限已默认收紧为 12MB（`MAX_IMPORT_MB` 可调）。
3. **长请求**：HTTP 无数据交互 90 秒会断连；视觉识别等长耗时调用不要依赖超长同步请求，必要时改为异步任务 + 轮询。
4. **无浏览器**：不要依赖本机 Chrome/Edge；PDF 走 `PDF_RENDERER=html` 降级。
5. **只读资源**：`assets/bank/questions.json` 为随包题库，运行期若题库导入写回会改写该文件；生产长期运行建议把题库迁移到数据库或对象存储。
6. **不碰前端密钥红线**：模型密钥只在 `apps/server` 读取，不下发浏览器。
7. 修改代码后需重新 `npm run build` 再部署（构建产物不入库）。