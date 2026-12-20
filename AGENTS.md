# AGENTS.md — 错题本 · 费曼融合（扣子编程导入版 V0.8.0）

本文件供扣子编程（Coze Coding）导入后理解项目、继续开发与部署使用。业务代码已与主库 `john-BJ/-` 的 `V0.8.0`（`24e73af`）对齐，同时保留扣子云端适配层，禁止用主库文件覆盖 `apps/server/src/env.ts`、根 `package.json`、`scripts/build-release.mjs`、`scripts/coze-start.mjs`、`.env.coze.example`、`扣子编程导入部署说明.md` 与 `.gitignore`。

## 项目概览

- 名称：错题本 · 费曼融合（`cuoti-feynman-mvp` v0.8.0）
- 形态：全栈 Web 应用（单进程 Fastify 同时托管 API 与前端静态资源）
- 技术栈：React 18 + Vite 5 + TypeScript（`apps/web`）；Fastify 4 + TypeScript（`apps/server`）；存储为本地 JSON 文件（`DATA_DIR/db.json`）+ 本地上传目录；公式渲染 KaTeX。
- 核心流程：拍照上传 → 多题切分 / 双通道识别（智谱 GLM-5.3-Flash）→ 强制确认（两层结构）→ 题库定位 → 首错步诊断 → 会计分步骤与错步标记 → 艾宾浩斯复习 → 费曼两轮重讲（探针池 + 相关性闸门）→ 错题台账 / 类似题推荐 / PDF 归档。
- 模型路由：照片识别（OCR / 视觉 / OCR 兜底）统一走智谱 `GLM-5.3-Flash`；其余文本/推理场景（解题、官方抽取、分步、判分、费曼、追问、直接答案解析、知识标签、类似题联网补充）统一走硅基流动 `DeepSeek-V4.1-Flash`；ASR 语音转写保留专用音频模型。
- 账号体系：6–15 位本站账户名（中文/字母/数字/下划线）注册/登录，注册自动查重、两次密码确认；登录仅账户名 + 密码，不再使用邮箱；旧邮箱账号启动时自动迁移为账户名（演示账号 `demo123 / demo1234`）。

## 目录结构

```
apps/web/                     前端（Vite 构建，产物 apps/web/dist）
  src/components/AiSolutionSteps.tsx   AI 步骤分组 / 错步标记 / 对照核对
  src/pages/MultiResultView.tsx        多题结果与直接答案展示
apps/server/                  后端（Fastify，tsc 编译到 build/server/dist）
  src/modules/direct-answer.ts         选择题/填空题/判断题直接答案解析
  src/modules/knowledge/               受控知识标签（tagging + 识别期后台 prefetch）
  src/modules/similar/                 类似题检索（retrieve/service）与联网补充（online/websearch-lite）
  src/modules/steps/normalize.ts       AI 步骤规范化
  src/modules/wrong-steps.ts           错步标记校验
  src/routes/similar.ts                类似题接口
assets/bank/                  题库数据 questions.json（约 4.2MB，937 题）与 knowledge-tags.json（155 规范标签 / 1007 别名）
docs/legal/                   用户协议正文（登录前展示）
scripts/build-release.mjs     一键构建：前端 + 后端 + 复制 public / samples / docs/legal / assets/bank 到 build/server
scripts/coze-start.mjs        扣子托管启动器（npm start / npm run dev 入口）
```

## 命令（扣子云端沙箱直接用 npm）

```bash
npm install          # 安装依赖（npm workspaces）
npm run build        # 构建前端 + 后端，产物在 build/server 与 apps/web/dist
npm start            # 启动 build/server/dist/index.js（监听 0.0.0.0:${PORT:-8790}）
npm run typecheck    # 服务端类型检查
npm run test:unit    # 单元测试（11 个文件 / 100 条）
npm run check:secrets  # 构建产物密钥扫描（先 build）
```

- `npm start` / `npm run dev` 都走 `scripts/coze-start.mjs`：缺构建产物会自动构建；缺省 `NODE_ENV=production`、`HOST=0.0.0.0`、`PORT=8790`；未配置 `JWT_SECRET` 时生成临时随机密钥。
- 预览/线上访问：`GET /` 返回前端登录/注册页；`GET /api/health` 返回服务状态与模式；`GET /api/meta` 返回模式与题库信息。
- 验收脚本：`npm run test:fixes`、`test:full`、`test:multi`、`test:wrong-steps`、`test:similar`、`test:similar-online`、`test:e2e`、`test:users`、`test:review`、`test:identity` 等；其中 mock 实例脚本会自建临时数据目录，切勿在生产环境运行。

