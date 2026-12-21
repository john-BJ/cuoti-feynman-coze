import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ALL_ROLES, gatewayMode } from '../../apps/server/src/gateway'
import { parseVisionOutput } from '../../apps/server/src/gateway/live'
import { normalizeRegion, createBBoxRemapper } from '../../apps/server/src/lib/image-crop'
import { shouldDirectAnswer } from '../../apps/server/src/modules/direct-answer'
import type { RecognitionRegion } from '../../apps/server/src/types'

const ROOT = process.cwd()

/* ------------------------------ 1. 去掉 OCR 模型 ------------------------------ */

test('V0.9.6：ALL_ROLES / gatewayMode 不再包含 ocr 角色', () => {
  assert.ok(!(ALL_ROLES as string[]).includes('ocr'), `ALL_ROLES=${ALL_ROLES.join(',')}`)
  const mode = gatewayMode()
  assert.equal((mode.models as Record<string, string>).ocr, undefined)
  assert.ok((mode.models as Record<string, string>).vision)
})

test('V0.9.6：源码中不再存在 OCR 模型调用入口（liveOcr / mockOcr / ocr-text / OCR 角色）', () => {
  const srcDir = path.join(ROOT, 'apps/server/src')
  const files: string[] = []
  const walk = (d: string) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name)
      if (ent.isDirectory()) walk(p)
      else if (p.endsWith('.ts')) files.push(p)
    }
  }
  walk(srcDir)
  assert.ok(files.length > 20)
  assert.equal(fs.existsSync(path.join(srcDir, 'modules/ocr-text.ts')), false, 'modules/ocr-text.ts 应已删除')
  const banned = [/liveOcr\b/, /liveOcrFallback\b/, /mockOcr\b/, /OCR_SYSTEM_PROMPT/, /textToOcrOutput/, /ocrTimeoutSec/, /OCR_TIMEOUT_SEC/]
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8')
    for (const rx of banned) {
      // 只允许出现在注释（// 或 * 开头行）中的历史说明；代码行命中即失败
      const codeLines = text
        .split('\n')
        .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
        .join('\n')
      assert.ok(!rx.test(codeLines), `${path.relative(ROOT, f)} 仍包含 ${rx}`)
    }
  }
  const gateway = fs.readFileSync(path.join(srcDir, 'gateway/index.ts'), 'utf8')
  assert.ok(!/'ocr'/.test(gateway), 'gateway/index.ts 不应再声明 ocr 角色')
  assert.ok(!/env\.zhipu\.modelGlm[^\n]*\n?[^\n]*ocr/i.test(gateway))
})

/* ------------------------------ 2. 题目范围归一化 ------------------------------ */

test('normalizeRegion：缺省 / 覆盖整图 → 整图识别', () => {
  for (const input of [undefined, null, { x: 0, y: 0, w: 1, h: 1 }, { x: -0.05, y: -0.05, w: 1.2, h: 1.2 }]) {
    const r = normalizeRegion(input)
    assert.deepEqual(r, { x: 0, y: 0, w: 1, h: 1, source: 'full' })
  }
})

test('normalizeRegion：合法框选 → 保留归一化区域并标 source=user', () => {
  const r = normalizeRegion({ x: 0.05, y: 0.1, w: 0.6, h: 0.5 })
  assert.deepEqual(r, { x: 0.05, y: 0.1, w: 0.6, h: 0.5, source: 'user' })
  // 越界部分被夹掉（0.95+0.2 → 1.0）
  const r2 = normalizeRegion({ x: 0.8, y: 0.6, w: 0.5, h: 0.5 })
  assert.deepEqual(r2, { x: 0.8, y: 0.6, w: 0.2, h: 0.4, source: 'user' })
})

