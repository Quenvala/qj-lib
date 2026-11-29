// 同步方式三：GitHub 私人仓库（2026-11-28 改用这个，微软那边要开 Azure、要信用卡）。
// 手机直接读写私人仓库里的设定库；电脑开着时 电脑对账.mjs 把仓库和本机设定库对上。
// 令牌（fine-grained token，只给这个仓库的 Contents 读写）存在手机 localStorage。
import { CONFIG } from './config.js'
import { NeedLogin, StaleWrite } from './errors.js'

const KT = 'qj-gh-token', KR = 'qj-gh-repo'
const token = () => localStorage.getItem(KT) || ''
const repo = () => localStorage.getItem(KR) || CONFIG.githubRepo
const api = p => `https://api.github.com/repos/${repo()}/${p}`
const encPath = rel => rel.split('/').map(encodeURIComponent).join('/')
const b64ToText = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\n/g, '')), c => c.charCodeAt(0)))
const textToB64 = t => { const u = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }

async function call(url, opt = {}) {
  if (!token()) throw new NeedLogin('还没填 GitHub 令牌')
  const r = await fetch(url, { ...opt, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.headers || {}), Authorization: 'Bearer ' + token() } })
  if (r.status === 401) throw new NeedLogin('GitHub 令牌不对或过期了')
  return r
}

// 一次同步开头先拿整个仓库的文件清单（每个文件一个 sha），没变的文件就不用下载
let tree = null
export const githubBackend = {
  id: 'github',
  name: 'GitHub',
  async status() { return { signedIn: !!token(), who: repo(), needToken: !token() } },
  setToken(t, r) { localStorage.setItem(KT, t.trim()); if (r) localStorage.setItem(KR, r.trim()) },
  repo,
  async signIn() {},
  async signOut() { localStorage.removeItem(KT) },
  async begin() {
    const r = await call(api('git/trees/HEAD?recursive=1'))
    if (!r.ok) throw new Error(`读仓库清单失败（${r.status}）`)
    tree = new Map((await r.json()).tree.filter(x => x.type === 'blob').map(x => [x.path, x.sha]))
  },
  async get(rel, known) {
    if (tree) { const s = tree.get(rel); if (!s) return null; if (known && s === known) return { unchanged: true } }
    const r = await call(api('contents/' + encPath(rel)))
    if (r.status === 404) return null
    if (!r.ok) throw new Error(`读 ${rel} 失败（${r.status}）`)
    const j = await r.json()
    let text
    if (j.content) text = b64ToText(j.content)
    else { const raw = await call(api('git/blobs/' + j.sha)); text = b64ToText((await raw.json()).content) } // 超过 1MB 的文件
    return { data: JSON.parse(text), etag: j.sha }
  },
  async put(rel, data, sha) {
    const r = await call(api('contents/' + encPath(rel)), { method: 'PUT', body: JSON.stringify({ message: '手机改：' + rel, content: textToB64(JSON.stringify(data, null, 1)), sha }) })
    if (r.status === 409 || r.status === 422) throw new StaleWrite()
    if (!r.ok) throw new Error(`写 ${rel} 失败（${r.status}）`)
    const nsha = (await r.json()).content.sha
    tree?.set(rel, nsha)
    return { etag: nsha }
  },
  // GitHub 每次写都留历史版本，不另存备份
  async putNew() {},
  async font() {
    const r = await call(api('contents/' + encPath(CONFIG.githubFont)), { headers: { Accept: 'application/vnd.github.raw' } })
    if (!r.ok) throw new Error(`字体读不到（${r.status}）`)
    return r.arrayBuffer()
  },
  // 电脑对账时两边都改了同一条、电脑没法定的，放在 待挑.json 里，手机取走后清空
  async takePending() {
    const x = await this.get('待挑.json')
    if (!x || !Array.isArray(x.data) || !x.data.length) return []
    await this.put('待挑.json', [], x.etag)
    return x.data
  },
}
