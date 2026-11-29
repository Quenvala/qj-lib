// 微软账号登录（OAuth 授权码 + PKCE，纯网页、不用电脑）。
// 拿到的令牌存在手机 localStorage；微软给网页程序的续期令牌 24 小时过期，过期后点一下「登录」重新进（一般不用再输密码）。
import { CONFIG } from './config.js'
import { NeedLogin } from './errors.js'

const K = 'qj-ms-auth', KP = 'qj-ms-pkce'
const SCOPE = 'Files.ReadWrite User.Read offline_access'
const redirectUri = () => location.origin + location.pathname
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const rand = n => b64u(crypto.getRandomValues(new Uint8Array(n)))
const load = () => { try { return JSON.parse(localStorage.getItem(K)) } catch { return null } }

export const hasClientId = () => !!CONFIG.clientId
export const signedIn = () => !!load()
export const who = () => load()?.who || ''

export async function signIn() {
  if (!CONFIG.clientId) throw new Error('还没填 client id：先在微软那边注册应用，再填进 config.js')
  const v = rand(48), state = rand(16)
  localStorage.setItem(KP, JSON.stringify({ v, state }))
  const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))
  const q = new URLSearchParams({ client_id: CONFIG.clientId, response_type: 'code', redirect_uri: redirectUri(), response_mode: 'query', scope: SCOPE, code_challenge: challenge, code_challenge_method: 'S256', state })
  location.href = `${CONFIG.authority}/oauth2/v2.0/authorize?${q}`
}

// 打开程序时调用：地址里带着微软回来的 code 就换成令牌
export async function handleRedirect() {
  const u = new URL(location.href)
  const code = u.searchParams.get('code'), err = u.searchParams.get('error')
  if (!code && !err) return false
  history.replaceState(null, '', redirectUri())
  if (err) throw new Error('登录没成功：' + (u.searchParams.get('error_description') || err))
  const pk = JSON.parse(localStorage.getItem(KP) || 'null')
  localStorage.removeItem(KP)
  if (!pk || pk.state !== u.searchParams.get('state')) throw new Error('登录状态对不上，再点一次登录')
  await tokenReq({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: pk.v })
  try { // 记下账号名，同步页显示用
    const r = await fetch('https://graph.microsoft.com/v1.0/me', { headers: { Authorization: 'Bearer ' + load().access } })
    if (r.ok) { const me = await r.json(); const t = load(); t.who = me.userPrincipalName || me.displayName || ''; localStorage.setItem(K, JSON.stringify(t)) }
  } catch {}
  return true
}

async function tokenReq(p) {
  const r = await fetch(`${CONFIG.authority}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CONFIG.clientId, scope: SCOPE, ...p }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || '登录令牌换不到'), { code: j.error })
  const old = load() || {}
  const t = { access: j.access_token, refresh: j.refresh_token || old.refresh, exp: Date.now() + (j.expires_in - 120) * 1000, who: old.who }
  localStorage.setItem(K, JSON.stringify(t))
  return t
}

export async function token() {
  const t = load()
  if (!t) throw new NeedLogin()
  if (Date.now() < t.exp) return t.access
  if (!t.refresh) throw new NeedLogin('登录过期了')
  try { return (await tokenReq({ grant_type: 'refresh_token', refresh_token: t.refresh })).access }
  catch (e) { if (e.code === 'invalid_grant') { localStorage.removeItem(K); throw new NeedLogin('登录过期了') } throw e }
}

export const signOut = () => localStorage.removeItem(K)
