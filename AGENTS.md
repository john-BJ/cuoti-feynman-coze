# AGENTS.md — 错题本 · 费曼融合（扣子编程导入版 V0.9.9）

本文件供扣子编程（Coze Coding）导入后理解项目、继续开发与部署使用。业务代码已与主库 `john-BJ/-` 的 `V0.9.5` 对齐，并在扣子库落地 `V0.9.6`（去掉手写识别中的 OCR 通道 + 题目范围确认）、`V0.9.7`（修复识别进度页阶段指示错位）、`V0.9.8`（模型连接自检 `live_ready` 不再被 ASR 拖红）与 `V0.9.9`（视觉请求 `reasoning_effort` 默认 `low`，修复实拍整页图识别超时/空内容），同时保留扣子云端适配层。

禁止用主库文件直接覆盖以下扣子适配文件：`apps/server/src/env.ts`、根 `package.json`、`scripts/build-release.mjs`、`scripts/coze-start.mjs`、`scripts/coze-build.sh`、`scripts/coze-run.sh`、`.coze`、`.gitignore`、`.env.coze.example`、`扣子编程导入部署说明.md` 与本文件。

## 项目概览

- 名称：错题本 · 费曼融合（`cuoti-feynman-mvp` v0.9.9）
- 形态：全栈 Web 应用（单进程 Fastify 同时托管 API 与前端静态资源）
- 技术栈：React 18 + Vite 5 + TypeScript（`apps/web`）；Fastify 4 + TypeScript（`apps/server`）；存储为本地 JSON 文件（`DATA_DIR/db.json`）+ 本地目录；公式渲染 KaTeX。
- 核心流程：原图直传 → **题目范围确认（框选/缩放/确认）** → **单通道大模型识别**（智谱 GLM-5.3-Flash，无 OCR 模型；是否有手写、切题与分步由模型判定）→ 强制确认（两层结构、公式可读降级）→ 题库定位 → 首错步诊断 → 步骤化批改与错步标记 → 艾宾浩斯复习 → 费曼两轮重讲（原题/原图 + 复做照片存档）→ 错题台账 / 类似题推荐 / PDF 归档。
- 模型路由：照片识别只有 `vision` 一个角色（单通道视觉大模型）走智谱 `GLM-5.3-Flash`；其余文本/推理场景统一走硅基流动 `DeepSeek-V4.1-Flash`；ASR 保留专用音频模型。**不要再加入任何 OCR 专用模型/角色/通道**（V0.9.6 已整体移除）。
- 账号体系：6–15 位本站账户名注册/登录，注册自动查重、两次密码确认；登录仅账户名 + 密码；旧邮箱账号启动时自动迁移（演示账号 `demo123 / demo1234`）。
- V0.9.x 重点：V0.8.9 自动上传识别/统一进度页/移动底栏；V0.9.0 公式乱码可读化 + 费曼原题与复做照片；V0.9.1 模型异常中文提示 + 标题版本自动同步 + 旧壳缓存治理；V0.9.2 原图直传（删除裁剪/压缩）；V0.9.3 同版本两次题库导入：数学 1001 题 / 16 专题 + 物理 1626 题 / 89 专题，共 2627 题，题库页按学科切换；知识标签 156 规范标签 / 1042 别名；V0.9.4 逐步判定防误判/公式定界符清洗/带步骤填空走确认/内部文案与导出能力一致；V0.9.5 双路检索互校（题库指纹+题干向量，未一致可人工确认候选，扣子只读盘自动降级单路）与家长/学生多学习档案（X-Profile-Id 隔离，上限 5，配额按账号）；**V0.9.6 去掉手写识别中的 OCR 模型**（识别只调一个视觉大模型：是否有手写/切题/转写/分步全由模型判定，`ocr` 角色与 `ocr-text` 模块删除），**新增「题目范围确认」步骤**（上传原图后拖动/缩放方框圈出题目区域再识别，服务端按 `region` 裁剪副本送模型，原图不动；`POST /api/recognize` 新增可选 `region`）；**V0.9.7 修复识别进度页阶段指示错位**（旧逻辑把「progress ≥ 本阶段 at」当作完成，进度刚到 18% 就把「大模型识别题目与手写步骤」打勾并把下一步「按学生逻辑分步」标成进行中；现由 `apps/web/src/lib/recognize-stages.ts` 的 `stageStatuses()` 按「跨过下一阶段门槛才算完成」推导，单测 `tests/unit/recognize-stages-v097.test.ts`）；**V0.9.8 模型连接自检 `live_ready` 不再被 ASR `unverified` 拖成 `false`**（`computeLiveReady` 排除 ASR，单测 `tests/unit/models-health-v098.test.ts`）；**V0.9.9 修复实拍整页图识别超时/空内容**（智谱 GLM-5.3-Flash 始终思考且默认 `reasoning_effort=max`，复杂图会把 8000 `max_tokens` 全耗在 reasoning 上→扣子 80s `MODEL_TIMEOUT`；`liveVision` 请求体新增 `reasoning_effort: env.visionReasoningEffort`，默认 `low`，`VISION_REASONING_EFFORT=low|high|max` 可覆盖；等待页「已上传待受理」文案改准确；单测 `tests/unit/vision-effort-v099.test.ts`）。

