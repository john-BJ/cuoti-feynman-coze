import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const here = path.dirname(fileURLToPath(import.meta.url))
const compiled = path.basename(here) === 'dist' && fs.existsSync(path.join(here, '..', 'package.json'))
export const SERVER_ROOT = path.resolve(here, '..')
// 源码态：apps/server/src → 仓库根；编译态：build/server/dist → build/server
export const APP_ROOT = compiled ? SERVER_ROOT : path.resolve(here, '../../..')

// 扣子编程托管适配：平台通过 COZE_WORKSPACE_PATH 给出项目根（开发态 /workspace/project，生产态 /opt/bytefaas）。
// 可写数据与静态资源统一以 WORKSPACE_ROOT 解析；本地运行时退化为 APP_ROOT，行为不变。
const cozeWorkspaceRaw = (process.env.COZE_WORKSPACE_PATH ?? '').trim()
export const COZE_HOSTED = Boolean(cozeWorkspaceRaw)
export const WORKSPACE_ROOT = cozeWorkspaceRaw ? path.resolve(cozeWorkspaceRaw) : APP_ROOT

// 密钥只从服务端 .env / 环境变量读取，禁止出现在前端与日志（§2.2 / §10.1）
dotenv.config({ path: path.join(APP_ROOT, '.env') })
if (WORKSPACE_ROOT !== APP_ROOT) dotenv.config({ path: path.join(WORKSPACE_ROOT, '.env') })

function firstExistingDir(candidates: string[], fallback: string): string {
  return candidates.find((p) => fs.existsSync(p)) ?? fallback
}

function str(v: string | undefined, fallback = ''): string {
  return (v ?? fallback).trim()
}

function normalizeBase(v: string): string {
  const t = ('/' + v.trim() + '/').replace(/\/+/g, '/')
  return t === '/' ? '/' : t.replace(/\/$/, '')
}

/**
 * 扣子公网 HTTP 无数据交互 90 秒会断连。云托管下把模型单次超时封顶到 80 秒，
 * 让应用先返回可读的超时错误，而不是被平台网关直接断开；本地行为不变。
 */
const COZE_HTTP_BUDGET_SEC = 80
function timeoutSec(name: string, fallback: number): number {
  const value = Number(str(process.env[name], String(fallback))) || fallback
  const cloudRuntime = COZE_HOSTED || process.env.NODE_ENV === 'production'
  return cloudRuntime ? Math.min(value, COZE_HTTP_BUDGET_SEC) : value
}

export type ReasoningEffort = 'low' | 'high' | 'max'
/** 视觉思考档位解析（V0.9.9）：只认 low/high/max，其余回落默认 low */
export function visionEffort(raw: string | undefined, fallback: ReasoningEffort = 'low'): ReasoningEffort {
  const v = String(raw ?? '').trim().toLowerCase()
  return v === 'low' || v === 'high' || v === 'max' ? v : fallback
}

/** HOSTNAME 仅在显式给出可绑定地址时生效；容器默认主机名不参与。云托管/生产默认 0.0.0.0，本地默认 127.0.0.1 */
function resolveHost(): string {
  const hn = str(process.env.HOSTNAME)
  const bindable = hn === 'localhost' || hn === '::' || hn === '::1' || /^(\d{1,3}\.){3}\d{1,3}$/.test(hn)
  const cloudDefault = COZE_HOSTED || process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'
  return (bindable ? hn : '') || str(process.env.HOST, cloudDefault)
}

function boundedNumber(v: string | undefined, fallback: number, min: number, max: number, integer = false): number {
  const n = Number(str(v, String(fallback)))
  const safe = Number.isFinite(n) ? (integer ? Math.trunc(n) : n) : fallback
  return Math.min(max, Math.max(min, safe))
}

const resolvedDataDir = path.resolve(WORKSPACE_ROOT, str(process.env.DATA_DIR, 'data'))
const rawDualIndexFile = str(process.env.DUAL_INDEX_FILE)
const resolvedDualIndexFile = rawDualIndexFile
  ? path.resolve(WORKSPACE_ROOT, rawDualIndexFile)
  : path.join(resolvedDataDir, 'index', 'dual-retrieval.json')

