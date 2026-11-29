// 同步逻辑：和用哪种同步方式无关（同步方式见 backend-*.js）。
//
// 手机改一个条目时，先记下它改之前云端的样子（base）和现在的样子（mine），存在手机本地。
// 同步一个文件：
//   1. 读云端现在的文件（带 rev 和 etag）。
//   2. 每个改过的条目：云端那条还是 base → 用手机版；云端已经和手机版一样 → 不用动；
//      云端那条也被改了 → 冲突，两版都留着让你挑，不覆盖。
//   3. 有要写的：当天第一次写这个文件先存一份到 备份\日期\，再把 rev 加 1、写回去；
//      写的时候 etag 对不上（这几秒里电脑也存了）就从第 1 步重来。
// OneDrive 的整文件上传本身是一次换掉的，不会写一半，所以不另写 .tmp。
import * as db from './db.js'
import { StaleWrite } from './errors.js'

export const ENTRY_FILES = ['条目/牌.json', '条目/物件.json', '条目/敌人.json', '条目/角色.json']
export const BASE_FILES = [...ENTRY_FILES, '目录.json', '用语规则.json']

let backend = null
export const setBackend = b => { backend = b }
export const getBackend = () => backend

const clone = x => x == null ? x : JSON.parse(JSON.stringify(x))
export const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export const file = rel => db.get('files', rel)
export async function pull(rel) {
  const old = await file(rel)
  const r = await backend.get(rel, old?.etag)
  if (r?.unchanged) return old
  if (!r) return null
  const rec = { data: r.data, etag: r.etag, at: Date.now() }
  await db.put('files', rel, rec)
  return rec
}

// ---- 手机上的改动 ----
// mine = null 表示删掉这条；新建的条目 base 是 null
export async function saveEdit(rel, id, mine) {
  const key = rel + '#' + id
  let e = await db.get('edits', key)
  if (!e) {
    const f = await file(rel)
    e = { rel, id, base: clone(f.data.items.find(x => x.id === id) ?? null) }
  }
  e.mine = clone(mine ?? null); e.at = Date.now()
  if (same(e.mine, e.base)) await db.del('edits', key)
  else await db.put('edits', key, e)
}
export const dropEdit = (rel, id) => db.del('edits', rel + '#' + id)
export const deleteEntry = (rel, id) => saveEdit(rel, id, null)

// 一个条目文件在手机上看到的样子：云端上次的版本 + 手机的改动（删掉的不列，新建的排在最后）
export async function view(rel) {
  const f = await file(rel)
  if (!f) return null
  const eds = new Map((await db.all('edits')).filter(([, e]) => e.rel === rel).map(([, e]) => [e.id, e]))
  const cfs = new Set((await db.all('conflicts')).filter(([, c]) => c.rel === rel).map(([, c]) => c.id))
  const out = []
  for (const x of f.data.items) {
    const e = eds.get(x.id); eds.delete(x.id)
    if (e && e.mine == null) continue
    out.push({ item: e ? e.mine : x, edited: !!e, conflict: cfs.has(x.id), base: x })
  }
  for (const e of eds.values()) if (e.mine) out.push({ item: e.mine, edited: true, isNew: !e.base, conflict: cfs.has(e.id), base: e.base })
  return out
}

// ---- 冲突 ----
// merged = 你挑好的样子。和云端版一样就只是丢掉手机改动；否则变成一条新改动（base 换成云端版），下次同步写上去。
export async function resolve(key, merged) {
  const c = await db.get('conflicts', key)
  if (!c) return
  const f = await file(c.rel)
  if (f) {   // 手机里存的云端样子换成电脑版
    const i = f.data.items.findIndex(x => x.id === c.id)
    if (c.theirs) { if (i >= 0) f.data.items[i] = clone(c.theirs); else f.data.items.push(clone(c.theirs)) }
    else if (i >= 0) f.data.items.splice(i, 1)
    await db.put('files', c.rel, f)
  }
  if (same(merged, c.theirs)) await db.del('edits', key)
  else await db.put('edits', key, { rel: c.rel, id: c.id, base: clone(c.theirs), mine: clone(merged), at: Date.now() })
  await db.del('conflicts', key)
}

// ---- 同步一遍 ----
let running = null
export const syncing = () => !!running
export function syncAll() { return running ||= doSync().finally(() => { running = null }) }

async function doSync() {
  const report = { sent: 0, conflicts: 0, files: 0 }
  await backend.begin?.()
  // 电脑对账时留下的「两边都改了」：变成手机上的待挑（手机版 = 手机写上去的那版，电脑版 = 现在云端的）
  for (const p of (await backend.takePending?.()) || []) {
    await db.put('conflicts', p.rel + '#' + p.id, { rel: p.rel, id: p.id, base: null, mine: p.phone, theirs: p.pc, at: Date.now() })
    report.conflicts++
  }
  const edits = (await db.all('edits')).map(([, e]) => e)
  for (const rel of BASE_FILES) {
    const mine = edits.filter(e => e.rel === rel)
    if (mine.length) await pushFile(rel, mine, report)
    else await pull(rel)
    report.files++
  }
  // 页面只读：目录里的每一页都拿一份，离线也能看（没变的只问一下 etag，不重新下载）
  const dir = (await file('目录.json'))?.data
  const pages = (dir?.pages || []).map(p => `页面/${p.id}.json`)
  for (let i = 0; i < pages.length; i += 6) await Promise.all(pages.slice(i, i + 6).map(rel => pull(rel).catch(() => null)))
  await db.put('meta', 'lastSync', Date.now())
  return report
}

async function pushFile(rel, edits, report, tries = 0) {
  const r = await backend.get(rel)
  if (!r) throw new Error(rel + ' 在云端找不到')
  const original = JSON.stringify(r.data, null, 1)
  const data = r.data, items = data.items
  const applied = [], conflicts = []
  let changed = false
  for (const e of edits) {
    const i = items.findIndex(x => x.id === e.id)
    const theirs = i < 0 ? null : items[i]
    if (same(theirs, e.mine)) applied.push(e)                                  // 云端已经是这样（删掉的也已经没了）
    else if (same(theirs, e.base)) {                                           // 云端没动过：用手机的
      if (e.mine == null) items.splice(i, 1)                                   // 删掉
      else if (i < 0) items.push(clone(e.mine))                                // 新建
      else items[i] = clone(e.mine)
      applied.push(e); changed = true
    }
    else conflicts.push({ rel, id: e.id, base: e.base, mine: e.mine, theirs: clone(theirs), at: Date.now() })
  }
  let etag = r.etag
  if (changed) {
    const bk = 'bak:' + today() + ':' + rel
    if (!(await db.get('meta', bk))) { await backend.putNew(`备份/${today()}/${rel}`, original); await db.put('meta', bk, 1) }
    data.rev = (data.rev ?? 0) + 1
    data.updated = new Date().toISOString()
    try { etag = (await backend.put(rel, data, r.etag)).etag }
    catch (err) { if (err instanceof StaleWrite && tries < 3) return pushFile(rel, edits, report, tries + 1); throw err }
  }
  // 写成功了才动本地记录
  await db.put('files', rel, { data, etag, at: Date.now() })
  for (const e of applied) await db.del('edits', rel + '#' + e.id)
  for (const c of conflicts) { await db.put('conflicts', rel + '#' + c.id, c); await db.del('edits', rel + '#' + c.id) }
  report.sent += applied.length
  report.conflicts += conflicts.length
}
