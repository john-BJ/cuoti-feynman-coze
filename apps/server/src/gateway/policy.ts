import { ApiError } from '../lib/errors'

/**
 * 模型调用合规口径（唯一事实来源，3 站一致）：
 * - 硅基流动 API 仅可调用 XingChenAGI/XingChenASR-V3.2-Ultra（ASR）与
 *   deepseek-ai/DeepSeek-V4.1-Flash；禁止通过硅基流动调用 GLM-5.3 / GLM-5.3-Flash；
 * - GLM-5.3-Flash 仅可通过智谱官方平台 API 调用。
 */
export const SILICONFLOW_ALLOWED_MODELS = [
  'XingChenAGI/XingChenASR-V3.2-Ultra',
  'deepseek-ai/DeepSeek-V4.1-Flash',
] as const

export function isSiliconFlowAllowedModel(model: string): boolean {
  return (SILICONFLOW_ALLOWED_MODELS as readonly string[]).includes(String(model ?? '').trim())
}

/** 是否为硅基流动端点（官方域名或包含 siliconflow 的地址） */
export function isSiliconFlowEndpoint(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase()
    return host === 'api.siliconflow.cn' || host.endsWith('.siliconflow.cn') || host.includes('siliconflow')
  } catch {
    return false
  }
}

/** 硅基流动调用白名单校验（不看 baseUrl，按供应商语义直接拦截） */
export function assertSiliconFlowModel(model: string): void {
  if (!isSiliconFlowAllowedModel(model)) {
    throw new ApiError(
      403,
      'MODEL_POLICY_DENIED',
      '模型路由被策略拒绝',
      `硅基流动仅允许调用 XingChenAGI/XingChenASR-V3.2-Ultra 与 deepseek-ai/DeepSeek-V4.1-Flash，已拦截模型 ${model}`,
    )
  }
}

/** 发请求前按实际端点校验：硅基流动端点只允许白名单模型（避免 GLM 等经硅基流动发出） */
export function assertModelPolicy(baseUrl: string, model: string): void {
  const m = String(model ?? '').trim()
  if (isSiliconFlowEndpoint(baseUrl) && !isSiliconFlowAllowedModel(m)) {
    throw new ApiError(
      403,
      'MODEL_POLICY_DENIED',
      '模型路由被策略拒绝',
      `硅基流动仅允许调用 XingChenAGI/XingChenASR-V3.2-Ultra 与 deepseek-ai/DeepSeek-V4.1-Flash，已拦截模型 ${m}`,
    )
  }
  if (/glm/i.test(m) && isSiliconFlowEndpoint(baseUrl)) {
    throw new ApiError(403, 'MODEL_POLICY_DENIED', '模型路由被策略拒绝', 'GLM-5.3-Flash 仅可通过智谱官方平台 API 调用')
  }
}

/** similar_online 等可覆盖模型：非白名单覆盖项一律回退到默认 DeepSeek 模型 */
export function pickSiliconFlowModel(override: string | undefined, fallback: string): string {
  const m = String(override ?? '').trim()
  return m && isSiliconFlowAllowedModel(m) ? m : fallback
}
