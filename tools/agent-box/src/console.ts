#!/usr/bin/env bun
// The console: the web app people use, served from the box behind Caddy.
//
// It is the only part that faces a network. It signs people in (GitHub, limited to an allowlist of
// logins, or a one-time link made at the box), keeps their sessions and an audit log in its own
// SQLite file, and forwards an allowlisted set of calls to the supervisor, which stays on
// 127.0.0.1 with its admin token. The browser never sees that token.
//
//   bun src/console.ts            serve on 127.0.0.1:${CONSOLE_PORT:-8080}
//   bun src/console.ts link <github-login>   print a one-time sign-in link (10 minutes) for that person
//
// Settings (environment):
//   CONSOLE_PORT, CONSOLE_PUBLIC_URL (e.g. https://console.frapp.live; default http://localhost:8080)
//   CONSOLE_ALLOWED_LOGINS         comma-separated GitHub logins allowed in
//   GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET   a GitHub OAuth app whose callback is <public url>/auth/github/callback
import { Database } from 'bun:sqlite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import index from './ui/index.html'
import { SUPERVISOR_URL, parseBody, str } from './shared.ts'

process.umask(0o077)
const HOME = process.env.AGENT_BOX_HOME ?? join(homedir(), '.agent-box')
const PORT = Number(process.env.CONSOLE_PORT ?? 8080)
const PUBLIC_URL = (process.env.CONSOLE_PUBLIC_URL ?? `http://localhost:${PORT}`).replace(/\/$/, '')
const SECURE = PUBLIC_URL.startsWith('https://')
const ALLOWED = new Set(
  (process.env.CONSOLE_ALLOWED_LOGINS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
)
const GH_ID = process.env.GITHUB_CLIENT_ID ?? ''
const GH_SECRET = process.env.GITHUB_CLIENT_SECRET ?? ''
const SESSION_DAYS = 14
const COOKIE = SECURE ? '__Host-console' : 'console'

const db = new Database(join(HOME, 'console.db'), { create: true, strict: true })
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 2000;')
db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (id_hash TEXT PRIMARY KEY, login TEXT NOT NULL, via TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS links (token_hash TEXT PRIMARY KEY, login TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT);
  CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, login TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, ip TEXT NOT NULL);
`)

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const now = () => new Date().toISOString()
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString()

// ---------- one-time link, made at the box ----------
if (process.argv[2] === 'link') {
  // Whoever can run this is at the box, which already means full control of it.
  const login = (process.argv[3] ?? '').toLowerCase()
  if (!/^[a-z0-9-]{1,39}$/.test(login)) {
    console.error('usage: bun src/console.ts link <github-login>')
    process.exit(1)
  }
  const token = randomBytes(24).toString('base64url')
  db.query('INSERT INTO links (token_hash, login, expires_at) VALUES (?, ?, ?)').run(sha(token), login, inMinutes(10))
  console.log(`${PUBLIC_URL}/auth/link/${token}\n(one use, expires in 10 minutes)`)
  process.exit(0)
}

const ADMIN_TOKEN = readFileSync(join(HOME, 'admin-token'), 'utf8').trim()

// ---------- helpers ----------

const json = (code: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body) + '\n', { status: code, headers: { 'content-type': 'application/json', ...headers } })
const redirect = (to: string, headers: Record<string, string> = {}) => new Response(null, { status: 302, headers: { location: to, ...headers } })

function cookie(name: string, value: string, maxAgeSec: number) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${SECURE ? '; Secure' : ''}`
}
function readCookie(req: Request, name: string) {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return v.join('=')
  }
  return ''
}
// Caddy sets X-Forwarded-For; without it (the IAP tunnel) the peer is local.
const clientIp = (req: Request, srv: ReturnType<typeof Bun.serve>) =>
  (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || srv.requestIP(req)?.address || 'unknown'

function startSession(login: string, via: string) {
  const id = randomBytes(32).toString('base64url')
  db.query('INSERT INTO sessions (id_hash, login, via, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
    sha(id),
    login,
    via,
    now(),
    inMinutes(SESSION_DAYS * 24 * 60),
  )
  return cookie(COOKIE, id, SESSION_DAYS * 86400)
}
function whoIs(req: Request): string | null {
  const id = readCookie(req, COOKIE)
  if (!id) return null
  const row = db.query('SELECT login, expires_at FROM sessions WHERE id_hash = ?').get(sha(id)) as { login: string; expires_at: string } | null
  return row && row.expires_at > now() ? row.login : null
}
const audit = (login: string, action: string, target: string, ip: string) =>
  db.query('INSERT INTO audit (at, login, action, target, ip) VALUES (?, ?, ?, ?, ?)').run(now(), login, action, target, ip)

// Sign-in attempts: at most 10 a minute from one address.
const attempts = new Map<string, number[]>()
function limited(ip: string) {
  const t = Date.now()
  const recent = (attempts.get(ip) ?? []).filter((x) => t - x < 60_000)
  recent.push(t)
  attempts.set(ip, recent)
  return recent.length > 10
}

// ---------- the calls the console may make to the supervisor ----------

const API: [string, RegExp][] = [
  ['GET', /^\/board$/],
  ['GET', /^\/accounts$/],
  ['POST', /^\/accounts$/],
  ['POST', /^\/accounts\/[a-z0-9-]+\/login$/],
  ['POST', /^\/sessions$/],
  ['GET', /^\/sessions\/[a-z0-9-]+$/],
  ['DELETE', /^\/sessions\/[a-z0-9-]+$/],
  ['POST', /^\/sessions\/[a-z0-9-]+\/message$/],
  ['POST', /^\/broadcast$/],
  ['POST', /^\/sessions\/[a-z0-9-]+\/permission$/],
  ['GET', /^\/windows\/[a-z0-9-]+\/screen$/],
  ['POST', /^\/windows\/[a-z0-9-]+\/keys$/],
]

async function forward(req: Request, path: string, login: string, ip: string) {
  if (!API.some(([m, re]) => m === req.method && re.test(path))) return json(404, { error: 'not found' })
  let body: string | undefined
  if (req.method !== 'GET') {
    // Messages carry who sent them, so agents and the record know.
    const parsed = parseBody(await req.text())
    if (/\/(message|broadcast)$/.test(path)) parsed.from = login
    body = JSON.stringify(parsed)
    audit(login, `${req.method} ${path}`, str(parsed.request_id) || str(parsed.name) || str(parsed.account) || '', ip)
  }
  const res = await fetch(SUPERVISOR_URL + path, {
    method: req.method,
    headers: { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'application/json' },
    body,
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null)
  if (!res) return json(502, { error: 'the supervisor is not running' })
  return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json' } })
}

// ---------- live updates: one upstream socket, fanned out to signed-in browsers ----------

let server: ReturnType<typeof Bun.serve>
let upstream: WebSocket | null = null
function connectUpstream() {
  upstream = new WebSocket(`${SUPERVISOR_URL.replace('http', 'ws')}/ws?token=${ADMIN_TOKEN}`)
  upstream.onmessage = (e) => server.publish('board', String(e.data))
  upstream.onclose = () => {
    server?.publish('board', JSON.stringify({ type: 'supervisor', up: false, at: now() }))
    setTimeout(connectUpstream, 2000)
  }
  upstream.onopen = () => server?.publish('board', JSON.stringify({ type: 'supervisor', up: true, at: now() }))
}

// ---------- server ----------

server = Bun.serve({
  hostname: '127.0.0.1',
  port: PORT,
  development: false,
  routes: { '/': index },
  async fetch(req, srv) {
    const url = new URL(req.url)
    const ip = clientIp(req, srv)
    try {
      if (url.pathname === '/auth/github') {
        if (!GH_ID) return json(503, { error: 'GitHub sign-in is not configured on this box' })
        if (limited(ip)) return json(429, { error: 'too many sign-in attempts; wait a minute' })
        const state = randomBytes(16).toString('base64url')
        const q = new URLSearchParams({ client_id: GH_ID, redirect_uri: `${PUBLIC_URL}/auth/github/callback`, state, scope: '' })
        return redirect(`https://github.com/login/oauth/authorize?${q}`, { 'set-cookie': cookie('oauth_state', state, 600) })
      }
      if (url.pathname === '/auth/github/callback') {
        if (limited(ip)) return json(429, { error: 'too many sign-in attempts; wait a minute' })
        const state = url.searchParams.get('state') ?? ''
        const expected = readCookie(req, 'oauth_state')
        if (!state || !expected || state.length !== expected.length || !timingSafeEqual(Buffer.from(state), Buffer.from(expected))) {
          return json(400, { error: 'sign-in expired or was not started here; try again' })
        }
        const tok = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({ client_id: GH_ID, client_secret: GH_SECRET, code: url.searchParams.get('code') ?? '', redirect_uri: `${PUBLIC_URL}/auth/github/callback` }),
        }).then((r) => r.json() as Promise<{ access_token?: string }>)
        if (!tok.access_token) return json(400, { error: 'GitHub did not complete the sign-in' })
        const user = await fetch('https://api.github.com/user', {
          headers: { authorization: `Bearer ${tok.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'agent-box-console' },
        }).then((r) => r.json() as Promise<{ login?: string }>)
        const login = (user.login ?? '').toLowerCase()
        if (!login || !ALLOWED.has(login)) {
          audit(login || 'unknown', 'sign-in refused', 'github', ip)
          return json(403, { error: `${login || 'that account'} is not on this console's list` })
        }
        audit(login, 'sign-in', 'github', ip)
        return redirect('/', { 'set-cookie': startSession(login, 'github') })
      }
      const link = url.pathname.match(/^\/auth\/link\/([A-Za-z0-9_-]{20,64})$/)
      if (link) {
        if (limited(ip)) return json(429, { error: 'too many sign-in attempts; wait a minute' })
        const used = db
          .query('UPDATE links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING login')
          .get(now(), sha(link[1]), now()) as { login: string } | null
        if (!used) return json(403, { error: 'that link is used up or expired; make a new one at the box' })
        audit(used.login, 'sign-in', 'link', ip)
        return redirect('/', { 'set-cookie': startSession(used.login, 'link') })
      }
      if (url.pathname === '/auth/logout' && req.method === 'POST') {
        const id = readCookie(req, COOKIE)
        if (id) db.query('DELETE FROM sessions WHERE id_hash = ?').run(sha(id))
        return json(200, { ok: true }, { 'set-cookie': cookie(COOKIE, '', 0) })
      }

      const login = whoIs(req)
      if (url.pathname === '/api/me') return json(200, { login, github: !!GH_ID })
      if (!login) return json(401, { error: 'sign in first' })

      if (url.pathname === '/ws') return srv.upgrade(req) ? undefined : json(400, { error: 'expected a WebSocket upgrade' })
      if (url.pathname.startsWith('/api/')) {
        // Cross-site pages can't set this header, so a forged form post never reaches the supervisor.
        if (req.method !== 'GET' && req.headers.get('x-console') !== '1') return json(403, { error: 'missing x-console header' })
        return await forward(req, url.pathname.slice(4), login, ip)
      }
      return json(404, { error: 'not found' })
    } catch (err) {
      return json(400, { error: (err as Error).message })
    }
  },
  websocket: {
    open(ws) {
      ws.subscribe('board')
      ws.send(JSON.stringify({ type: 'supervisor', up: upstream?.readyState === WebSocket.OPEN, at: now() }))
    },
    message() {},
  },
})
connectUpstream()
console.log(`console on http://127.0.0.1:${PORT} (public ${PUBLIC_URL}; GitHub sign-in ${GH_ID ? 'on' : 'off'}, ${ALLOWED.size} allowed logins)`)
