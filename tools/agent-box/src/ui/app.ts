// Console UI: no framework, one file. Everything comes from /api (the console forwards to the
// supervisor) and /ws (live board changes).

type Perm = { request_id: string; tool_name: string; description: string; input_preview: string; at: string }
type Reply = { msg_id: string; state: string; answer: string; issue: string; branch: string; blocker: string; next: string; at: string }
type Session = {
  id: string
  name: string
  account: string
  port: number
  state: 'starting' | 'working' | 'idle' | 'waiting_permission' | 'ended'
  last_tool: string | null
  last_notice: string | null
  updated_at: string
  created_at: string
  permissions: Perm[]
  last_reply: Reply | null
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T
const sessions = new Map<string, Session>()

function el(tag: string, attrs: Record<string, string> = {}, ...kids: (Node | string | null | false)[]) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  for (const k of kids) if (k) e.append(k)
  return e
}

async function api(method: string, path: string, body?: unknown) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-console': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error ?? `error ${res.status}`)
  return out
}

function toast(msg: string) {
  const t = el('div', { class: 'toast', role: 'status' }, msg)
  document.body.append(t)
  setTimeout(() => t.remove(), 4000)
}

// "Wednesday 4:12 PM", or "December 1, 4:12 PM" when it's not this week.
function when(iso: string) {
  const d = new Date(iso)
  const days = (Date.now() - d.getTime()) / 86400000
  const opts: Intl.DateTimeFormatOptions =
    days < 6 ? { weekday: 'long', hour: 'numeric', minute: '2-digit' } : { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }
  return d.toLocaleString(undefined, opts)
}

const STATE_LABEL: Record<Session['state'], string> = {
  starting: 'Starting',
  working: 'Working',
  idle: 'Idle',
  waiting_permission: 'Waiting on permission',
  ended: 'Ended',
}

// Status as a symbol; the word is in the tooltip and for screen readers.
function stateIcon(state: Session['state']) {
  const span = el('span', { class: `state state-${state}`, title: STATE_LABEL[state], role: 'img', 'aria-label': STATE_LABEL[state] })
  span.innerHTML =
    state === 'waiting_permission'
      ? '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/><path d="M8 4v5M8 11.5v.5"/></svg>'
      : state === 'working'
        ? '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/><path d="M8 4v4l3 2"/></svg>'
        : state === 'idle'
          ? '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/><path d="M5 8.5l2 2 4-4.5"/></svg>'
          : '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/></svg>'
  return span
}

function permissionBlock(s: Session, p: Perm) {
  const decide = async (behavior: 'allow' | 'deny', btn: HTMLButtonElement) => {
    btn.disabled = true
    try {
      await api('POST', `/sessions/${s.id}/permission`, { request_id: p.request_id, behavior })
    } catch (e) {
      toast((e as Error).message)
      btn.disabled = false
    }
  }
  const allow = el('button', {}, 'Allow') as HTMLButtonElement
  const deny = el('button', { class: 'ghost' }, 'Deny') as HTMLButtonElement
  allow.onclick = () => decide('allow', allow)
  deny.onclick = () => decide('deny', deny)
  return el(
    'div',
    { class: 'perm' },
    el('div', { class: 'perm-head' }, el('strong', {}, p.tool_name), ' ', p.description),
    p.input_preview ? el('pre', {}, p.input_preview) : null,
    el('div', { class: 'row' }, allow, deny),
  )
}

