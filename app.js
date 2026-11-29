// 倾绝设定库 · 手机版（试做）。界面在这里；数据怎么存、怎么同步在 sync.js，同步到哪在 backend-*.js。
import * as db from './db.js'
import * as sync from './sync.js'
import { NeedLogin } from './errors.js'
import { localBackend } from './backend-local.js'
import { onedriveBackend } from './backend-onedrive.js'
import { githubBackend } from './backend-github.js'
import * as auth from './auth-ms.js'

const BACKENDS = { github: githubBackend, local: localBackend, onedrive: onedriveBackend }
const ROUTE = { 威势: '#FF6D01', 玄虚: '#FF00FF', 刚鸷: '#CC0000', 精微: '#1155CC', 摧灭: '#9900FF', 飘渺: '#188038', 无相: '#6f6f6f' }
const KINDS = {
  card: { rel: '条目/牌.json', label: '牌' },
  item: { rel: '条目/物件.json', label: '物件' },
  enemy: { rel: '条目/敌人.json', label: '敌人' },
}
// 各类条目能在手机上改的格子：[路径, 名字, 样式]
const FIELDS = {
  card: [['name', '名字', 'line'], ['vg.star', '星级', 'stars0'], ['vg.threat', '威胁', 'threat'], ['vg.text', '效果', 'text'], ['vg.note', '备注', 'note']],
  item: [['name', '名字', 'line'], ['vg.star', '星级', 'stars'], ['vg.text', '效果', 'text'], ['vg.source', '来源', 'note'], ['vg.note', '备注', 'note']],
  enemy: [['name', '名字', 'line'], ['vg.hp', '气血', 'num5'], ['vg.sx', '神识', 'num'], ['vg.height', '身高（厘米）', 'num5'], ['vg.text', '行动', 'text'], ['vg.traits', '特性', 'text'], ['vg.pattern', '行动规律', 'note'], ['vg.note', '备注', 'note']],
}

const S = { tab: 'card', q: '', filter: { card: 'all', item: 'all', enemy: 'all' }, rows: {}, chars: new Map(), dir: null, pending: 0, conflicts: 0, busy: false, err: '' }
const $ = s => document.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const getP = (o, p) => p.split('.').reduce((a, k) => a?.[k], o)
const setP = (o, p, v) => { const ks = p.split('.'); let a = o; for (const k of ks.slice(0, -1)) a = a[k] ||= {}; a[ks.at(-1)] = v }
const strip = h => String(h || '').replace(/<\/(p|li|h\d)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const kindOfRel = rel => Object.keys(KINDS).find(k => KINDS[k].rel === rel)
function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true }, ms) }
function hl(text, q) { const s = esc(text); if (!q) return s; const i = s.toLowerCase().indexOf(esc(q).toLowerCase()); return i < 0 ? s : s.slice(0, i) + '<mark>' + s.slice(i, i + esc(q).length) + '</mark>' + s.slice(i + esc(q).length) }

// ---------------- 读本地数据 ----------------
async function loadAll() {
  for (const [k, K] of Object.entries(KINDS)) S.rows[k] = (await sync.view(K.rel)) || []
  const ch = await sync.file('条目/角色.json')
  S.chars = new Map((ch?.data.items || []).map(c => [c.id, c]))
  S.dir = (await sync.file('目录.json'))?.data || null
  S.pending = (await db.all('edits')).length
  S.conflicts = (await db.all('conflicts')).length
}

// ---------------- 顶上的同步状态 ----------------
function renderPill() {
  const p = $('#pill')
  let t = '已同步', cls = ''
  if (S.busy) t = '同步中…'
  else if (S.conflicts) { t = `${S.conflicts} 处要你挑`; cls = 'bad' }
  else if (S.err) { t = S.pending ? `${S.pending} 条待同步 · ${S.err}` : S.err; cls = 'dirty' }
  else if (S.pending) { t = `${S.pending} 条待同步`; cls = 'dirty' }
  if (!navigator.onLine && !S.busy) { t = '离线' + (S.pending ? ` · ${S.pending} 条待同步` : ''); cls = 'dirty' }
  p.textContent = t; p.className = 'pill ' + cls
}