## 目录结构

```
.coze                         扣子平台唯一项目/预览/部署配置（不可删除）
apps/web/                     前端（Vite 构建，产物 apps/web/dist）
  src/components/Icons.tsx             统一图标
  src/components/AiSolutionSteps.tsx   AI 步骤分组 / 错步标记 / 对照核对
  src/pages/MultiResultView.tsx        多题结果与直接答案展示
  src/styles/theme.css                 统一组件皮肤与动效
apps/server/                  后端（Fastify，tsc 编译到 build/server/dist）
  src/modules/direct-answer.ts         选择题/填空题/判断题直接答案解析
  src/modules/knowledge/               受控知识标签（tagging + 识别期后台 prefetch）
  src/modules/similar/                 类似题检索与联网补充
  src/modules/steps/normalize.ts       AI 步骤规范化
  src/modules/wrong-steps.ts           错步标记校验
  src/bank/topics.ts                   数学 16 + 物理 89 专题与学科枚举
  src/routes/similar.ts                类似题接口
assets/bank/                  questions.json（2627 题：数学 1001 / 物理 1626）与 knowledge-tags.json（156 规范标签 / 1042 别名）
docs/legal/                   用户协议正文（登录前展示）
scripts/build-release.mjs     组装 build/server：public / samples / docs/legal / assets/bank
scripts/coze-build.sh         扣子预览/部署构建入口（pnpm 安装 → build-release → 链接运行时依赖）
scripts/coze-run.sh           扣子预览/部署运行入口（端口 / 只读数据目录兜底 / 启动器）
scripts/coze-start.mjs        统一启动器（缺产物自动构建，最终启动 build/server/dist/index.js）
```

## 扣子平台命令（以 `.coze` 为准）

```bash
# 预览与部署都由 .coze 调用，不要在平台手工改成别的入口
bash scripts/coze-build.sh
bash scripts/coze-run.sh

# 本地/验收可用 npm 脚本
npm install
npm run typecheck
npm run build
npm start
npm run test:unit
npm run check:formulas
node scripts/build-tag-dict.mjs --check
npm run check:secrets
```

- `scripts/coze-build.sh`：`pnpm install --frozen-lockfile` → `node scripts/build-release.mjs` → 建立 `build/server/node_modules -> ../../apps/server/node_modules` 软链接。根 `package.json` 虽保留 npm 脚本供本地使用，**平台构建必须以该脚本为准**。
- `scripts/coze-run.sh`：读取 `.preview` 的 `expose_port`（缺失时 5000，拒绝保留端口 9000）→ 清理该端口残留 → 固定 `NODE_ENV=production`、`HOST=0.0.0.0`、`PORT` → 数据目录可写性探测/兜底 → `exec node scripts/coze-start.mjs`。
- `npm start` / `npm run dev` 也走 `scripts/coze-start.mjs`：缺构建产物自动构建；缺省生产参数；未配置 `JWT_SECRET` 时生成临时密钥。
- 验收脚本：`test:fixes`、`test:full`、`test:multi`、`test:wrong-steps`、`test:similar`、`test:similar-online`、`test:e2e`、`test:users`、`test:review`、`test:identity`、`test:ui`、`test:errors`、`test:v094`、`test:v096` 等；mock 脚本会创建临时数据目录，切勿在生产环境运行。
- 预览/线上访问：`GET /` 返回前端登录/注册页；`GET /api/health` 返回服务状态；`GET /api/meta` 返回模式与题库信息。

## 环境变量

见 `.env.coze.example`。关键项：