function card(s: Session) {
  const r = s.last_reply
  const msg = el('form', { class: 'row' }) as HTMLFormElement
  msg.append(
    el('input', { name: 'text', placeholder: `Message ${s.name}`, autocomplete: 'off', required: '' }),
    el(
      'select',
      { name: 'kind', 'aria-label': 'Kind' },
      el('option', { value: 'question' }, 'Question'),
      el('option', { value: 'status' }, 'Status'),
      el('option', { value: 'task' }, 'Task'),
      el('option', { value: 'fyi' }, 'FYI'),
      el('option', { value: 'stop' }, 'Stop'),
    ),
    el('button', {}, 'Send'),
  )
  msg.onsubmit = async (e) => {
    e.preventDefault()
    const f = new FormData(msg)
    try {
      await api('POST', `/sessions/${s.id}/message`, { text: f.get('text'), kind: f.get('kind') })
      msg.reset()
    } catch (err) {
      toast((err as Error).message)
    }
  }
  const more = el('details', { class: 'more' }) as HTMLDetailsElement
  const screenBtn = el('button', { class: 'ghost' }, 'Terminal')
  screenBtn.onclick = () => openScreen(s.id, s.name)
  const stopBtn = el('button', { class: 'ghost danger' }, 'Stop agent')
  stopBtn.onclick = async () => {
    if (!confirm(`Stop ${s.name}? Its terminal closes.`)) return
    await api('DELETE', `/sessions/${s.id}`).catch((e) => toast(e.message))
  }
  more.append(el('summary', { 'aria-label': 'More' }, '...'), el('div', { class: 'menu' }, screenBtn, stopBtn))

  return el(
    'article',
    { class: `card session ${s.state}`, 'data-id': s.id },
    el(
      'header',
      { class: 'row' },
      stateIcon(s.state),
      el('div', { class: 'title' }, el('strong', {}, s.name), el('span', { class: 'muted' }, ` ${s.account} · port ${s.port}`)),
      el('span', { class: 'spacer' }),
      more,
    ),
    el(
      'p',
      { class: 'muted small' },
      s.state === 'waiting_permission' ? 'Waiting on permission' : s.last_tool ? `Last tool ${s.last_tool}` : STATE_LABEL[s.state],
      ` · ${when(s.updated_at)}`,
    ),
    ...s.permissions.map((p) => permissionBlock(s, p)),
    s.state === 'starting'
      ? el('p', { class: 'note' }, 'Starting. The first launch on an account may wait on a dialog: open Terminal.')
      : null,
    r
      ? el(
          'div',
          { class: 'reply' },
          el('p', {}, r.answer),
          el(
            'dl',
            {},
            el('dt', {}, 'Issue'),
            el('dd', {}, r.issue),
            el('dt', {}, 'Branch'),
            el('dd', {}, r.branch),
            el('dt', {}, 'Next'),
            el('dd', {}, r.next),
            r.blocker ? el('dt', {}, 'Blocked on') : null,
            r.blocker ? el('dd', {}, r.blocker) : null,
          ),
          el('p', { class: 'muted small' }, `Replied ${when(r.at)}`),
        )
      : el('p', { class: 'muted small' }, 'No reply yet.'),
    s.state === 'ended' ? null : msg,
  )
}

function renderSessions() {
  const box = $('#sessions')
  const live = [...sessions.values()].filter((s) => s.state !== 'ended')
  // Agents waiting on a person first, then working, then idle.
  const order = { waiting_permission: 0, starting: 1, working: 2, idle: 3, ended: 4 }
  live.sort((a, b) => order[a.state] - order[b.state] || a.name.localeCompare(b.name))
  // Keep a half-typed message: only replace cards whose form is empty.
  const typing = new Set(
    [...box.querySelectorAll<HTMLInputElement>('article input[name=text]')].filter((i) => i.value).map((i) => i.closest('article')!.getAttribute('data-id')),
  )
  const old = new Map([...box.querySelectorAll('article')].map((a) => [a.getAttribute('data-id'), a]))
  box.replaceChildren(...live.map((s) => (typing.has(s.id) && old.get(s.id)) || card(s)))
  $('#empty').hidden = live.length > 0
}

async function loadBoard() {
  const { sessions: list } = await api('GET', '/board')
  sessions.clear()
  for (const s of list) sessions.set(s.id, s)
  renderSessions()
}

async function loadAccounts() {
  const { accounts } = await api('GET', '/accounts')
  const sel = $<HTMLSelectElement>('#start select[name=account]')
  sel.replaceChildren(...accounts.map((a: { name: string }) => el('option', { value: a.name }, a.name)))
  $('#accounts').replaceChildren(
    ...accounts.map((a: { name: string; status: Record<string, any> }) => {
      const ok = !!a.status.loggedIn
      const btn = el('button', { class: ok ? 'ghost' : '' }, ok ? 'Sign in again' : 'Sign in')
      btn.onclick = async () => {
        try {
          await api('POST', `/accounts/${a.name}/login`, {})
          setTimeout(() => openScreen(`login-${a.name}`, `Sign in: ${a.name}`), 1500)
        } catch (e) {
          toast((e as Error).message)
        }
      }
      return el(
        'div',
        { class: 'card row account' },
        stateIcon(ok ? 'idle' : 'waiting_permission'),
        el('div', { class: 'title' }, el('strong', {}, a.name), el('span', { class: 'muted' }, ok ? ` signed in${a.status.loginExpiresAt ? `, until ${when(a.status.loginExpiresAt)}` : ''}` : ' not signed in')),
        el('span', { class: 'spacer' }),
        btn,
      )
    }),
  )
}

// ---------- terminal dialog ----------

