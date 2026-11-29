// 手机本地存储（IndexedDB）。四张表：
// files     云端文件上次读到的样子 { data, etag, at }，键 = 相对设定库的路径
// edits     手机上改了、还没同步的条目 { rel, id, base（改之前云端的样子）, mine（现在的样子）, at }
// conflicts 同步时发现两边都改了的条目 { rel, id, base, mine, theirs, at }
// meta      杂项（上次同步时间、今天备份过哪些文件）
const NAME = 'qj-mobile', VER = 1, STORES = ['files', 'edits', 'conflicts', 'meta']
let dbp
const open = () => dbp ||= new Promise((res, rej) => {
  const r = indexedDB.open(NAME, VER)
  r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s) }
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
})
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
const st = async (s, mode = 'readonly') => (await open()).transaction(s, mode).objectStore(s)

export const get = async (s, k) => req((await st(s)).get(k))
export const put = async (s, k, v) => req((await st(s, 'readwrite')).put(v, k))
export const del = async (s, k) => req((await st(s, 'readwrite')).delete(k))
export async function all(s) {
  const o = await st(s)
  const [ks, vs] = await Promise.all([req(o.getAllKeys()), req(o.getAll())])
  return ks.map((k, i) => [k, vs[i]])
}

// 请 iOS 别在空间紧时清掉本地数据（装到主屏幕后基本都会同意）
export const persist = () => navigator.storage?.persist?.().catch(() => false)