async function runSync(quiet) {
  if (S.busy || !navigator.onLine) { renderPill(); return }
  S.busy = true; S.err = ''; renderPill()
  try {
    const r = await sync.syncAll()
    if (!quiet || r.sent || r.conflicts) toast(r.conflicts ? `同步完：${r.sent} 条写上去了，${r.conflicts} 条两边都改了，去「同步」页挑` : r.sent ? `同步完：${r.sent} 条写上去了` : '同步完，云端没有新改动要写')
    ensureFont()
  } catch (e) {
    S.err = e instanceof NeedLogin ? (sync.getBackend().id === 'github' ? '要填令牌' : '要登录') : '没同步上'
    if (!quiet || !(e instanceof NeedLogin)) toast((e instanceof NeedLogin ? '要先登录（同步页）：' : '同步失败：') + e.message, 3500)
  } finally {
    S.busy = false
    await loadAll(); render()
  }
}
let autoT
const autoSync = () => { clearTimeout(autoT); autoT = setTimeout(() => runSync(true), 6000) }

// ---------------- 字体：金陵存在手机里 ----------------
let fontOk = false
async function ensureFont(force) {
  if (fontOk) return
  try {
    const c = await caches.open('qj-font')
    let res = await c.match('/__font')
    if (!res) {
      const buf = await sync.getBackend().font()
      await c.put('/__font', new Response(buf, { headers: { 'Content-Type': 'font/ttf' } }))
      res = await c.match('/__font')
    }
    const f = new FontFace('JL', await res.arrayBuffer())
    await f.load(); document.fonts.add(f); fontOk = true
  } catch (e) { if (force) toast('字体没下载成功：' + e.message) }
}

// ---------------- 列表 ----------------
function chipsFor(tab) {
  if (tab === 'card') {
    const owners = [...new Set(S.rows.card.map(r => r.item.vg?.owner).filter(Boolean))]
    return [['all', '全部'], ...owners.map(o => [o, S.chars.get(o)?.name || o, S.chars.get(o)?.vg?.color]), ['k:神识', '神识牌'], ['k:神摧', '神摧牌']]
  }
  if (tab === 'item') return [['all', '全部'], ['t:物品', '物品'], ['t:装备', '装备'], ['t:功法', '功法']]
  if (tab === 'enemy') return [['all', '全部'], ...[...new Set(S.rows.enemy.map(r => r.item.vg?.group).filter(Boolean))].map(g => ['g:' + g, g])]
  return []
}
function passFilter(tab, it) {
  const f = S.filter[tab]; if (f === 'all') return true
  const v = it.vg || {}
  if (f.startsWith('k:')) return v.kind === f.slice(2)
  if (f.startsWith('t:')) return v.type === f.slice(2)
  if (f.startsWith('g:')) return v.group === f.slice(2)
  return v.owner === f
}
function searchText(it) { const v = it.vg || {}; return [it.name, v.text, v.traits, v.pattern, v.note, v.source, v.skill, v.sub, v.kind, v.route].filter(Boolean).join('\n').toLowerCase() }
function snippet(it, q) {
  const v = it.vg || {}
  const body = [v.text, v.traits, v.pattern].filter(Boolean).join('\n')
  if (!q) return body
  const all = [body, v.note, v.source].filter(Boolean).join('\n')
  const i = all.toLowerCase().indexOf(q.toLowerCase())
  return i < 0 ? body : all.slice(Math.max(0, i - 18), i + 60)
}
function threatOf(v) { if (v.threat != null) return v.threat; if (v.kind === '神识') return 0; return /迅疾/.test(v.text || '') ? 0 : 1 }
function stars(n) { return n ? '★'.repeat(n) : '' }