test('normalizeRegion：过小 / 非法输入 → 400 INVALID_REGION', () => {
  const bad: unknown[] = [
    { x: 0, y: 0, w: 0.03, h: 0.5 },
    { x: 0, y: 0, w: 0.5, h: 0.01 },
    { x: 0.97, y: 0.9, w: 0.2, h: 0.2 }, // 越界夹取后仅剩 0.03 宽 → 过小
    { x: 'a', y: 0, w: 0.5, h: 0.5 },
    { x: Number.NaN, y: 0, w: 0.5, h: 0.5 },
    [0.1, 0.1, 0.5, 0.5],
    'region',
    123,
  ]
  for (const b of bad) {
    assert.throws(
      () => normalizeRegion(b),
      (e: any) => e?.status === 400 && e?.code === 'INVALID_REGION',
      JSON.stringify(b),
    )
  }
})

test('createBBoxRemapper：把裁剪副本里的 bbox 映射回整图像素坐标；整图不映射', () => {
  const region: RecognitionRegion = { x: 0.1, y: 0.2, w: 0.5, h: 0.5, source: 'user' }
  // 原图 1000×800 → 区域 500×400，副本 500×400（缩放比 1）
  const map = createBBoxRemapper(region, 1000, 800, 500, 400)
  assert.deepEqual(map([100, 50, 200, 100]), [200, 210, 200, 100])
  assert.equal(map(null), null)
  // 副本被取整（如 333×267）时按比例缩放
  const map2 = createBBoxRemapper(region, 1000, 800, 250, 200)
  assert.deepEqual(map2([100, 50, 200, 100]), [300, 260, 400, 200])
  // 整图：原样返回
  const full: RecognitionRegion = { x: 0, y: 0, w: 1, h: 1, source: 'full' }
  assert.deepEqual(createBBoxRemapper(full, 1000, 800, 1000, 800)([10, 20, 30, 40]), [10, 20, 30, 40])
})

/* ------------------------------ 3. 模型判定「有没有手写」 ------------------------------ */

test('parseVisionOutput：模型判定无手写（steps=[]）的选择题可正常解析并走直答', () => {
  const json = JSON.stringify({
    questions: [
      {
        idx: 1,
        bbox: [10, 20, 500, 200],
        stem_text: '下列说法正确的是（  ）',
        stem_latex: '',
        question_type: 'single_choice',
        options: [
          { key: 'A', text: '甲' },
          { key: 'B', text: '乙' },
        ],
        steps: [],
        removed_marks: [],
      },
    ],
  })
  const v = parseVisionOutput(json)
  assert.equal(v.questions?.length, 1)
  const q = v.questions![0]
  assert.equal(q.question_type, 'single_choice')
  assert.equal(q.steps.length, 0)
  assert.equal(v.stem_text, '下列说法正确的是（  ）')
  assert.equal(shouldDirectAnswer(q), true, '无手写步骤的选择题 → 直接出答案')
})

test('parseVisionOutput：模型同时给出题干 + 手写步骤（单通道）→ 带步骤不直答', () => {
  const json = JSON.stringify({
    questions: [
      {
        idx: 1,
        bbox: [10, 20, 900, 600],
        stem_text: '已知 a=2^{0.3}，b=2^{0.5}，比较 a 与 b 的大小。',
        question_type: 'solution',
        steps: [
          { idx: 1, text: '因为 0.3<0.5，所以 2^{0.3}<2^{0.5}', latex: '2^{0.3}<2^{0.5}', bbox: [60, 300, 400, 60], readable: true, conf: 0.88 },
          { idx: 2, text: '所以 a<b', latex: 'a<b', bbox: [60, 400, 200, 60], readable: false, conf: 0.3 },
        ],
        removed_marks: [],
      },
    ],
  })
  const v = parseVisionOutput(json)
  const q = v.questions![0]
  assert.equal(q.steps.length, 2)
  assert.equal(q.steps[0].status, 'verified')
  assert.equal(q.steps[1].status, 'unreadable')
  assert.equal(shouldDirectAnswer(q), false)
})