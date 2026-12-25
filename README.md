# 错题本 · 费曼融合

> 拍一张错题照片，走完「识别 → 确认 → 定位 → 诊断 → 复习 → 重讲」的完整闭环。

[![version](https://img.shields.io/badge/version-0.9.9-8a4b2a)](CHANGELOG.md)
[![license](https://img.shields.io/badge/license-MIT-2f6f4e)](LICENSE)
[![node](https://img.shields.io/badge/node-%E2%89%A520-3c6e9f)](package.json)

**当前版本：V0.9.9**（修复**实拍整页图识别超时 / 空内容**：视觉模型 GLM-5.3-Flash 默认 `reasoning_effort=max` 会把 8000 输出预算全耗在思考上，现默认 `low`、可用 `VISION_REASONING_EFFORT` 覆盖；等待页「已上传但任务尚未受理」的误导文案改准确；V0.9.8 修复「模型连接」自检误报；V0.9.7 修复识别进度页阶段错位；V0.9.6 去掉手写识别中的 OCR 模型通道 + 新增「题目范围确认」步骤）

面向高中理科错题的 Web 应用。核心不是"给答案"，而是把一道错题拆成可追溯的步骤，定位**第一处偏离标准解的步骤**，再通过间隔复习与费曼式重讲验证是否真的掌握。

## 项目简介

传统错题本的问题在于"抄了不看、看了不懂、懂了不牢"。本项目把一次错题处理拆成四个阶段：

1. **拍照上传 + 题目范围确认**：选图后原图直传（不裁剪、不压缩），服务端校验图片并去重后原样入库；随后进入「题目范围确认」页，拖动/缩放方框圈出要识别的题目区域（参考小猿搜题），点确认后才开始识别；识别时由服务端按框选区域裁出识别副本（原图不动）。
2. **大模型单通道识别**：不再调用任何 OCR 专用模型；一个视觉大模型（智谱 GLM-5.3-Flash）统一判定图片方向、题目数量与切分，并转写题干、选项、公式与手写步骤（有没有手写、如何分步都由大模型决定）。
3. **强制确认**：识别结果必须经学生逐条确认才进入下游，服务端不存在"置信度高就跳过"的分支。
4. **定位与诊断**：在题库中定位题目与知识点；命中则给出标准解与首错步，未命中则显式标注"模型独立解答"。

在此之上补齐了 **⑤ 艾宾浩斯复习**、**⑥ 费曼两轮重讲**、**⑮ 错题台账**，形成可回访的学习闭环。

## 使用场景

| 场景 | 用法 |
|---|---|
| 日常错题整理 | 手机拍一张错题，完成识别与确认，自动进入复习队列 |
| 考前复盘 | 台账按错因/掌握态筛选，优先处理「待加强」与逾期题 |
| 口头检验 | 在批改页点「讲给同学听」，用两轮费曼重讲验证是否真懂 |
| 错因统计 | 按七类错因查看分布，定位高频失误类型（如公式误用、跳步） |
| 私有化部署 | 构建独立后台包，放到校内服务器/子目录，模型密钥只留在服务端 |

适合高中数学与物理单题深度处理（数学题库覆盖初高衔接、集合、逻辑、三个二次、均值不等式、函数性质、指对幂、复数、向量、三角、立体几何等 16 个专题；物理题库覆盖高一至高二 89 个专题，含力学、电磁学、电路实验、热学、光学、近代物理）；不适合整卷扫描、题库管理后台等批量场景。

## 设计约束

- **不确定即标注**：低置信、未检索到、无法判定都是合法输出；证据不足时给依据、不下结论。
- **不编造**：无判据的节点标 `no_rubric`；题库未命中时标 `provenance`，不伪装成官方解析。
- **错因单一**：主标签固定七选一（概念误用 / 条件遗漏 / 公式误用 / 符号错误 / 跳步 / 计算失误 / 审题偏差），自由补充仅本人可见、不入统计。
- **公式保真**：统一输出 LaTeX，交 KaTeX 渲染；坏公式降级为源码 + 提示，不使页面崩溃。
- **密钥只存服务端**：前端不直连模型，统一经 BFF → 网关调用。

## 功能

| 阶段 | 能力 | 说明 |
|---|---|---|
| ① 拍照 | 相册/相机上传、拖拽、**原图直传** + **题目范围确认**（V0.9.6） | 单张 ≤12MB；选图后先上传原图（不裁剪/不压缩，V0.9.2 移除自动裁剪/压缩）并进入「题目范围确认」页：全图预览 + 可拖动/四角缩放的选框 + 「整张图」重置 + 「重新选图」，点「确认范围并开始识别」后才开始识别（参考小猿搜题）；样本试看因样本图本身已裁好，自动按整图确认后直接识别 |
| 页内取景（B） | 触屏小屏可选通道 | `getUserMedia` + canvas 抓帧；能力不可用则隐藏；离开页面释放视频流；首页以文字链「页内取景」出现 |
| 设备适配 | 一套代码三档布局 | 断点 768/1024 + pointer + 触控点；手机底部四项标签栏（批改台/台账/今日复习/知识脉络）、底部操作条、44px 触控目标；统一 `theme.css` 组件皮肤与动效 |
| ② 识别 | 大模型单通道（V0.9.6 移除 OCR 模型）+ 多题切分 | 识别只调用智谱 GLM-5.3-Flash 视觉大模型一次（**不再有 OCR 通道/OCR 模型**）：由模型判定图片方向、有几道题、题干/选项/公式与手写步骤；若用户框选了范围，服务端先按区域裁剪（EXIF 摆正 → 裁剪 → JPEG 95）再送模型；请求固定带 `reasoning_effort`（V0.9.9 起默认 `low`，`VISION_REASONING_EFFORT` 可覆盖，避免默认 `max` 深度思考把 8000 输出预算烧光而超时/空内容）。进度页为单通道阶段清单（大模型识别题目与手写步骤 → 按学生逻辑分步 → 官方解答检索（后台）→ 整理确认页；V0.9.7 起阶段完成以「进度跨过下一阶段门槛」为准，不会提前打勾或提前高亮下一步），上传/识别失败保留照片与已上传结果一键重试；自动切分多题并判定题型；无手写步骤的选择题/填空题直接给出答案与解析（不展示解题过程），带手写步骤的填空题仍走确认 + 逐步判分；解答题走步骤确认 |
| ②b 确认 | 强制回显确认（V0.9.0 乱码修复） | 服务端三重校验（`CONFIRM_REQUIRED` / `CONFLICT_UNRESOLVED` / `STALE_CONFIRM`）；默认层只显示人话步骤「第 i 步：…」+ 公式渲染，涂改以删除线小字呈现；「▾ 详情」逐条展开可编辑明细（文字、LaTeX 实时预览、冲突裁定）；顶部「N 处待裁定 · 去裁定」提醒条，点原图框或去裁定才滚动定位（进页不自动滚动）；坏公式降级为可读文本（`≥`/`²`/`√` 等）+ 红字「公式格式有误」，不裸露 LaTeX 源码、不白屏 |
| ③ 定位 | 双路检索互校 + 权威题库优先 + 未命中自解 | 题干指纹/题池精确命中优先（不调用嵌入）；非精确时题库指纹（F 路）+ 题干向量（V 路）两路互校：一致且过阈值自动复用题库解，不一致/仅一路过阈值进入「定位候选确认」由学生从 Top3 中选原题或按模型解批改；未命中按优先级逐站检索 10 个权威题库（命中即停）；全部未命中才走通用检索与独立解题 agent；向量不可用时显式降级单路；全程标注来源，不伪造 URL |
| ④ 批改 | 答案 / 方法 / 3–7 步骨架 / 首错步 / 主标签（V0.7.0 分组展示 + 错步标记） | 骨架顶部固定「共 N 步 · 方法」，按 `stage`（审题/转化/求解/检验）分组，每步「序号 + 白话摘要 + LaTeX」；支持「对照核对」左右并排学生步骤与 AI 步骤；点击步骤卡片空白处或「标记」→「这步我错了」→ 红底白字 + 「错」徽标，标记持久化并同步台账详情/复做，不参与判分；完整推导默认收起 |
| ⑤ 复习 | 艾宾浩斯 1/2/4/7/15/30 | 做错重置；复做复用「识别→确认」链路；节点级 `rule / verify / compare` 三档判题；复做/复习时继续显示上一轮被标错步作为对照提示 |
| ⑥ 费曼 | 固定 2 轮：同学提问 → 同点重讲（V0.9.0 费曼学习·讲解） | 页首展示原题题干与原图，可拍照上传自己的复做过程（仅存档对照，不参与评分）；模板只填槽、术语闸门、四维评分；仅第 2 轮 `effective_verdict` 回写掌握态；存在 `wrong_steps` 时，被标步骤作为追问靶点直击错误点与关键思路 |
| 知识标签（V0.6.7） | 识别期自动打标 | 受控词表 156 个规范标签（1042 别名）；识别完成即后台打标，确认页可删改（≤5 个），批改随记录落库；是类似题检索的唯一依据 |
| 费曼探针池（V0.6.7） | 题目级追问预生成 | 识别期预生成不依赖具体错因的追问；首次批改的定向追问不足 3 条时自动从池补足；对话取题顺序 = 定向追问 → 探针池 → 模板 |
| 类似题推荐（V0.6.7） | 按知识标签检索 | 标签交集 0.55 + 专题 0.15 + 难度 0.10 + 题干相似度 0.20 打分；题库高置信不足 3 条时调 DeepSeek-V4.1-Flash 联网补充，逐条标注来源与置信度（最高只到「中」） |
| 题库（v0.4.2） | 数据文件 + 导入/回滚 | `BANK_FILE` 存放，预检/提交/回滚全程可审计；管理接口 `/api/admin/bank/*` 用 `ADMIN_TOKEN` 鉴权；当前 **2627 题**（数学 1001 · 16 专题，物理 1626 · 89 专题），题库页按学科切换 |
| 双路检索互校（V0.9.5） | 题库指纹 + 向量召回 | 向量索引 `DATA_DIR/index/dual-retrieval.json`（扣子只读/临时盘写失败自动降级不崩溃；后台预热、摘要变化重建、公共题池异步补嵌入）；`needs_review` 候选卡片人工裁定 `POST /api/locate/choice`；配置与阈值见 [docs/dual-retrieval.md](docs/dual-retrieval.md) |
| 学习档案（V0.9.5） | 家长/学生多档案 | 默认档案 `owner_id = profile_id = account_id` 零迁移；可新建（最多 5 个未归档）/改名/归档/恢复；`X-Profile-Id` 请求头区分档案，跨档案/跨账号统一 404；图片、确认、批改、台账、复习、费曼、PDF、导出全部按档案隔离；配额按账号累计，公共题池仍全站共享去标识化 |
| 复制错题（A2） | 同题新作答 | 题干带出、只补步骤、沿用标准解；不新增台账卡片与复习计划 |
| 数据导出（F2） | 带走自己的记录 | `GET /api/export` 只导当前档案（带 `profile`）；`?all=1` 导出账号全部档案（含已归档）；图片给短时签名地址，不含追问原文与密钥 |
| 用户协议（A3） | 版本化条款 | 正文在 `docs/legal/terms-v1.md`；登录/注册需勾选，版本升级后重新确认 |
| ⑦ PDF 归档 | 单题导出 / 勾选合订 | 服务端渲染 A4 归档：封面 + 错因统计 + 逐题（原图、步骤、首错步、骨架、推导、讲解结论、复习记录）；公式转 MathML，不依赖 KaTeX 字体；同内容按 `content_hash` 复用，不重复渲染；`GET /api/pdf-capability` 返回当前环境能力，无渲染器时按钮/提示/下载文件统一为「可打印页（HTML）」 |
| ⑮ 台账 | 三态 + 七类错因筛选 | 已掌握 / 待加强 / 未判定；支持复习、检验、详情联动 |
| 语音 | 录音转写 | `MediaRecorder` ≤60s → ASR → 回填可编辑文本 |
| 账号 | 账户名注册登录（6–15 位） | 注册需两次输入密码并自动检测账户名占用；登录仅账户名 + 密码（不再使用邮箱）；scrypt 加盐、JWT + refresh；账号层与学习档案层分离，业务数据按档案 `owner_id` 强隔离 |
| PWA | 应用外壳缓存 | Service Worker 只缓存静态外壳，`/api` 一律绕过 |

**尚未实现**：⑭ 整卷批量导入、F1 跨端同步（协议依赖 `questions` 表与可吊销 refresh，见「已知限制」）。

## V0.9.9 本次变更

基线 `0.9.8`（`7a07005`）。修复**真实照片（整页印刷题干 + 多行手写）识别卡住并超时**：测试图（干净单题）识别正常（~11–16s），但实拍整页图在扣子公网 80 秒报 `MODEL_TIMEOUT`「模型响应超时（80 秒）」；直连智谱实测单次耗时 111 秒、`completion_tokens=8000` 全是 `reasoning_tokens`、`finish_reason=length`、`content` 为空。详见 [CHANGELOG.md](CHANGELOG.md) 的 `[0.9.9]`。

| 模块 | 落地 |
|---|---|
| 根因 | 智谱 `GLM-5.3-Flash` **始终开启思考**（不支持 `thinking.type=disabled`，传了会 400），且不传 `reasoning_effort` 时**默认 `max`（深度推理）**。复杂实拍图的思考把 `max_tokens: 8000` 全烧在 reasoning 上（`reasoning_tokens=8000`、`content` 为空；耗时 110s+）→ 扣子云托管 80s 封顶触发 `MODEL_TIMEOUT`，自托管 150s 等到的也是空内容（`MODEL_EMPTY_OUTPUT`）。测试图内容简单，思考在预算内结束，所以没问题 |
| 服务端修复 | `gateway/live.ts` 的 `liveVision` 请求体新增 `reasoning_effort`（`env.visionReasoningEffort`，默认 `low`）；`env.ts` 新增 `visionReasoningEffort`（`VISION_REASONING_EFFORT=low\|high\|max` 可覆盖，非法值回落 `low`）与 `visionEffort()` 解析函数。实测同一张实拍图 `reasoning_effort=low` 后 14–16s 返回 `finish_reason=stop`、完整内容。另：low 档下模型偶尔把以 `>` 开头的文本写成 `"text"> 2-…`（缺冒号+引号），VISION_SYSTEM 追加严格 JSON 语法要求，并新增 `repairModelJson()` 在 `JSON.parse` 失败时兜底修复该笔误与末尾多余逗号 |
| 前端文案 | `RecognizeView.tsx`：「原图已上传、但 `POST /api/recognize` 尚未返回 `task_id`」的那段等待，旧文案是「照片已上传，正在等待服务端识别…」+「上传完成后自动开始识别」（会让人误以为卡在上传阶段 / 停在 26%）。改为「已上传，正在等待服务端受理识别任务…」+「原图已上传，等待服务端受理识别任务（实例首次唤醒可能稍慢）」；进度条、阶段清单与 V0.9.7 的 `stageStatuses` 判定不变 |
| 测试 | 新增 `tests/unit/vision-effort-v099.test.ts`（3 例）：`visionEffort` 默认 `low` / 大小写容错 / 非法值回落；`liveVision` 请求体确实带 `reasoning_effort: 'low'`、`max_tokens: 8000`、`temperature: 0` 且能解析返回；`repairModelJson` 修复 `"text"> 2-…` 畸形与末尾多余逗号后 `parseVisionOutput` 可取出步骤，合法 JSON 不受影响 |
| 文档 | 本 README、`CHANGELOG.md`、`AGENTS.md`、`.env.example`、`.env.coze.example` 更新；版本号：根 / server / web `package.json` 与 `package-lock.json` → `0.9.9`，页面标题自动变为 `错题本 · 费曼融合 V0.9.9` |

## V0.9.8 变更（历史）

基线 `0.9.7`（`375a8da`）。修复**模型连接自检（大模型诊断）误报**：设置面板点「测试连接」/ `GET /api/models/health` 在真实模型已全部连通时仍返回 `live_ready:false`，并把 ASR 的「仅校验密钥存在，未发送音频」以红色报错呈现。详见 [CHANGELOG.md](CHANGELOG.md) 的 `[0.9.8]`。

| 模块 | 落地 |
|---|---|
| 根因 | `gateway/index.ts` 的 `healthCheck()` 用 `providers.every(p => p.status === 'ok')` 计算 `live_ready`，而 ASR 不是 chat 模型，`probeChat` 无法探活，状态固定为 `unverified`（已配密钥）或 `unconfigured`（未配，可选通道）→ 真实环境下 `live_ready` 恒为 `false`（线上实测 vision/reason/feynman/feynman_probe/direct 全部 `ok`，仅 asr `unverified`） |
| 服务端修复 | 新增并导出 `computeLiveReady(mode, providers)`：仅 `live` 模式且**除 ASR 外的可探活角色**全部 `ok` 才就绪；ASR 不参与 `live_ready` 判定；`healthCheck()` 改用它，返回字段与 `providers` 列表口径不变（不新增探活请求） |
| 前端修复 | `SettingsPanel.tsx`：`live_ready` 为真显示绿色 Banner「当前模式：真实模型 · 模型通道就绪」；live 但未就绪显示红色 Banner「部分模型通道连接失败，请检查下方红色项」；仅 `status==='failed'` 的错误文案用红色，ASR 的「已配置（未发音频）」为普通提示，不再显示成报错 |
| 测试 | 新增 `tests/unit/models-health-v098.test.ts`（5 例）：live + 核心通道 ok + asr `unverified`/`unconfigured`/`failed` 均就绪；任一可探活通道 `failed`/`unconfigured` 不就绪；mock 模式恒不就绪 |
| 文档 | 本 README、`CHANGELOG.md` 更新；版本号：根 / server / web `package.json` 与 `package-lock.json` → `0.9.8`，页面标题自动变为 `错题本 · 费曼融合 V0.9.8` |

## V0.9.7 变更（历史）

基线 `0.9.6`（`ebd02cd`）。修复**识别进度页「按学生逻辑分步」环节的显示 bug**：视觉大模型还在识别时（进度 38%、状态行「大模型识别题目与手写步骤 · 已用时 21s」），阶段清单却已经把「大模型识别题目与手写步骤」打勾并把下一步「按学生逻辑分步」显示为进行中，看起来像卡在分步环节。详见 [CHANGELOG.md](CHANGELOG.md) 的 `[0.9.7]`。

| 模块 | 落地 |
|---|---|
| 根因 | 后端 `ctx.setStage('大模型识别题目与手写步骤', 18)` 在**开始**调视觉模型时就写入进度 18（`at` 是进入阶段的门槛，不是完成阶段的门槛）；旧 `RecognizeView` 用 `done = taskProgress >= s.at`、`active = taskProgress >= prevAt`，进度刚到 18 就把该阶段判为完成、把下一阶段判为进行中 |
| 前端修复 | 新增 `apps/web/src/lib/recognize-stages.ts` → `stageStatuses(stages, { uploaded, progress, succeeded })`：未上传完成前全部 `pending`；阶段 `i` 完成 ⇔ 进度跨过**下一阶段**门槛（72 → 82 → 95）；第一个未完成的阶段为 `active`，其后全部 `pending`；任务 `succeeded` 时最后一项「整理确认页」为 `active`。`RecognizeView` 改用该函数渲染并给阶段项补 `data-status` |
| 阈值与顺序对齐 | 「整理确认页」门槛 96 → 95，与后端 `setStage('整理结果', 95)` 一致；阶段顺序与后端推进一致：大模型识别题目与手写步骤 → 按学生逻辑分步 → 官方解答检索（后台）→ 整理确认页 |
| 不改业务 | 仅前端展示逻辑；识别（单通道视觉大模型）、规则分步 `segmentLogicalSteps`、判题/批改口径均不变 |
| 测试 | 新增 `tests/unit/recognize-stages-v097.test.ts`：未上传全 pending；进度 0/5/18/71 时只有「大模型识别题目与手写步骤」进行中、不提前打勾、不提前高亮「按学生逻辑分步」；跨过 72/82/95 才逐级 done；任意进度恰好一项 active 且 done 在前、pending 在后；`succeeded` 时最后一项 active |
| 文档 | 本 README、`CHANGELOG.md`、`AGENTS.md` 更新；版本号：根 / server / web `package.json` 与 `package-lock.json` → `0.9.7`，页面标题自动变为 `错题本 · 费曼融合 V0.9.7` |

## V0.9.6 变更（历史）

基线 `0.9.5`（`2f8f970`）。针对线上实测「识别进度页卡在『手写识别与全量转写』56s、进度 38%」：去掉手写识别中的 OCR 模型通道（识别完全由大模型完成），并在图片上传后增加「题目范围确认」步骤。任务清单见 [docs/v0.9.6-任务清单-去掉OCR通道与题目范围确认.md](docs/v0.9.6-任务清单-去掉OCR通道与题目范围确认.md)。

| 模块 | 落地 |
|---|---|
| 移除 OCR 通道（后端） | `gateway/index.ts` 的 `Role / ALL_ROLES / ROLE_LABELS / call() / healthCheck()` 删除 `ocr`；`gateway/live.ts` 删除 `liveOcr / liveOcrFallback / structuredOcrOrNull / assertNotBlank`，删除 `modules/ocr-text.ts`；`gateway/mock.ts` 删除 `mockOcr`，`mockVision` 补齐 `stem_text / questions` 成为单通道唯一来源；`bank/samples.ts` 移除 `ocr_overrides`；`env.ts` 删除 `OCR_TIMEOUT_SEC`；`routes/flow.ts` 的 `/api/recognize` 只调用 `call('vision')`，`channel_ocr` 改为由视觉结果派生的兼容字段（`formulas=[]`、`layout.regions=[]`），`diff` 恒为 `[]`，`meta.ocr_conf_avg=0 / ocr_fallback=null / ocr_layout='none' / ocr_conf_source='none'`；`VISION_SYSTEM` 提示词明确「是否有手写、如何分步由模型判定，没有手写就返回空 steps」 |
| 题目范围确认（后端） | 新增 `lib/image-crop.ts`（`normalizeRegion()` / `cropImageToBase64()`）：`POST /api/recognize` 接受可选 `region: {x,y,w,h}`（0–1 归一化，相对按 EXIF 摆正后的整图）；缺省或覆盖 ≥98% 视为整图（`source='full'`）；过小/非法返回 400 `INVALID_REGION`；指定区域时服务端 `rotate()` 摆正 → `extract()` 裁剪 → JPEG(95) 后送视觉大模型（原图不动）；识别结果新增 `region` 字段并随记录落库 |
| 题目范围确认（前端） | 新增 `pages/RangeConfirmView.tsx`（原图等比展示 + 半透明遮罩 + 可拖动/四角缩放选框（Pointer Events，支持触屏）+ 尺寸读数 + 「整张图」重置 + 「确认范围并开始识别」/「重新选图」）；`useFlow` 新增 `ranging` 阶段与 `range / confirmRange()`：上传成功后先停在范围确认页，确认后才调用 `/api/recognize`；样本试看自动按整图确认；`retryPipeline()` 沿用已确认范围；`App.tsx` 渲染新阶段并把 `ranging` 计入忙碌态/第 0 步 |
| 进度页与文案 | `RecognizeView` 阶段清单改为单通道（大模型识别题目与手写步骤 → 官方解答检索（后台）→ 按学生逻辑分步 → 整理确认页），删除「双通道互校 / 印刷体与手写同时识别」；`UploadView`、`LoginView`、`SettingsPanel`、`GradeView`、`ImageStage`、`useFlow` 中「双通道」相关文案改为「大模型识别 / 待核对」；确认页图例「双通道冲突」→「待核对步骤」 |
| 测试与脚本 | 新增 `tests/unit/ocr-removed-v096.test.ts`（角色无 ocr、region 归一化/裁剪校验、无手写输出可解析、源码无 OCR 调用）、`scripts/qa-v096.mjs`（`test:v096`：region 生效 / 非法 region 400 / meta 无 ocr / 源码文案扫描）；删除 `scripts/verify-ocr.ts` 与 `test:ocr`；`scripts/fake-upstream.ts`、`scripts/e2e.ts`、`scripts/e2e-live.ts` 改为单通道断言 |
| 文档 | 本 README、`CHANGELOG.md`、`AGENTS.md`、`.env.example`、`.env.coze.example` 更新；`docs/ocr-*.md` 加历史注记（V0.9.6 起 OCR 通道与 OCR 模型已移除） |

**验证结果**
- `npm run typecheck`、`npm run build`、`npm run check:secrets`、`npm run check:formulas` 通过；`npm run test:unit` 全绿（新增 `ocr-removed-v096.test.ts`）。
- mock 隔离实例：`node scripts/qa-v096.mjs`（`pnpm run test:v096`）全通过；`node scripts/qa-v094.mjs`（`pnpm run test:v094`）仍全通过；`node scripts/qa-multi.mjs`、`node scripts/qa-wrong-steps.mjs` 仍全通过。
- `/api/meta` 的 `mode.models` 不再含 `ocr` 角色（仅 `vision` 等 11 个）；`/api/recognize` 的 `meta.model_trace` 无 `ocr` 调用。
- 浏览器端到端（扣子公网 live）：上传图片 → 题目范围确认（拖动/缩放/确认）→ 大模型识别 → 回显确认 → 批改结果展示，全流程跑通。

**使用影响**
- 识别只调用一次视觉大模型，少了 OCR 通道的独立调用与等待；进度页不再出现「双通道」字样。
- 选图/拍照后会多一步「题目范围确认」：默认整图，可拖框/缩放框选题目区域；框外内容不会送去识别（如果题目没框全，题干会被截断，请重新框选）。
- 旧识别记录（含 `channel_ocr / diff / meta.ocr_*`）无需迁移，页面仍可正常展示；新记录 `diff` 恒为空，不再出现「双通道读数冲突」提示。

## V0.9.5 本次变更

基线 `0.9.4`（`91682ed`）。新增《「双路检索互校」与「家长/学生多档案」实施说明书》两项能力（T0/T1），保留 V0.9.4 走查修复、V0.7.0 已同步行为与扣子平台适配（`WORKSPACE_ROOT` / `coze-start.mjs` / npm 脚本）不动。

| 模块 | 落地 |
|---|---|
| 双路检索配置与嵌入 | `env.ts` + `.env.example` 新增 `DUAL_RETRIEVAL / EMBEDDING_* / VECTOR_* / DUAL_INDEX_FILE`（均有默认值）；新增 `gateway/embed.ts`（OpenAI 兼容 `/embeddings`，批 ≤64、超时、重试 ≤2、日志脱敏）；**不加 `Role/ALL_ROLES`，不参与 `live_ready`** |
| 双路判定与索引 | 新增 `locate/dual.ts`（候选合并稳定排序、F_PASS/V_PASS、判定矩阵）与 `locate/dual-index.ts`（Float32 base64 索引、摘要对账、后台预热/重建、公共题池异步补嵌入、单飞锁 + 30s 冷却、写盘失败只降级）；`locate/service.ts` 接入双路；精确命中不调用嵌入；`needs_review` 候选 Top3 供人工裁定 |
| 人工裁定与前端 | 新增 `POST /api/locate/choice`、`components/LocateChoiceCard.tsx`、`useFlow` 增加 `locating` 阶段与候选选择/跳过；`GradeView` 溯源区展示定位方式、双路徽标/中文原因/两路分数/决策标签与降级说明；`/api/meta` 增加 `features.dual_retrieval` 与 `dual_status`；`/api/ledger/:id` 返回 `locate.meta`；旧定位快照回退旧 reason 或「历史记录未保存双路明细」 |
| 多档案存储与鉴权 | `store/db.ts` 新增 `LearnerProfileRec` + `profiles` 表（`empty()` 写入）及 ensure/list/create/update 方法；新增 `profiles.ts`（1–20 字、同账号未归档不重名、上限 5、归档可恢复、默认不可归档）与 `owner.ts`（`requireAccount` / `requireOwner`，读 `X-Profile-Id`，无 header 默认档案，跨账号/已归档统一 404） |
| 路由迁移与配额 | `flow/pdf/records/feynman/review/ledger/similar/asr` 迁移 `requireOwner`；`routes/profiles.ts` 注册；`/api/auth/login`、`/api/auth/me` 追加 `profiles / default_profile_id`；模型配额与 PDF 配额按 `account_id` 累计；公共题池 `user_questions.owner_id` 写账号 id 且不按档案过滤；`/api/export` 默认当前档案带 `profile`，`?all=1` 导出全部档案；PDF 封面/内容指纹使用档案名 |
| 多档案前端 | `api.ts` 注入 `X-Profile-Id`（request / 上传 XHR / PDF 下载）并提供 `profiles*`、`locateChoice`、`exportAll`；`App.tsx` 登录/恢复后先确定 `activeProfileId` 再渲染业务页（`key={activeProfileId}` 强制重挂载）；新增 `ProfileSwitcher` / `ProfileManager`；上传/识别/确认/定位候选/批改期间禁止切换并提示；`useFlow` 异步流程带世代守卫、重置释放对象 URL；`SettingsPanel` 区分账号与当前学习档案并支持「导出当前档案 / 全部档案」；`CORS` 允许 `X-Profile-Id` |
| 文档与测试 | 新增 `docs/dual-retrieval.md`、`tests/unit/dual-retrieval.test.ts`（12 例）、`scripts/qa-dual-retrieval.ts`（`test:dual` 35 项）、`scripts/qa-profiles.ts`（`test:profiles` 56 项）；`docs/identity-provider.md` 增「账号层与档案层」；`scripts/fake-upstream.ts` 增加 `/v1/embeddings`、`/_stats`、`/_embed_plan` |

**验证结果（扣子站 npm 脚本）**
- `npm run typecheck`、`npm run build`、`npm run check:secrets` 通过；`npm run test:unit` **133/133**（新增 dual-retrieval 12 例）、`npm run test:dual` **35/35**、`npm run test:profiles` **56/56**。
- 既有回归通过：`test:wrong-steps` 32/32（V0.7.0）、`test:fixes` 42/42、`test:multi` 21/21、`test:pdf` 20/20、`test:identity` 13/13、`test:templates` 23/23、`test:review`、`test:v4`、`test:symbols` 7/8（通过线 ≥6）、`test:similar`、`test:similar-online`。
- 环境前置未通过/未跑（与本次代码改动无关）：`test:locate` 缺 `data/bank/` 夹具目录；`test:e2e` / `test:users` 需先启动 8787 服务；`test:bank` 需 `ADMIN_TOKEN` 与服务；`test:full` 首个样本因 8790 服务残留会话返回 `SESSION_FINISHED`，其余 7 个样本全部通过；`test:ui` 需浏览器与服务，本次未跑。

**使用影响**
- 旧 `db.json` 与旧定位快照无需迁移：旧账号首次访问自动生成默认档案（`owner_id = account_id`）；旧客户端不带 `X-Profile-Id` 行为与旧版一致。
- 向量通道未配置/演示模式/关闭时自动降级为原文本相似度单路（`degraded_single`），不伪造向量分；rdfz 托管环境默认关闭向量路。
- 带手写步骤判定、七类错因、强制确认、艾宾浩斯调度、题库只读、公共题池去标识化共享等红线行为保持不变。

## V0.9.4 本次变更

基线 `0.9.3`（`e47650b`）。按《公开站点走查报告与修复任务清单-20261221》逐项修复公开站点暴露的问题（coze 站与 rdfz 课件同源同步），不新增题库、不改接口字段。

| 模块 | 落地 |
|---|---|
| 逐步判定防误判（T0） | 新增 `lib/math-direction.ts`：仅当「同一组对象、比较方向真的写反」（含推导分句、左右互换/`≥`↔`<` 等）才由规则判 `wrong / 符号错误`；比较符序列不同一律交给字符串/SymPy 等价或模型按判据核验，模型不可用时给 `partial` 不乱判。`steps/audit.ts`、`modules/judge.ts`、`grade/service.ts` 的早退规则全部改用该判定；`AUDIT_PROMPT` 明确漏解/推理链断裂/概念误用的判词口径 |
| 模型公式定界符清洗（T1） | 新增 `lib/math-delims.ts` 的 `stripMathDelims`（剥 `$…$`、`$$…$$`、`\(…\)`、`\[…\]`，`\$` 不误删）：`gateway/live.ts` 解析解题/直答输出、`steps/normalize.ts` 规范化标准解与节点、`gradeConfirmed` 入库前统一清洗；前端 `lib/mixed.ts` + `Tex.tsx` 渲染前同样剥离，兼容已入库旧记录 |
| 带手写步骤的填空题不再直答（T2） | `direct-answer.ts` 新增 `shouldDirectAnswer()`（题型为选择/填空/判断 **且** 无手写步骤）；`routes/flow.ts` 识别分流与 `/api/solutions/confirm` 校验同步调整，带步骤的填空题仍走回显确认 → 逻辑分步 → 逐步判分 → 错因/费曼（V0.9.6 起识别为单通道，无「双通道互校」步）；前端 `isDirectQuestion()` 同步（`useFlow` / `MultiResultView`）；直答接口对带步骤题目返回 400 |
| 次生错误归一（T3） | `grade/service.ts` 抽出 `collectSecondaryErrors()`：只保留 `step > 首错步` 的项，兜底分支不再用 `i+1` 猜步号（`stepIdx` 为空直接丢弃），同一步去重（优先保留带标签的）并按步号升序 |
| OCR 技术告警治理（T4） | 确认页不再展示「印刷体通道未返回版面坐标 / 逐块置信度为占位值」两条技术告警，改为服务端 `logger.debug`（当时 OCR 上游为纯文本模型，本就不提供 bbox/置信度；V0.9.6 起 OCR 通道已整体移除） |
| 内部文案清理（T5） | `locate/service.ts` 的「接口桩 / 下一迭代联调」改为「双路互校暂未开放，当前以题库指纹与文本相似度检索为准」，批改页仅在双路互校启用时展示该行；台账详情来源枚举映射为「题库命中 / 我的错题库 / 官方题库检索 / 联网检索 / 模型解答」，不再出现 `model_solution` |
| PDF 导出文案与实际一致（T6） | 新增 `GET /api/pdf-capability`（按 `PDF_RENDERER` 与浏览器探测返回 `pdf`/`html`）；批改页、台账详情、台账合订的按钮、提示与文件名统一：有渲染器显示「导出 PDF」，否则显示「导出可打印页（HTML）」；降级提示不再暴露「本机未装 Chrome/Edge / 服务端未装渲染器」 |

**验证结果**
- `pnpm run test:unit`：**121/121**（新增 `tests/unit/step-audit-v094.test.ts` 9 例）；`pnpm run test:symbols`：7/8 命中（通过线 ≥6，SYM-06 需模型核验）；`pnpm run check:formulas`：2627 题 / 18177 字段 0 失败；server typecheck、web `tsc --noEmit`、`pnpm run build`、`check:secrets` 全部通过。
- mock 隔离实例回归：`test:fixes` 42/42、`test:full` 8/8 样本闭合、`test:multi` 21/21、`test:pdf` 20/20、`test:ui` 桌面 + 手机全流程无溢出无报错、`test:errors` 4/4、新增 `test:v094` 26/26（含带步骤填空确认、全对样本 5 不再误判、样本 1/2/8 首错步与标签、OCR 告警清理、PDF 能力、用户文案扫描）。
- live 模式抽检（真实 GLM-5.3-Flash + DeepSeek-V4.1-Flash，独立临时数据目录）：样本 5 三步全部成立、无首错步/错因、`confidence 0.9`；样本 1 第 1 步 `wrong/符号错误`、第 2 步 `correct`、第 3 步 `wrong/跳步`；样本 2 首错步 2、标签 `条件遗漏`（非符号错误）；样本 3 识别为 `fill_blank` 且有 2 步 → 进入确认 → 批改答案 `(1,3)`、首错步 1、主标签 `概念误用`；样本 7 同样进入确认并批改（答案 `2m+n`）；样本 8 第 1 步 `correct`、答案 `c<b<a` 正常渲染、全文无「公式格式有误」。

**使用影响**
- 全对样本不再出现错因标签；逐步判定与次生错误更准确，旧记录无需迁移（渲染端仍兼容旧 `$` 字段）。
- 带手写过程的选择/填空题会多一步回显确认（这是有意的：为了逐步判分与错因诊断）；无手写步骤的纯填空/选择保持直接出答案。
- 部署到无 Chrome/Edge 的环境时，导出按钮会显示「导出可打印页（HTML）」，下载 `.html` 可在浏览器中打印或另存为 PDF；有浏览器的环境仍导出真 PDF。

## V0.9.3 本次变更

基线 `0.9.2`（`18822b5`）。把此前留在 `data/bank/inbox/`、尚未导入正式站的春季第 5–7 讲题库（64 题）经管理接口导入 `assets/bank/questions.json`，并补齐新专题 `complex` 的全链路枚举。

| 模块 | 落地 |
|---|---|
| 题库导入 | `data/bank/inbox/x春季5-7讲64题.json`（64 题：复数 `M-CPX-001～031` 31 题 + 解三角形 `M-TRI-079～111` 33 题）经 `imp_20261220_001` 预检（`E=0 W=0`）后 `upsert` 提交：`insert 64 / update 0 / unchanged 0`，正式题库 **937 → 1001 题**，`triangle` 214 → 247、新增 `complex` 31；无新增题图（仍 57 处） |
| 新增 `complex` 专题 | `apps/server/src/types.ts` 的 `Topic`、`bank/loader.ts` 的 `TOPIC_VALUES`、`bank/import.ts` 的 `TOPICS`、`apps/web/src/pages/BankView.tsx` 的 `TOPIC_LABEL`（「复数」）、`scripts/build-bank-file.mjs` 与 `scripts/build-tag-dict.mjs` 同步登记；`docs/question-bank-data-spec.md` §4.4 补录 `complex`（春季 5–6） |
| 知识标签词表 | 重建 `assets/bank/knowledge-tags.json`：原始标签 1182 种 → **156 规范标签 / 1042 别名**（原 155 / 1007，新增「共轭复数 / 复数的模 / 复数除法 / 复数综合」等），映射率 100%、单词条占比 0 |
| 导入后统计 | 难度 1/2/3 = 124/439/438；题型 solution 176 / single_choice 447 / fill_blank 272 / multi_choice 106；`/api/bank/questions?topic=complex` 返回 31 题 |
| 物理题库导入（追加） | 89 个物理专题文件（1626 题 `P-*`）合并为 `data/bank/inbox/x物理题库89专题1626题.json`，经 `imp_20261220_002` 预检（1626/1626 有效、0 错误）后 `upsert` 提交：`insert 1626 / update 0`，正式题库 **1001 → 2627 题**；物理题图 1240 处复制至运行目录 `data/bank/figures/`（全库 57 → 1297 处） |
| 新增物理学科 | 新增 `apps/server/src/bank/topics.ts` 统一登记数学 16 + 物理 89 个专题；`Question.subject` 扩为 `math \| physics`；`/api/bank/questions` 支持 `subject` 筛选、`/api/meta` 返回 `physics_questions`；题库页新增「物理」页签（89 个物理专题中文筛选）；类似题候选按已定位题目的学科隔离 |
| 物理公式渲染规范化 | 物理题库裸排中文上下标（`F_总`、`M_羲和`、`L_{有效}` 等）统一为 KaTeX 可渲染的 `_{\text{…}}` 形态：修正 302 题 / 1083 处（保护填空横线 `____`，不改题目语义） |

**验证结果**：题库预览 64/64 有效（0 错误 0 警告）；server typecheck、web `tsc --noEmit`、构建、`check:secrets` 全绿；`test:unit` 112/112（使用独立 `DATA_DIR`）；`check:formulas` 数学导入时 1001 题 / 6216 字段 0 失败，物理导入后全库 **2627 题 / 18176 字段 0 失败**；`build-tag-dict --check` 通过。主库本地题图 `/figures/` 挂载实测 200；**扣子仓库未包含 `data/bank/figures/`，部署前需另行提供题图目录**。

**使用影响**
- 题库页新增「复数」筛选与「物理」页签：复数 31 题、解三角形新增 33 题与物理 1626 题可用于定位、类似题推荐（学科内检索）、知识标签与费曼探针；旧记录与旧 `db.json` 无需迁移，接口字段无变化。
- 题库为数据文件随代码入库，部署更新后重启即可读到 2627 题；**1297 张题图（约 80MB，物理 1240 张）存放在主库运行目录 `data/bank/figures/`，不入 Git 仓库，扣子构建包也不包含**；新环境必须通过 `BANK_FIGURES_DIR` 或对象存储另行提供，否则题图 URL 返回 404。导入备份与台账保留在 `data/bank/`（主库本机）。

## V0.9.2 本次变更

基线 `0.9.1`（`cc1d2ae`）。移除拍照后的图片裁剪/压缩环节，改为原图直传；对 OCR 通道完成真实接口基准后当时决定保留。

> 历史记录：**V0.9.6 起 OCR 通道与 OCR 模型已整体移除**（识别改为视觉大模型单通道，并新增「题目范围确认」由用户框选范围），下面关于 OCR 通道的「保留 / 实测」表述不再代表当前实现。

| 模块 | 落地 |
|---|---|
| 移除裁剪/压缩链路 | 删除 `components/CropStep.tsx`、`lib/normalize.ts` 与 `tests/unit/photo-quality.test.ts`；`lib/image.ts` 精简为 `prepareRawImage()`（仅读取尺寸/感知哈希并原样返回 `File`，不转码）；`useFlow` 删除 `pendingCrop/applyCrop/cancelCrop/replacePendingCrop`，`pickFile` 校验 ≤12MB 后直接上传并识别；`UploadView` 去掉框选入口，文案改为「原图直传（不裁剪、不压缩）」；`RecognizeView` 阶段改为「上传原图」；`api.upload` 与 `/api/uploads` 删除 `cropped` 参数；费曼复做照片同样原图直传 |
| 服务端保留原文件 | `/api/uploads` 仅用 sharp 校验可解码并取宽高，直接写入上传原始字节与原始 MIME（JPG/PNG/WebP），不再裁背景、缩放或重编码成 1600 JPEG；`/api/images/:id` 按记录 MIME 返回；响应移除 `cropped / auto_trimmed / normalize_ms` |
| OCR 实测与决策 | 真实 `GLM-5.3-Flash` OCR 接口 4 次端到端测试全部 **＜10 秒** 且 LaTeX 可解析率 **24/24**、无错误，故**保留 OCR 通道**（不删除调用/配置/依赖/错误分支） |

**OCR 实测记录（2026-12-20，live 模式）**

| 题目图片 | 耗时 | 公式数 / LaTeX 可解析 | 结果 |
|---|---|---|---|
| `s1-exp-compare.png` | 4568 ms | 6 / 6 | 题干、公式完整正确 |
| `s2-exp-equation.png` | 7710 ms | 8 / 8 | 题干、公式完整正确 |
| `s3-exp-anchor.png` | 3241 ms | 6 / 6 | 题干、公式完整正确 |
| `s5-log-eval.png` | 4818 ms | 4 / 4 | 题干、公式完整正确 |

4 次耗时 3.24–7.71 秒全部 <10 秒，0 次异常/超时；OCR 通道满足要求，无需降级为纯大模型识别。

**验证结果**：server typecheck、web `tsc --noEmit`、`pnpm run build`、`check:secrets` 全绿；`test:unit` 112/112；隔离 mock 实例 `test:fixes` 42/42（新增原图像素字节一致断言）、`test:full` 8 样本闭合、`test:ui` 桌面 + 手机无溢出无报错、`test:errors` 4/4（断言无裁剪页、直传失败保留恢复卡）。

**使用影响**
- 选图后不再出现框选/旋转/照片质检页，直接进入「上传原图 → 识别」；上传文件按原样保存与展示，避免裁剪或压缩漏掉题面条件。
- 原图 ≤12MB；原图不缩放会占用更多存储，超大原图可能使识别耗时变长。扣子云托管受平台 90 秒无数据限制，`VISION_TIMEOUT_SEC` / `LLM_TIMEOUT_SEC` 会被封顶到 80 秒，不能通过调大超时突破平台限制。
- 旧记录仍按各自 MIME 正常访问；新上传的 PNG/WebP 会以原格式与后缀落盘，无需迁移旧数据。

## V0.9.1 本次变更

基线 `0.9.0`（`a5e2539`）。针对截图反馈的三类现象做定点修复：模型超时/中止后只显示 `处理失败，请重试 / This operation was aborted`；识别等待较久缺少说明；页面标题与旧缓存停留在旧版本。不改判题口径、不新增数据字段。

| 模块 | 落地 |
|---|---|
| 模型异常归一化 | `gateway/live.ts` 新增 `normalizeModelError()`：`AbortError/TimeoutError` → 504 `MODEL_TIMEOUT`「模型响应超时（N 秒）」+ 中文重试建议；`fetch failed`/网络异常 → 502 `MODEL_NETWORK`；非 JSON 响应 → 502 `MODEL_BAD_RESPONSE`；未知异常不暴露原始英文；ASR 超时单独返回 504 `ASR_TIMEOUT` |
| 任务失败兜底与重试 | `tasks.ts` 对未归一化的中止/超时异常兜底为中文「处理超时，请重试」；`gateway/index.ts` 将 `MODEL_NETWORK` 纳入指数退避重试（视觉仍只试一次，避免双倍等待） |
| 前端网络异常 | `lib/api.ts` 的 `request()` 捕获连接失败并转为「网络连接失败，请检查网络后重试」，响应非 JSON 时返回「服务返回内容异常，请稍后重试」 |
| 等待进度提示 | `RecognizeView` 在识别运行中超过 45 秒时提示「模型仍在处理这张照片…请勿关闭页面；超时会提示重试并保留照片」 |
| 标题版本号自动同步 | `vite.config.ts` 读取根 `package.json` 版本注入 `index.html` 的 `%APP_VERSION%`，页面标题显示 `错题本 · 费曼融合 V0.9.1`（此前停留在 V0.4） |
| 旧版外壳缓存治理 | `server/index.ts` 对 `index.html` / `sw.js` 返回 `Cache-Control: no-cache, no-store, must-revalidate`；`sw.js` 导航 network-first 超时由 3s 放宽到 6s（移动网络冷启动过短会回退旧缓存）；`main.tsx` 在页面回到前台时主动 `reg.update()` 检查新版本 |

**验证结果**：`test:unit` 118/118（新增 `tests/unit/model-errors.test.ts` 6 例）；server typecheck、web `tsc --noEmit`、`pnpm run build`、`check:secrets` 全绿；假上游挂起实测识别任务返回 `MODEL_TIMEOUT` 中文提示且不含 `aborted`；首页标题为 `V0.9.1` 且入口页 / `sw.js` 均带 no-cache；隔离 mock 实例 `test:ui` 桌面 + 手机全流程通过。

**使用影响**
- 模型处理超时时错误卡片显示「模型响应超时（N 秒）」与重试建议，已上传照片保留，点恢复卡「重新识别」即可重试，不再需要重拍。
- 微信内置浏览器若仍看到旧版页面（如 V0.8.0 / 旧上传界面），重新进入或刷新一次即可拿到新外壳；扣子云托管模型超时固定封顶 80 秒（本地独立部署可按主库说明调大）。
- 本地已有 `.env` 无需改动即可运行；本版无数据结构变更，旧 `db.json` 直接兼容。

## V0.9.0 本次变更

基线 `0.8.9`（`54648f5`）。两件事：**确认页右侧步骤乱码修复**、**费曼讲解页展示原题并支持拍照上传复做过程**（文案统一为「费曼学习·讲解」）。新增字段均为只增不改，旧数据可直接使用。

| 模块 | 落地 |
|---|---|
| 公式降级可读化 | `lib/mixed.ts` 新增 `humanizeLatex()`：`\ge→≥`、`\ne→≠`、`\frac{a}{b}→(a)/(b)`、`m^{2}→m²`、`x_{1}→x₁`、`\sqrt{x}→√(x)`，未闭合/未知命令也有兜底；`components/Tex.tsx` 解析失败不再裸露 LaTeX 源码，改为可读文本 + 「公式格式有误」标记 |
| 渲染预检与步骤清洗 | `MathText` 对预检失败且含中文/全角符号的片段整段按纯文本渲染；服务端 `modules/steps/segment.ts` 合并行时做 text/latex 分离（纯公式行只并入 `latex`，`text` 仅留中文叙述与可读文字）；`StepCard` 无文字仅有公式时不再显示占位；`.step-line` 修复换行溢出 |
| 费曼页原题展示 | `modules/feynman/service.ts` 的 `SessionView` 新增 `context: { stem, image_id }`（沿 `grading → confirm → recognition.image_id` 回查，复制错题回溯 `copied_from`），`/api/feynman/start`、`/api/feynman/:session_id`、`/api/feynman/by-grade/:grade_task_id` 均下发；`FeynmanView` 页首新增「原题」区块（题干 `RichText` + 原图签名短链，点击看大图） |
| 拍照上传复做过程 | 答题区新增「📷 拍照上传复做过程」（`prepareImage` 压缩 + `api.upload`，触屏小屏附加页内取景），缩略图可预览/移除/随讲解提交；`POST /api/feynman/:session_id/answer` 新增可选 `image_id`，`submitRound()` 校验 `getImageOwned()` 归属并在 `FeynmanRoundRec.image_id` 持久化，已提交轮次在「我」气泡回显；照片仅存档对照，不参与评分 |
| 文案统一 | 「自查讲解」→「费曼学习·讲解」（费曼页标题、轮次标签、台账详情入口按钮） |
| 测试与验证 | 新增 `tests/unit/formula-fallback.test.ts`（6 例）；`test:unit` 112/112、`check:formulas`（5824 字段 0 失败）、server typecheck、web `tsc --noEmit`、`pnpm run build`、隔离 mock 实例 `test:full` 8 样本、费曼上下文/照片接口冒烟、`test:ui` 桌面 + 手机全流程全部通过 |

**使用注意**
- 费曼页需先填写文字或语音讲解才能提交；复做过程照片为可选附件，只存档对照，不参与四维评分与掌握态判定。
- 旧费曼会话/轮次记录没有 `image_id` 时读取为 `null`，页面不显示照片区，无需迁移数据。

## V0.8.9 本次变更

基线 `0.8.0`（`24e73af`）。本轮只改**前端体验层**（`apps/web`）、UI 回归脚本与一份单测；**不改服务端接口、数据结构、判题语义与认证协议**，无需迁移数据。

| 模块 | 落地 |
|---|---|
| 一次确认，自动上传并识别 | `useFlow` 新增 `runPipeline()` / `runRecognize()` / `retryPipeline()` / `replacePendingCrop()`：框选点「识别这道题」或点样本后直接进入进度页连续完成 上传 → 识别 → 确认页；删除「识别前预览卡」（尺寸/体积/phash/清晰度原始值）整屏闸门，显式点击 4 → 3 次；`runSeqRef` 代次守卫防止 reset/复做后旧回调污染新题 |
| 失败一键恢复 | 上传失败保留 `prepared`、识别失败保留 `uploadMeta`，首页渲染恢复卡（缩略图 + 原因 + 「重新上传并识别 / 重新识别」+ 换一张），无需重拍或重走框选；成功后继续进入确认页 |
| 智能框选 + 照片检查 | `lib/image.ts` 新增 `detectContentRect()`（160px 缩略图检测深色背景中的浅色纸张范围，白底扫描件/花杂背景自动回退整张留 3% 安全边，旋转后自动重算）；新增 `analyzePhoto()` / `classifyPhotoMetrics()`（清晰度 ≥160/70、亮度 70/92/248、对比度 6/4.2、短边 800/600 四档阈值）与 `PHOTO_ISSUE_TEXT` 可执行建议；`CropStep` 重排为原图 → 工具（左/右转 180、智能框选、整张、重拍、换一张）→ 主按钮「识别这道题」→ 照片检查卡（清晰度/亮度胶囊 + 最多 2 条建议）；框内显示占比标签 |
| 温和自动增强与尺寸对齐 | `enhanceCanvas()` 直方图分位拉伸（0.5%/99.5%）+ 暗光 gamma，干净白纸扫描件（亮度 >225 或动态范围 ≥235）直接跳过；`cropToPrepared` 在最终成片上应用；客户端 `LONG_EDGE` 由 1800 对齐服务端 `1600`，去掉「1800px」误导文案；`PreparedImage` 新增可选 `quality`，`originalBytes` 仍按实际输出记录 |
| 统一识别进度页 | `RecognizeView` 重做：左侧扫描插画，右侧标题/状态/百分比进度条/七阶段清单（新增「上传并优化照片」阶段 + 原六阶段）/每 4.2 秒轮播的实用贴士/「取消，返回重选」；上传阶段按 `uploadPct × 0.24`、识别阶段 `26 + task.progress × 0.66`，100% 发送完成但未响应时显示「等待服务端识别」；`aria-live` / `progressbar` 无障碍标注 |
| 首页重构 | `UploadView` 新增引导头区（STEP 01 · 拍题录入 / 「拍下这道错题，剩下的交给它」）、双入口拍题卡（拍照录入主卡 + 从相册选择次卡）、拖拽提示行（含页内取景文字链）、真题/原卷开关胶囊、三条拍题要点；样本区改为 4 列紧凑卡（手机横滑、带序号角标与 16:9 缩略图），点击样本自动上传识别；文案去工程化 |
| 确认页体验修正 | 删除进页自动 `scrollIntoView`，挂载 `scrollTo(0,0)`；仅点原图 bbox 或顶部「去裁定」才滚动到步骤详情；未裁定冲突时顶部显示 `.conflict-alert` 提醒条（「N 处待裁定 · 第 X 步…」+「去裁定」自动展开该步详情） |
| 批改页清理 | 删除「接下来做什么」里置灰的「PDF 归档（下一阶段）」占位，改为真实调用 `exportPdf()`（与顶部「导出本页 PDF」一致）；「溯源与知识点」折叠为默认收起的 `<details>`，首屏聚焦答案/首错步/错步标记；品牌副题、步骤条与登录页/说明文案改为学生语言，真实模式下隐藏「真实模型」徽章 |
| 视觉与导航 | 新增 `styles/theme.css`（统一圆角/阴影/焦点环/按钮与输入过渡、`prefers-reduced-motion` 降级、扫描线与贴士动效）；新增 `components/Icons.tsx` 线性图标集并替换首页/框选/底部导航的 emoji 与文字符号；≤767px 隐藏顶栏 tab、新增底部四项标签栏（`.tabbar`），品牌文字保留，操作条与标签栏不重叠 |
| 测试与验证 | 新增 `tests/unit/photo-quality.test.ts`（6 例）；`scripts/qa-ui.ts` / `qa-errors.ts` 适配新流程（协议勾选、自动识别、冲突「去裁定」、恢复卡）；`test:unit` 106/106、`test:templates` 23/23、`test:symbols` 8/8、`test:full` 8 样本闭合、`test:multi` 21/21、`test:wrong-steps` 32/32、`test:ui` 桌面/手机全流程无溢出无报错、`test:errors` 4/4、`pnpm run build`、`check:secrets` 全部通过 |

**使用注意**
- 新拍题路径：选图 → 框选页（自动框选 + 照片检查，可重拍/换一张/旋转）→ 点「识别这道题」→ 进度页 → 确认页。失败时留在首页恢复卡，点「重新上传并识别」或「重新识别」即可，无需重拍。
- 浏览器若缓存旧版本前端，刷新一次或按 Service Worker 更新提示刷新即可；hash 路由与接口不变。
- 本地/部署密钥与 `DATA_DIR` 配置不变；`PROVIDER_MODE=mock` 仍用于演示模式。

## V0.8.0 本次变更

基线 `0.7.8`（`828d24a`），两件事：**账号系统由邮箱改为本站账户名**；**费曼追问板块修复泄漏并加固相关性**。演示账号：`demo123 / demo1234`。

| 模块 | 落地 |
|---|---|
| 账户名注册/登录 | 进入站点提供「登录」「注册」双入口；账户名 6–15 位（中文/字母/数字/下划线），输入完成防抖调 `GET /api/auth/username-available` 自动检测是否被占用（可用/已占用/格式不合规）；注册需两次输入密码且一致并勾选协议，`POST /api/auth/register` 收 `username + password + confirm_password`；`POST /api/auth/login` 仅账户名 + 密码（忽略大小写，不再要求邮箱），错误统一「账户名或密码不正确」；注册成功切回登录并预填账户名 |
| 旧账号兼容 | `UserRec` 新增 `username`，`email` 仅作历史兼容字段；启动自动迁移旧账号（演示账号 → `demo123`，其余取邮箱 @ 前清洗为 6–15 位并去重）并落盘；`PublicUser` / JWT / 导出 / 协议文案 / 设置面板统一改为 `username` |
| 费曼追问修复 | `submitRound` 返回的 `round` 抹空 `q_text`，修复 `POST /api/feynman/:id/answer` 响应泄漏追问原文；新增 `modules/feynman/relevance.ts`（`isRelevantProbe` / `isValidProbeText`）：追问须与本题题干/公式/学生写法/错因/知识点共享 ≥2 二元片段、2–80 字、禁「请解释/请说明」类考官句式；`probe.ts` / `pool.ts` 对 AI 生成与池补足探针加相关性闸门，不再伪造「换一个数」等泛化追问；定向探针去重改为「同文本 + 同靶点」；`gateway/live.ts` 提示词补相关性硬规则与 `wrong_steps` 靶点 |
| 测试与验收 | 新增 `tests/unit/account-feynman.test.ts`（7 例）；全量单测 100/100；回归脚本改为账户名登录并全绿（`qa-fixes` 41/41、`qa-full-loop` 8/8、`qa-review`、`qa-multi` 21/21、`qa-wrong-steps` 32/32、`e2e-users`、`qa-identity`、`test:similar-online`、构建与 UI 冒烟）；详见 `账号系统改造与费曼追问检查报告.md` |

## V0.7.8 本次变更

基线 `0.7.0`（`0615572`），T4「联网补充相似题」由「广撒网召回为零」改造为**方案 B：限权威题库 + 答案可逐字核验**。触发条件（C1/C2/C3）、阈值（`SIMILAR_HIGH_SCORE` / `SIMILAR_MIN_RESULTS`）、置信度封顶 medium、配额与 mock 硬拦逻辑**均未改动**。

| 模块 | 落地 |
|---|---|
| 检索限定白名单 | `modules/similar/online.ts` 新增 `siteExpr()`：取 `AUTHORITATIVE_SITES` 优先级前 K 个站点主域名拼 `(site:zxxk.com OR site:jyeoo.com OR site:zujuan.com)` 插入首轮与标签兜底检索串；题面片段仍 ≤28 字，总长上限放宽到 160 字（标签检索 120 字） |
| 白名单过滤 | 新增 `whitelistFilter()`：非白名单站点结果一律丢弃并计 `off_whitelist`，白名单站按站点优先级置顶，保留 ≤8 条；全被过滤光返回 `status=empty, error=no_whitelist_results`，不回退通用站点 |
| 答案抽取 + 逐字核验 | `websearch-lite.ts` 导出 `fetchRawHtml`、新增 `extractPageText()`（去脚本样式等、解 HTML 实体、截 20000 字）；新增 `extractAnswers()`：并行度 3 抓页（1h 缓存），页面过短或含登录/验证特征判 `page_locked`，调 `similar_online` 角色按 `ANSWER_PROMPT` 只抽 `answer + quote`，`verifyVerbatim()` 要求 `quote` 为页面原文连续子串且 `answer` 出现在 `quote + 原文` 中；未通过按 `SIMILAR_ONLINE_REQUIRE_ANSWER` 丢弃（`no_answer`）或保留降为 low |
| 冲突取舍 + 错误码 | 新增 `resolveAnswerConflicts()`：同题（trigram Jaccard ≥0.9）多源答案不同 → 逐字核验优先，其次站点优先级高者胜，落选写入 `answer_conflict` 并在 `confidence_reason` 记「答案冲突已按站点优先级取舍（保留 X，落选 Y）」；不做投票/平均/拼接/改写。全部候选不可核验 → `error=no_verifiable_answer`；`dropped` 扩展为 `{fabricated_url, duplicate, blacklist, off_whitelist, no_answer}` |
| 前端展示 | 批改页类似题面板：联网项有 `answer` 时展示「答案」块（答案文本 + 原文片段折叠 + 答案来源链接），`verbatim_verified=false` 显示灰色「答案未能逐字核验」徽标；有 `answer_conflict` 时黄色摘要折叠显示落选来源与链接 |
| 配置 / 测试 | `.env.example` 新增 `SIMILAR_ONLINE_SITE_LIMIT=3`、`SIMILAR_ONLINE_REQUIRE_ANSWER=1`；`tests/unit/similar-online.test.ts` 新增 10 例（共 92 例全绿）；`scripts/qa-similar-online.ts` 补充白名单过滤、页面文本、逐字核验 trace 与冲突取舍离线验收 |

## V0.7.0 本次变更

基线 `0.6.7`（`294e9d7`），本轮围绕「拍题识别与答案展示」完成三个模块，**不动判题语义**（判分规则、`first_error_step` 推导、复习调度不变），所有新增字段均可选，旧 `db.json` / 旧确认记录 / 旧题库题可直接启动与展示。

| 模块 | 落地 |
|---|---|
| 一、AI 答案步骤切分 | `SolutionNode` 新增可选 `stage`（审题/转化/求解/检验）与 `summary`（≤30 字），`StandardSolution` 新增 `total_steps`；`liveReason` 要求先声明 `total_steps` 且 `nodes` 长度必须一致，缺省或不一致按 502 `MODEL_BAD_OUTPUT` 拒绝并重试一次；官方页解析补 `total_steps` 与 `stage`；`routes/flow.ts` 的 `ensureLocate` 统一经 `modules/steps/normalize.ts` 的 `normalizeNodes()` 适配器（`node_id` 连续 `n1…nN`、修复断链 `depends_on`、拓扑排序、对齐 `total_steps`，修正记 `meta.warnings`）；批改页骨架顶部固定「共 N 步 · 方法」，按 `stage` 分组（旧题回退单一「解答」组），每步「序号 + 摘要/目标 + LaTeX」，`common_errors` 折叠灰字 |
| 二、拍题识别展示优化 | 确认页改为两层：默认层只显示人话步骤行「第 i 步：{text}」+ 公式渲染，`removed_marks` 为删除线小字；「▾ 详情」逐条独立展开可编辑 `text/latex`（实时 Tex 预览）并保留冲突候选裁定；非法 TeX 显示原文 + 红字「公式格式有误」，不白屏；`useFlow` 增加 `EditableStep.expanded`、`toggleStepExpand()`、`updateStep()`；批改页新增「对照核对」模式（左学生步骤 `origSteps` / 右 AI 步骤并排，>6 步折叠为「展开全部 N 步」）；`RecognizeView` / `MultiResultView` 审计工程字段，模型耗时、步骤切片等统一收进「详情」折叠层；进度与步骤文案全中文 |
| 三、错误步骤自动标记 | `GradingRec` 新增可选 `wrong_steps?: number[]`；新增 `PATCH /api/gradings/:task_id/wrong-steps`（校验 owner、序号 ∈ [1, total_steps]、去重排序，空数组清空并落盘）；`/api/gradings/:id`、`/api/ledger/:id`、`/api/records/:id` 返回 `wrong_steps`；批改页步骤卡片可点击弹操作条（「这步我错了」/「取消标记」），点击公式区不触发；已标记卡片 `.step-wrong` 深红 `#993C1D` 底 + 白字 + 右上角红色「错」徽标；`useFlow` 乐观更新、失败回滚并 toast；台账详情复用 `AiSolutionSteps` 只读同步、复做/复习保留上一轮红底对照；多题子题按各自 grading 独立 |
| Q1（默认方案） | `wrong_steps` 参与费曼追问：`modules/feynman/probe.ts` 读取被标错步写入靶点上下文，存在标记时生成/优先使用针对被标步骤的追问；无标记时沿用原逻辑 |

**回归结果**：server typecheck ✅ / web `tsc --noEmit` ✅ / `vite build` ✅ / `test:unit` 83/83 ✅（新增 11 条）/ `test:multi` 21/21 ✅ / `test:fixes` 37/37 ✅ / `test:full` 8/8 ✅ / `scripts/qa-wrong-steps.mjs` 32/32 ✅（含重启持久化）/ 桌面 + 手机 CDP UI 冒烟 29/29 ✅。

## V0.6.7 变更回顾

基线 `0.6.0`（`a5aa960`），本轮共 7 项能力落地，全部改动通过本地回归。

| 能力 | 落地 |
|---|---|
| 权威题库按优先级检索 | `OFFICIAL_SITES` 改为有序白名单（学科网 → 菁优网 → 组卷网 → 21世纪教育网 → 高考资源网 → 中考网 → 爱学网 → 简单学习网 → zgkao → gaokzx，青师帮保留为兼容项）；逐站 `site:` 限定检索，命中即停；新增 `OFFICIAL_MAX_PAGES_PER_SITE` / `OFFICIAL_TOTAL_BUDGET_MS` |
| 多题自动识别 + 直接答案解析 | 识别输出新增 `questions[]`（`sub_id/idx/bbox/stem_text/question_type/options/steps/removed_marks`），旧结构自动包装为单题；选择题/填空题走 `POST /api/direct-answers` 只给答案与解析（不下发步骤与推导），新增多题结果页 |
| 模型按场景路由 | 照片识别（印刷体/手写/多题）统一走智谱 GLM-5.3-Flash，其余文本推理场景统一走硅基流动 DeepSeek-V4.1-Flash，ASR 保留专用模型；`gateway/index.ts` 新增 `resolveRole()` 作为唯一事实来源 |
| 识别期知识标签（T1） | 新增 `modules/knowledge/`：受控词表（`assets/bank/knowledge-tags.json`，155 规范标签 / 1007 别名，`scripts/build-tag-dict.mjs` 生成）+ 识别期后台打标 + `GET /api/recognitions/:task_id/knowledge-tags`；确认时定稿、定位兜底、批改落库，确认页可删改 |
| 费曼探针池（T2） | 新增 `modules/feynman/pool.ts` 与 `feynman_probe_pool` 集合：识别期预生成题目级追问；批改定向追问不足时自动补足；会话取题顺序 = 定向 → 池 → 模板 |
| 类似题推荐（T3） | 新增 `modules/similar/` 与 `GET /api/gradings/:task_id/similar`、`POST /api/gradings/:task_id/similar/refresh`；按规范标签在全库 + 用户题池检索排序，结果缓存 24h；批改页「推荐同类题」入口正式开放 |
| 高置信不足时联网补充（T4） | 题库高置信候选 < 3 条 / 候选耗尽 / top1 未过线时触发，调 DeepSeek-V4.1-Flash 联网取证并抽取同知识点题目；URL 必须来自本次检索结果集（伪造即丢弃），置信度最高「中」，`verified` 恒为 false；`SIMILAR_ONLINE=0` 可整体关闭 |

**回归结果**：server typecheck ✅ / web `tsc --noEmit` ✅ / `test:unit` 72/72 ✅ / `test:symbols` 8/8 ✅ / `test:fixes` 37/37 ✅ / `test:similar` ✅ / `test:similar-online` ✅ / `test:e2e` 8 样本 ✅ / `build` ✅ / `check:secrets` ✅。

## v0.5 需求落地（对应《修改说明书-下一迭代》v0.5，随 0.4.2 发布）

对应《修改说明书-下一迭代》的 12 个条目，已全部落地（随 0.4.2 发布，详见 [CHANGELOG](CHANGELOG.md#042---2026-12-12)）并通过回归（`test:fixes` 37 条、`test:v4` UI、`test:review`、`test:full` 8 样本、`e2e-users` 隔离）。

| 条目 | 落地 |
|---|---|
| A1 复做 409 | 复做确认带 `redo_of`，判题改为"原确认或本题复做确认"校验；复做跳过 `NOT_DUE` |
| A2 复制错题 | `POST /api/records/:id/copy` + `POST /api/copies/:id/submit`；题干带出、只收步骤、沿用标准解；`source=copy` 不进台账卡片、不建新复习计划 |
| A3 协议勾选 | `docs/legal/terms-v1.md` + `GET /api/legal/terms`；登录/注册必选勾选，`POST /api/auth/consent` 记录版本与时间；版本升级后由 `<TermsGate>` 拦截 |
| B1 完全相同优先 | 题库/题池按题干指纹（归一化 sha256）精确命中；相似度命中需 >0.85 或与第二名拉开 ≥0.08，否则不自动复用 |
| B2 题干可修正 | 确认页新增题干编辑，随确认提交并参与匹配 |
| C1 追问入库 | 首次批改同批生成 `feynman_probes`（AI 优先、模板兜底）；台账存储；API 一律不下发原文，前端改为固定要求文案 |
| D1 联网取证 | `SEARCH_PROVIDER` 可配（searxng/bing）；未配置时显式标注"没有外部来源"，不伪造 URL |
| D2 独立解题 | 解 → 答案与推导末步一致性自检 → 不一致再解一次（≤2 轮），`REASON_SELF_CHECK=0` 可关 |
| D3 字段补齐 | 模型解补 `knowledge_points` / `pass_criteria` / `misconceptions` / `mutation_candidates`，下游不再降级 |
| E1 题目写回 | 未命中的题在批改完成后写入 `user_questions`（全站共享、去标识化），下次同题直接命中且不调模型 |
| F1 多设备 | refresh 改 jti 列表，B 设备登录不再顶掉 A 设备；登出可单设备 |
| F2 数据导出 | `GET /api/export` + 设置面板「导出我的数据」 |
| F3 死代码 | 删除未挂路由的 `RecordsView.tsx`，文档口径与实现对齐 |

**协议条款须知**：本轮按确认口径实现"未命中原题时写入公共题池、全站可复用"，`docs/legal/terms-v1.md` 已写入该规则；运营主体、联系方式、生效日期仍需部署方补齐（`TERMS_OPERATOR` / `TERMS_EFFECTIVE_AT`）。

## v0.4 平台接入改造

| 项 | 变化 |
|---|---|
| 存储 | JSON 文件（`data/db.json`）：全量内存 + 追加日志 + 临时文件原子改名；判题回写、复习重置等多记录操作单批次落盘 |
| 依赖 | 移除 `better-sqlite3` 原生模块；运行时依赖全部为纯 JS 或官方预编译（sharp） |
| 构建 | `pnpm run build` 一次产出前端静态目录与独立后台包 `build/server/`；后台由 tsc 编译，源码树外 `node` 可启动 |
| 包管理 | npm workspaces → pnpm workspaces；CI 使用 `pnpm install --frozen-lockfile` |
| 配置 | `PORT` 默认 8790；`HOSTNAME` 作为 `HOST` 别名（仅可绑定地址生效）；`BASE_PATH` 联动页面、API、静态资源与 PWA |
| 迁移 | `scripts/export-sqlite-to-json.mjs` 只读导出旧库，原 `app.db` 保留 |

## v0.3 迭代内容（F2 / F3）

| 项 | 状态 | 落地 |
|---|---|---|
| F2 智能自适应 | 已实现 | `features/responsive/useLayoutTier.ts` + `styles/breakpoints.css`；断点/pointer/触控点判定，手机底部操作条、44px 触控目标 |
| F3 页内取景（B 通道） | 已实现（单张） | `features/capture/CameraCapture.tsx`；仅触屏小屏显示，能力不可用自动隐藏，卸载/切后台释放视频流，3 分钟上限 |
| F1 跨端同步 | 未实现 | 依赖 `questions` 表与可吊销 refresh；本轮不修改认证模型，避免半套同步破坏判题快照 |

F3 的多页连续拍摄需要 ⑭ 批量导入承载；在 ⑭ 落地前，取景队列只使用所选一张，其余不落库。

## 界面

| 确认页（桌面） | 批改页（桌面） |
|---|---|
| ![确认页](docs/screenshots/confirm-desktop.png) | ![批改页](docs/screenshots/grade-desktop.png) |

| 台账（桌面） | 费曼重讲（桌面） |
|---|---|
| ![台账](docs/screenshots/ledger-desktop.png) | ![费曼](docs/screenshots/feynman-desktop.png) |

<p align="center">
  <img src="docs/screenshots/confirm-mobile.png" width="260" alt="确认页移动端" />
  <img src="docs/screenshots/ledger-mobile.png" width="260" alt="台账移动端" />
</p>

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | React 18 + Vite 5 + TypeScript，KaTeX 渲染公式 |
| 后端 | Fastify 4（BFF + 静态托管），TypeScript |
| 存储 | JSON 文件（全量内存 + 临时文件原子改名），图片落本地目录 |
| 模型 | 智谱（GLM-5.3-Flash：题目照片识别）+ 硅基流动（DeepSeek-V4.1-Flash：其余文本/推理场景；ASR 专用语音模型） |
| 判题 | SymPy 符号等价判定（可选依赖），失败降级 LLM |
| 测试 | tsx 脚本 + puppeteer-core（复用系统 Edge/Chrome） |

### 身份层

服务端不直接读令牌，而是经 `IdentityProvider` 解析当前请求的用户（`apps/server/src/identity.ts`）：

- **独立站（本仓库）**：`JwtIdentityProvider` — Bearer access token，校验 `typ`/`sub`/`token_version`，退出登录即刻失效；
- **rdfz 集成（`john-BJ/feyman-study-wrongnotebook` 仓库）**：`HostIdentityProvider` — 宿主课件运行时注入 student 上下文，无自建令牌。

业务路由、台账、批改、题库、导出都不感知差异。契约约定与验收基线见 [docs/identity-provider.md](docs/identity-provider.md)。

## 快速开始

> 扣子编程（Coze Coding）托管：根目录 `.coze` 是平台唯一配置入口，预览与部署都执行 `bash scripts/coze-build.sh` / `bash scripts/coze-run.sh`；代码目录只读时数据自动落到 `/tmp/cuoti-data`，实例重建即丢失。主库运行目录的 1297 张题图（约 80MB）不在 Git 仓库与扣子构建包中，未配置 `BANK_FIGURES_DIR` 或对象存储时 `/figures/*` 返回 404。公网部署规则、环境变量与验证步骤见 [`扣子编程导入部署说明.md`](扣子编程导入部署说明.md) 与 [`AGENTS.md`](AGENTS.md)。

**环境要求**：Node.js ≥ 20；可选 Python 3 + SymPy（用于答案等价判定）。

```bash
git clone git@github.com:john-BJ/-.git cuoti-feynman
cd cuoti-feynman
pnpm install --frozen-lockfile                 # 严格按锁文件安装
cp .env.example .env   # 不填密钥则自动进入演示模式
pnpm run dev            # 前端 5173 + BFF 8790
```

打开 <http://localhost:5173>，使用演示账号：

```
demo123 / demo1234
```

生产模式（单进程同时托管 API 与前端）：

```bash
pnpm run build
pnpm start              # http://127.0.0.1:8790
```

### 独立后台包

一次 `pnpm run build` 产出：

- `apps/web/dist`：前端静态产物
- `build/server/`：独立后台（`dist/` + 运行时 `package.json` + `public/`，含样本与全部静态资源）

```bash
cd build/server
pnpm install --prod
node dist/index.js        # 只读运行时依赖，不依赖源码树
```

子目录部署：构建与启动使用同一个 `BASE_PATH`，Nginx 参考 `nginx/routes.conf`。

```bash
# Linux / macOS
BASE_PATH=/v4 pnpm run build && BASE_PATH=/v4 pnpm start

# Windows PowerShell
$env:BASE_PATH='v4'; pnpm run build; pnpm start

# Git Bash 不要写前导斜杠（会被转成 Windows 路径）
BASE_PATH=v4 pnpm run build && BASE_PATH=v4 pnpm start
```

### SQLite → JSON 导出（一次性）

```bash
node scripts/export-sqlite-to-json.mjs --db data/app.db --out data/db.json
```

只读源库，不改动 `app.db`；已存在目标需加 `--force`。工具不随独立包发布。

### 接入真实模型

1. 在 `.env` 填入 `ZHIPU_KEY_GLM`（照片识别 GLM-5.3-Flash）与 `SILICONFLOW_KEY_DEEPSEEK`（文本推理 DeepSeek-V4.1-Flash）；ASR 另需 `SILICONFLOW_KEY_ASR`。
2. 重启服务，登录后在「设置 → 模型连接」点一次测试，确认五个通道状态。
3. `PROVIDER_MODE=auto` 时有密钥即走真实模型；`mock` 强制演示样本；`live` 强制真实通道。

未配置密钥时，上传演示样本可完整走通全流程；非样本图片会明确提示"演示模式未绑定样本"。

### SymPy（可选）

```bash
python -m pip install sympy antlr4-python3-runtime==4.11
```

未安装时等价判定自动降级为 LLM，不影响主流程。

## 使用说明

1. **上传与范围确认**：点「拍照」或选图后直接上传原图（不裁剪、不压缩）；随后在「题目范围确认」页拖动/缩放方框圈出要识别的题目（默认整图），点「确认范围并开始识别」；可勾选"本题来自真题/考试原卷"，勾选后仅作为来源标记，图片与文本仍会发送至第三方模型处理。
2. **识别与确认**：等待大模型单通道识别完成（不再有 OCR 模型/双通道），逐条核对题干与手写步骤；待核对步骤（低置信/不可辨认）须确认，未确认不能进入下一步。
3. **定位与批改**：确认后自动检索题库；查看首错步、错因标签与完整推导。
4. **复习**：批改完成即进入艾宾浩斯队列（次日首次复习）；「今日复习」中可原地复做。
5. **费曼**：在批改页点「讲给同学听」，两轮后给出掌握判定并回写台账。
6. **台账**：按错因、掌握态筛选，查看统计与单题详情。

## 目录结构

> 仓库没有独立旧站：`apps/web` 即当前主应用。迭代说明 §3.1 的 `/v4/` 入口以 `nginx/routes.conf` 的路径前缀 + `src/features/` 分层落地，不复制旧组件（避免双维护）。

```text
.
├── apps/
│   ├── server/                 # Fastify BFF
│   │   ├── public/samples/     # 8 张演示样本（标注真值）
│   │   └── src/
│   │       ├── bank/           # 题库、知识脉络、样本定义
│   │       ├── gateway/        # 模型网关（mock / live、重试、脱敏、探活）
│   │       ├── grade/          # 批改与步骤对齐
│   │       ├── locate/         # 题目定位与未命中自解
│   │       ├── merge/          # 步骤 diff 合并（兼容保留；V0.9.6 起单通道识别不再产出 diff）
│   │       ├── modules/        # 等价判定、判题、费曼、步骤归一化（OCR 适配模块已于 V0.9.6 移除）
│   │       │   ├── feynman/    # 追问生成/探针池、两轮会话评分
│   │       │   ├── knowledge/  # 知识标签：受控词表归一化 + 识别期后台打标
│   │       │   ├── steps/      # 逻辑分步、逐步判分、节点归一化（normalizeNodes）
│   │       │   └── similar/    # 类似题：标签检索、联网补充、结果契约
│   │       ├── routes/         # auth / flow / records / review / feynman / ledger / asr / models / meta / similar
│   │       └── store/          # JSON 存储访问层（保持原同步接口）
│   └── web/                    # React SPA
│       ├── public/             # favicon、manifest、Service Worker
│       └── src/
│           ├── components/     # 步骤卡、AI 步骤分组/对照核对（AiSolutionSteps）、设置面板等
│           ├── features/       # 本轮迭代：capture（页内取景）/ responsive（布局分档）
│           ├── pages/          # 登录 / 上传 / 题目范围确认 / 识别 / 确认 / 批改 / 台账 / 复习 / 费曼 / 多题结果
│           ├── store/          # 流程状态机
│           └── styles/         # 设计变量、页面样式、断点规范
├── build/server/               # 构建产物（gitignore）：独立后台包
├── docs/                       # 设计与验证文档 + 截图
├── nginx/routes.conf           # / 与 /v4/ 灰度分流、/api 反代
├── scripts/                    # 样本生成、端到端与 UI 走查、单通道/范围确认回归、数据导出
├── .env.example
├── .github/workflows/ci.yml
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE
├── package.json                # pnpm workspaces 根
├── pnpm-workspace.yaml
└── pnpm-lock.yaml
```

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` / `HOST` | `8790` / `127.0.0.1` | 服务监听地址 |
| `HOSTNAME` | 空 | `HOST` 的别名；仅当值为可绑定地址（`0.0.0.0` 等）时优先，容器默认主机名不参与 |
| `BASE_PATH` | `/` | 部署基址；同时驱动 Vite base、API 前缀、静态资源与 PWA scope |
| `DATA_DIR` | `data` | JSON 数据库、上传原图、任务快照 |
| `JWT_SECRET` | 空 | 生产必须设置 |
| `PROVIDER_MODE` | `auto` | `auto` / `mock` / `live` |
| `LLM_TIMEOUT_SEC` | `120`（扣子云托管封顶 `80`） | 文本/视觉模型超时；云端必须先于平台 90 秒无数据限制返回中文错误 |
| `MODEL_GLM` | `GLM-5.3-Flash` | 题目照片识别模型（**单通道视觉大模型**：题干 + 选项 + 公式 + 手写/多题 + 是否有手写，智谱）；`ZHIPU_KEY_GLM`。V0.9.6 起不再有 OCR 模型角色（`MODEL_OCR` / `SILICONFLOW_KEY_OCR` / `OCR_TIMEOUT_SEC` 已移除，不要再配置） |
| `MODEL_DEEPSEEK` | `deepseek-ai/DeepSeek-V4.1-Flash` | 其余文本/推理场景统一模型（解题/官方抽取/分步/判分/费曼/追问/直接答案解析）；`SILICONFLOW_KEY_DEEPSEEK` |
| `VISION_TIMEOUT_SEC` | `90`（扣子云托管封顶 `80`） | 视觉单次超时（秒）；超时返回中文 `MODEL_TIMEOUT` 并保留照片可重试，云端不得调大超过 80 |
| `MODEL_ASR` | `XingChenAGI/XingChenASR-V3.2-Ultra` | 语音转写（ASR 例外，保留专用音频模型） |
| `MODEL_EXAM_POLICY` | `allow` | 真题仅作来源标记，允许调用模型（V0.4.1 起） |
| `FEYNMAN_TEMPLATE_VERSION` | `feynman-tpl-2.0.0` | 与问句一起落库 |
| `PDF_RENDERER` | `chrome` | `chrome`=本机 Chrome/Edge 出真 PDF；`html`=只产可打印 HTML |
| `PDF_CHROME_PATH` | 空 | 显式指定浏览器可执行文件；空则按 Edge/Chrome 常见路径探测 |
| `PDF_FONT_FAMILY` | 微软雅黑 / 苹方 / Noto | 归档正文字体族 |
| `PDF_TIMEOUT_SEC` | `30` | 单次渲染超时 |
| `PDF_MAX_ITEMS` | `50` | 单份合订最多题数 |
| `PDF_QUOTA_PER_HOUR` | `10` | 每人每小时生成次数上限 |
| `PDF_INCLUDE_IMAGES` | `1` | 是否内嵌学生原图缩略图（`0` 关闭） |
| `BANK_FILE` | `assets/bank/questions.json` | 题库数据文件（随代码入库）；缺失时降级为内置演示题 |
| `ADMIN_TOKEN` | 空 | 题库管理接口凭据；未配置时 `/api/admin/*` 返回 503 |
| `TERMS_VERSION` | `v1` | 用户协议版本，升级后要求重新确认 |
| `SEARCH_PROVIDER` | `none` | 未命中时的联网取证：`searxng` / `bing` / `none` |
| `OFFICIAL_SITES` | 10 站有序白名单 | 权威题源优先级列表，逗号分隔；第 1 个为 P1，命中即停 |
| `OFFICIAL_MAX_PAGES_PER_SITE` | `1` | 单站最多抓页数（避免一个高优先级站耗光预算） |
| `OFFICIAL_TOTAL_BUDGET_MS` | `12000` | 单次权威题源检索总预算，超时即停并写 notice |
| `KNOWLEDGE_TAGS_FILE` | `assets/bank/knowledge-tags.json` | 受控知识标签词表；由 `scripts/build-tag-dict.mjs` 生成 |
| `SIMILAR_MIN_RESULTS` | `3` | 题库高置信候选下限；不足即触发联网补充 |
| `SIMILAR_HIGH_SCORE` | `0.62` | 高置信分数线（且需共享 ≥1 个规范标签） |
| `SIMILAR_LIMIT` | `5` | 类似题默认返回条数（接口上限 10） |
| `SIMILAR_CACHE_TTL_SEC` | `86400` | 类似题推荐缓存时长 |
| `SIMILAR_ONLINE` | `1` | 联网补充总开关；`0` = 不触发、不联网、不调模型 |
| `SIMILAR_ONLINE_MAX` | `3` | 单次最多补充条数 |
| `SIMILAR_ONLINE_TIMEOUT_MS` | `20000` | 联网补充总超时 |
| `SIMILAR_ONLINE_QUOTA_PER_HOUR` | `10` | 每人每小时联网补充次数上限 |
| `SIMILAR_ONLINE_MODEL` | 空 | 留空 = 复用 `MODEL_DEEPSEEK`（DeepSeek-V4.1-Flash）；仅接受硅基流动白名单模型（`deepseek-ai/DeepSeek-V4.1-Flash`），填 GLM 等其他值会被忽略并回退 DeepSeek |
| `SIMILAR_ONLINE_SITE_LIMIT` | `3` | 方案 B：`site:` 限定取白名单前 K 个站点（学科网/菁优网/组卷网） |
| `SIMILAR_ONLINE_REQUIRE_ANSWER` | `1` | 方案 B：抽不到逐字可核验答案时 `1`=丢弃（`no_answer`），`0`=保留但标记未核验、置信度降为 low |

配置示例（本地演示模式，不调用模型）：

```dotenv
PORT=8790
HOST=127.0.0.1
DATA_DIR=data
BASE_PATH=/
PROVIDER_MODE=mock
JWT_SECRET=dev-only-change-me
```

接入真实模型时至少补 `ZHIPU_KEY_GLM`、`SILICONFLOW_KEY_DEEPSEEK`；子目录部署再加 `BASE_PATH=/v4`。

完整模板见 [`.env.example`](.env.example)。密钥只从服务端读取，`pnpm run check:secrets` 会扫描构建产物。

## 启动与排障

```powershell
cd v4
.\start-site.ps1     # 固定 8790 + DATA_DIR=data + live 启动
.\check-site.ps1     # 健康检查 + 演示账号登录自检
```

页面提示 `Failed to fetch` 时先跑 `check-site.ps1`：这句话是浏览器连不上服务，通常不是账号问题。

## 测试与校验

```bash
pnpm run typecheck      # TypeScript
pnpm run build          # 服务端类型检查 + 前端构建
pnpm run check:secrets  # 扫描构建产物中的密钥与上游域名

pnpm run test:e2e       # ①→④ 主链路，8 条样本（需先启动服务）
pnpm run test:users     # 多用户隔离
pnpm run test:ui        # 1440 / 375 两档 UI 走查
pnpm run test:errors    # 异常态
pnpm run test:v4        # 台账 + 费曼两轮
pnpm run test:v096      # V0.9.6 回归：单通道识别（无 OCR 角色）+ 题目范围 region 生效/校验
pnpm run test:fixes     # 缺陷回归（BUG-01…BUG-25，37 条断言）
pnpm run test:identity   # 身份契约（IdentityProvider，13 条断言）
pnpm run test:review    # 复习到期与幂等（自启隔离实例）
pnpm run test:full      # 8 条样本 ①→⑥ 全流程
pnpm run test:bench     # 5000 条数据下的写入基准

# V0.4.4 新增（均不需要模型密钥）
pnpm run test:pdf       # PDF 归档：内容/合规/渲染/幂等/合订/越权/降级（20 条）
pnpm run test:unit      # 单测：对齐、相似度、diff 合并（兼容）、问句模板、节点归一化/展示分组/错步校验、模型路由、单通道/范围确认（V0.9.6）
pnpm run test:templates # 七类错因首问必须走首选模板且 ≤60 字（23 条）
pnpm run test:symbols   # 8 道比较符写反的题：首错步与「符号错误」标签（8 条）
pnpm run test:locate    # 题库满载后的定位命中（不依赖模型）
pnpm run check:formulas # 全库公式可渲染性扫描
pnpm run test:bank      # 题库导入验收（需服务端 + ADMIN_TOKEN）

# V0.6.7 新增（均不需要模型密钥）
pnpm run test:similar        # 类似题离线验收：标签召回、打分公式、自题排除
pnpm run test:similar-online # 联网补充契约验收：触发条件、伪造 URL 丢弃、置信度封顶
pnpm run test:multi          # 多题识别与直接答案解析

# V0.7.0 新增（不需要模型密钥）
pnpm run test:wrong-steps    # 错步标记：去重/越界 400/空数组清空/重启持久化/多题隔离/判分不变
```

CI（GitHub Actions）在每次 push / PR 时执行 `pnpm install --frozen-lockfile → typecheck → build → check:secrets`；需要模型密钥的用例不在 CI 中运行。

## v0.4.1 缺陷修复

按《错题本 V4 缺陷修复需求单》修复 25 条缺陷，逐条说明见 [CHANGELOG](CHANGELOG.md#041---2026-12-06)。要点：

- 判题：比较符方向严格比对 + 结论一致性校验（BUG-01）；掌握态以 `review_states` 为唯一来源、支持单轮（BUG-02）；复做串题 409（BUG-03）；复习未到期 409 + 同确认幂等（BUG-04/05）。
- 存储：写入合并 + 原子改名 + `db.json.bak` + 失败退避 503 + 进程锁；备注改追加日志，接口返回即耐久（BUG-06）。
- 安全：图片 5 分钟 HMAC 签名（不再用 `?token=`）、`token_version` 吊销与 refresh 轮换、登录/注册限流、CORS 白名单与 CSP（BUG-09/10/11/20/21）。
- 上传：`sharp` 重编码 JPEG、拒绝 SVG/HEIC、超限 413、样本哈希校验（BUG-07/08/19）。
- 体验：台账详情页 + 只读批改、hash 路由与刷新复原、PWA 图标与版本化缓存、错误态与空态分离、分页加载（BUG-12/13/14/16/17/18/22/24/25）。

## 已知限制

1. **识别精度（历史）**：早期独立 OCR 模型对上下标与 `lg/log` 易误读、不返回 bbox，且多一次模型调用会造成等待/超时。V0.9.6 起**已移除 OCR 通道与 OCR 模型**，由单个视觉大模型统一识别题干、公式与手写步骤并判定有无手写；仍必须保留人工确认（强制确认 + 待核对步骤），模型读错时在确认页逐条改。历史记录见 [OCR 替换验证](docs/ocr-replacement-verification.md)。
2. **题库规模**：正式题库 2627 题（讲义例题整理，`assets/bank/questions.json`：数学 1001 题 · 16 专题 · 57 处题图，截至春季第 7 讲，含复数 31 题；物理 1626 题 · 89 专题 · 1240 处题图，覆盖高一至高二），经管理接口导入；另有 8 道内置演示题 `M-DEMO-001～008` 专门用于跑通闭环。
3. **学习档案上限与隔离**：同一账号最多 5 个未归档档案（可归档后恢复）；默认档案不可归档；不同档案的错题、复习、费曼、PDF 与图片互相隔离；公共题池仍全站共享去标识化；配额（模型/PDF）按账号累计，不因切换档案重置。
4. **未实现**：⑭ 整卷批量导入、F1 跨端同步。
4b. **PDF 依赖本机浏览器**：`PDF_RENDERER=chrome` 时需要 Chrome/Edge；找不到时降级为可打印 HTML（`status=html_only`），界面会明示。归档不含追问原文与模型密钥；同一份内容按 `content_hash` 复用，数据变了才会重新渲染。
5. **F1 未落地的原因**：同步协议需要 `questions.row_version/updated_at` 作为下行变更源，而题库文件只有 `updated_at`、没有 `row_version`；设备远程登出需要可吊销的 refresh，当前是无状态 JWT。两者都会改动认证与题库模型，超出本轮「不改主逻辑」的边界。
6. **连拍只取一张**：F3 的页内取景可连拍并选一张继续，多页批量提交要等 ⑭ 落地；未选中的帧只留在内存，不落库。
7. **样本覆盖**：自动化验证基于合成图，真实拍照的倾斜、阴影、折痕尚未纳入回归。
8. **整库快照仍在主线程**：5000 条 / 7.7MB 下快照约 21–33ms，写盘期间事件循环最大延迟 21ms；如需更低抖动可拆 worker（未做）。
9. **翻页造数**：`limit/offset/has_more` 已验证，502 条 × 26 页的端到端造数未执行。
10. **识别耗时**：13 步手写结构化输出约 700–1300 token，供应商 25–40 tok/s，生成本身就要 20–50s；`fast` 档端到端 13.4s、`quality` 档 55–130s。流式首字实测 1.0s，但尚未实现 SSE 增量渲染，「5 秒出结果」目前只能靠流式做感知层。
11. **不做自动裁剪/压缩，改由用户确认范围**：V0.9.2 起原图直传，客户端不做自动裁剪、旋转、自动增强或压缩；V0.9.6 起上传后由用户在「题目范围确认」页自行框选要识别的题目区域（默认整图），服务端仅按确认区域裁出识别副本送模型，原图保持不动。拍摄时请正对纸面并拍全题目与解答；未框进的范围不会被识别。
12. **类似题的联网补充受检索源与页面可见性限制（V0.7.8 方案 B）**：联网检索串用 `site:` 限定学科网/菁优网/组卷网等白名单站点，非白名单结果一律丢弃；命中页面还要抓页抽取标准答案并逐字核验，答案须在页面原文中逐字出现（`verbatim_verified`），否则默认丢弃（`SIMILAR_ONLINE_REQUIRE_ANSWER=1`）；多数题库页答案在登录墙后或由 JS 展开，可能落入 `page_locked` / `no_verifiable_answer`，此时如实返回「未找到合格结果」而不是编答案；推荐结果缓存 24h，联网失败 5 分钟内不重试。
13. **知识标签依赖受控词表**：标签从 156 个规范标签中选取，题库原始标签有 2810 种写法（含物理题库与大量一次性长句），已归一化但仍可能丢失细粒度区分；标签为空的题不进入类似题检索。
14. **AI 步骤阶段由模型标注**：`stage/summary` 为可选字段，旧题库题不批量回填，运行时按「解答」单组展示；`summary` 超长会被截断至 30 字。
15. **错步标记不参与判分**：`wrong_steps` 只影响展示与费曼追问靶点，`overall / primary_label / first_error_step` 不因标记变化。

## 文档

- [费曼追问模板](docs/feynman-templates.md)：T0–T5 模板、槽位与术语闸门
- [题库数据规范](docs/question-bank-data-spec.md)：字段、枚举、命名与批量生成校验规则
- [题库导入说明](docs/题库导入说明.md)：导入流程、字段映射、校验规则、回滚与验收记录
- [V0.9.6 任务清单：去掉 OCR 通道与题目范围确认](docs/v0.9.6-任务清单-去掉OCR通道与题目范围确认.md)：本版可直接执行的改动清单、验收标准与文档更新说明
- [OCR 通道超时排查](docs/ocr-channel-timeout-analysis.md)：PaddleOCR-VL 时延取证（历史文档，V0.9.6 起 OCR 通道已移除）
- [OCR 模型替换验证](docs/ocr-replacement-verification.md)：准确率、性能、风险（历史文档，V0.9.6 起 OCR 模型已移除）
- [V0.4.4 改进落实清单](docs/v0.4.4-改进落实清单.md)：PDF 归档与六项改进逐条对照（含与说明书的差异说明）
- [变更记录](CHANGELOG.md)

## 贡献

欢迎提交 Issue 与 PR。开发约定、提交规范与自检清单见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可证

[MIT](LICENSE) © 2026 错题本 · 费曼融合 contributors
