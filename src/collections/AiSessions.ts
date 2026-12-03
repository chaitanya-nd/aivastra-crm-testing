import type { CollectionConfig, GlobalConfig } from 'payload'
import { isAdmin } from '@/access'

/** Audit trail of the AI page assistant: one row per request (who asked what, what came back, cost, applied?). Written only by /api/av/ai/chat. */
export const AiSessions: CollectionConfig = {
  slug: 'ai-sessions',
  labels: { singular: 'AI request', plural: 'AI requests' },
  admin: {
    group: 'Settings',
    useAsTitle: 'prompt',
    defaultColumns: ['createdAt', 'userEmail', 'prompt', 'model', 'applied', 'costUsd'],
    listSearchableFields: ['prompt', 'userEmail'],
    description: 'Every request made to the AI page assistant. Read-only.',
  },
  access: { read: isAdmin, create: () => false, update: () => false, delete: isAdmin },
  defaultSort: '-createdAt',
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', index: true },
    { name: 'userEmail', type: 'text', label: 'User' },
    { type: 'row', fields: [
      { name: 'collectionSlug', type: 'text', label: 'Collection' },
      { name: 'docId', type: 'text', label: 'Document', index: true },
    ] },
    { name: 'prompt', type: 'textarea' },
    { name: 'reply', type: 'textarea' },
    { name: 'proposal', type: 'json', admin: { description: 'Validated sections / SEO the assistant proposed.' } },
    { name: 'warnings', type: 'json' },
    { name: 'error', type: 'text' },
    { type: 'row', fields: [
      { name: 'provider', type: 'text' },
      { name: 'model', type: 'text' },
    ] },
    { type: 'row', fields: [
      { name: 'inputTokens', type: 'number' },
      { name: 'outputTokens', type: 'number' },
      { name: 'costUsd', type: 'number', label: 'Cost (USD)' },
      { name: 'ms', type: 'number', label: 'Time (ms)' },
    ] },
    { name: 'applied', type: 'checkbox', defaultValue: false, index: true, admin: { description: 'The editor applied this proposal to a draft.' } },
  ],
}

/** Settings → AI assistant. The on/off switch here and AI_ENABLED in the server .env must both be on. */
export const AiSettings: GlobalConfig = {
  slug: 'ai-settings',
  label: 'AI assistant',
  admin: { group: 'Settings', description: 'Chat assistant on the page editor. The server must also have AI_ENABLED=true and an API key.' },
  access: { read: ({ req: { user } }) => Boolean(user), update: isAdmin },
  fields: [
    { name: 'enabled', type: 'checkbox', defaultValue: true, label: 'Show the AI assistant on the page editor', admin: { description: 'Kill switch. Turn off to hide the assistant for everyone immediately.' } },
    { name: 'brandVoice', type: 'textarea', label: 'Brand voice', admin: { description: 'How the copy should sound. e.g. "Confident, plain English, short sentences, speaks to fashion brand owners."' } },
    { name: 'rules', type: 'textarea', label: 'House rules', admin: { description: 'Things the assistant must always or never do. One per line.' } },
  ],
}