function rowHTML(kind, r, q) {
  const it = r.item, v = it.vg || {}
  let bar = '#ccc', mt = '', th = ''
  if (kind === 'card') {
    bar = v.kind === '神识' ? '#7a4fb0' : v.kind === '神摧' ? '#134F5C' : ROUTE[v.route] || '#bbb'
    mt = [S.chars.get(v.owner)?.vg?.short, v.kind, v.skill, v.route].filter(Boolean).join(' · ')
    th = `<div class="th">${threatOf(v)}</div>`
  } else if (kind === 'item') {
    bar = S.chars.get(v.owner)?.vg?.color || '#bbb'
    mt = [v.type, v.sub, S.chars.get(v.owner)?.name, ...(v.tags || [])].filter(Boolean).join(' · ')
  } else {
    bar = v.color || '#bbb'
    mt = `气血 ${v.hp ?? '—'} · 神识 ${v.sx ?? '—'}` + (v.group ? ' · ' + v.group : '')
  }
  const flag = r.conflict ? '<span class="flag bad">要挑</span>' : r.edited ? '<span class="flag">未同步</span>' : ''
  return `<button class="row" style="--bar:${esc(bar)}" data-open="${kind}:${esc(it.id)}">${th}<div class="bd"><div class="nm">${hl(it.name, q)}<span class="star">${stars(v.star)}</span></div><div class="mt">${esc(mt)}</div><div class="tx">${hl(snippet(it, q), q)}</div></div>${flag}</button>`
}

function renderList() {
  const tab = S.tab, q = S.q.trim()
  const main = $('#main')
  if (tab === 'sync' && !q) return renderSync()
  if (!S.dir) { main.innerHTML = `<div class="empty">手机里还没有设定库。<br>点右下角「同步」，贴上令牌，再点「保存并同步」。</div>`; return }
  if (q) { // 搜索：牌、物件、敌人、规则页一起找
    const ql = q.toLowerCase()
    let html = '', n = 0
    for (const k of Object.keys(KINDS)) {
      const hits = S.rows[k].filter(r => searchText(r.item).includes(ql))
      if (!hits.length) continue
      n += hits.length
      html += `<div class="group">${KINDS[k].label} · ${hits.length}</div>` + hits.slice(0, 80).map(r => rowHTML(k, r, q)).join('')
    }
    const ph = pageHits(ql)
    if (ph.length) { n += ph.length; html += `<div class="group">规则页 · ${ph.length}</div>` + ph.map(h => `<button class="row" style="--bar:#999" data-page="${esc(h.id)}" data-q="${esc(q)}"><div class="bd"><div class="nm">${esc(h.title)}</div><div class="tx">${hl(h.snip, q)}</div></div></button>`).join('') }
    main.innerHTML = n ? html : `<div class="empty">没找到「${esc(q)}」</div>`
    return
  }
  if (tab === 'rules') return renderRules()
  if (tab === 'sync') return renderSync()
  const rows = S.rows[tab].filter(r => passFilter(tab, r.item))
  main.innerHTML = `<div class="count">${rows.length} 条</div>` + rows.map(r => rowHTML(tab, r)).join('')
}

function renderChips() {
  const el = $('#chips')
  if (S.q.trim() || !KINDS[S.tab]) { el.innerHTML = ''; return }
  el.innerHTML = chipsFor(S.tab).map(([k, l, c]) => `<button class="chip ${S.filter[S.tab] === k ? 'on' : ''}" data-chip="${esc(k)}">${c ? `<i style="background:${esc(c)}"></i>` : ''}${esc(l)}</button>`).join('')
}

function render() {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab && !S.q.trim()))
  $('#qx').classList.toggle('on', !!S.q)
  renderPill(); renderChips(); renderList()
}