let screenWindow = ''
async function refreshScreen() {
  try {
    const { screen } = await api('GET', `/windows/${screenWindow}/screen`)
    $('#screen-text').textContent = screen.trimEnd() || '(blank)'
  } catch (e) {
    $('#screen-text').textContent = (e as Error).message
  }
}
function openScreen(windowName: string, title: string) {
  screenWindow = windowName
  $('#screen-title').textContent = title
  $<HTMLDialogElement>('#screen').showModal()
  refreshScreen()
}
async function sendKeys(body: { text?: string; key?: string }) {
  await api('POST', `/windows/${screenWindow}/keys`, body).catch((e) => toast(e.message))
  setTimeout(refreshScreen, 600)
}

// ---------- live ----------

function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
  const link = $('#link')
  ws.onmessage = (e) => {
    const ev = JSON.parse(e.data)
    if (ev.type === 'supervisor') {
      link.className = `link ${ev.up ? 'up' : 'down'}`
      link.textContent = ev.up ? 'Box connected' : 'Box not responding'
      if (ev.up) loadBoard().catch(() => {})
    } else if (ev.type === 'hello') {
      sessions.clear()
      for (const s of ev.sessions) sessions.set(s.id, s)
      renderSessions()
    } else if (ev.type === 'session') {
      sessions.set(ev.session.id, ev.session)
      renderSessions()
    } else if (ev.type === 'reply' || ev.type === 'permission') {
      loadBoard().catch(() => {})
    }
  }
  ws.onclose = () => {
    link.className = 'link down'
    link.textContent = 'Reconnecting'
    setTimeout(connect, 2000)
  }
}

// ---------- wiring ----------

function toggleForm(form: HTMLFormElement, open: boolean) {
  form.hidden = !open
  if (open) form.querySelector('input')?.focus()
}

async function main() {
  const me = await fetch('/api/me').then((r) => r.json())
  if (!me.login) {
    $('#signin').hidden = false
    if (!me.github) $('#github').replaceWith(el('p', { class: 'note' }, 'GitHub sign-in is not set up on this box yet.'))
    return
  }
  $('#app').hidden = false
  $('#who').textContent = me.login
  const logout = $<HTMLButtonElement>('#logout')
  logout.hidden = false
  logout.onclick = async () => {
    await fetch('/auth/logout', { method: 'POST' })
    location.reload()
  }

  const start = $<HTMLFormElement>('#start')
  $('#new-session').onclick = () => toggleForm(start, start.hidden)
  start.onsubmit = async (e) => {
    e.preventDefault()
    const f = new FormData(start)
    try {
      await api('POST', '/sessions', { account: f.get('account'), name: f.get('name'), prompt: f.get('prompt') })
      start.reset()
      toggleForm(start, false)
    } catch (err) {
      toast((err as Error).message)
    }
  }
  const addAccount = $<HTMLFormElement>('#add-account')
  $('#new-account').onclick = () => toggleForm(addAccount, addAccount.hidden)
  addAccount.onsubmit = async (e) => {
    e.preventDefault()
    try {
      await api('POST', '/accounts', { name: new FormData(addAccount).get('name') })
      addAccount.reset()
      toggleForm(addAccount, false)
      loadAccounts()
    } catch (err) {
      toast((err as Error).message)
    }
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-cancel]')) b.onclick = () => toggleForm(b.closest('form')!, false)

  const bc = $<HTMLFormElement>('#broadcast')
  bc.onsubmit = async (e) => {
    e.preventDefault()
    const f = new FormData(bc)
    try {
      const { results } = await api('POST', '/broadcast', { text: f.get('text'), kind: f.get('kind') })
      const failed = results.filter((r: { error?: string }) => r.error).length
      toast(failed ? `Sent to ${results.length - failed}, ${failed} failed` : `Sent to ${results.length}`)
      bc.reset()
    } catch (err) {
      toast((err as Error).message)
    }
  }

  const dlg = $<HTMLDialogElement>('#screen')
  $('[data-close]', dlg).onclick = () => dlg.close()
  $('[data-refresh]', dlg).onclick = refreshScreen
  for (const b of dlg.querySelectorAll<HTMLButtonElement>('[data-key]')) b.onclick = () => sendKeys({ key: b.dataset.key })
  const keys = $<HTMLFormElement>('#keys')
  keys.onsubmit = (e) => {
    e.preventDefault()
    const text = String(new FormData(keys).get('text') ?? '')
    sendKeys({ text: text || undefined, key: 'Enter' })
    keys.reset()
  }

  await Promise.all([loadBoard(), loadAccounts()])
  connect()
}

main().catch((e) => toast(e.message))
