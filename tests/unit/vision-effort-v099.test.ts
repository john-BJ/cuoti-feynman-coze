import test from 'node:test'
import assert from 'node:assert/strict'
import { visionEffort } from '../../apps/server/src/env'
import { liveVision, parseVisionOutput, repairModelJson } from '../../apps/server/src/gateway/live'

/**
 * V0.9.9：实拍整页图识别超时（80s MODEL_TIMEOUT）/ 空内容 的根因是
 * 智谱 GLM-5.3-Flash 始终思考且默认 reasoning_effort=max，复杂图把 8000 max_tokens 全烧在 reasoning 上。
 * 修复：视觉请求显式带 reasoning_effort（默认 low，VISION_REASONING_EFFORT 可覆盖 low|high|max）；
 * low 档下模型偶尔把以 > 开头的文本写成 `"text"> …`（缺冒号+引号），补兜底修复 repairModelJson。
 */

test('visionEffort：默认 low，大小写/空格容错，非法值回落默认', () => {
  assert.equal(visionEffort(undefined), 'low')
  assert.equal(visionEffort(''), 'low')
  assert.equal(visionEffort(' LOW '), 'low')
  assert.equal(visionEffort('high'), 'high')
  assert.equal(visionEffort('MAX'), 'max')
  assert.equal(visionEffort('disabled'), 'low')
  assert.equal(visionEffort('thinking-off', 'high'), 'high')
})

test('liveVision：请求体带 reasoning_effort（默认 low）与 8000 输出预算', async () => {
  const originalFetch = globalThis.fetch
  let body: Record<string, unknown> | null = null
  globalThis.fetch = (async (_url: unknown, init?: { body?: unknown }) => {
    body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    const content = JSON.stringify({
      questions: [
        {
          idx: 1,
          bbox: [0, 0, 100, 100],
          stem_text: '已知函数 y=a^x',
          question_type: 'solution',
          steps: [{ idx: 1, text: '由题意得 a=2', latex: 'a=2', bbox: [0, 0, 10, 10], readable: true, conf: 0.9 }],
          removed_marks: [],
        },
      ],
    })
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as unknown as typeof fetch

  try {
    const out = await liveVision({ imageBase64: 'AAAA', mime: 'image/jpeg', timeoutMs: 5000 })
    assert.ok(body, '应当发出了一次模型请求')
    assert.equal(body!.reasoning_effort, 'low')
    assert.equal(body!.max_tokens, 8000)
    assert.equal(body!.temperature, 0)
    assert.equal(out.questions?.length, 1)
    assert.equal(out.questions?.[0].stem_text, '已知函数 y=a^x')
    assert.equal(out.questions?.[0].steps.length, 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('repairModelJson：修复 low 档实测笔误 `"text"> …`（缺冒号+引号）与末尾多余逗号，合法 JSON 不受影响', () => {
  // 取自真实 low 档输出形态：手写文本以 > 开头时被写成 `"text"> 2- 5/(...)`
  const bad =
    '{"questions":[{"idx":1,"stem_text":"已知函数","question_type":"solution","steps":[' +
    '{"idx":1,"text":"> 正常写法","latex":"","bbox":[0,0,10,10],"readable":true,"conf":0.8,"status":"verified"},' +
    '{"idx":10,"text"> 2- 5/(3(2^x+2^{1-x}))","latex":"","bbox":[0,0,10,10],"readable":false,"conf":0.4,"status":"verified"},' +
    ']}]}'
  assert.throws(() => JSON.parse(bad), '原始输出确实不是合法 JSON（复现线上 MODEL_BAD_OUTPUT 的输入）')
  const fixed = repairModelJson(bad)
  const parsed = JSON.parse(fixed) as { questions: { steps: { text: string }[] }[] }
  assert.equal(parsed.questions[0].steps[0].text, '> 正常写法')
  assert.equal(parsed.questions[0].steps[1].text, '> 2- 5/(3(2^x+2^{1-x}))')
  // 端到端走识别输出解析：修复后应能拿到完整步骤
  const out = parseVisionOutput(bad)
  assert.equal(out.questions?.[0].steps.length, 2)
  assert.equal(out.questions?.[0].steps[1].text, '> 2- 5/(3(2^x+2^{1-x}))')
  assert.equal(out.questions?.[0].steps[1].readable, false)
  // 合法 JSON 原样返回，不误伤
  const good = '{"text":"> a","note":"a>b"}'
  assert.equal(repairModelJson(good), good)
})