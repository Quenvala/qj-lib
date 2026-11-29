// 同步方式一：本机测试服务（serve.mjs），读写的是 测试数据\ 里的复制品，不碰正本。
// 每种同步方式都长这样：status / signIn / signOut / get / put / putNew / font。
// 以后换坚果云、小服务器，照这个样子另写一个文件就行，界面和同步逻辑不用动。
import { StaleWrite } from './errors.js'

const url = rel => '/api/file?f=' + encodeURIComponent(rel)

export const localBackend = {
  id: 'local',
  name: '本机测试数据',
  async status() { return { signedIn: true, who: '本机 serve.mjs（测试数据\\）' } },
  async signIn() {},
  async signOut() {},
  // 读一个文件：{ data, etag }；没有这个文件返回 null
  // known = 手机上已有那份的 etag，没变就返回 { unchanged: true }
  async get(rel, known) {
    const r = await fetch(url(rel), { cache: 'no-store', headers: known ? { 'If-None-Match': known } : {} })
    if (r.status === 304) return { unchanged: true }
    if (r.status === 404) return null
    if (!r.ok) throw new Error(`读 ${rel} 失败（${r.status}）`)
    return { data: await r.json(), etag: r.headers.get('ETag') }
  },
  // 覆盖写：etag 和云端现在的对不上就抛 StaleWrite
  async put(rel, data, etag) {
    const r = await fetch(url(rel), { method: 'PUT', headers: { 'Content-Type': 'application/json; charset=utf-8', 'If-Match': etag }, body: JSON.stringify(data, null, 1) })
    if (r.status === 412) throw new StaleWrite()
    if (!r.ok) throw new Error(`写 ${rel} 失败（${r.status}）`)
    return { etag: r.headers.get('ETag') }
  },
  // 只在文件不存在时写（备份用）；已经有了就什么都不做
  async putNew(rel, text) {
    const r = await fetch(url(rel), { method: 'PUT', headers: { 'Content-Type': 'application/json; charset=utf-8', 'If-None-Match': '*' }, body: text })
    if (r.status === 412 || r.ok) return
    throw new Error(`备份 ${rel} 失败（${r.status}）`)
  },
  async font() { const r = await fetch('/font.ttf'); if (!r.ok) throw new Error('字体读不到'); return r.arrayBuffer() },
}
