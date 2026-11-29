// 同步方式二：微软 OneDrive（Graph 接口），手机直接读写云端的设定库，电脑不用开着。
// 电脑开着的话，OneDrive 客户端会把手机写的文件同步下来，电脑编辑器看到 rev 变了会自己合并进去。
import { CONFIG } from './config.js'
import { StaleWrite } from './errors.js'
import * as auth from './auth-ms.js'

const enc = p => p.split('/').map(encodeURIComponent).join('/')
const item = full => `https://graph.microsoft.com/v1.0/me/drive/root:/${enc(full)}`
const lib = rel => CONFIG.libPath + '/' + rel

async function call(u, opt = {}) {
  const t = await auth.token()
  return fetch(u, { ...opt, cache: 'no-store', headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + t } })
}

// 先读文件信息（eTag、下载地址），再从下载地址拿内容
async function download(full, known) {
  const r = await call(item(full) + '?select=eTag,@microsoft.graph.downloadUrl')
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`读 ${full} 失败（${r.status}）`)
  const meta = await r.json()
  if (known && meta.eTag === known) return { unchanged: true }
  const d = await fetch(meta['@microsoft.graph.downloadUrl'], { cache: 'no-store' })
  if (!d.ok) throw new Error(`下载 ${full} 失败（${d.status}）`)
  return { res: d, etag: meta.eTag }
}

export const onedriveBackend = {
  id: 'onedrive',
  name: 'OneDrive',
  async status() { return { signedIn: auth.signedIn(), who: auth.who(), needClientId: !auth.hasClientId() } },
  signIn: () => auth.signIn(),
  async signOut() { auth.signOut() },
  async get(rel, known) {
    const x = await download(lib(rel), known)
    if (x?.unchanged) return x
    return x && { data: await x.res.json(), etag: x.etag }
  },
  async put(rel, data, etag) {
    const r = await call(item(lib(rel)) + ':/content', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify(data, null, 1) })
    if (r.status === 412) throw new StaleWrite()
    if (!r.ok) throw new Error(`写 ${rel} 失败（${r.status}）`)
    return { etag: (await r.json()).eTag }
  },
  async putNew(rel, text) {
    const r = await call(item(lib(rel)) + ':/content?@microsoft.graph.conflictBehavior=fail', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: text })
    if (r.ok || r.status === 409) return
    throw new Error(`备份 ${rel} 失败（${r.status}）`)
  },
  async font() {
    const x = await download(CONFIG.fontPath)
    if (!x) throw new Error('OneDrive 里找不到字体')
    return x.res.arrayBuffer()
  },
}