// ---------------- 规则页 ----------------
const pageCache = new Map()
async function loadPages() {
  pageCache.clear()
  for (const [rel, f] of await db.all('files')) if (rel.startsWith('页面/')) pageCache.set(f.data.id, f.data)
}
function pageText(p) { return (p.rows || []).flatMap(r => r.blocks || []).filter(b => b.type === 'text').map(b => strip(b.html)).join('\n') }
function pageHits(ql) {
  const out = []
  for (const p of pageCache.values()) {
    const t = pageText(p), i = t.toLowerCase().indexOf(ql)
    if (i >= 0 || (p.title || '').toLowerCase().includes(ql)) out.push({ id: p.id, title: p.title, snip: i >= 0 ? t.slice(Math.max(0, i - 16), i + 60).replace(/\n/g, ' ') : '' })
  }
  return out.slice(0, 30)
}
function renderRules() {
  const dir = S.dir
  const kids = new Map()
  for (const p of dir.pages) { const k = (p.section || '') + '|' + (p.parent || ''); if (!kids.has(k)) kids.set(k, []); kids.get(k).push(p) }
  let html = '<div class="tree">'
  const walk = (sec, parent, depth) => { for (const p of kids.get(sec + '|' + (parent || '')) || []) { html += `<button class="row" style="--bar:${depth ? '#d8d2c4' : '#999'};--ind:${depth * 16}px" data-page="${esc(p.id)}"><div class="bd"><div class="nm" style="font-size:${depth ? 17 : 19}px">${esc(p.title)}</div></div>${pageCache.has(p.id) ? '' : '<span class="flag">没下载</span>'}</button>`; walk(sec, p.id, depth + 1) } }
  for (const s of dir.sections) { html += `<div class="sec">${esc(s.name)}</div>`; walk(s.id, null, 0) }
  $('#main').innerHTML = html + '</div>'
}
// 分类页的条目是自动摆的，手机版按类直接列出来
const CAT_PAGES = { p_items: ['item', v => v.type === '物品'], p_equip: ['item', v => v.type === '装备'], p_xinfa: ['item', v => v.type === '功法'], p_enemies: ['enemy', () => true], p_sxc: ['card', v => v.kind === '神识'], p_shencui: ['card', v => v.kind === '神摧'] }
const BLOCK_KIND = { card: 'card', item: 'item', enemy: 'enemy' }
function openPage(id, q) {
  const p = pageCache.get(id), meta = S.dir?.pages.find(x => x.id === id)
  const title = p?.title || meta?.title || id
  let html = '<div class="page">'
  if (!p) html += '<div class="empty">这页还没下载到手机，同步一次就有。</div>'
  else {
    for (const r of p.rows || []) {
      if (r.zone && p.zones) { const z = (p.zones || []).find(z => z.id === r.zone); if (z?.title) html += `<h3>${esc(z.title)}</h3>` }
      for (const b of r.blocks || []) {
        if (b.type === 'text') html += `<div class="blk">${b.html || ''}</div>`
        else if (BLOCK_KIND[b.type]) { const k = BLOCK_KIND[b.type]; const row = S.rows[k].find(x => x.item.id === b.ref); if (row) html += rowHTML(k, row) }
      }
    }
    const cat = CAT_PAGES[id]
    if (cat) { const [k, f] = cat; html += S.rows[k].filter(r => f(r.item.vg || {})).map(r => rowHTML(k, r)).join('') }
  }
  html += '</div>'
  const sh = openSheet(title, '只读 · 排版改动用电脑编辑器', html)
  sh.querySelectorAll('.blk a').forEach(a => a.removeAttribute('href'))
  if (q) markIn(sh.querySelector('.page'), q)
}
function markIn(root, q) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), ql = q.toLowerCase(), hits = []
  while (w.nextNode()) { const n = w.currentNode, i = n.data.toLowerCase().indexOf(ql); if (i >= 0 && !n.parentElement.closest('.row')) hits.push([n, i]) }
  for (const [n, i] of hits) { const m = document.createElement('mark'); const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + q.length); r.surroundContents(m) }
  hits.length && setTimeout(() => root.querySelector('mark')?.scrollIntoView({ block: 'center' }), 260)
}

// ---------------- 全屏页（叠着开） ----------------
function openSheet(title, sub, bodyHTML) {
  const el = document.createElement('section')
  el.className = 'sheet'
  el.innerHTML = `<div class="bar"><button class="back">‹ 返回</button><div class="bt">${esc(title)}</div><div class="st">${esc(sub || '')}</div></div><div class="body">${bodyHTML}</div>`
  el.querySelector('.back').onclick = () => closeSheet(el)
  $('#sheets').append(el)
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')))
  return el
}
function closeSheet(el) {
  document.activeElement?.blur?.()
  $('#nudge').hidden = true; nudgeTA = null
  el.classList.remove('in')
  setTimeout(() => { el.remove(); if (!$('#sheets').children.length) render() }, 230)
}

