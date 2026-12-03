import Anthropic from '@anthropic-ai/sdk'
import { aiConfig } from './config'

export type ChatTurn = { role: 'user' | 'assistant'; content: string }
export type Generation = { text: string; inputTokens: number; outputTokens: number; model: string }

export class AiError extends Error {
  constructor(message: string, public status = 502) {
    super(message)
  }
}

/**
 * One request to the configured model. `system` is stable (cached on Claude), `turns` is the chat.
 * The model is asked to answer with a single JSON object; parsing/validation happens in the caller.
 */
export async function generate(system: string, turns: ChatTurn[]): Promise<Generation> {
  const cfg = aiConfig()
  if (!cfg.hasKey) throw new AiError(`No API key set for ${cfg.provider}. Add it to the server .env.`, 503)
  return cfg.provider === 'anthropic' ? claude(cfg.model, system, turns) : gemini(cfg.model, system, turns)
}

let client: Anthropic | null = null

async function claude(model: string, system: string, turns: ChatTurn[]): Promise<Generation> {
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2 })
  try {
    const res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: turns.map((t) => ({ role: t.role, content: t.content })),
    })
    if (res.stop_reason === 'refusal') throw new AiError('The model declined this request. Try rephrasing it.', 422)
    if (res.stop_reason === 'max_tokens') throw new AiError('The answer was too long. Ask for fewer sections at a time.', 422)
    const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
    const u = res.usage
    return {
      text,
      inputTokens: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
      outputTokens: u.output_tokens || 0,
      model: res.model || model,
    }
  } catch (e) {
    if (e instanceof AiError) throw e
    if (e instanceof Anthropic.AuthenticationError) throw new AiError('The Anthropic API key was rejected.', 503)
    if (e instanceof Anthropic.RateLimitError) throw new AiError('The AI provider is rate limiting us. Try again in a minute.', 429)
    if (e instanceof Anthropic.APIError) throw new AiError(`AI provider error (${e.status}).`, 502)
    throw new AiError('Could not reach the AI provider.', 502)
  }
}

async function gemini(model: string, system: string, turns: ChatTurn[]): Promise<Generation> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GOOGLE_GENERATIVE_AI_API_KEY || '' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] })),
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 16000 },
      }),
      signal: AbortSignal.timeout(120_000),
    })
  } catch {
    throw new AiError('Could not reach the AI provider.', 502)
  }
  const data: any = await res.json().catch(() => ({}))
  if (res.status === 429) throw new AiError('Free-tier limit reached for now. Try again in a minute.', 429)
  if (res.status === 400 || res.status === 403) throw new AiError(`Gemini rejected the request: ${data?.error?.message || res.statusText}`, 503)
  if (!res.ok) throw new AiError(`AI provider error (${res.status}).`, 502)
  const cand = data?.candidates?.[0]
  if (!cand || cand.finishReason === 'SAFETY') throw new AiError('The model declined this request. Try rephrasing it.', 422)
  if (cand.finishReason === 'MAX_TOKENS') throw new AiError('The answer was too long. Ask for fewer sections at a time.', 422)
  const text = (cand.content?.parts || []).map((p: any) => p.text || '').join('')
  return {
    text,
    inputTokens: data?.usageMetadata?.promptTokenCount || 0,
    outputTokens: data?.usageMetadata?.candidatesTokenCount || 0,
    model,
  }
}

/** Pull the first JSON object out of a model answer (tolerates ```json fences and stray prose). */
export function parseJsonObject(text: string): any {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  try {
    return JSON.parse(t)
  } catch {
    const a = t.indexOf('{')
    const b = t.lastIndexOf('}')
    if (a >= 0 && b > a) {
      try { return JSON.parse(t.slice(a, b + 1)) } catch { /* fall through */ }
    }
  }
  throw new AiError('The model did not return a usable answer. Try again.', 502)
}