## 环境变量

见 `.env.coze.example`。关键项：

- `JWT_SECRET`：生产必须固定配置（缺失时启动器生成临时密钥，实例重启后登录态失效）。
- `ZHIPU_KEY_GLM`：智谱密钥，用于照片识别（OCR / 视觉）；`SILICONFLOW_KEY_DEEPSEEK`：硅基流动密钥，用于全部文本/推理场景。两者齐全且 `PROVIDER_MODE=auto` 才进入 `live`，缺任一自动进入 `mock` 演示模式。
- `SILICONFLOW_KEY_ASR`：可选，仅语音转写使用；缺失不影响其余功能。
- 已废弃变量（不再读取）：`SILICONFLOW_KEY_OCR`、`MODEL_OCR`、`MODEL_VISION`、`MODEL_FEYNMAN`、`VISION_PROVIDER`、`VISION_PROFILE`。
- `PORT` / `HOST`：平台注入时自动读取；生产默认 `0.0.0.0:8790`。
- `COZE_WORKSPACE_PATH`：扣子平台自动注入，`env.ts` 用其解析 `data/`、`assets/bank/`、`docs/legal/`，**不要删除该逻辑**。
- `PDF_RENDERER=html`：云端无 Chrome/Edge，默认输出可打印 HTML（正常行为，不是报错）。
- `MAX_IMPORT_MB=12`：平台单文件上限 16MB，导入/上传默认收紧到 12MB（也兼容 `BANK_MAX_IMPORT_MB`）。
- 类似题/联网补充：`SIMILAR_ONLINE`（默认 1）、`SIMILAR_ONLINE_TIMEOUT_MS`（20000）、`SIMILAR_ONLINE_SITE_LIMIT`（3）、`SIMILAR_ONLINE_REQUIRE_ANSWER`（1）；外网受限或控成本时可设 `SIMILAR_ONLINE=0`。
- `TERMS_OPERATOR`：用户协议运营主体；未配置时页面显示「待确认」，公开上线前填写。

## 扣子托管环境约束（继续开发时必须遵守）

1. **单实例**：数据用本地 JSON 文件（`DATA_DIR/db.json`）与本地磁盘；进程内有 `.instance.lock` 单实例锁。部署时把最大实例数设为 1（套餐不支持调整时知悉此风险）；不要在多实例下并发写 `db.json`。平台缩容到 0 / 重建可能丢失本地数据，重要数据及时用导出功能备份。
2. **文件大小**：部署后单文件上传上限 16MB，题库导入/图片上传默认上限 12MB（`MAX_IMPORT_MB` 可调，不得高于平台限制）。
3. **长请求**：平台 HTTP 无数据交互 90 秒会断连；视觉识别、官方题源预取（默认总预算 12 秒）、类似题联网补充（默认总超时 20 秒）必须有超时与降级，不得新增无上限同步等待。
4. **无浏览器**：不要依赖本机 Chrome/Edge；PDF 必须走 `PDF_RENDERER=html` 降级，不要引入浏览器自动化用于线上。
5. **随包只读资源**：`assets/bank/questions.json` 与 `assets/bank/knowledge-tags.json` 由 `scripts/build-release.mjs` 打进 `build/server/assets/bank/`；`docs/legal/terms-v1.md` 打进 `build/server/docs/legal/`。知识词表缺失时构建脚本会直接报错，不要绕过。运行期题库导入若写回题库文件，必须保证目标可写或改配 `BANK_FILE`；`BANK_FILE` 所在目录需同时有 `knowledge-tags.json`（或配置 `KNOWLEDGE_TAGS_FILE`）。长期运行建议把数据/题库迁移到数据库或对象存储。
6. **密钥红线**：模型密钥、`JWT_SECRET`、`ADMIN_TOKEN` 只在服务端环境变量读取，严禁写入前端代码、仓库文件、日志或构建产物；`.env` 已被忽略，严禁提交。
7. **构建与部署**：改代码后需重新 `npm run build` 再部署（`build/` 不入库）；云端不要依赖 pnpm 脚本或 `packageManager` 字段；启动必须经 `scripts/coze-start.mjs`。
8. **后台任务与联网**：知识标签、费曼探针池等识别期任务为 fire-and-forget 后台执行，实例缩容/重启可能中断，不得让核心流程正确性依赖其完成；`official` 预取与 `similar_online` 联网依赖云端出站网络，被限制时会按设计降级（返回“未找到合格结果/无来源”），不要伪造结果。
9. **公开部署**：扣子平台仅支持公开部署并进行内容审核；自定义域名需完成 ICP 备案；上线前填 `TERMS_OPERATOR` 并确认协议链接可打开。