// ---------------- 编辑一个条目 ----------------
function openEditor(kind, id) {
  const rel = KINDS[kind].rel
  const row = S.rows[kind].find(r => r.item.id === id)
  if (!row) return
  const cur = JSON.parse(JSON.stringify(row.item)), base = row.base, v = cur.vg || {}
  let facts = []
  if (kind === 'card') facts = [S.chars.get(v.owner)?.name, v.kind, v.skill, v.route, v.action && '动作：' + v.action, cur.id]
  if (kind === 'item') facts = [v.type, v.sub, S.chars.get(v.owner)?.name, ...(v.tags || []), cur.id]
  if (kind === 'enemy') facts = [v.group, v.demo && 'demo：' + v.demo, cur.id]
  let html = `<div class="facts">${facts.filter(Boolean).map(f => `<span>${esc(f)}</span>`).join('')}</div><div class="diffline" hidden></div>`
  for (const [path, label, type] of FIELDS[kind]) html += fieldHTML(path, label, type, getP(cur, path))
  if (kind === 'enemy' && cur.lore) html += `<div class="fld"><label>台词（只读）</label><div class="lore">${cur.lore}</div></div>`
  if (row.conflict) html = `<p class="diffline" style="color:var(--warn)">这条手机、电脑都改了，先去「同步」页挑一版，挑完才能接着改。</p>` + html.replace(/<(input|textarea)/g, '<$1 disabled').replace(/<button data-/g, '<button disabled data-')
  html += `<button class="revert" hidden>撤回这条在手机上的改动</button>`
  const sh = openSheet(cur.name, row.edited ? '未同步' : '', html)
  const st = sh.querySelector('.st'), diffEl = sh.querySelector('.diffline'), revert = sh.querySelector('.revert')

  const refresh = () => {
    const ch = FIELDS[kind].filter(([p]) => !sync.same(getP(cur, p), getP(base, p)))
    sh.querySelectorAll('.fld[data-p]').forEach(f => f.classList.toggle('changed', ch.some(([p]) => p === f.dataset.p)))
    diffEl.hidden = !ch.length
    diffEl.textContent = '改了：' + ch.map(([p, l, t]) => t === 'text' || t === 'note' ? l : `${l} ${fmt(getP(base, p), t)}→${fmt(getP(cur, p), t)}`).join('、')
    revert.hidden = !ch.length
    st.textContent = ch.length ? '未同步' : ''
  }
  let saveT
  const save = () => { clearTimeout(saveT); saveT = setTimeout(async () => { await sync.saveEdit(rel, id, cur); await loadAll(); renderPill(); autoSync() }, 300) }
  const set = (path, val) => { setP(cur, path, val); if (path === 'name') sh.querySelector('.bt').textContent = val; refresh(); save() }

  sh.querySelectorAll('.fld[data-p]').forEach(f => {
    const path = f.dataset.p, type = f.dataset.t
    const inp = f.querySelector('input,textarea')
    if (inp) {
      if (inp.tagName === 'TEXTAREA') { grow(inp); inp.addEventListener('input', () => grow(inp)) }
      inp.addEventListener('input', () => set(path, inp.value))
      if (type === 'text') attachNudge(inp)
    }
    f.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
      const val = b.dataset.v === 'null' ? null : +b.dataset.v
      set(path, val)
      f.querySelectorAll('[data-v]').forEach(x => { const n = +x.dataset.v; x.classList.toggle('on', type.startsWith('stars') ? (n === 0 ? val === 0 : n <= val) : x.dataset.v === String(val)) })
    })
    f.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
      const n = Math.max(0, (+getP(cur, path) || 0) + +b.dataset.d)
      set(path, n); f.querySelector('.v').textContent = n
    })
  })
  revert.onclick = async () => {
    if (!confirm('撤回这条在手机上的所有改动？')) return
    await sync.dropEdit(rel, id); await loadAll(); closeSheet(sh)
  }
  refresh()
}
function fmt(v, t) { if (t === 'threat' && v == null) return '自动'; return v ?? '空' }
function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px' }
function fieldHTML(path, label, type, val) {
  let inner = ''
  if (type === 'line') inner = `<input type="text" value="${esc(val)}" enterkeyhint="done">`
  else if (type === 'text') inner = `<textarea rows="2" enterkeyhint="enter">${esc(val)}</textarea>`
  else if (type === 'note') inner = `<textarea class="small" rows="1">${esc(val)}</textarea>`
  else if (type === 'stars' || type === 'stars0') {
    const opts = type === 'stars0' ? [0, 1, 2, 3, 4, 5] : [1, 2, 3, 4, 5]
    inner = `<div class="seg stars">${opts.map(n => `<button data-v="${n}" class="${(n === 0 ? val === 0 : n <= (val || 0)) ? 'on' : ''}">${n === 0 ? '0' : '★'}</button>`).join('')}</div>`
  } else if (type === 'threat') {
    inner = `<div class="seg">${[['null', '自动'], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']].map(([k, l]) => `<button data-v="${k}" class="${String(val) === k ? 'on' : ''}">${l}</button>`).join('')}</div>`
  } else if (type === 'num' || type === 'num5') {
    const big = type === 'num5' ? `<button class="sm" data-d="-5">−5</button>` : ''
    const big2 = type === 'num5' ? `<button class="sm" data-d="5">+5</button>` : ''
    inner = `<div class="step">${big}<button data-d="-1">−</button><div class="v">${esc(val ?? 0)}</div><button data-d="1">＋</button>${big2}</div>`
  }
  return `<div class="fld" data-p="${path}" data-t="${type}"><label>${esc(label)}</label>${inner}</div>`
}

