/**
 * V0.9.6 回归：去掉 OCR 通道（单通道视觉大模型）+ 图片上传后的「题目范围确认」
 *
 * 独立启动一个 mock 实例（端口 8896，临时 DATA_DIR），不依赖外部服务或真实模型：
 *  1) /api/meta 的 mode.models 不再含 ocr 角色（仅 vision 等 11 个）；/api/models/health 不含 ocr
 *  2) 样本上传 + 识别（不传 region）→ rec.region.source = 'full'；channel_ocr 为派生兼容字段（stem 非空、formulas 空）；diff 为空
 *  3) 上传 + 带 region 识别 → rec.region = {x,y,w,h,source:'user'}；识别成功（服务端走 sharp 裁剪副本）
 *  4) 非法 region → 400 INVALID_REGION
 *  5) 样本 1 / 样本 5 全流程结论不回归（首错步=1 / 主标签=符号错误；样本 5 全对）
 *  6) 源码扫描：前端不再出现「双通道 / 印刷体与手写同时识别 / 双通道互校」；存在范围确认页与 ranging 阶段
 *
 * 运行：node scripts/qa-v096.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const root = process.cwd()
const dataDir = path.join(root, '.tmp-v096-qa')
fs.rmSync(dataDir, { recursive: true, force: true })
fs.mkdirSync(dataDir, { recursive: true })

const port = 8896
const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'apps/server/src/index.ts'], {
  env: {
    ...process.env,
    PORT: String(port),
    DATA_DIR: dataDir,
    PROVIDER_MODE: 'mock',
    JWT_SECRET: 'test-secret-v096',
    OFFICIAL_SOLUTION: '0',
    STEP_AUDIT_AI: '0',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverLogs = ''
child.stdout.on('data', (d) => (serverLogs += d))
child.stderr.on('data', (d) => (serverLogs += d))

const base = `http://127.0.0.1:${port}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitUp() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${base}/api/health`)
      if (r.ok) return true
    } catch {}
    await sleep(400)
  }
  return false
}

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra })
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' · ' + extra : ''}`)
}
let token = ''
async function j(p, init = {}, auth = true) {
  const headers = {
    ...(init.body && !(init.body instanceof FormData) ? { 'content-type': 'application/json' } : {}),
    ...(auth && token ? { authorization: `Bearer ${token}` } : {}),
  }
  const res = await fetch(`${base}/api${p}`, { ...init, headers })
  let data = null
  try {
    data = await res.json()
  } catch {}
  return { status: res.status, data }
}
async function poll(taskId) {
  for (let i = 0; i < 160; i++) {
    const r = await j(`/tasks/${taskId}`)
    if (r.data?.status === 'succeeded' || r.data?.status === 'failed') return r.data
    await sleep(250)
  }
  return null
}
async function uploadSample(sampleId, file) {
  const buf = await fs.promises.readFile(`apps/server/public/samples/${file}`)
  const form = new FormData()
  form.append('sample_id', sampleId)
  form.append('phash', 'qa-v096-' + sampleId)
  form.append('file', new Blob([buf], { type: 'image/png' }), file)
  return j('/uploads', { method: 'POST', body: form })
}
async function recognize(image_id, region) {
  const body = region === undefined ? { image_id, is_exam_question: false } : { image_id, is_exam_question: false, region }
  const t = await j('/recognize', { method: 'POST', body: JSON.stringify(body) })
  if (t.status !== 200) return { status: t.status, data: t.data }
  const done = await poll(t.data.task_id)
  if (done?.status !== 'succeeded') return { status: 500, data: done }
  const rec = (await j(`/recognitions/${t.data.task_id}`)).data
  return { status: 200, data: rec }
}
async function confirmAndGrade(rec) {
  const steps = rec.channel_vision.steps.map((s, i) => ({ idx: i + 1, text: s.text, latex: s.latex, included: true }))
  const cfm = await j('/solutions/confirm', {
    method: 'POST',
    body: JSON.stringify({ task_id: rec.task_id, steps, student_note: 'qa-v096', edits: [], resolved_conflicts: [] }),
  })
  if (cfm.status !== 200) throw new Error(`confirm ${cfm.status} ${JSON.stringify(cfm.data)}`)
  const g = await j('/grade', { method: 'POST', body: JSON.stringify({ confirm_id: cfm.data.confirm_id }) })
  const gd = await poll(g.data.task_id)
  if (gd?.status !== 'succeeded') throw new Error(`grade failed: ${JSON.stringify(gd?.error)}`)
  return (await j(`/gradings/${g.data.task_id}`)).data
}

try {
  const up = await waitUp()
  check('mock 实例启动', up)
  if (!up) throw new Error('server not up')

  const login = await j('/auth/login', { method: 'POST', body: JSON.stringify({ username: 'demo123', password: 'demo1234' }) }, false)
  check('演示账号登录', login.status === 200)
  token = login.data?.access_token

  /* ---------- 1) 角色/自检 ---------- */
  const meta = await j('/meta')
  const models = meta.data?.mode?.models ?? {}
  check('meta.mode.models 不再含 ocr 角色', !('ocr' in models) && Boolean(models.vision), Object.keys(models).join(','))
  check('meta.mode.models 共 11 个角色（vision + 10 个文本/音频）', Object.keys(models).length === 11, String(Object.keys(models).length))
  const health = await j('/models/health')
  check('models/health 不含 ocr 角色', health.status === 200 && !(health.data?.providers ?? []).some((p) => p.role === 'ocr'), JSON.stringify((health.data?.providers ?? []).map((p) => p.role)))

  /* ---------- 2) 不传 region → 整图 ---------- */
  const up1 = await uploadSample('s1', 's1-exp-compare.png')
  const r1 = await recognize(up1.data.image_id)
  check('样本1 识别成功（单通道 vision）', r1.status === 200 && r1.data.task_id, r1.status === 200 ? '' : JSON.stringify(r1.data))
  check('不传 region → region.source=full', r1.data?.region?.source === 'full', JSON.stringify(r1.data?.region))
  check('识别轨迹无 ocr 调用', Array.isArray(r1.data?.meta?.model_trace) && !r1.data.meta.model_trace.some((t) => t.role === 'ocr'), JSON.stringify((r1.data?.meta?.model_trace ?? []).map((t) => t.role)))
  check('单通道 diff 为空', Array.isArray(r1.data?.diff) && r1.data.diff.length === 0)
  check('兼容字段 channel_ocr.stem 由视觉题干派生', (r1.data?.channel_ocr?.stem?.[0]?.text ?? '').includes('2^{0.3}'), r1.data?.channel_ocr?.stem?.[0]?.text)
  check('兼容字段 channel_ocr.formulas 为空', Array.isArray(r1.data?.channel_ocr?.formulas) && r1.data.channel_ocr.formulas.length === 0)
  check('meta.ocr_conf_avg=0 / ocr_fallback=null / ocr_layout=none', r1.data?.meta?.ocr_conf_avg === 0 && r1.data?.meta?.ocr_fallback === null && r1.data?.meta?.ocr_layout === 'none')
  check('识别结果不再含印刷体/双通道告警', !(r1.data?.meta?.warnings ?? []).some((w) => /印刷体|双通道|版面坐标|占位值/.test(String(w))), JSON.stringify(r1.data?.meta?.warnings))

  /* ---------- 5a) 样本 1 批改结论不回归 ---------- */
  const g1 = await confirmAndGrade(r1.data)
  check('样本1 首错步=1', g1.error_localization?.first_error_step === 1, String(g1.error_localization?.first_error_step))
  check('样本1 主标签=符号错误', g1.error_localization?.primary_label === '符号错误', String(g1.error_localization?.primary_label))

  /* ---------- 3) 带 region 识别 ---------- */
  const region = { x: 0.05, y: 0.08, w: 0.8, h: 0.72 }
  const r1b = await recognize(up1.data.image_id, region)
  check('带 region 识别成功（服务端裁剪副本送模型）', r1b.status === 200 && r1b.data.task_id, r1b.status === 200 ? '' : JSON.stringify(r1b.data))
  const rg = r1b.data?.region ?? {}
  check('region 记录为用户框选', rg.source === 'user' && Math.abs(rg.x - 0.05) < 1e-3 && Math.abs(rg.w - 0.8) < 1e-3, JSON.stringify(rg))

  /* ---------- 4) 非法 region ---------- */
  const bad = await j('/recognize', { method: 'POST', body: JSON.stringify({ image_id: up1.data.image_id, region: { x: 0, y: 0, w: 0.01, h: 0.01 } }) })
  check('过小 region → 400 INVALID_REGION', bad.status === 400 && bad.data?.error?.code === 'INVALID_REGION', `${bad.status} ${bad.data?.error?.code}`)
  const bad2 = await j('/recognize', { method: 'POST', body: JSON.stringify({ image_id: up1.data.image_id, region: { x: 'a', y: 0, w: 0.5, h: 0.5 } }) })
  check('非数字 region → 400 INVALID_REGION', bad2.status === 400 && bad2.data?.error?.code === 'INVALID_REGION', `${bad2.status} ${bad2.data?.error?.code}`)

  /* ---------- 5b) 样本 5 全对不回归 ---------- */
  const up5 = await uploadSample('s5', 's5-log-eval.png')
  const r5 = await recognize(up5.data.image_id, { x: 0, y: 0, w: 0.9, h: 0.9 })
  check('样本5 带 region 识别成功', r5.status === 200, r5.status === 200 ? '' : JSON.stringify(r5.data))
  const g5 = await confirmAndGrade(r5.data)
  check('样本5 overall=correct（不回归）', g5.overall === 'correct', String(g5.overall))

  /* ---------- 6) 前端源码扫描 ---------- */
  const webFiles = []
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name)
      if (ent.isDirectory()) walk(p)
      else if (/\.(tsx?|css)$/.test(p)) webFiles.push(p)
    }
  }
  walk(path.join(root, 'apps/web/src'))
  const legacyWords = ['双通道', '印刷体与手写同时识别', '双通道互校', '手写识别与全量转写']
  const hits = []
  for (const f of webFiles) {
    const src = fs.readFileSync(f, 'utf8')
    const codeLines = src
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l))
      .join('\n')
    for (const w of legacyWords) if (codeLines.includes(w)) hits.push(`${path.relative(root, f)}: ${w}`)
  }
  check('前端用户可见代码不再出现双通道/印刷体旧流程文案', hits.length === 0, hits.join('; '))

  const rangeView = path.join(root, 'apps/web/src/pages/RangeConfirmView.tsx')
  const rangeSrc = fs.existsSync(rangeView) ? fs.readFileSync(rangeView, 'utf8') : ''
  check('存在题目范围确认页 RangeConfirmView.tsx', rangeSrc.includes('确认范围并开始识别') && rangeSrc.includes('data-handle'))
  const flowSrc = fs.readFileSync(path.join(root, 'apps/web/src/store/useFlow.ts'), 'utf8')
  check('useFlow 含 ranging 阶段与 confirmRange', flowSrc.includes("'ranging'") && flowSrc.includes('confirmRange'))
  const appSrc = fs.readFileSync(path.join(root, 'apps/web/src/App.tsx'), 'utf8')
  check('App 渲染 RangeConfirmView', appSrc.includes('<RangeConfirmView'))
} catch (e) {
  console.error('ERR', e)
  check('脚本无异常', false, String(e))
} finally {
  child.kill()
  await sleep(300)
  try {
    fs.rmSync(dataDir, { recursive: true, force: true })
  } catch {}
  const failed = results.filter((r) => !r.ok)
  console.log(`\n合计 ${results.length} 项：通过 ${results.length - failed.length}，失败 ${failed.length}`)
  if (failed.length) {
    console.log('--- server logs tail ---')
    console.log(serverLogs.slice(-2000))
  }
  process.exit(failed.length ? 1 : 0)
}