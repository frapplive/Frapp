// Shared shapes for the agent box: the supervisor, the per-session channel and the CLI.

export const KINDS = ['status', 'question', 'task', 'fyi', 'stop'] as const
export const EXPECTS = ['status', 'answer', 'ack', 'none'] as const
export const REPLY_STATES = ['working', 'blocked', 'waiting_permission', 'done', 'idle'] as const

export type Kind = (typeof KINDS)[number]
export type Expects = (typeof EXPECTS)[number]
export type ReplyState = (typeof REPLY_STATES)[number]

/** What the board shows for a session. Hooks and the channel move it; nothing else does. */
export type SessionState = 'starting' | 'working' | 'idle' | 'waiting_permission' | 'ended'

/** The envelope every hub message carries into a session, as `<channel source="hub" ...>` attributes. */
export interface Envelope {
  msg_id: string
  /** Who sent it: a staff GitHub login, or an agent's session id. */
  from: string
  /** staff = a person signed in to the console (an instruction); agent = another agent (information only). */
  trust: 'staff' | 'agent'
  kind: Kind
  issue: string
  expects: Expects
}

export interface HubReply {
  at: string
  msg_id: string
  state: ReplyState
  answer: string
  issue: string
  branch: string
  blocker?: string
  next: string
}

export interface PermissionRequest {
  request_id: string
  tool_name: string
  description: string
  input_preview: string
  at: string
}

export const SUPERVISOR_PORT = Number(process.env.AGENT_BOX_PORT ?? 8787)
export const SUPERVISOR_URL = `http://127.0.0.1:${SUPERVISOR_PORT}`

export const pick = <T extends readonly string[]>(v: unknown, allowed: T, fallback: T[number]): T[number] =>
  allowed.includes(v as string) ? (v as T[number]) : fallback

export const str = (v: unknown, fallback = ''): string => (typeof v === 'string' && v.trim() ? v.trim() : fallback)

/** Parses a request body: a JSON object, or plain text as `{ text }`. Throws on malformed JSON. */
export function parseBody(raw: string): Record<string, unknown> {
  if (raw.length > 64 * 1024) throw new Error('body over 64 KB')
  const t = raw.trim()
  if (!t) return {}
  if (!t.startsWith('{')) return { text: raw }
  const parsed = JSON.parse(t)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('body must be a JSON object')
  return parsed as Record<string, unknown>
}

/** Reads a node:http request body (Buffer chunks) and parses it. */
export async function readBody(req: AsyncIterable<Buffer | string>): Promise<Record<string, unknown>> {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk.toString()
    if (raw.length > 64 * 1024) throw new Error('body over 64 KB')
  }
  return parseBody(raw)
}