// ---------------- 文字框里改数字：光标停在数字上，右下出现 −／＋ ----------------
let nudgeTA = null
function attachNudge(ta) {
  const upd = () => setTimeout(() => showNudge(ta), 0)
  ta.addEventListener('click', upd); ta.addEventListener('keyup', upd); ta.addEventListener('input', upd); ta.addEventListener('focus', upd)
  ta.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ta) $('#nudge').hidden = true }, 120))
}
function numAt(ta) {
  const s = ta.value, c = ta.selectionStart
  let a = c, b = c
  while (a > 0 && /\d/.test(s[a - 1])) a--
  while (b < s.length && /\d/.test(s[b])) b++
  return a < b ? { a, b, n: +s.slice(a, b) } : null
}
function showNudge(ta) {
  const box = $('#nudge'), hit = ta.isConnected && document.activeElement === ta && numAt(ta)
  if (!hit) { box.hidden = true; return }
  nudgeTA = ta
  $('#nudgeNum').textContent = hit.n
  const vv = window.visualViewport
  box.style.top = ((vv ? vv.offsetTop + vv.height : innerHeight) - 62) + 'px'
  box.hidden = false
}
document.querySelectorAll('#nudge button').forEach(b => {
  b.addEventListener('pointerdown', e => e.preventDefault())
  b.addEventListener('mousedown', e => e.preventDefault())
  b.addEventListener('click', () => {
    const ta = nudgeTA, hit = ta && numAt(ta)
    if (!hit) return
    const n = Math.max(0, hit.n + +b.dataset.d), s = String(n)
    ta.value = ta.value.slice(0, hit.a) + s + ta.value.slice(hit.b)
    ta.setSelectionRange(hit.a + s.length, hit.a + s.length)
    ta.dispatchEvent(new Event('input'))
    ta.focus()
  })
})
window.visualViewport?.addEventListener('resize', () => nudgeTA && showNudge(nudgeTA))

