/**
 * AI page assistant — settings read from the environment (server only).
 * Switching provider/model is a config change, nothing else:
 *   AI_PROVIDER=google    + GOOGLE_GENERATIVE_AI_API_KEY  (free tier while we try it)
 *   AI_PROVIDER=anthropic + ANTHROPIC_API_KEY             (final setup)
 */
export type Provider = 'google' | 'anthropic'

const DEFAULT_MODEL: Record<Provider, string> = {
  google: 'gemini-2.5-flash',
  anthropic: 'claude-opus-5-5',
}

/** USD per 1M tokens (input, output) — used for the budget cap and the usage log. Free tier counts as 0. */
const PRICES: Record<string, [number, number]> = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
}

export function aiConfig() {
  const provider: Provider = process.env.AI_PROVIDER === 'anthropic' ? 'anthropic' : 'google'
  const model = (process.env.AI_MODEL || '').trim() || DEFAULT_MODEL[provider]
  const key = provider === 'anthropic' ? process.env.ANTHROPIC_API_KEY : process.env.GOOGLE_GENERATIVE_AI_API_KEY
  return {
    enabled: process.env.AI_ENABLED === 'true',
    provider,
    model,
    hasKey: Boolean(key && key.trim()),
    ratePerHour: Math.max(1, Number(process.env.AI_RATE_PER_USER_PER_HOUR) || 30),
    monthlyBudgetUsd: Number(process.env.AI_MONTHLY_BUDGET_USD) || 0, // 0 = no cap
  }
}

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model]
  if (!p) return 0
  return (inputTokens * p[0] + outputTokens * p[1]) / 1_000_000
}