- `JWT_SECRET`：生产必须固定配置；缺失时启动器生成临时密钥，实例重启后登录态失效。
- `ZHIPU_KEY_GLM`（照片识别）与 `SILICONFLOW_KEY_DEEPSEEK`（全部文本/推理）：两者齐全且 `PROVIDER_MODE=auto` 才进入 `live`，缺任一自动 `mock`。
- `SILICONFLOW_KEY_ASR`：可选，仅语音转写。
- 已废弃/已移除：`SILICONFLOW_KEY_OCR`、`MODEL_OCR`、`MODEL_VISION`、`MODEL_FEYNMAN`、`VISION_PROVIDER`、`VISION_PROFILE`、`OCR_TIMEOUT_SEC`。**V0.9.6 起识别链路不再调用任何 OCR 模型**（`ocr` 角色、`liveOcr/liveOcrFallback`、`modules/ocr-text.ts`、`mockOcr` 已删除）；平台若仍保留旧 OCR 变量不会影响运行，建议删除，也**不要再新增任何 OCR 相关变量/依赖/接口**。
- `COZE_WORKSPACE_PATH`：平台自动注入；`env.ts` 用其解析 `data/`、`assets/bank/`、`docs/legal/`，**不要删除该逻辑**。
- `PDF_RENDERER=html`：云端无 Chrome/Edge，PDF 归档输出可打印 HTML（正常降级）。
- `MAX_IMPORT_MB=12`：平台单文件上限 16MB，原图上传/题库导入限制为 12MB（兼容 `BANK_MAX_IMPORT_MB`）。
- `LLM_TIMEOUT_SEC` / `VISION_TIMEOUT_SEC`：云托管代码会把单次模型超时封顶到 80 秒，确保先返回中文 `MODEL_TIMEOUT`，而不是被平台 90 秒无数据网关直接断开；不要设置大于 80。
- `VISION_REASONING_EFFORT`（默认 `low`，可选 `low|high|max`，V0.9.9）：智谱 GLM-5.3-Flash 始终思考（不能关）且默认 `max`，实拍整页图会把 8000 `max_tokens` 全耗在 reasoning 上（content 为空/超时）；固定走 `low` 识别只需 ~16s。不要改回 `max`，也不要在请求里传 `thinking.type=disabled`（会 400）。
- `SIMILAR_ONLINE`（默认 1）、`SIMILAR_ONLINE_TIMEOUT_MS=20000`、`SIMILAR_ONLINE_SITE_LIMIT=3`、`SIMILAR_ONLINE_REQUIRE_ANSWER=1`；外网受限或控成本时设 `SIMILAR_ONLINE=0`。
- `TERMS_OPERATOR`：公开上线前必须填写；未配置时协议页显示「待确认」。

## 扣子公网托管约束（继续开发时必须遵守）

1. **单实例与临时存储**：数据仍为本地 JSON（`DATA_DIR/db.json`）+ 本地目录，进程内有 `.instance.lock` 单实例锁；部署最大实例数必须为 1。veFaaS 代码目录 `/opt/bytefaas` 只读，`scripts/coze-run.sh` 在 `DATA_DIR` 未设置时会先尝试 `$COZE_WORKSPACE_PATH/data`，不可写则回退 `/tmp/cuoti-data`。**不要删除该兜底**；`/tmp` 数据在实例重建/缩容后丢失，重要数据必须通过导出功能备份，长期运行应迁移到数据库/对象存储。
2. **文件大小**：平台单文件上限 16MB；原图上传/题库导入默认上限 12MB，不得调高超过平台限制。原图直传不做客户端压缩/服务端重编码，存储占用按原图大小计算（V0.9.6 起识别时按用户确认的 `region` 由服务端 `sharp` 裁出 JPEG 识别副本送模型，**不覆盖、不删除原图**）。
3. **长请求**：平台 HTTP 无数据交互 90 秒会断连；云托管模型超时封顶 80 秒，官方题源预算 12 秒，类似题联网补充 20 秒。新增同步调用必须先返回可读错误或改为异步任务 + 轮询，不得依赖超过 90 秒的同步请求。
4. **无浏览器**：不得依赖本机 Chrome/Edge；PDF 固定 `PDF_RENDERER=html`，不得为线上引入浏览器自动化。
5. **随包只读资源与题图**：`assets/bank/questions.json`（2627 题，11.5MB）与 `knowledge-tags.json`（156/1042）由 `build-release` 打进 `build/server/assets/bank/`，缺失词表时构建直接报错；`docs/legal/terms-v1.md` 打进 `build/server/docs/legal/`。运行期题库导入写回只读题库会失败，需另配可写 `BANK_FILE`；自定义 `BANK_FILE` 目录必须同时有词表（或配置 `KNOWLEDGE_TAGS_FILE`）。
   - **题图未随 Git 仓库发布**：主库运行目录 `data/bank/figures/` 有 1297 张题图（约 80MB，其中物理 1240 张），该目录被 `.gitignore` 忽略，扣子构建包也不会包含；未另行提供时 `/figures/*` 返回 404，物理题图题只能显示文字。公开上线前必须通过可写/持久化目录配置 `BANK_FIGURES_DIR`，或迁移到对象存储；未经确认不要把 80MB 题图直接提交到公开 GitHub 仓库。