// ---------------- 同步页 ----------------
async function renderSync() {
  const b = sync.getBackend(), st = await b.status()
  const last = await db.get('meta', 'lastSync')
  const edits = (await db.all('edits')).map(([, e]) => e)
  const cfs = (await db.all('conflicts')).map(([k, c]) => [k, c])
  const fontHas = !!(await (await caches.open('qj-font')).match('/__font'))
  let html = ''
  if (cfs.length) html += `<div class="group">两边都改了 · ${cfs.length}</div>` + cfs.map(([k, c]) => conflictHTML(k, c)).join('')
  html += `<div class="box"><h3>同步</h3><p>${esc(b.name)}${st.signedIn ? ` · 已登录 ${esc(st.who || '')}` : ' · 没登录'}</p><p class="note">上次同步：${last ? new Date(last).toLocaleString('zh-CN', { hour12: false }) : '还没有'}${navigator.onLine ? '' : ' · 现在离线'}</p>`
  if (st.needClientId) html += `<p class="note" style="color:var(--warn)">还没填微软应用的 client id（config.js），登录不了。</p>`
  if (b.id === 'github' && !st.signedIn) html += `<div class="fld" style="background:#f2eee5;margin-top:8px"><label>仓库</label><input type="text" id="ghRepo" class="small" value="${esc(b.repo())}" autocapitalize="off" autocorrect="off" spellcheck="false"></div><div class="fld" style="background:#f2eee5"><label>GitHub 令牌（github_pat_ 开头的一长串）</label><input type="text" id="ghToken" class="small" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="粘贴到这里"></div><button class="big" data-act="ghsave">保存并同步</button><a class="big light" style="display:flex;align-items:center;justify-content:center;text-decoration:none" target="_blank" rel="noopener" href="https://github.com/settings/personal-access-tokens/new?name=qj-lib-iphone&description=Qingjue+phone+editor&target_name=${esc(b.repo().split('/')[0])}&expires_in=none&contents=write">在 GitHub 生成手机令牌</a><p class="note">打开后：Repository access 选「Only select repositories」，勾 ${esc(b.repo().split('/')[1] || '')}；拉到底点 Generate token，复制那一串，回来粘贴。</p>`
  else if (b.id === 'onedrive' && !st.signedIn) html += `<button class="big" data-act="login">登录微软账号</button>`
  else html += `<button class="big" data-act="sync" ${S.busy ? 'disabled' : ''}>${S.busy ? '同步中…' : '立即同步'}</button>`
  html += `</div>`
  html += `<div class="box"><h3>没同步的改动 · ${edits.length}</h3>${edits.length ? edits.map(e => `<button class="row" style="--bar:#d9b56a" data-open="${kindOfRel(e.rel)}:${esc(e.id)}"><div class="bd"><div class="nm">${esc(e.mine?.name)}</div><div class="mt">${esc(KINDS[kindOfRel(e.rel)]?.label)} · ${new Date(e.at).toLocaleString('zh-CN', { hour12: false })}</div></div></button>`).join('') : '<p class="note">没有。</p>'}</div>`
  html += `<div class="box"><h3>同步方式</h3><div class="seg">${Object.values(BACKENDS).map(x => `<button data-be="${x.id}" class="${x.id === b.id ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div><p class="note">有没同步的改动时不能换。以后回国换坚果云或小服务器，只多一种同步方式，别的不变。</p>${st.signedIn && b.id !== 'local' ? `<button class="big light" data-act="logout">${b.id === 'github' ? '清掉令牌' : '退出登录'}</button>` : ''}</div>`
  html += `<div class="box"><h3>金陵字体</h3><p class="note">${fontHas ? '已经存在手机里。' : '还没下载（约 14 MB，同步成功后自动下载一次）。'}</p>${fontHas ? '' : '<button class="big light" data-act="font">现在下载</button>'}</div>`
  html += `<div class="box"><p class="note">试做版 · 只改条目的文字和数字；页面排版、拖动、新起一行用电脑编辑器。</p></div>`
  if (S.tab === 'sync' && !S.q.trim()) $('#main').innerHTML = html
}
const CF_LABEL = k => Object.values(FIELDS).flat().find(([p]) => p === k)?.[1] || k
function cfFields(c) {
  const k = kindOfRel(c.rel), out = []
  const paths = new Set([...FIELDS[k].map(f => f[0])])
  const walk = (o, pre) => { for (const key of Object.keys(o || {})) { const p = pre ? pre + '.' + key : key; if (o[key] && typeof o[key] === 'object' && !Array.isArray(o[key])) walk(o[key], p); else paths.add(p) } }
  walk(c.mine, ''); walk(c.theirs, '')
  for (const p of paths) if (!sync.same(getP(c.mine, p), getP(c.theirs, p))) out.push(p)
  return out
}
function conflictHTML(key, c) {
  if (!c.theirs) return `<div class="box cf" data-cf="${esc(key)}"><h3>${esc(c.mine?.name)}</h3><p>电脑上把这条删掉了，手机上改过。</p><button class="big" data-pick="mine-all">恢复成手机版</button><button class="big light" data-pick="theirs-all">也删掉，不要手机的改动</button></div>`
  const fs = cfFields(c)
  return `<div class="box cf" data-cf="${esc(key)}"><h3>${esc(c.mine?.name || c.theirs?.name)}</h3><p class="note">手机、电脑都改了这条。每一格挑一版，再点保存。</p>` +
    fs.map(p => `<div class="fn">${esc(CF_LABEL(p))}</div><button class="opt on" data-f="${esc(p)}" data-side="mine"><b>手机版</b>${esc(fmtAny(getP(c.mine, p)))}</button><button class="opt" data-f="${esc(p)}" data-side="theirs"><b>电脑版</b>${esc(fmtAny(getP(c.theirs, p)))}</button>`).join('') +
    `<button class="big" data-pick="save">按选的保存</button></div>`
}
const fmtAny = v => v == null || v === '' ? '（空）' : typeof v === 'object' ? JSON.stringify(v) : String(v)