export const env = {
  port: Number(str(process.env.PORT, '8790')) || 8790,
  host: resolveHost(),
  basePath: normalizeBase(str(process.env.BASE_PATH, '/')),
  dataDir: resolvedDataDir,
  jwtSecret: str(process.env.JWT_SECRET) || 'dev-only-insecure-secret-please-change',
  providerMode: (str(process.env.PROVIDER_MODE, 'auto') || 'auto') as 'auto' | 'mock' | 'live',
  llmTimeoutSec: timeoutSec('LLM_TIMEOUT_SEC', 120),
  /** 视觉单次超时（秒）：默认 90，可用 VISION_TIMEOUT_SEC 覆盖；扣子云托管封顶 80。V0.9.6 起识别只有视觉单通道，不再有 OCR 通道超时 */
  visionTimeoutSec: timeoutSec('VISION_TIMEOUT_SEC', 90),
  /**
   * 视觉大模型思考档位（V0.9.9）：智谱 GLM-5.3-Flash 始终开启思考（不支持 disabled），且默认 reasoning_effort=max。
   * 复杂实拍图（整页印刷题干 + 多行手写）在 max 档会把 8000 max_tokens 全烧在 reasoning 上（reasoning_tokens=8000、
   * content 为空、单次 110s+），表现为扣子 80s MODEL_TIMEOUT / 自托管空内容。识别只需按 schema 逐字转写，
   * 默认走 low（实测约 16s 返回完整 JSON）；可用 VISION_REASONING_EFFORT=low|high|max 覆盖。
   */
  visionReasoningEffort: visionEffort(process.env.VISION_REASONING_EFFORT, 'low'),
  // 真题仅作来源标记，允许调用模型（BUG-15）
  modelExamPolicy: str(process.env.MODEL_EXAM_POLICY, 'allow'),

  /**
   * 模型路由（唯一事实来源，gateway/index.ts 的 resolveRole 读取）：
   * - 照片识别（仅 vision 单通道视觉大模型；V0.9.6 起不再有 OCR 模型/OCR 通道）→ 智谱 GLM-5.3-Flash
   * - 其余文本/推理场景 → 硅基流动 DeepSeek-V4.1-Flash
   * - ASR 语音转写保留专用音频模型（DeepSeek 为文本模型，不能转写音频）
   */
  siliconflow: {
    baseUrl: str(process.env.SILICONFLOW_BASE_URL, 'https://api.siliconflow.cn/v1'),
    keyDeepseek: str(process.env.SILICONFLOW_KEY_DEEPSEEK),
    keyAsr: str(process.env.SILICONFLOW_KEY_ASR),
    modelDeepseek: str(process.env.MODEL_DEEPSEEK, 'deepseek-ai/DeepSeek-V4.1-Flash'),
    modelAsr: str(process.env.MODEL_ASR, 'XingChenAGI/XingChenASR-V3.2-Ultra'),
  },
  zhipu: {
    baseUrl: str(process.env.ZHIPU_BASE_URL, 'https://open.bigmodel.cn/api/paas/v4'),
    keyGlm: str(process.env.ZHIPU_KEY_GLM),
    modelGlm: str(process.env.MODEL_GLM, 'GLM-5.3-Flash'),
  },
  feynmanTemplateVersion: str(process.env.FEYNMAN_TEMPLATE_VERSION, 'feynman-tpl-2.0.0'),
  pdfTemplateVersion: 'tpl-1.0.0',
  pdfRenderVersion: 'pdf-render-1.0.0',
  /** PDF 渲染方式：chrome=本机 Chrome/Edge 出真 PDF；html=只产可打印 HTML（降级）。云托管默认 html（容器无浏览器，缺失时也会自动降级） */
  pdfRenderer: (str(process.env.PDF_RENDERER, COZE_HOSTED ? 'html' : 'chrome') || 'chrome') === 'html' ? ('html' as const) : ('chrome' as const),
  /** 显式指定浏览器可执行文件；为空时按常见安装位置探测 */
  pdfChromePath: str(process.env.PDF_CHROME_PATH),
  /** PDF 正文字体族：缺字体时中文会变方框，Windows/macOS 默认值已覆盖 */
  pdfFontFamily: str(process.env.PDF_FONT_FAMILY, '"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif'),
  /** 单次渲染超时（秒） */
  pdfTimeoutSec: Number(str(process.env.PDF_TIMEOUT_SEC, '30')) || 30,
  /** 单份合订最多题数 */
  pdfMaxItems: Number(str(process.env.PDF_MAX_ITEMS, '50')) || 50,
  /** 每人每小时生成次数上限（防止反复点按钮把内存打满） */
  pdfQuotaPerHour: Number(str(process.env.PDF_QUOTA_PER_HOUR, '10')) || 10,
  /** 是否内嵌学生原图缩略图：体积换可读性，默认开 */
  pdfIncludeImages: str(process.env.PDF_INCLUDE_IMAGES, '1') !== '0',

  /* ---------------- 用户协议（登录勾选同意，版本变化要求重新同意） ---------------- */
  termsVersion: str(process.env.TERMS_VERSION, 'v1'),
  /** 协议生效日期（展示用，需与法务文本一致） */
  termsEffectiveAt: str(process.env.TERMS_EFFECTIVE_AT, '2026-12-11'),
  /** 协议展示用的运营主体；未配置时页面显式标注"待确认" */
  termsOperator: str(process.env.TERMS_OPERATOR),
  /** 协议正文目录：<APP_ROOT 或 WORKSPACE_ROOT>/docs/legal（逐级探测，兼容独立包与扣子托管目录布局） */
  termsDir: firstExistingDir(
    [
      path.resolve(WORKSPACE_ROOT, str(process.env.TERMS_DIR, 'docs/legal')),
      path.resolve(APP_ROOT, str(process.env.TERMS_DIR, 'docs/legal')),
      path.resolve(SERVER_ROOT, 'docs/legal'),
    ],
    path.resolve(APP_ROOT, str(process.env.TERMS_DIR, 'docs/legal')),
  ),

  /* ---------------- 题库定位阈值 ---------------- */
  /** 相似度命中的候选间距下限：top1-top2 小于该值视为"疑似命中"，不自动复用标准解 */
  locateMargin: Number(str(process.env.LOCATE_MARGIN, '0.08')) || 0.08,
  /** 高于该相似度视为强命中（同模板换数字的误命中主要出现在中段区间） */
  locateHighScore: Number(str(process.env.LOCATE_HIGH_SCORE, '0.85')) || 0.85,

  /* ---------------- 双路检索互校（题库指纹 + 向量召回；扣子只读/临时盘自动降级） ---------------- */
  dual: {
    mode: (str(process.env.DUAL_RETRIEVAL, 'auto') || 'auto') as 'auto' | 'off',
    hostedDisabled: false,
    embedding: {
      provider: (str(process.env.EMBEDDING_PROVIDER, 'siliconflow') || 'siliconflow') as 'siliconflow' | 'none',
      baseUrl: str(process.env.EMBEDDING_BASE_URL) || str(process.env.SILICONFLOW_BASE_URL, 'https://api.siliconflow.cn/v1'),
      key: str(process.env.EMBEDDING_KEY) || str(process.env.SILICONFLOW_KEY_DEEPSEEK),
      model: str(process.env.MODEL_EMBEDDING, 'BAAI/bge-m3') || 'BAAI/bge-m3',
      timeoutSec: boundedNumber(process.env.EMBEDDING_TIMEOUT_SEC, 15, 1, 120),
      batchSize: boundedNumber(process.env.EMBEDDING_BATCH_SIZE, 32, 1, 64, true),
      vectorTopK: boundedNumber(process.env.VECTOR_TOP_K, 5, 3, 20, true),
      hitThreshold: boundedNumber(process.env.VECTOR_HIT_THRESHOLD, 0.8, 0, 1),
      margin: boundedNumber(process.env.VECTOR_MARGIN, 0.03, 0, 1),
      indexFile: resolvedDualIndexFile,
    },
  },

  /* ---------------- 联网检索（未配置时显式降级，不伪造来源） ---------------- */
  search: {
    /** none=未接入；searxng=自建 SearXNG JSON 接口；bing=Bing Web Search v7 */
    provider: (str(process.env.SEARCH_PROVIDER, 'none') || 'none') as 'none' | 'searxng' | 'bing',
    baseUrl: str(process.env.SEARCH_BASE_URL, 'https://api.bing.microsoft.com/v7.0/search'),
    key: str(process.env.SEARCH_KEY),
    timeoutSec: Number(str(process.env.SEARCH_TIMEOUT_SEC, '8')) || 8,
    maxResults: Number(str(process.env.SEARCH_MAX_RESULTS, '5')) || 5,
  },
  /** 解题自检（第二遍验算修订）：默认开启，可用 REASON_SELF_CHECK=0 关闭 */
  reasonSelfCheck: str(process.env.REASON_SELF_CHECK, '1') !== '0',

  /* ---------------- 官方题源（青师帮 / 学科网：检索 + AI 扒取） ---------------- */
  official: {
    /** 总开关：OFFICIAL_SOLUTION=0 关闭识别期预取（不发起任何外网请求） */
    enabled: str(process.env.OFFICIAL_SOLUTION, '1') !== '0',
    /**
     * 检索方式：
     *  html    = 直接抓 Bing 结果页 HTML（默认，无需密钥）
     *  searxng = 自建 SearXNG JSON 接口
     *  bing    = Bing Web Search v7（需 SEARCH_KEY）
     */
    provider: ((): 'html' | 'searxng' | 'bing' | 'none' => {
      const explicit = str(process.env.OFFICIAL_PROVIDER)
      const searchProvider = str(process.env.SEARCH_PROVIDER, 'none') || 'none'
      // 未显式配置时：配了 Bing/SearXNG 就复用（site: 限定更准），否则退回抓结果页 HTML
      if (explicit) return explicit as 'html' | 'searxng' | 'bing' | 'none'
      if (searchProvider === 'bing' || searchProvider === 'searxng') return searchProvider
      return 'html'
    })(),
    /** 结果页地址；html 取搜索引擎页，bing/searxng 取 API 地址 */
    searchBase: str(
      process.env.OFFICIAL_SEARCH_BASE,
      (str(process.env.SEARCH_PROVIDER, 'none') || 'none') === 'searxng'
        ? str(process.env.SEARCH_BASE_URL, '')
        : str(process.env.SEARCH_BASE_URL, 'https://cn.bing.com/search'),
    ),
    /**
     * 只认这些域名（后缀匹配）的页面才算「权威题源」；命中后不允许回落到普通站点。
     * 逗号分隔，顺序即优先级（第 1 个为 P1）。
     */
    sites: str(
      process.env.OFFICIAL_SITES,
      'zxxk.com,jyeoo.com,zujuan.com,21cnjy.com,ks5u.com,zhongkao.com,ixueyi.com,jd100.com,zgkao.com,gaokzx.com,qingshibang.com',
    )
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    /** 单次检索总抓页上限（默认覆盖 10 站每站 1 页） */
    maxPages: Number(str(process.env.OFFICIAL_MAX_PAGES, '10')) || 10,
    /** 单站抓页上限（避免一个高优先级站的 blocked 页耗光全局预算） */
    maxPagesPerSite: Number(str(process.env.OFFICIAL_MAX_PAGES_PER_SITE, '1')) || 1,
    /** 单次检索总预算（毫秒）：超预算即停并写 notice */
    totalBudgetMs: Number(str(process.env.OFFICIAL_TOTAL_BUDGET_MS, '12000')) || 12000,
    /** 检索/抓页超时（秒） */
    timeoutSec: Number(str(process.env.OFFICIAL_TIMEOUT_SEC, '8')) || 8,
    /** 单页正文截断长度（喂给模型的字符数） */
    maxChars: Number(str(process.env.OFFICIAL_MAX_CHARS, '7000')) || 7000,
    /** 官方解答缓存时长（秒）：同一题面不重复抓取 */
    cacheTtlSec: Number(str(process.env.OFFICIAL_CACHE_TTL_SEC, '21600')) || 21600,
    /** 识别期预取最多等多久（毫秒）：确认页/批改触发时不阻塞过久 */
    prefetchWaitMs: Number(str(process.env.OFFICIAL_PREFETCH_WAIT_MS, '1500')) || 1500,
    /** 抓取用的 UA：不少题库站会按 UA 返回不同版本 */
    userAgent: str(
      process.env.OFFICIAL_UA,
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    ),
  },

  /* ---------------- 学生步骤：逻辑分步与逐步判分 ---------------- */
  steps: {
    /** 分步后是否再过一道模型复核（规则分步足够时关闭，省一次调用） */
    segmentAi: str(process.env.STEP_SEGMENT_AI, '0') === '1',
    /** 逐步判分是否启用模型按「上一步→这一步」核验（关闭时只走规则档） */
    auditAi: str(process.env.STEP_AUDIT_AI, '1') !== '0',
    /** 单次判分最多送模型核验多少步（超出部分按规则档标注） */
    auditMaxSteps: Number(str(process.env.STEP_AUDIT_MAX, '12')) || 12,
    /** 一条逻辑步最多合并多少行原始切片（防止整页并成一步） */
    maxLinesPerStep: Number(str(process.env.STEP_MAX_LINES, '6')) || 6,
  },


  /* ---------------- 类似题推荐（T3）与联网补充（T4） ---------------- */
  similar: {
    /** 高置信候选数量下限：不足则触发联网补充（T4 触发条件 C1） */
    minResults: Number(str(process.env.SIMILAR_MIN_RESULTS, '3')) || 3,
    /** 高置信分数线：score ≥ high 且共享 ≥1 个规范标签才算高置信 */
    highScore: Number(str(process.env.SIMILAR_HIGH_SCORE, '0.62')) || 0.62,
    /** top1 与 top2 的最小间距（仅作 confidence_reason 展示与告警，不作硬门槛） */
    margin: Number(str(process.env.SIMILAR_MARGIN, '0.08')) || 0.08,
    /** 默认返回条数上限（接口 limit 最大 10） */
    limit: Number(str(process.env.SIMILAR_LIMIT, '5')) || 5,
    /** 推荐缓存时长（秒） */
    cacheTtlSec: Number(str(process.env.SIMILAR_CACHE_TTL_SEC, '86400')) || 86400,
    /** 是否用模型润色推荐理由（默认关闭：只改文案不改入选） */
    llmReason: str(process.env.SIMILAR_LLM_REASON, '0') === '1',
    /** 手动刷新接口限流：每人每小时次数 */
    refreshQuotaPerHour: Number(str(process.env.SIMILAR_REFRESH_QUOTA_PER_HOUR, '10')) || 10,
    online: {
      /** 总开关：0 = 不触发、不发任何外网请求、不调模型 */
      enabled: str(process.env.SIMILAR_ONLINE, '1') !== '0',
      /** 单次最多补几条联网结果 */
      maxExtra: Number(str(process.env.SIMILAR_ONLINE_MAX, '3')) || 3,
      /** 联网补充总超时（毫秒） */
      timeoutMs: Number(str(process.env.SIMILAR_ONLINE_TIMEOUT_MS, '20000')) || 20000,
      /** 每人每小时最多触发联网补充次数 */
      quotaPerHour: Number(str(process.env.SIMILAR_ONLINE_QUOTA_PER_HOUR, '10')) || 10,
      /** 联网补充所用模型；留空 = MODEL_DEEPSEEK（deepseek-ai/DeepSeek-V4.1-Flash） */
      model: str(process.env.SIMILAR_ONLINE_MODEL, ''),
      /** web 取证方式：auto=有 SEARCH_PROVIDER 用 API，否则抓 Bing 结果页；off=不联网 */
      websearch: (str(process.env.SIMILAR_ONLINE_WEBSEARCH, 'auto') || 'auto') as 'auto' | 'api' | 'html' | 'off',
      /** 失败缓存（秒）：同一题失败后这段时间内不重试联网 */
      failCacheSec: Number(str(process.env.SIMILAR_ONLINE_FAIL_CACHE_SEC, '300')) || 300,
      /** site: 限定使用的白名单站点数（取 AUTHORITATIVE_SITES 优先级前 K 个），默认 3 */
      siteLimit: Math.max(1, Math.min(10, Number(str(process.env.SIMILAR_ONLINE_SITE_LIMIT, '3')) || 3)),
      /** 抽不到可核验答案的联网项是否丢弃（1=丢弃，0=保留但标记未核验），默认 1 */
      requireAnswer: str(process.env.SIMILAR_ONLINE_REQUIRE_ANSWER, '1') === '1',
    },
  },

  /* ---------------- 题库导入（BANK_* / ADMIN_*，见题库导入需求说明 §8.2） ---------------- */
  /**
   * 题库数据文件；默认随代码入库的 assets/bank/questions.json（换机器不再退回演示题）。
   * 部署仍可用 BANK_FILE 指向任意绝对路径；备份/导入/作业日志留在 <DATA_DIR>/bank/。
   */
  bankFile: (() => {
    const configured = str(process.env.BANK_FILE)
    if (configured) return path.resolve(WORKSPACE_ROOT, configured)
    return firstExistingDir(
      [
        path.join(WORKSPACE_ROOT, 'assets', 'bank', 'questions.json'),
        path.join(APP_ROOT, 'assets', 'bank', 'questions.json'),
        path.join(SERVER_ROOT, 'assets', 'bank', 'questions.json'),
      ],
      path.join(APP_ROOT, 'assets', 'bank', 'questions.json'),
    )
  })(),
  /** 导入前快照目录 */
  bankBackupDir: path.resolve(WORKSPACE_ROOT, str(process.env.BANK_BACKUP_DIR, path.join(str(process.env.DATA_DIR, 'data'), 'bank', 'backups'))),
  /** 允许从服务器目录读取导入文件的目录（path 参数只接受该目录下） */
  bankImportDir: path.resolve(WORKSPACE_ROOT, str(process.env.BANK_IMPORT_DIR, path.join(str(process.env.DATA_DIR, 'data'), 'bank', 'inbox'))),
  /** 题图静态目录（figures/*.png） */
  bankFiguresDir: path.resolve(WORKSPACE_ROOT, str(process.env.BANK_FIGURES_DIR, path.join(str(process.env.DATA_DIR, 'data'), 'bank', 'figures'))),
  /** 导入任务与审计日志目录 */
  bankJobDir: path.resolve(WORKSPACE_ROOT, str(process.env.BANK_JOB_DIR, path.join(str(process.env.DATA_DIR, 'data'), 'bank'))),
  /**
   * 单次题库导入上限：扣子部署后单文件上传上限 16MB，云托管默认收到 12MB；
   * 兼容 MAX_IMPORT_MB（扣子样例 / 代码旧口径）与 BANK_MAX_IMPORT_MB（主库 .env.example 口径）。
   */
  bankMaxImportMb: (() => {
    const raw = str(process.env.MAX_IMPORT_MB) || str(process.env.BANK_MAX_IMPORT_MB)
    return Number(raw || (COZE_HOSTED ? '12' : '50')) || (COZE_HOSTED ? 12 : 50)
  })(),
  bankMaxImportCount: Number(str(process.env.MAX_IMPORT_COUNT, '5000')) || 5000,
  bankBackupKeep: Number(str(process.env.BACKUP_KEEP, '10')) || 10,
  /** 管理接口前缀（需求 §9.1 的 <ADMIN_API_PREFIX>） */
  adminApiPrefix: normalizeBase(str(process.env.ADMIN_API_PREFIX, '/api/admin')),
  /** 管理令牌：唯一的管理员闸门；未配置时管理接口 503（需求 §8.3 允许的临时方案） */
  adminToken: str(process.env.ADMIN_TOKEN),
}

/** 照片识别密钥（智谱）+ 文本推理密钥（DeepSeek）齐备才算 live 可用；否则自动降级为 mock，并在 UI 明示 */
export const liveReady = Boolean(env.zhipu.keyGlm && env.siliconflow.keyDeepseek)

export const effectiveMode: 'mock' | 'live' =
  env.providerMode === 'auto' ? (liveReady ? 'live' : 'mock') : env.providerMode

const DEFAULT_JWT = 'dev-only-insecure-secret-please-change'
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEFAULT_JWT)) {
  throw new Error('生产环境必须显式配置 JWT_SECRET（当前为空或使用默认值），拒绝启动')
}

export function ensureDirs() {
  for (const d of ['', 'uploads', 'tasks', 'samples', 'pdf', 'audio', 'batches']) {
    fs.mkdirSync(path.join(env.dataDir, d), { recursive: true })
  }
}

export const UPLOAD_DIR = path.join(env.dataDir, 'uploads')
/** PDF 产物目录：文件名 <pdf_id>.pdf / <pdf_id>.html（降级） */
export function getPdfDir(): string {
  return path.join(env.dataDir, 'pdf')
}
export const PUBLIC_SAMPLE_DIR = path.join(SERVER_ROOT, 'public', 'samples')
