// The box's own database: one SQLite file, written only by the supervisor.
import { Database } from 'bun:sqlite'
import type { HubReply, PermissionRequest, SessionState } from './shared.ts'

export interface SessionRow {
  id: string
  name: string
  account: string
  port: number
  token: string
  cwd: string
  state: SessionState
  last_tool: string | null
  last_notice: string | null
  claude_session_id: string | null
  created_at: string
  updated_at: string
}

export function openDb(path: string) {
  const db = new Database(path, { create: true, strict: true })
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 2000;')
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      name TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      account TEXT NOT NULL REFERENCES accounts(name),
      port INTEGER NOT NULL,
      token TEXT NOT NULL,
      cwd TEXT NOT NULL,
      state TEXT NOT NULL,
      last_tool TEXT,
      last_notice TEXT,
      claude_session_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      msg_id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id),
      sender TEXT NOT NULL,
      kind TEXT NOT NULL,
      issue TEXT NOT NULL,
      expects TEXT NOT NULL,
      text TEXT NOT NULL,
      at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL REFERENCES sessions(id),
      msg_id TEXT NOT NULL,
      state TEXT NOT NULL,
      answer TEXT NOT NULL,
      issue TEXT NOT NULL,
      branch TEXT NOT NULL,
      blocker TEXT NOT NULL,
      next TEXT NOT NULL,
      at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS permissions (
      session_id TEXT NOT NULL REFERENCES sessions(id),
      request_id TEXT NOT NULL,
      tool_name TEXT NOT NULL,
      description TEXT NOT NULL,
      input_preview TEXT NOT NULL,
      at TEXT NOT NULL,
      verdict TEXT,
      decided_at TEXT,
      PRIMARY KEY (session_id, request_id)
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      data TEXT NOT NULL,
      at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS replies_session ON replies(session_id, id);
    CREATE INDEX IF NOT EXISTS messages_session ON messages(session_id, at);
    CREATE INDEX IF NOT EXISTS events_session ON events(session_id, id);
  `)

  const now = () => new Date().toISOString()

  return {
    raw: db,
    addAccount: (name: string) =>
      db.query('INSERT OR IGNORE INTO accounts (name, created_at) VALUES (?, ?)').run(name, now()),
    accounts: () => db.query('SELECT name, created_at FROM accounts ORDER BY name').all() as { name: string; created_at: string }[],
    hasAccount: (name: string) => !!db.query('SELECT 1 FROM accounts WHERE name = ?').get(name),

    insertSession: (s: Omit<SessionRow, 'created_at' | 'updated_at' | 'last_tool' | 'last_notice' | 'claude_session_id'>) => {
      const t = now()
      db.query(
        `INSERT INTO sessions (id, name, account, port, token, cwd, state, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(s.id, s.name, s.account, s.port, s.token, s.cwd, s.state, t, t)
    },
    session: (id: string) => db.query('SELECT * FROM sessions WHERE id = ?').get(id) as SessionRow | null,
    liveSessions: () => db.query("SELECT * FROM sessions WHERE state != 'ended' ORDER BY created_at").all() as SessionRow[],
    recentSessions: (limit = 50) =>
      db.query('SELECT * FROM sessions ORDER BY created_at DESC LIMIT ?').all(limit) as SessionRow[],
    updateSession: (id: string, patch: Partial<Pick<SessionRow, 'state' | 'last_tool' | 'last_notice' | 'claude_session_id'>>) => {
      const keys = Object.keys(patch) as (keyof typeof patch)[]
      if (!keys.length) return
      const sets = keys.map((k) => `${k} = ?`).join(', ')
      db.query(`UPDATE sessions SET ${sets}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => patch[k] ?? null), now(), id)
    },

    insertMessage: (m: { msg_id: string; session_id: string; from: string; kind: string; issue: string; expects: string; text: string }) =>
      db
        .query('INSERT INTO messages (msg_id, session_id, sender, kind, issue, expects, text, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(m.msg_id, m.session_id, m.from, m.kind, m.issue, m.expects, m.text, now()),
    messages: (sessionId: string, limit = 20) =>
      db.query('SELECT * FROM messages WHERE session_id = ? ORDER BY at DESC LIMIT ?').all(sessionId, limit),

    insertReply: (sessionId: string, r: HubReply) =>
      db
        .query(
          'INSERT INTO replies (session_id, msg_id, state, answer, issue, branch, blocker, next, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(sessionId, r.msg_id, r.state, r.answer, r.issue, r.branch, r.blocker ?? '', r.next, r.at),
    replies: (sessionId: string, limit = 20) =>
      db.query('SELECT * FROM replies WHERE session_id = ? ORDER BY id DESC LIMIT ?').all(sessionId, limit),

    insertPermission: (sessionId: string, p: PermissionRequest) =>
      db
        .query(
          `INSERT OR REPLACE INTO permissions (session_id, request_id, tool_name, description, input_preview, at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(sessionId, p.request_id, p.tool_name, p.description, p.input_preview, p.at),
    openPermissions: (sessionId: string) =>
      db
        .query('SELECT * FROM permissions WHERE session_id = ? AND verdict IS NULL ORDER BY at')
        .all(sessionId) as (PermissionRequest & { session_id: string })[],
    decidePermission: (sessionId: string, requestId: string, verdict: 'allow' | 'deny' | 'answered_elsewhere') =>
      db
        .query('UPDATE permissions SET verdict = ?, decided_at = ? WHERE session_id = ? AND request_id = ? AND verdict IS NULL')
        .run(verdict, now(), sessionId, requestId),
    closeOpenPermissions: (sessionId: string) =>
      db
        .query("UPDATE permissions SET verdict = 'answered_elsewhere', decided_at = ? WHERE session_id = ? AND verdict IS NULL")
        .run(now(), sessionId),

    logEvent: (sessionId: string, kind: string, data: unknown) =>
      db.query('INSERT INTO events (session_id, kind, data, at) VALUES (?, ?, ?, ?)').run(sessionId, kind, JSON.stringify(data), now()),
  }
}

export type Db = ReturnType<typeof openDb>
