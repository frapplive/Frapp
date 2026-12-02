#!/usr/bin/env bun
// `box`: drive the supervisor from a shell on the box. The console will do the same over HTTP.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { SUPERVISOR_URL } from './shared.ts'

const HOME = process.env.AGENT_BOX_HOME ?? join(homedir(), '.agent-box')
const TOKEN = readFileSync(join(HOME, 'admin-token'), 'utf8').trim()

const USAGE = `box <command>
  board                               live sessions: state, port, open permission prompts, last reply
  accounts                            accounts and whether each is signed in
  add-account <name>                  add an account (its own sign-in folder)
  login <account> [email]             start a sign-in; then: box screen login-<account>, box keys login-<account> <code> Enter
  start <account> <name> [prompt]     start a session
  show <session>                      one session: messages, replies, permission prompts
  say <session> <text> [kind] [issue] message one session (kind: status|question|task|fyi|stop)
  all <text> [kind]                   message every live session
  allow <session> <request_id>        approve a permission prompt
  deny <session> <request_id>         deny it
  screen <window>                     what a tmux window shows (a session id, or login-<account>)
  keys <window> [text] [key]          type into a window; key: Enter Escape Up Down Tab C-c 1 2 3 y n
  stop <session>                      end a session
  watch                               stream every board change`

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(SUPERVISOR_URL + path, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const out = await res.json()
  if (!res.ok) {
    console.error(`error ${res.status}: ${out.error ?? JSON.stringify(out)}`)
    process.exit(1)
  }
  return out
}

const line = (s: Record<string, any>) => {
  const perms = (s.permissions ?? []).map((p: any) => `${p.request_id} ${p.tool_name}: ${p.description}`).join('; ')
  const r = s.last_reply
  return [
    `${s.id}  [${s.account}]  port ${s.port}  ${s.state.toUpperCase()}${s.last_tool ? `  last tool ${s.last_tool}` : ''}`,
    perms && `    waiting on: ${perms}`,
    r && `    last reply (${r.state}, ${r.issue}, ${r.branch}): ${r.answer}  next: ${r.next}${r.blocker ? `  blocker: ${r.blocker}` : ''}`,
  ]
    .filter(Boolean)
    .join('\n')
}

const [cmd, ...a] = process.argv.slice(2)
switch (cmd) {
  case 'board': {
    const { sessions } = await call('GET', '/board')
    console.log(sessions.length ? sessions.map(line).join('\n') : 'no live sessions')
    break
  }
  case 'accounts': {
    const { accounts } = await call('GET', '/accounts')
    for (const x of accounts) {
      const st = x.status
      console.log(`${x.name}  ${st.loggedIn ? `signed in (${st.authMethod ?? '?'})` : 'NOT signed in'}${st.loginExpiresAt ? `  expires ${st.loginExpiresAt}` : ''}`)
    }
    break
  }
  case 'add-account':
    console.log(await call('POST', '/accounts', { name: a[0] }))
    break
  case 'login':
    console.log((await call('POST', `/accounts/${a[0]}/login`, { email: a[1] })).next)
    break
  case 'start':
    console.log(line((await call('POST', '/sessions', { account: a[0], name: a[1], prompt: a.slice(2).join(' ') })).session))
    break
  case 'show': {
    const out = await call('GET', `/sessions/${a[0]}`)
    console.log(line(out.session))
    for (const m of [...out.messages].reverse()) console.log(`  -> ${m.msg_id} ${m.kind}: ${m.text}`)
    for (const r of [...out.replies].reverse()) console.log(`  <- ${r.msg_id} ${r.state}: ${r.answer}  next: ${r.next}`)
    break
  }
  case 'say':
    console.log((await call('POST', `/sessions/${a[0]}/message`, { text: a[1], kind: a[2], issue: a[3] })).sent)
    break
  case 'all':
    console.log((await call('POST', '/broadcast', { text: a[0], kind: a[1] })).results)
    break
  case 'allow':
  case 'deny':
    console.log((await call('POST', `/sessions/${a[0]}/permission`, { request_id: a[1], behavior: cmd })).decided)
    break
  case 'screen':
    console.log((await call('GET', `/windows/${a[0]}/screen`)).screen.trimEnd())
    break
  case 'keys':
    console.log((await call('POST', `/windows/${a[0]}/keys`, { text: a[1], key: a[2] })).sent)
    break
  case 'stop':
    console.log(await call('DELETE', `/sessions/${a[0]}`))
    break
  case 'watch': {
    const ws = new WebSocket(`${SUPERVISOR_URL.replace('http', 'ws')}/ws?token=${TOKEN}`)
    ws.onmessage = (e) => {
      const ev = JSON.parse(String(e.data))
      const t = ev.at?.slice(11, 19) ?? ''
      if (ev.type === 'session') console.log(`${t} ${ev.session.id} -> ${ev.session.state}`)
      else if (ev.type === 'reply') console.log(`${t} ${ev.session_id} replied (${ev.reply.state}): ${ev.reply.answer}`)
      else if (ev.type === 'permission') console.log(`${t} ${ev.session_id} asks: ${ev.permission.tool_name} ${ev.permission.description}  (box allow ${ev.session_id} ${ev.permission.request_id})`)
      else if (ev.type === 'message') console.log(`${t} ${ev.session_id} <- ${ev.message.text}`)
      else if (ev.type === 'hello') console.log(`connected, ${ev.sessions.length} live sessions`)
    }
    ws.onclose = () => process.exit(0)
    break
  }
  default:
    console.log(USAGE)
}