6. **密钥红线**：模型密钥、`JWT_SECRET`、`ADMIN_TOKEN` 只在服务端环境变量读取，严禁写入前端、仓库、日志或构建产物；`.env` 已被忽略，不得提交。占位字符串也可能被 `liveReady` 误判为 live，密钥变量未填时必须保持空值。
7. **构建与部署**：改代码后必须重新执行平台构建脚本再部署；`build/` 不入库；平台入口固定为 `.coze` → `scripts/coze-build.sh` / `scripts/coze-run.sh`，最终经 `scripts/coze-start.mjs` 启动 `build/server/dist/index.js`。
8. **后台任务与联网**：知识标签、费曼探针池等识别期任务为 fire-and-forget，缩容/重启可能中断；`official` 与 `similar_online` 依赖云端出站网络，被限制时必须如实降级，不得伪造来源/答案。
9. **公开部署与合规**：平台仅支持公开部署并进行内容审核；自定义域名需 ICP 备案；上线前填写 `TERMS_OPERATOR`、确认协议可访问，并检查页面不展示内部工程字段或密钥。
10. **版本与缓存**：页面标题由根 `package.json` 版本注入；`index.html` / `sw.js` 返回 no-cache，SW 导航 network-first 超时 6 秒，页面回前台会主动更新。发布后仍需确认微信内置浏览器等旧壳已刷新到新版本。

## 扣子预览与部署配置（.coze）

- `.coze` 位于工作区根（技术项目根，单层结构 `[subprojects].path = ["."]`）：
  - `[project]`：`sub_id = "7e61d162"`（不可改）、`project_type = "web"`、`requires = ["nodejs-24"]`、`entrypoint = "scripts/coze-start.mjs"`。
  - `[preview]`：`preview_enable = "enabled"`。
  - `[dev]` 与 `[deploy]` 共用 `build = ["bash", "scripts/coze-build.sh"]`、`run = ["bash", "scripts/coze-run.sh"]`；`[deploy.profile]` 为 `kind = "service"`、`flavor = "web"`。
- `.preview`：`[preview.port] expose_port = 5000`（已忽略，部署包不含它时 run 脚本回退 5000）。
- `scripts/coze-build.sh`：`pnpm install --frozen-lockfile` → `node scripts/build-release.mjs` → 链接 `build/server/node_modules`；`build/server` 不在 pnpm workspace 内，缺软链接会找不到 fastify。
- `scripts/coze-run.sh`：端口处理 → `NODE_ENV=production HOST=0.0.0.0 PORT=<expose_port>` → 只读数据目录兜底 → `exec node scripts/coze-start.mjs`。
- 线上只读副作用：`BANK_FILE` 仍指向只读题库，运行期题库导入不可用；用户数据落 `/tmp`，实例重建即丢失。
- 验证：`curl -s -o /dev/null -w '%{http_code}' http://localhost:5000/` → 200；`ss -lptn 'sport = :5000'` 应为 `0.0.0.0:5000`；`GET /api/health` 返回 `ok:true`。

## 环境变量现状（扣子平台）

- 当前项目（`GitHub仓库导入网站`，`7720978153904128026`）开发环境曾配置 14 项：`JWT_SECRET`、`SILICONFLOW_KEY_OCR`（已废弃，可删）、`SILICONFLOW_KEY_DEEPSEEK`、`SILICONFLOW_KEY_ASR`、`ZHIPU_KEY_GLM`、`NODE_ENV=production`、`HOST=0.0.0.0`、`PORT=8790`、`PROVIDER_MODE=auto`、`PDF_RENDERER=html`、`MAX_IMPORT_MB=12`、`SEARCH_PROVIDER=none`、`ADMIN_TOKEN=`、`TERMS_OPERATOR=`。
- `scripts/coze-run.sh` 会用 `.preview` 的端口覆盖平台 `PORT=8790`；不要把 8790 写死进运行脚本。
- 生产环境变量只能在平台「环境变量」面板手动添加/更新；仓库与本文件只记录变量名，不记录真实值。