// ---------------- 点击 ----------------
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return
  if (t.dataset.tab) { S.tab = t.dataset.tab; S.q = ''; $('#q').value = ''; render(); scrollTo(0, 0); return }
  if (t.dataset.chip) { S.filter[S.tab] = t.dataset.chip; render(); scrollTo(0, 0); return }
  if (t.dataset.open) { const [k, id] = t.dataset.open.split(/:(.*)/); openEditor(k, id); return }
  if (t.dataset.page) { openPage(t.dataset.page, t.dataset.q); return }
  if (t.id === 'pill') { S.tab = 'sync'; S.q = ''; $('#q').value = ''; render(); return }
  if (t.id === 'qx') { S.q = ''; $('#q').value = ''; render(); return }
  if (t.dataset.be) {
    if (S.pending) { toast('还有没同步的改动，先同步完再换'); return }
    localStorage.setItem('qj-backend', t.dataset.be); sync.setBackend(BACKENDS[t.dataset.be]); render(); return
  }
  const act = t.dataset.act
  if (act === 'sync') return runSync(false)
  if (act === 'ghsave') {
    const t = $('#ghToken').value.trim(), r = $('#ghRepo').value.trim()
    if (!t) { toast('先把令牌粘贴进去'); return }
    githubBackend.setToken(t, r); render(); return runSync(false)
  }
  if (act === 'login') { try { await sync.getBackend().signIn(); render() } catch (err) { toast(err.message, 3500) } return }
  if (act === 'logout') { await sync.getBackend().signOut(); render(); return }
  if (act === 'font') { toast('正在下载字体…'); await ensureFont(true); render(); return }
  const cf = t.closest('[data-cf]')
  if (cf && t.dataset.side) { cf.querySelectorAll(`.opt[data-f="${CSS.escape(t.dataset.f)}"]`).forEach(o => o.classList.toggle('on', o === t)); return }
  if (cf && t.dataset.pick) {
    const key = cf.dataset.cf, c = await db.get('conflicts', key)
    let merged
    if (t.dataset.pick === 'mine-all') merged = c.mine
    else if (t.dataset.pick === 'theirs-all') merged = c.theirs
    else { merged = JSON.parse(JSON.stringify(c.theirs)); cf.querySelectorAll('.opt.on[data-side="mine"]').forEach(o => setP(merged, o.dataset.f, JSON.parse(JSON.stringify(getP(c.mine, o.dataset.f) ?? null)))) }
    await sync.resolve(key, merged); await loadAll(); render(); toast('挑好了，下次同步写上去'); autoSync()
  }
})
let qT
$('#q').addEventListener('input', e => { S.q = e.target.value; clearTimeout(qT); qT = setTimeout(render, 120) })
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur() })
addEventListener('online', () => runSync(true))
addEventListener('offline', renderPill)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') runSync(true) })

// ---------------- 开始 ----------------
async function start() {
  const want = localStorage.getItem('qj-backend') || (/^(localhost|127\.|192\.168\.)/.test(location.hostname) ? 'local' : 'github')
  sync.setBackend(BACKENDS[want] || githubBackend)
  db.persist()
  try { if (await auth.handleRedirect()) { localStorage.setItem('qj-backend', 'onedrive'); sync.setBackend(onedriveBackend); toast('登录好了') } } catch (e) { toast(e.message, 4000) }
  await loadAll(); await loadPages(); render()
  ensureFont().catch(() => {})
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').catch(() => {})
  await runSync(true)
  await loadPages(); render()
}
start()
