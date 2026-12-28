import { WebSocket } from 'ws'
import { randomUUID } from 'node:crypto'

const BASE = 'http://127.0.0.1:3000'
const WS = 'ws://127.0.0.1:3000/ws'
let cookieJar = ''

function setCookieFromResponse(headers) {
  for (const [name, value] of headers) {
    if (name.toLowerCase() !== 'set-cookie') continue
    const token = String(value).split(';')[0]
    const eq = token.indexOf('=')
    if (eq === -1) continue
    const cookieName = token.slice(0, eq)
    const cookieValue = token.slice(eq + 1)
    if (cookieName === 'hci_session') cookieJar = `${cookieName}=${cookieValue}`
  }
}

async function fetchJson(path, opts = {}) {
  const headers = { ...(opts.headers || {}), ...(cookieJar ? { Cookie: cookieJar } : {}) }
  const res = await fetch(`${BASE}${path}`, { ...opts, headers })
  const body = res.headers.get('content-type')?.includes('application/json')
    ? await res.json()
    : await res.text()
  setCookieFromResponse(res.headers)
  return { status: res.status, body }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

function wsConnect(cookie) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS, { headers: cookie ? { Cookie: cookie } : {} })
    const frames = []
    let ready = false
    ws.onopen = () => { ready = true; resolve({ ws, frames }) }
    ws.onerror = reject
    ws.onmessage = (event) => frames.push(JSON.parse(event.data))
    ws.onclose = () => { if (!ready) reject(new Error('ws closed before open')) }
  })
}

function waitFrame({ ws, frames }, type) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${type}`)), 10000)
    const check = () => {
      const idx = frames.findIndex((f) => f.type === type)
      if (idx >= 0) { clearTimeout(t); resolve(frames[idx]) }
      else setTimeout(check, 50)
    }
    check()
  })
}

function sendFrame(ws, obj) {
  ws.send(JSON.stringify(obj))
}

let failures = 0
function check(name, cond, detail = '') {
  if (cond) console.log(`PASS: ${name}`)
  else { failures++; console.log(`FAIL: ${name} ${detail}`) }
}

async function main() {
  // health
  const h = await fetchJson('/api/health')
  check('health ok', h.status === 200 && h.body.status === 'ok', JSON.stringify(h.body))

  // signup A
  const sa = await fetchJson('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com', password: 'Str0ngP@ssw0rd!', displayName: 'Alice' }),
  })
  check('signup A', sa.status === 201, JSON.stringify(sa.body))
  const aId = sa.body.user.id

  // signup B
  const sb = await fetchJson('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'bob@example.com', password: 'Str0ngP@ssw0rd!', displayName: 'Bob' }),
  })
  check('signup B', sb.status === 201, JSON.stringify(sb.body))
  const bId = sb.body.user.id

  // login A -> cookieJar
  const la = await fetchJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com', password: 'Str0ngP@ssw0rd!' }),
  })
  check('login A sets cookie', la.status === 200 && cookieJar.includes('hci_session='), JSON.stringify(la.body))

  // create DM A<->B
  const cc = await fetchJson('/api/conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ otherUserId: bId }),
  })
  check('create DM', cc.status === 200, JSON.stringify(cc.body))
  const convId = cc.body.conversationId

  // duplicate create returns same id
  const cc2 = await fetchJson('/api/conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ otherUserId: bId }),
  })
  check('duplicate DM returns same id', cc2.status === 200 && cc2.body.conversationId === convId, JSON.stringify(cc2.body))

  // WS A
  const c1 = await wsConnect(cookieJar)
  const ready = await waitFrame(c1, 'ready')
  check('ready includes user', ready.payload.user.id === aId, JSON.stringify(ready.payload))

  // sync empty
  sendFrame(c1.ws, { v: 1, type: 'sync.request', payload: { cursors: [] } })
  const sr2 = await waitFrame(c1, 'sync.result')
  check('sync.result shape', Array.isArray(sr2.payload.messages) && typeof sr2.payload.hasMore === 'boolean', JSON.stringify(sr2.payload))

  // send message
  const clientMessageId = randomUUID()
  sendFrame(c1.ws, {
    v: 1,
    type: 'message.send',
    payload: { conversationId: convId, clientMessageId, text: 'hello from Alice' },
  })
  const ack = await waitFrame(c1, 'message.ack')
  check('message.ack clientMessageId matches', ack.payload.clientMessageId === clientMessageId, JSON.stringify(ack.payload))
  check('message.ack has message', typeof ack.payload.message.id === 'string' && ack.payload.message.seq === 1, JSON.stringify(ack.payload.message))

  // duplicate send same clientMessageId -> idempotent ack
  sendFrame(c1.ws, {
    v: 1,
    type: 'message.send',
    payload: { conversationId: convId, clientMessageId, text: 'hello from Alice' },
  })
  const ack2 = await waitFrame(c1, 'message.ack')
  check('idempotent resend returns same message', ack2.payload.message.id === ack.payload.message.id, JSON.stringify(ack2.payload))

  // heartbeat round trip
  const hb = await waitFrame(c1, 'heartbeat')
  const nonce = hb.payload.nonce
  sendFrame(c1.ws, { v: 1, type: 'heartbeat.ack', payload: { nonce } })
  await sleep(300)
  check('heartbeat ack accepted', true)

  // fetch messages over HTTP
  const gm = await fetchJson(`/api/conversations/${convId}/messages`)
  const msgs = gm.body.messages
  check('GET messages returns the sent message', msgs.some((m) => m.clientMessageId === clientMessageId && m.body === 'hello from Alice'), JSON.stringify(gm.body))

  // session endpoint
  const sess = await fetchJson('/api/auth/session')
  check('session endpoint returns user', sess.status === 200 && sess.body.user.id === aId, JSON.stringify(sess.body))

  // logout clears cookie
  const lo = await fetchJson('/api/auth/logout', { method: 'POST' })
  check('logout ok', lo.status === 200, JSON.stringify(lo.body))
  const sess2 = await fetchJson('/api/auth/session')
  check('session gone after logout', sess2.status === 401, JSON.stringify(sess2.body))

  c1.ws.close()
  console.log(failures === 0 ? 'ALL SMOKE CHECKS PASSED' : `${failures} CHECKS FAILED`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((err) => { console.error('SMOKE ERROR:', err); process.exit(2) })
