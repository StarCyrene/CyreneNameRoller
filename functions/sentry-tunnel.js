// Cloudflare Pages Function: 同源 Sentry 隧道
// 前端 Sentry SDK 配置 tunnel: '/sentry-tunnel' 后，请求会打到本站域名，
// 由这里解析 envelope 头里的 DSN 并原样转发到对应的 Sentry ingest 端点。
const ALLOWED_HOSTS = new Set(['o4512631795089408.ingest.us.sentry.io'])

export async function onRequestPost({ request }) {
  let envelope
  try {
    envelope = await request.text()
  } catch {
    return new Response('bad request', { status: 400 })
  }
  if (!envelope) return new Response('empty envelope', { status: 400 })

  let header
  try {
    header = JSON.parse(envelope.split('\n', 1)[0])
  } catch {
    return new Response('bad envelope header', { status: 400 })
  }

  let dsn
  try {
    dsn = new URL(header.dsn)
  } catch {
    return new Response('bad dsn', { status: 400 })
  }
  if (!ALLOWED_HOSTS.has(dsn.hostname)) return new Response('forbidden', { status: 403 })

  const projectId = dsn.pathname.split('/').filter(Boolean).pop()
  if (!projectId || !/^\d+$/.test(projectId)) return new Response('bad project', { status: 400 })

  const ingestUrl = `https://${dsn.hostname}/api/${projectId}/envelope/?sentry_key=${encodeURIComponent(dsn.username)}&sentry_version=7`
  const upstream = await fetch(ingestUrl, {
    method: 'POST',
    headers: { 'content-type': request.headers.get('content-type') || 'application/x-sentry-envelope' },
    body: envelope
  })
  return new Response(null, { status: upstream.status })
}

export async function onRequest({ request }) {
  if (request.method === 'POST') return onRequestPost({ request })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 })
  return new Response('Method Not Allowed', { status: 405, headers: { allow: 'POST, OPTIONS' } })
}
