#!/usr/bin/env bun
// Agent box supervisor. Runs on the always-on box, listens on 127.0.0.1 only.
//
// It starts Claude Code sessions in tmux, one window each, every one signed in to its own Claude
// account (its own CLAUDE_CONFIG_DIR) and given its own hub channel port and token. Hooks and the
// channel report back here; state lives in one SQLite file; changes stream out over a WebSocket.
//
// Admin API (Authorization: Bearer <admin token>, or ?token= on the WebSocket):
//   GET  /board                          live sessions with open permissions and last reply
//   GET  /accounts                       accounts and their sign-in status
//   POST /accounts {name}                add an account (its own sign-in folder)
//   POST /accounts/:name/login {email?}  start a sign-in in tmux window login-<name>
//   POST /sessions {account,name,prompt?,cwd?}   start a session
//   GET  /sessions/:id                   one session with messages, replies, permissions
//   DELETE /sessions/:id                 stop it
//   POST /sessions/:id/message {text,kind?,issue?,expects?}
//   POST /broadcast {text,kind?,expects?}
//   POST /sessions/:id/permission {request_id, behavior: allow|deny}
//   GET  /windows/:name/screen           what the tmux window shows (dialogs that don't relay)
//   POST /windows/:name/keys {text?, key?}
//   GET  /ws                             WebSocket: every board change as JSON
// Internal API (x-session-token: that session's token), used by its hooks and channel:
//   POST /internal/sessions/:id/{hook,reply,permission-request}
import { mkdirSync, existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:net'
import { openDb, type SessionRow } from './db.ts'
import { EXPECTS, KINDS, REPLY_STATES, SUPERVISOR_PORT, SUPERVISOR_URL, parseBody, pick, str } from './shared.ts'
import type { HubReply, PermissionRequest } from './shared.ts'

const HOME = process.env.AGENT_BOX_HOME ?? join(homedir(), '.agent-box')
const WORKDIR = process.env.AGENT_BOX_WORKDIR ?? join(homedir(), 'agents')
const CLAUDE = process.env.CLAUDE_BIN ?? 'claude'
const BUN = process.execPath
const CHANNEL = resolve(import.meta.dir, 'channel.ts')
const TMUX_SESSION = 'agents'
const PORT_RANGE = [8800, 8899] as const
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,30}$/

// Everything the supervisor writes (database, tokens, configs) is readable by this user only.
process.umask(0o077)

for (const d of [HOME, join(HOME, 'accounts'), join(HOME, 'sessions'), WORKDIR]) mkdirSync(d, { recursive: true, mode: 0o700 })

const tokenFile = join(HOME, 'admin-token')
if (!existsSync(tokenFile)) writeFileSync(tokenFile, randomBytes(24).toString('hex') + '\n', { mode: 0o600 })
const ADMIN_TOKEN = readFileSync(tokenFile, 'utf8').trim()

const db = openDb(join(HOME, 'box.db'))

// ---------- helpers ----------

const now = () => new Date().toISOString()
const json = (code: number, body: unknown) =>
  new Response(JSON.stringify(body) + '\n', { status: code, headers: { 'content-type': 'application/json' } })
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
const accountDir = (name: string) => join(HOME, 'accounts', name)

function run(cmd: string[], opts: { env?: Record<string, string>; timeoutMs?: number } = {}) {
  const p = Bun.spawnSync(cmd, { env: { ...process.env, ...opts.env }, timeout: opts.timeoutMs ?? 10_000 })
  return { ok: p.exitCode === 0, out: p.stdout.toString(), err: p.stderr.toString() }
}

function tmuxWindows(): Set<string> {
  const r = run(['tmux', 'list-windows', '-t', TMUX_SESSION, '-F', '#{window_name}'])
  return new Set(r.ok ? r.out.split('\n').filter(Boolean) : [])
}

function ensureTmux() {
  if (!run(['tmux', 'has-session', '-t', TMUX_SESSION]).ok) {
    run(['tmux', 'new-session', '-d', '-s', TMUX_SESSION, '-n', 'home'])
  }
}

