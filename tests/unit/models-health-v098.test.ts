import test from 'node:test'
import assert from 'node:assert/strict'
import { computeLiveReady, type ProviderHealth } from '../../apps/server/src/gateway'

/** V0.9.8：模型连接自检 live_ready 不再被 ASR（unverified/unconfigured）拖红 */

const provider = (
  role: ProviderHealth['role'],
  status: ProviderHealth['status'],
): ProviderHealth => ({
  role,
  label: role,
  model: 'm',
  configured: status !== 'unconfigured',
  status,
})

const coreOk = (): ProviderHealth[] => [
  provider('vision', 'ok'),
  provider('reason', 'ok'),
  provider('feynman', 'ok'),
  provider('feynman_probe', 'ok'),
  provider('direct', 'ok'),
]

test('live 模式：可探活通道全 ok，ASR 为 unverified 时仍算就绪', () => {
  assert.equal(computeLiveReady('live', [...coreOk(), provider('asr', 'unverified')]), true)
})

test('live 模式：ASR 未配置（可选通道）不阻断就绪', () => {
  assert.equal(computeLiveReady('live', [...coreOk(), provider('asr', 'unconfigured')]), true)
})

test('live 模式：ASR 不参与 live_ready 判定', () => {
  assert.equal(computeLiveReady('live', [...coreOk(), provider('asr', 'failed')]), true)
  assert.equal(computeLiveReady('live', coreOk()), true)
})

test('live 模式：任一可探活通道 failed / unconfigured 则不就绪', () => {
  const failedReason = coreOk().map((p) => (p.role === 'reason' ? provider('reason', 'failed') : p))
  assert.equal(computeLiveReady('live', [...failedReason, provider('asr', 'unverified')]), false)
  const missingVision = coreOk().map((p) => (p.role === 'vision' ? provider('vision', 'unconfigured') : p))
  assert.equal(computeLiveReady('live', missingVision), false)
})

test('mock 模式：即使通道全 ok 也不就绪（不把演示伪装成真实模型）', () => {
  assert.equal(computeLiveReady('mock', [...coreOk(), provider('asr', 'unverified')]), false)
  assert.equal(computeLiveReady('mock', []), false)
})