## 扣子预览与部署配置（.coze）

- `.coze` 位于工作区根（= 技术项目根，单层结构 `[subprojects].path = ["."]`）：
  - `[project]`：`sub_id = "7e61d162"`（不可改）、`project_type = "web"`、`requires = ["nodejs-24"]`、`entrypoint = "scripts/coze-start.mjs"`
  - `[preview]`：`preview_enable = "enabled"`
  - `[dev]` 与 `[deploy]` 共用 `build = ["bash", "scripts/coze-build.sh"]`、`run = ["bash", "scripts/coze-run.sh"]`；`[deploy.profile]` 为 `kind = "service"`、`flavor = "web"`
- `.preview`：`[preview.port] expose_port = 5000`（已在 `.gitignore`，部署包不含它 → run 脚本 fallback 5000）。
- `scripts/coze-build.sh`：`pnpm install --frozen-lockfile` → `node scripts/build-release.mjs` → 建立 `build/server/node_modules -> ../../apps/server/node_modules` 软链接（`build/server` 不在 pnpm workspace 内，缺它运行时会找不到 fastify）。
- `scripts/coze-run.sh`：读 `.preview` 端口 → 清理端口残留（不碰 9000）→ `export NODE_ENV=production HOST=0.0.0.0 PORT=<expose_port>` → **数据目录兜底** → `exec node scripts/coze-start.mjs`。
  - **数据目录兜底（2026-12-20 部署修复）**：veFaaS 部署环境代码目录 `/opt/bytefaas` 只读，`ensureDirs()` 在模块加载期 `mkdir /opt/bytefaas/data` 会 `ENOENT` 导致函数反复崩溃重启。run 脚本在 `DATA_DIR` 未设置时先尝试 `mkdir -p "$COZE_WORKSPACE_PATH/data"`，失败则 `export DATA_DIR=/tmp/cuoti-data`（`env.ts` 用 `path.resolve(WORKSPACE_ROOT, DATA_DIR)`，绝对路径会直接生效）。**不要删这段兜底**；线上数据因此落在 `/tmp`，实例重建即丢失（与平台「本地磁盘不持久」一致）。
  - 线上只读副作用：`BANK_FILE` 仍指向 `/opt/bytefaas/...` 的只读题库，运行期题库导入写回会失败（需另配可写 `BANK_FILE` 才可用）。
- 预览/线上统一由 Fastify 单进程托管 `build/server/dist/index.js`（前端是 `apps/web/dist` 被拷进 `build/server/public`），不使用 Vite dev server。
- 验证：`curl -s -o /dev/null -w '%{http_code}' http://localhost:5000/` → 200；`ss -lptn 'sport = :5000'` 应为 `0.0.0.0:5000`。

## 环境变量现状（扣子平台）

- 当前项目（`GitHub仓库导入网站`，`7720978153904128026`）开发环境 14 项：`JWT_SECRET`、`SILICONFLOW_KEY_OCR`、`SILICONFLOW_KEY_DEEPSEEK`、`SILICONFLOW_KEY_ASR`、`ZHIPU_KEY_GLM`（以上为真实密钥，运行模式 live）、`NODE_ENV=production`、`HOST=0.0.0.0`、`PORT=8790`、`PROVIDER_MODE=auto`、`PDF_RENDERER=html`、`MAX_IMPORT_MB=12`、`SEARCH_PROVIDER=none`、`ADMIN_TOKEN=`（空）、`TERMS_OPERATOR=`（空）。
- 密钥类变量必须**保持空值**直到填入真实密钥：`env.ts` 的 `liveReady` 只判断非空，任何占位字符串都会把 `PROVIDER_MODE=auto` 误判成 live 导致识别接口报错。
- 生产环境变量只能在平台「环境变量」面板手动添加（CLI / Secret API 只支持 dev 写入）。
