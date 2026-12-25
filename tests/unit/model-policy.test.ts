import test from 'node:test'
import assert from 'node:assert/strict'
import { env } from '../../apps/server/src/env'
import {
  assertModelPolicy,
  assertSiliconFlowModel,
  isSiliconFlowAllowedModel,
  pickSiliconFlowModel,
  SILICONFLOW_ALLOWED_MODELS,
} from '../../apps/server/src/gateway/policy'
import { resolveRole } from '../../apps/server/src/gateway'
import { embeddingConfigState } from '../../apps/server/src/gateway/embed'

test('模型政策：硅基流动白名单仅 ASR 与 DeepSeek-V4.1-Flash', () => {
  assert.deepEqual([...SILICONFLOW_ALLOWED_MODELS].sort(), [
    'XingChenAGI/XingChenASR-V3.2-Ultra',
    'deepseek-ai/DeepSeek-V4.1-Flash',
  ].sort())
  assert.equal(isSiliconFlowAllowedModel('XingChenAGI/XingChenASR-V3.2-Ultra'), true)
  assert.equal(isSiliconFlowAllowedModel('deepseek-ai/DeepSeek-V4.1-Flash'), true)
  assert.equal(isSiliconFlowAllowedModel('GLM-5.3-Flash'), false)
  assert.equal(isSiliconFlowAllowedModel('glm-5.3-flash'), false)
  assert.equal(isSiliconFlowAllowedModel('BAAI/bge-m3'), false)
})

test('模型政策：禁止通过硅基流动调用 GLM，允许智谱官方端点调用 GLM', () => {
  assert.throws(
    () => assertModelPolicy('https://api.siliconflow.cn/v1', 'GLM-5.3-Flash'),
    (e: any) => e.code === 'MODEL_POLICY_DENIED',
  )
  assert.throws(
    () => assertModelPolicy('https://api.siliconflow.cn/v1', 'glm-5.3-flash'),
    (e: any) => e.code === 'MODEL_POLICY_DENIED',
  )
  assert.doesNotThrow(() => assertModelPolicy('https://api.siliconflow.cn/v1', 'deepseek-ai/DeepSeek-V4.1-Flash'))
  assert.doesNotThrow(() => assertModelPolicy('https://api.siliconflow.cn/v1', 'XingChenAGI/XingChenASR-V3.2-Ultra'))
  assert.doesNotThrow(() => assertModelPolicy('https://open.bigmodel.cn/api/paas/v4', 'GLM-5.3-Flash'))
  assert.throws(() => assertSiliconFlowModel('GLM-5.3-Flash'), (e: any) => e.code === 'MODEL_POLICY_DENIED')
})

test('模型政策：similar_online 非白名单覆盖不生效，回退 DeepSeek', () => {
  const before = env.similar.online.model
  try {
    env.similar.online.model = 'GLM-5.3-Flash'
    assert.equal(resolveRole('similar_online').model, env.siliconflow.modelDeepseek)
    assert.equal(pickSiliconFlowModel('glm-5.3-flash', 'deepseek-ai/DeepSeek-V4.1-Flash'), 'deepseek-ai/DeepSeek-V4.1-Flash')
    env.similar.online.model = 'deepseek-ai/DeepSeek-V4.1-Flash'
    assert.equal(resolveRole('similar_online').model, 'deepseek-ai/DeepSeek-V4.1-Flash')
  } finally {
    env.similar.online.model = before
  }
})

test('模型政策：硅基流动官方端点上的非白名单向量模型停用向量路', () => {
  const emb = env.dual.embedding
  const before = { provider: emb.provider, baseUrl: emb.baseUrl, model: emb.model }
  try {
    Object.assign(emb, {
      provider: 'siliconflow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'BAAI/bge-m3',
    })
    const st = embeddingConfigState()
    assert.equal(st.configured, false)
    assert.match(String(st.reason), /硅基流动仅允许调用/)
  } finally {
    Object.assign(emb, before)
  }
})