function newWindow(name: string, cwd: string, argv: string[]) {
  ensureTmux()
  // With several arguments tmux runs the command directly, with no shell to re-split or expand them.
  const r = run(['tmux', 'new-window', '-d', '-t', `${TMUX_SESSION}:`, '-n', name, '-c', cwd, ...argv])
  if (!r.ok) throw new Error(`tmux new-window failed: ${r.err.trim()}`)
}

async function portFree(port: number): Promise<boolean> {
  return new Promise((ok) => {
    const s = createServer()
    s.once('error', () => ok(false))
    s.listen(port, '127.0.0.1', () => s.close(() => ok(true)))
  })
}

async function allocatePort(): Promise<number> {
  const taken = new Set(db.liveSessions().map((s) => s.port))
  for (let p = PORT_RANGE[0]; p <= PORT_RANGE[1]; p++) if (!taken.has(p) && (await portFree(p))) return p
  throw new Error('no free hub port in 8800-8899')
}

// ---------- live updates ----------

type BoardEvent = { type: string; session_id?: string; [k: string]: unknown }
let server: ReturnType<typeof Bun.serve>
function publish(ev: BoardEvent) {
  server?.publish('board', JSON.stringify({ ...ev, at: now() }))
}

function view(s: SessionRow) {
  const { token: _token, ...rest } = s
  const last = db.replies(s.id, 1)[0] ?? null
  return { ...rest, window: s.id, permissions: db.openPermissions(s.id), last_reply: last }
}

function setState(id: string, patch: Parameters<typeof db.updateSession>[1]) {
  db.updateSession(id, patch)
  const s = db.session(id)
  if (s) publish({ type: 'session', session: view(s) })
}

// On start, any session whose tmux window is gone has ended.
{
  const windows = tmuxWindows()
  for (const s of db.liveSessions()) if (!windows.has(s.id)) db.updateSession(s.id, { state: 'ended' })
}

// ---------- sessions ----------

function hookCommand(id: string, token: string) {
  // Hooks get their event as JSON on stdin; pass it straight through. Never block Claude on us.
  return `curl -s -m 3 -X POST -H 'content-type: application/json' -H 'x-session-token: ${token}' --data-binary @- ${SUPERVISOR_URL}/internal/sessions/${id}/hook >/dev/null 2>&1 || true`
}

async function startSession(body: Record<string, unknown>) {
  const account = str(body.account)
  const name = str(body.name).toLowerCase()
  if (!db.hasAccount(account)) throw new Error(`unknown account "${account}"`)
  if (!NAME_RE.test(name)) throw new Error('name: lowercase letters, digits and dashes, up to 31')
  const id = `${name}-${randomBytes(2).toString('hex')}`
  const port = await allocatePort()
  const token = randomBytes(24).toString('hex')
  const dir = join(HOME, 'sessions', id)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const cwd = str(body.cwd) ? resolve(str(body.cwd)) : join(WORKDIR, id)
  mkdirSync(cwd, { recursive: true })

  const mcpConfig = join(dir, 'mcp.json')
  writeFileSync(
    mcpConfig,
    JSON.stringify({
      mcpServers: {
        hub: {
          command: BUN,
          args: [CHANNEL],
          env: { AGENT_BOX_SESSION: id, AGENT_BOX_SESSION_TOKEN: token, HUB_PORT: String(port), AGENT_BOX_PORT: String(SUPERVISOR_PORT) },
        },
      },
    }),
    { mode: 0o600 },
  )
  const hook = [{ hooks: [{ type: 'command', command: hookCommand(id, token) }] }]
  const settings = join(dir, 'settings.json')
  writeFileSync(
    settings,
    JSON.stringify({
      hooks: {
        SessionStart: hook,
        UserPromptSubmit: hook,
        PreToolUse: [{ matcher: '*', ...hook[0] }],
        PostToolUse: [{ matcher: '*', ...hook[0] }],
        Notification: hook,
        Stop: hook,
        SessionEnd: hook,
      },
    }),
    { mode: 0o600 },
  )

  db.insertSession({ id, name, account, port, token, cwd, state: 'starting' })
  const argv = [
    'env',
    `CLAUDE_CONFIG_DIR=${accountDir(account)}`,
    CLAUDE,
    '--name',
    name,
    '--permission-mode',
    'auto',
    '--mcp-config',
    mcpConfig,
    '--settings',
    settings,
    '--dangerously-load-development-channels',
    'server:hub',
  ]
  const prompt = str(body.prompt)
  if (prompt) argv.push(prompt)
  try {
    newWindow(id, cwd, argv)
  } catch (err) {
    db.updateSession(id, { state: 'ended', last_notice: (err as Error).message })
    throw err
  }
  const s = db.session(id)!
  publish({ type: 'session', session: view(s) })
  return view(s)
}

async function toChannel(s: SessionRow, path: string, body: unknown) {
  const res = await fetch(`http://127.0.0.1:${s.port}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${s.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(3000),
  }).catch((err) => {
    throw new Error(`session ${s.id} channel not reachable on ${s.port}: ${(err as Error).message}`)
  })
  const out = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) throw new Error(`channel answered ${res.status}: ${JSON.stringify(out)}`)
  return out
}

// What a message of each kind asks back, unless the sender says otherwise.
const DEFAULT_EXPECTS = { status: 'status', question: 'answer', task: 'ack', fyi: 'none', stop: 'ack' } as const

async function sendMessage(s: SessionRow, body: Record<string, unknown>) {
  const text = str(body.text)
  if (!text) throw new Error('text is required')
  const msg = {
    msg_id: randomBytes(4).toString('hex'),
    session_id: s.id,
    // The admin API is staff only (the console signs people in), so its messages are instructions.
    // The console passes the signed-in person's GitHub login; the box CLI is Paul at the box.
    from: str(body.from, 'paul'),
    trust: 'staff' as const,
    kind: pick(body.kind, KINDS, 'question'),
    issue: str(body.issue, 'none'),
    expects: pick(body.expects, EXPECTS, DEFAULT_EXPECTS[pick(body.kind, KINDS, 'question')]),
    text,
  }
  await toChannel(s, '/send', msg)
  db.insertMessage(msg)
  publish({ type: 'message', session_id: s.id, message: msg })
  return msg
}

// ---------- hooks ----------

function onHook(s: SessionRow, h: Record<string, unknown>) {
  const event = str(h.hook_event_name)
  // Keep the log small and free of tool inputs, which can hold file contents or secrets.
  db.logEvent(s.id, event || 'unknown', {
    tool_name: h.tool_name,
    notification_type: h.notification_type,
    message: typeof h.message === 'string' ? h.message.slice(0, 300) : undefined,
  })
  switch (event) {
    case 'SessionStart':
      return setState(s.id, { state: 'idle', claude_session_id: str(h.session_id) || null })
    case 'UserPromptSubmit':
      return setState(s.id, { state: 'working' })
    case 'PreToolUse':
    case 'PostToolUse':
      // A tool running means any open prompt was answered, here or at the terminal.
      db.closeOpenPermissions(s.id)
      return setState(s.id, { state: 'working', last_tool: str(h.tool_name) || null })
    case 'Notification': {
      const type = str(h.notification_type)
      const message = str(h.message)
      if (type === 'permission_prompt' || /permission/i.test(message)) {
        return setState(s.id, { state: 'waiting_permission', last_notice: message || null })
      }
      if (type === 'idle_prompt') return setState(s.id, { state: 'idle', last_notice: message || null })
      return setState(s.id, { last_notice: message || null })
    }
    case 'Stop':
      db.closeOpenPermissions(s.id)
      return setState(s.id, { state: 'idle' })
    case 'SessionEnd':
      db.closeOpenPermissions(s.id)
      return setState(s.id, { state: 'ended' })
  }
}

// ---------- accounts ----------

function accountStatus(name: string) {
  const r = run([CLAUDE, 'auth', 'status', '--json'], { env: { CLAUDE_CONFIG_DIR: accountDir(name) }, timeoutMs: 15_000 })
  try {
    const j = JSON.parse(r.out) as Record<string, unknown>
    for (const k of Object.keys(j)) if (/token|secret|key/i.test(k)) delete j[k]
    return j
  } catch {
    return { loggedIn: false, error: (r.err || r.out).trim().slice(0, 200) }
  }
}

// ---------- HTTP ----------

const routes: [string, RegExp, (m: RegExpMatchArray, req: Request) => Promise<Response> | Response][] = [
  ['GET', /^\/board$/, () => json(200, { sessions: db.liveSessions().map(view) })],
  ['GET', /^\/accounts$/, () => json(200, { accounts: db.accounts().map((a) => ({ ...a, status: accountStatus(a.name) })) })],
  [
    'POST',
    /^\/accounts$/,
    async (_m, req) => {
      const name = str((parseBody(await req.text())).name).toLowerCase()
      if (!NAME_RE.test(name)) return json(400, { error: 'name: lowercase letters, digits and dashes' })
      mkdirSync(accountDir(name), { recursive: true, mode: 0o700 })
      chmodSync(accountDir(name), 0o700)
      db.addAccount(name)
      return json(200, { account: name, dir: accountDir(name) })
    },
  ],
  [
    'POST',
    /^\/accounts\/([a-z0-9-]+)\/login$/,
    async (m, req) => {
      const name = m[1]
      if (!db.hasAccount(name)) return json(404, { error: 'unknown account' })
      const email = str((parseBody(await req.text())).email)
      const win = `login-${name}`
      if (tmuxWindows().has(win)) run(['tmux', 'kill-window', '-t', `${TMUX_SESSION}:${win}`])
      const argv = ['env', `CLAUDE_CONFIG_DIR=${accountDir(name)}`, CLAUDE, 'auth', 'login', '--claudeai']
      if (email) argv.push('--email', email)
      newWindow(win, HOME, argv)
      return json(200, { window: win, next: `GET /windows/${win}/screen for the sign-in link, then POST /windows/${win}/keys {"text":"<code>","key":"Enter"}` })
    },
  ],
  ['POST', /^\/sessions$/, async (_m, req) => json(200, { session: await startSession(parseBody(await req.text())) })],
  [
    'GET',
    /^\/sessions\/([a-z0-9-]+)$/,
    (m) => {
      const s = db.session(m[1])
      if (!s) return json(404, { error: 'unknown session' })
      return json(200, { session: view(s), messages: db.messages(s.id), replies: db.replies(s.id) })
    },
  ],
  [
    'DELETE',
    /^\/sessions\/([a-z0-9-]+)$/,
    (m) => {
      const s = db.session(m[1])
      if (!s) return json(404, { error: 'unknown session' })
      run(['tmux', 'kill-window', '-t', `${TMUX_SESSION}:${s.id}`])
      db.closeOpenPermissions(s.id)
      setState(s.id, { state: 'ended' })
      return json(200, { ended: s.id })
    },
  ],
  [
    'POST',
    /^\/sessions\/([a-z0-9-]+)\/message$/,
    async (m, req) => {
      const s = db.session(m[1])
      if (!s || s.state === 'ended') return json(404, { error: 'no live session with that id' })
      return json(200, { sent: await sendMessage(s, parseBody(await req.text())) })
    },
  ],
  [
    'POST',
    /^\/broadcast$/,
    async (_m, req) => {
      const body = parseBody(await req.text())
      const results = await Promise.all(
        db.liveSessions().map((s) =>
          sendMessage(s, body).then(
            (msg) => ({ session: s.id, msg_id: msg.msg_id }),
            (err) => ({ session: s.id, error: (err as Error).message }),
          ),
        ),
      )
      return json(200, { results })
    },
  ],
  [
    'POST',
    /^\/sessions\/([a-z0-9-]+)\/permission$/,
    async (m, req) => {
      const s = db.session(m[1])
      if (!s || s.state === 'ended') return json(404, { error: 'no live session with that id' })
      const body = parseBody(await req.text())
      const request_id = str(body.request_id).toLowerCase()
      const behavior = body.behavior === 'allow' ? 'allow' : body.behavior === 'deny' ? 'deny' : null
      if (!behavior) return json(400, { error: 'behavior must be allow or deny' })
      if (!db.openPermissions(s.id).some((p) => p.request_id === request_id)) {
        return json(409, { error: 'no open permission prompt with that request_id' })
      }
      await toChannel(s, '/permission', { request_id, behavior })
      db.decidePermission(s.id, request_id, behavior)
      setState(s.id, { state: behavior === 'allow' ? 'working' : 'idle' })
      return json(200, { decided: { request_id, behavior } })
    },
  ],
  [
    'GET',
    /^\/windows\/([a-z0-9-]+)\/screen$/,
    (m) => {
      const r = run(['tmux', 'capture-pane', '-p', '-J', '-t', `${TMUX_SESSION}:${m[1]}`, '-S', '-60'])
      return r.ok ? json(200, { window: m[1], screen: r.out }) : json(404, { error: 'no such window' })
    },
  ],
  [
    'POST',
    /^\/windows\/([a-z0-9-]+)\/keys$/,
    async (m, req) => {
      const body = parseBody(await req.text())
      const target = `${TMUX_SESSION}:${m[1]}`
      const KEYS = new Set(['Enter', 'Escape', 'Up', 'Down', 'Left', 'Right', 'Tab', 'BTab', 'C-c', '1', '2', '3', 'y', 'n'])
      const text = typeof body.text === 'string' ? body.text : ''
      const key = str(body.key)
      if (key && !KEYS.has(key)) return json(400, { error: `key must be one of ${[...KEYS].join(' ')}` })
      if (!text && !key) return json(400, { error: 'text or key is required' })
      if (text && !run(['tmux', 'send-keys', '-t', target, '-l', text]).ok) return json(404, { error: 'no such window' })
      if (key && !run(['tmux', 'send-keys', '-t', target, key]).ok) return json(404, { error: 'no such window' })
      return json(200, { sent: { text: text ? `${text.length} characters` : undefined, key: key || undefined } })
    },
  ],
]

const internal: Record<string, (s: SessionRow, body: Record<string, unknown>) => Response> = {
  hook: (s, body) => {
    onHook(s, body)
    return json(200, { ok: true })
  },
  reply: (s, body) => {
    const reply: HubReply = {
      at: str(body.at, now()),
      msg_id: str(body.msg_id, 'none'),
      state: pick(body.state, REPLY_STATES, 'working'),
      answer: str(body.answer),
      issue: str(body.issue, 'none'),
      branch: str(body.branch, 'none'),
      blocker: str(body.blocker),
      next: str(body.next),
    }
    db.insertReply(s.id, reply)
    publish({ type: 'reply', session_id: s.id, reply })
    return json(200, { ok: true })
  },
  'permission-request': (s, body) => {
    const p: PermissionRequest = {
      request_id: str(body.request_id).toLowerCase(),
      tool_name: str(body.tool_name),
      description: str(body.description),
      input_preview: str(body.input_preview),
      at: str(body.at, now()),
    }
    db.insertPermission(s.id, p)
    setState(s.id, { state: 'waiting_permission', last_notice: `${p.tool_name}: ${p.description}` })
    publish({ type: 'permission', session_id: s.id, permission: p })
    return json(200, { ok: true })
  },
}

server = Bun.serve({
  hostname: '127.0.0.1',
  port: SUPERVISOR_PORT,
  async fetch(req, srv) {
    const url = new URL(req.url)
    try {
      const im = url.pathname.match(/^\/internal\/sessions\/([a-z0-9-]+)\/(hook|reply|permission-request)$/)
      if (im && req.method === 'POST') {
        const s = db.session(im[1])
        const tok = req.headers.get('x-session-token') ?? ''
        if (!s || !same(tok, s.token)) return json(401, { error: 'unauthorized' })
        return internal[im[2]](s, parseBody(await req.text()))
      }

      const bearer = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '')
      const authed = same(bearer, ADMIN_TOKEN) || same(url.searchParams.get('token') ?? '', ADMIN_TOKEN)
      if (!authed) return json(401, { error: 'unauthorized' })

      if (url.pathname === '/ws') {
        return srv.upgrade(req) ? undefined : json(400, { error: 'expected a WebSocket upgrade' })
      }
      for (const [method, re, handler] of routes) {
        const m = url.pathname.match(re)
        if (m && req.method === method) return await handler(m, req)
      }
      return json(404, { error: 'not found' })
    } catch (err) {
      return json(400, { error: (err as Error).message })
    }
  },
  websocket: {
    open(ws) {
      ws.subscribe('board')
      ws.send(JSON.stringify({ type: 'hello', sessions: db.liveSessions().map(view), at: now() }))
    },
    message() {},
  },
})

console.log(`agent-box supervisor on ${SUPERVISOR_URL} (data ${HOME}, admin token in ${tokenFile})`)
