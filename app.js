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
  card: { rel: '条目/牌.json', label: '牌', prefix: 'c' },
  item: { rel: '条目/物件.json', label: '物件', prefix: 'i' },
  enemy: { rel: '条目/敌人.json', label: '敌人', prefix: 'e' },
  char: { rel: '条目/角色.json', label: '角色', prefix: 'h' },
}
// 选项照电脑编辑器（编辑器\entries.js）
const NORMAL_KINDS = ['武艺', '法术', '绝技', '身法', '真气', '仪态']
const SP = ['神识', '神摧']                     // 改成、改出这两类要连带改角色的清单（照电脑编辑器 changeCardKind）
const CARD_KINDS = [...NORMAL_KINDS, ...SP]
const SKILLS = {
  武艺: ['拳脚', '剑术', '刀法', '长兵', '短械', '暗器', '重器', '箭术', '软兵'],
  法术: ['咒法', '真言', '妖法', '仙诀', '符术'],
  绝技: ['机关术', '奇门', '气功', '邪术', '炼形', '炼器', '烧丹', '毒术', '医术', '厨艺', '锻造', '诗书', '博物', '志怪', '术数', '佛法', '道术', '杂学', '音律'],
}
const ROUTES = Object.keys(ROUTE)
const ITEM_TYPES = {
  物品: ['符箓', '灵丹', '药石', '毒物', '佳肴', '杂物', '奇珍'],
  装备: ['剑', '刀', '长兵', '短械', '暗器', '重器', '盾', '弓', '软兵', '机关器', '乐器', '护甲', '妖丹', '奇毒', '法宝'],
  功法: ['心法', '神通'],
}
const DEFAULTS = {
  card: () => ({ owner: '', kind: '武艺', skill: '', route: '', star: 1, count: 0, action: '', text: '', note: '', threat: null }),
  item: () => ({ owner: '', type: '物品', sub: '', tags: [], star: 1, source: '', text: '', note: '' }),
  enemy: () => ({ short: '', color: '', group: '', hp: 0, sx: 0, height: 0, loot: [], traits: '', pattern: '', text: '', note: '', demo: '' }),
  char: () => ({ short: '', color: '', race: '', school: '', hp: 0, sx: 0, height: 0, routes: [], equip: '', gongfa: '', items: [], deck: [], sxc: [], demo: '' }),
}
const uid = p => p + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6)
const none = l => [['', l || '（无）']]
const opts = a => a.map(x => [x, x])
const charOpts = () => [['', '不限'], ...(S.rows.char || []).map(r => [r.item.id, r.item.name || '（未命名）'])]
// 各类条目能在手机上改的格子：[路径, 名字, 样式, 选项]
function fieldsFor(kind, it) {
  const v = it?.vg || {}
  if (kind === 'card') {
    const sp = SP.includes(v.kind)
    // 常改的放最前：效果、备注、威胁、星级、动作（11-29 用户定），其余照原顺序在下面
    return [['vg.text', '效果', 'text'], ['vg.note', '备注', 'note'],
      ...(sp ? [] : [['vg.threat', '威胁', 'threat'], ['vg.star', '星级', 'stars']]),
      ['vg.action', '动作（动画用）', 'line'],
      ['name', '名字', 'line'], ['vg.kind', '大类', 'sel', opts(CARD_KINDS)],
      ...(sp ? (v.kind === '神识' ? [['sxwho', '携带角色（点一下加进、拿出他的神识牌）', 'sxwho'], ['vg.tags', '标签', 'multi', opts(['通用神识'])]] : []) : [
        ...(SKILLS[v.kind] ? [['vg.skill', '小类', 'sel', [...none(), ...opts(SKILLS[v.kind])]]] : []),
        ['vg.route', '路数', 'sel', [...none(), ...opts(ROUTES)]],
        ['vg.owner', '所属角色', 'sel', charOpts()],
        ...(v.owner && S.chars.has(v.owner) ? [['vg.count', '开局张数（0 = 不在起始牌库）', 'deckn']] : [])])]
  }
  if (kind === 'item') return [['vg.text', '效果', 'text'], ['vg.note', '备注', 'note'], ['vg.star', '星级', 'stars'],
    ['name', '名字', 'line'], ['vg.type', '种类', 'sel', opts(Object.keys(ITEM_TYPES))],
    ['vg.sub', '细类', 'sel', [...none(), ...opts(ITEM_TYPES[v.type] || [])]], ['vg.owner', '所属角色', 'sel', charOpts()],
    ...(v.type === '装备' ? [['vg.tags', '标签', 'multi', opts(['神兵'])]] : []),
    ['vg.source', '来源', 'note']]
  if (kind === 'enemy') return [['name', '名字', 'line'], ['vg.short', '单字', 'line'], ['vg.group', '分组', 'group'],
    ['vg.hp', '气血', 'num5'], ['vg.sx', '神识', 'num'], ['vg.height', '身高（厘米，连帽子武器）', 'num5'],
    ['vg.text', '行动（一行一个「行动名：效果」）', 'text'], ['vg.traits', '特性（一行一条「名：效果」）', 'text'], ['vg.pattern', '行动规律', 'note'],
    ['vg.loot', '随身物品', 'idlist', 'item'], ['lore', '台词（一行一句「行动名：「台词」」）', 'lore'], ['vg.note', '备注', 'note']]
  return [['name', '名字', 'line'], ['vg.short', '单字', 'line'], ['vg.race', '种族', 'line'], ['vg.school', '门派', 'line'],
    ['vg.hp', '气血', 'num5'], ['vg.sx', '神识', 'num'], ['vg.height', '身高（厘米）', 'num5'], ['vg.routes', '路数', 'multi', opts(ROUTES)],
    ['vg.deck', '起始牌库', 'deck'], ['vg.items', '起始物品（开场随机带 2 件）', 'idlist', 'item'], ['vg.sxc', '神识牌', 'idlist', 'card'],
    ['vg.gongfa', '开场心法', 'sel', [...none(), ...S.rows.item.filter(r => r.item.vg?.type === '功法' && r.item.vg?.sub !== '神通' && (!r.item.vg.owner || r.item.vg.owner === it?.id || r.item.id === v.gongfa)).map(r => [r.item.id, r.item.name || '（未命名）'])]],
    ['lore', '传记（一段一行）', 'lore'], ['vg.note', '备注', 'note']]
}
// 「＋添加」时能挑哪些（照电脑编辑器：起始牌库只挑自己的普通牌，神识牌只挑神识牌）
const PICKERS = {
  'vg.loot': () => S.rows.item,
  'vg.items': cur => S.rows.item.filter(r => r.item.vg?.type === '物品' && (!r.item.vg.owner || r.item.vg.owner === cur.id) && !(cur.vg.items || []).includes(r.item.id)),
  'vg.sxc': cur => S.rows.card.filter(r => r.item.vg?.kind === '神识' && !(cur.vg.sxc || []).includes(r.item.id)),
  'vg.deck': cur => S.rows.card.filter(r => r.item.vg?.owner === cur.id && !SP.includes(r.item.vg.kind) && !(cur.vg.deck || []).some(d => d.card === r.item.id)),
}
const nameOf = (k, id) => S.rows[k]?.find(r => r.item.id === id)?.item.name || '（已删除）'

// ---------------- 连带改别的条目（存成那一条自己的改动，一样同步、一样能撤回） ----------------
async function touchOther(kind, id, fn) {
  const r = S.rows[kind].find(x => x.item.id === id); if (!r) return false
  const it = JSON.parse(JSON.stringify(r.item)); it.vg ||= {}
  const before = JSON.stringify(it); fn(it.vg, it)
  if (JSON.stringify(it) === before) return false
  await sync.saveEdit(KINDS[kind].rel, id, it); r.item = it
  return true
}
function setDeckIn(cv, cardId, n) {
  const deck = cv.deck || (cv.deck = []), i = deck.findIndex(d => d.card === cardId)
  if (n <= 0) { if (i >= 0) deck.splice(i, 1) } else if (i >= 0) deck[i].n = n; else deck.push({ card: cardId, n })
}
// 起始物品的来源里有「开局携带」，不是了就拿掉（同电脑编辑器 syncStartSources）
async function syncStartSources(cur) {
  const start = new Set(S.rows.char.flatMap(r => (cur && r.item.id === cur.id ? cur : r.item).vg?.items || []))
  for (const r of S.rows.item) {
    if (r.item.vg?.type !== '物品') continue
    const want = start.has(r.item.id)
    await touchOther('item', r.item.id, v => {
      const parts = String(v.source || '').split('、').map(s => s.trim()).filter(Boolean)
      if (parts.includes('开局携带') !== want) v.source = (want ? [...parts, '开局携带'] : parts.filter(p => p !== '开局携带')).join('、')
    })
  }
}
// 改牌的大类：照电脑编辑器 changeCardKind
async function cardKindSide(cur, from, to) {
  const v = cur.vg, id = cur.id, msgs = []
  if (from === to) return msgs
  if (from === '神识') {
    const hs = S.rows.char.filter(r => (r.item.vg?.sxc || []).includes(id)).map(r => r.item)
    for (const c of hs) await touchOther('char', c.id, cv => { cv.sxc = cv.sxc.filter(x => x !== id) })
    if (hs.length) msgs.push(`不再是${hs.map(c => c.name).join('、')}的神识牌`)
    if (!SP.includes(to) && !v.owner && hs.length === 1) { v.owner = hs[0].id; v.count = 0; msgs.push(`归到${hs[0].name}的进阶牌`) }
    v.tags = (v.tags || []).filter(t => t !== '通用神识')
  }
  if (SP.includes(to) && !SP.includes(from)) {
    if (v.owner) await touchOther('char', v.owner, cv => {
      if ((cv.deck || []).some(d => d.card === id)) { cv.deck = cv.deck.filter(d => d.card !== id); msgs.push('移出' + nameOf('char', v.owner) + '的起始牌库') }
      if (to === '神识' && !(cv.sxc || []).includes(id)) { cv.sxc = [...(cv.sxc || []), id]; msgs.push('成为' + nameOf('char', v.owner) + '的神识牌') }
    })
    v.count = 0
  }
  if (SP.includes(to)) { v.star = 0; v.route = ''; v.owner = ''; v.skill = '' }
  else if (!v.star) v.star = 1
  return msgs
}
// 改了一格以后要连带改的；没有就返回 null
function sideEffects(kind, cur, path, old, val) {
  if (kind === 'card' && path === 'vg.kind') return cardKindSide(cur, old, val)
  if (kind === 'card' && path === 'vg.owner') return (async () => { if (old) await touchOther('char', old, cv => { cv.deck = (cv.deck || []).filter(d => d.card !== cur.id) }); cur.vg.count = 0; return [] })()
  if (kind === 'card' && path === 'vg.count') return (async () => { if (cur.vg.owner) await touchOther('char', cur.vg.owner, cv => setDeckIn(cv, cur.id, val)); return [] })()
  if (kind === 'char' && path === 'vg.deck') return (async () => {
    for (const id of new Set([...(old || []), ...(val || [])].map(d => d.card))) { const n = (val || []).find(d => d.card === id)?.n || 0; await touchOther('card', id, cv => { if ((cv.count ?? 0) !== n) cv.count = n }) }
    return []
  })()
  if (kind === 'char' && path === 'vg.items') return (async () => { for (const id of val || []) await touchOther('item', id, iv => { if (!iv.owner) iv.owner = cur.id }); await syncStartSources(cur); return [] })()
  return null
}
// 删掉一条时，把别的条目里指着它的拿掉（起始牌库、神识牌、起始物品、开场心法、随身物品）
async function cleanupRefs(kind, id) {
  if (kind === 'card') for (const r of S.rows.char) await touchOther('char', r.item.id, cv => { if ((cv.deck || []).some(d => d.card === id)) cv.deck = cv.deck.filter(d => d.card !== id); if ((cv.sxc || []).includes(id)) cv.sxc = cv.sxc.filter(x => x !== id) })
  if (kind === 'item') {
    for (const r of S.rows.char) await touchOther('char', r.item.id, cv => { if ((cv.items || []).includes(id)) cv.items = cv.items.filter(x => x !== id); if (cv.gongfa === id) cv.gongfa = '' })
    for (const r of S.rows.enemy) await touchOther('enemy', r.item.id, ev => { if ((ev.loot || []).includes(id)) ev.loot = ev.loot.filter(x => x !== id) })
  }
  if (kind === 'char') {   // 他的起始物品拿掉「开局携带」；物品的所属本来只给起始物品用，跟着清掉
    for (const r of S.rows.item) if (r.item.vg?.type === '物品') await touchOther('item', r.item.id, v => { if (v.owner === id) v.owner = '' })
    await syncStartSources(null)
  }
}
const LABELS = { name: '名字', lore: '台词／传记', 'vg.text': '效果／行动', 'vg.traits': '特性', 'vg.pattern': '行动规律', 'vg.note': '备注', 'vg.source': '来源', 'vg.star': '星级', 'vg.threat': '威胁', 'vg.kind': '大类', 'vg.skill': '小类', 'vg.route': '路数', 'vg.owner': '所属角色', 'vg.type': '种类', 'vg.sub': '细类', 'vg.tags': '标签', 'vg.hp': '气血', 'vg.sx': '神识', 'vg.height': '身高', 'vg.group': '分组', 'vg.loot': '随身物品', 'vg.short': '单字', 'vg.race': '种族', 'vg.school': '门派', 'vg.routes': '路数', 'vg.action': '动作', 'vg.deck': '起始牌库', 'vg.items': '起始物品', 'vg.sxc': '神识牌', 'vg.gongfa': '开场心法', 'vg.count': '开局张数' }

// 台词、传记存的是 HTML：只有转成一行一行的文字再转回去一字不差的才在手机上改，有别的格式就只读
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
const escT = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const LORE = {
  enemy: {
    toText: h => (h.match(/<p>.*?<\/p>/g) || []).map(p => { const m = p.match(/^<p>(?:<strong>([^<]*)<\/strong>：)?([^<]*)<\/p>$/); if (!m) throw 0; return m[1] != null ? unesc(m[1]) + '：' + unesc(m[2]) : unesc(m[2]) }).join('\n'),
    toHtml: t => t.split('\n').filter(l => l.trim()).map(l => { const m = l.match(/^([^：「]+)：(.*)$/); return m ? `<p><strong>${escT(m[1])}</strong>：${escT(m[2])}</p>` : `<p>${escT(l)}</p>` }).join(''),
  },
  char: {
    toText: h => (h.match(/<p>.*?<\/p>/g) || []).map(p => { const m = p.match(/^<p>([^<]*)<\/p>$/); if (!m) throw 0; return unesc(m[1]) }).join('\n'),
    toHtml: t => t.split('\n').filter(l => l.trim()).map(l => `<p>${escT(l)}</p>`).join(''),
  },
}
function loreText(kind, html) {
  if (!html) return ''
  const h = html.replace(/<p>(\s|&nbsp;|<br\s*\/?>)*<\/p>/g, '')   // 空段落不算格式（拜霞弟子末尾多一个）
  try { const t = LORE[kind].toText(h); return LORE[kind].toHtml(t) === h ? t : null } catch { return null }
}

// 词条（用语规则.json）：效果文字里认出来上色，点一下看解释。只有六类词条有颜色（用户定的颜色规矩）
const KW_COLORS = { 架势: '#2f6f9f', 造诣: '#a8452c', 妨害: '#8a4bb0', 增益: '#2f8a52', 标签: '#4b4a45', 特殊: '#ff6d01' }
const KW = { re: null, map: new Map(), sym: {} }
function loadKw(g) {
  const cols = { ...KW_COLORS, ...(g?.colors || {}) }
  const list = (g?.keywords || []).filter(k => k.name && k.cat !== '备用')
  KW.map = new Map(list.map(k => [k.name, { ...k, color: KW_COLORS[k.cat] ? cols[k.cat] : '' }]))
  KW.sym = g?.catSym || {}
  KW.re = list.length ? new RegExp(list.map(k => k.name).sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g') : null
}
function rich(text) {
  text = String(text ?? '')
  if (!KW.re) return esc(text)
  let out = '', last = 0
  text.replace(KW.re, (m, i) => { const k = KW.map.get(m); out += esc(text.slice(last, i)) + `<span class="kw" data-kw="${esc(m)}"${k?.color ? ` style="color:${k.color}"` : ''}>${esc(m)}</span>`; last = i + m.length; return m })
  return out + esc(text.slice(last))
}

const S = { tab: 'card', q: '', filter: { card: 'all', item: 'all', enemy: 'all', char: 'all' }, rows: {}, chars: new Map(), dir: null, pending: 0, conflicts: 0, busy: false, err: '' }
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
  S.chars = new Map(S.rows.char.map(r => [r.item.id, r.item]))
  S.dir = (await sync.file('目录.json'))?.data || null
  loadKw((await sync.file('用语规则.json'))?.data)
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
function searchText(it) { const v = it.vg || {}; return [it.name, v.text, v.traits, v.pattern, v.note, v.source, v.skill, v.sub, v.kind, v.route, v.race, v.school, strip(it.lore)].filter(Boolean).join('\n').toLowerCase() }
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
  } else if (kind === 'enemy') {
    bar = v.color || '#bbb'
    mt = `气血 ${v.hp ?? '—'} · 神识 ${v.sx ?? '—'}` + (v.group ? ' · ' + v.group : '')
  } else {
    bar = v.color || '#bbb'
    mt = [v.race, v.school].filter(Boolean).join(' · ')
  }
  const tx = kind === 'char' ? `气血 ${v.hp ?? '—'} · 神识 ${v.sx ?? '—'} · ${(v.routes || []).join('、')}` : snippet(it, q)
  const dn = kind === 'card' ? deckN(it) : 0
  const open = dn ? `<span class="open">开场×${dn}</span>` : ''
  const flag = r.conflict ? '<span class="flag bad">要挑</span>' : r.isNew ? '<span class="flag">新建·未同步</span>' : r.edited ? '<span class="flag">未同步</span>' : ''
  return `<button class="row" style="--bar:${esc(bar)}" data-open="${kind}:${esc(it.id)}">${th}<div class="bd"><div class="nm"><span class="n">${hl(it.name || '（未命名）', q)}</span><span class="star">${stars(v.star)}</span>${open}</div><div class="mt">${esc(mt)}</div><div class="tx">${q ? hl(tx, q) : rich(tx)}</div></div>${flag}</button>`
}

// 这张牌在所属角色起始牌库里几张
function deckN(it) { const o = it.vg?.owner; return o ? (S.chars.get(o)?.vg?.deck || []).find(d => d.card === it.id)?.n || 0 : 0 }
// 牌列表的先后（只管显示，不动文件）：按角色 → 起始牌库（照牌库顺序）→ 星级 → 路数 → 原来的先后
function sortCards(rows) {
  const chars = S.rows.char.map(r => r.item.id)
  const ci = o => { const i = chars.indexOf(o); return i < 0 ? 999 : i }
  const deckPos = it => { const d = S.chars.get(it.vg?.owner)?.vg?.deck || []; const i = d.findIndex(x => x.card === it.id && x.n > 0); return i < 0 ? 999 : i }
  const ri = r => { const i = ROUTES.indexOf(r); return i < 0 ? 99 : i }
  return rows.map((r, i) => [r, i]).sort(([a, ai], [b, bi]) => {
    const x = a.item, y = b.item, xv = x.vg || {}, yv = y.vg || {}
    return ci(xv.owner) - ci(yv.owner) || deckPos(x) - deckPos(y) || (xv.star || 0) - (yv.star || 0) || ri(xv.route) - ri(yv.route) || ai - bi
  }).map(([r]) => r)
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
  let rows = S.rows[tab].filter(r => passFilter(tab, r.item))
  if (tab === 'card') rows = sortCards(rows)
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
  $('#fab').hidden = !S.dir || !!S.q.trim() || !DEFAULTS[S.tab]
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
const BLOCK_KIND = { card: 'card', item: 'item', enemy: 'enemy', char: 'char' }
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
  swipeBack(el)
  $('#sheets').append(el)
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')))
  return el
}
// 往右滑返回（11-29 用户要）：页跟着手指走，滑过三分之一或甩一下就等于点「返回」；
// 在输入框里、或能左右滚的地方开始滑不算
function swipeBack(el) {
  let x0, y0, t0, dx, on, skip
  const scrollsX = n => { for (; n && n !== el; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true; return false }
  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || el !== $('#sheets').lastElementChild) { skip = true; return }
    const t = e.target
    skip = !!t.closest('input,textarea,select,[contenteditable]') || scrollsX(t)
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); dx = 0; on = false
  }, { passive: true })
  el.addEventListener('touchmove', e => {
    if (skip) return
    const ddx = e.touches[0].clientX - x0, ddy = e.touches[0].clientY - y0
    if (!on) {
      if (Math.abs(ddx) < 10 && Math.abs(ddy) < 10) return
      if (ddx <= 0 || Math.abs(ddy) > Math.abs(ddx)) { skip = true; return }
      on = true; el.style.transition = 'none'
    }
    dx = Math.max(0, ddx); el.style.transform = `translateX(${dx}px)`
    e.preventDefault()
  }, { passive: false })
  el.addEventListener('touchend', () => {
    if (skip || !on) return
    on = false; el.style.transition = ''
    const go = dx > el.clientWidth / 3 || (dx > 40 && dx / (Date.now() - t0) > 0.5)
    el.style.transform = ''
    if (go) el.querySelector('.back').click()
  })
  el.addEventListener('touchcancel', () => { on = false; el.style.transition = ''; el.style.transform = '' })
}
function closeSheet(el) {
  document.activeElement?.blur?.()
  $('#nudge').hidden = true; nudgeTA = null; hideKw()
  el.classList.remove('in')
  setTimeout(() => { el.remove(); if (!$('#sheets').children.length) render() }, 230)
}

// ---------------- 编辑一个条目 ----------------
function openEditor(kind, id) {
  const rel = KINDS[kind].rel
  const row = S.rows[kind].find(r => r.item.id === id)
  if (!row) return
  const cur = JSON.parse(JSON.stringify(row.item)), base = row.base, isNew = !base
  cur.vg ||= {}
  const sh = openSheet(cur.name || '（未命名）', isNew ? '新建 · 未同步' : row.edited ? '未同步' : '', '')
  const body = sh.querySelector('.body'), st = sh.querySelector('.st')
  let fields = []

  let saveT, saving = Promise.resolve()
  const flush = () => { clearTimeout(saveT); return saving = saving.then(async () => { await sync.saveEdit(rel, id, cur); await loadAll(); renderPill(); autoSync() }) }
  const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 300) }

  const refresh = () => {
    const ch = isNew ? [] : fields.filter(([p]) => !sync.same(getP(cur, p), getP(base, p)))
    body.querySelectorAll('.fld[data-p]').forEach(f => f.classList.toggle('changed', ch.some(([p]) => p === f.dataset.p)))
    const diffEl = body.querySelector('.diffline')
    diffEl.hidden = !ch.length
    diffEl.textContent = '改了：' + ch.map(([p, l, t]) => ['text', 'note', 'lore', 'idlist', 'deck', 'multi', 'sxwho'].includes(t) ? l.replace(/（.*$/, '') : `${l.replace(/（.*$/, '')} ${fmt(getP(base, p), t)}→${fmt(getP(cur, p), t)}`).join('、')
    body.querySelector('.revert').hidden = isNew || !ch.length
    st.textContent = isNew ? '新建 · 未同步' : ch.length ? '未同步' : ''
  }
  let dirty = false, side = Promise.resolve()
  const set = (path, val, redraw) => {
    dirty = true
    const old = JSON.parse(JSON.stringify(getP(cur, path) ?? null))
    setP(cur, path, val)
    if (path === 'name') sh.querySelector('.bt').textContent = val || '（未命名）'
    // 改大类、种类：小类、细类、标签跟着清（同电脑编辑器）
    if (path === 'vg.kind' && !(SKILLS[val] || []).includes(cur.vg.skill)) cur.vg.skill = ''
    if (path === 'vg.type') { if (!(ITEM_TYPES[val] || []).includes(cur.vg.sub)) cur.vg.sub = ''; if (val !== '装备') cur.vg.tags = (cur.vg.tags || []).filter(t => t !== '神兵') }
    const sp = sideEffects(kind, cur, path, old, val)
    if (!sp) { save(); if (redraw) draw(); else refresh(); return }
    // 连带改别的条目：改完再存这一条、重画（大类改了格子会变）
    side = side.then(() => sp).then(async msgs => {
      await loadAll(); save(); if (redraw) draw(); else refresh()
      if (msgs?.length) toast('「' + (cur.name || '未命名') + '」' + msgs.join('，'), 3200)
    }).catch(e => toast('连带改没成功：' + e.message, 3500))
  }

  function draw() {
    const v = cur.vg
    fields = fieldsFor(kind, cur)
    let facts = [cur.id]
    if (kind === 'enemy' && v.demo) facts.unshift('demo：' + v.demo)
    if (kind === 'char' && v.demo) facts.unshift('demo：' + v.demo)
    let html = `<div class="facts">${facts.map(f => `<span>${esc(f)}</span>`).join('')}</div><div class="diffline" hidden></div>`
    for (const [path, label, type, op] of fields) html += fieldHTML(kind, path, label, type, getP(cur, path), op, cur)
    html += `<button class="revert" hidden>撤回这条在手机上的改动</button>`
    html += `<button class="revert del">${isNew ? '不要这条新建的' : '删除这条'}</button>`
    if (row.conflict) html = `<p class="diffline" style="color:var(--warn)">这条手机、电脑都改了，先去「同步」页挑一版，挑完才能接着改。</p>` + html
    body.innerHTML = html
    if (row.conflict) body.querySelectorAll('input,textarea,.fld button,.del').forEach(x => x.disabled = true)
    bind()
    refresh()
  }

  function bind() {
    body.querySelectorAll('.fld[data-p]').forEach(f => {
      const path = f.dataset.p, type = f.dataset.t
      const inp = f.querySelector('input,textarea')
      if (inp) {
        if (inp.tagName === 'TEXTAREA') { grow(inp); inp.addEventListener('input', () => grow(inp)) }
        const pv = f.querySelector('.rich')
        inp.addEventListener('input', () => {
          if (type === 'lore') set('lore', LORE[kind].toHtml(inp.value))
          else set(path, inp.value)
          if (pv) pv.innerHTML = rich(inp.value)
        })
        if (type === 'text') attachNudge(inp)
      }
      f.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
        const val = b.dataset.v === 'null' ? null : +b.dataset.v
        set(path, val)
        f.querySelectorAll('[data-v]').forEach(x => { const n = +x.dataset.v; x.classList.toggle('on', type.startsWith('stars') ? (n === 0 ? val === 0 : n <= val) : x.dataset.v === String(val)) })
      })
      f.querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
        set(path, b.dataset.s, ['vg.kind', 'vg.type', 'vg.owner'].includes(path))
        f.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x === b))
      })
      f.querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
        const a = [...(getP(cur, path) || [])], i = a.indexOf(b.dataset.m)
        if (i >= 0) a.splice(i, 1); else a.push(b.dataset.m)
        set(path, a); b.classList.toggle('on', i < 0)
      })
      f.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
        const n = Math.max(0, (+f.querySelector('.v').textContent || 0) + +b.dataset.d)
        set(path, n); f.querySelector('.v').textContent = n
      })
      // 起始牌库：每行 ↑ − 张数 ＋
      f.querySelectorAll('[data-dk]').forEach(b => b.onclick = () => {
        const deck = JSON.parse(JSON.stringify(cur.vg.deck || [])), i = +b.dataset.i
        if (b.dataset.dk === 'up') { if (i > 0) [deck[i - 1], deck[i]] = [deck[i], deck[i - 1]] }
        else { deck[i].n = Math.max(0, (deck[i].n || 0) + +b.dataset.dk); if (!deck[i].n) deck.splice(i, 1) }
        set(path, deck, true)
      })
      f.querySelector('[data-adddeck]')?.addEventListener('click', () => {
        const list = PICKERS['vg.deck'](cur)
        if (!list.length) { toast('没有可加的牌：起始牌库只放所属是' + (cur.name || '这个角色') + '的普通牌'); return }
        pickEntry('card', list, id => set(path, [...(cur.vg.deck || []), { card: id, n: 1 }], true))
      })
      // 神识牌的携带角色：改的是角色的神识牌清单
      f.querySelectorAll('[data-sx]').forEach(b => b.onclick = async () => {
        const on = !b.classList.contains('on')
        await touchOther('char', b.dataset.sx, cv => { cv.sxc = on ? [...(cv.sxc || []).filter(x => x !== id), id] : (cv.sxc || []).filter(x => x !== id) })
        await loadAll(); renderPill(); autoSync(); b.classList.toggle('on', on)
      })
      f.querySelector('[data-newgroup]')?.addEventListener('click', () => {
        const g = (prompt('新分组的名字（比如 第二章）') || '').trim()
        if (g) set(path, g, true)
      })
      f.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => set(path, (getP(cur, path) || []).filter(x => x !== b.dataset.rm), true))
      f.querySelector('[data-addloot]')?.addEventListener('click', () => {
        const pk = f.dataset.k, list = (PICKERS[path] || (() => S.rows[pk]))(cur)
        if (!list.length) { toast('没有可加的了'); return }
        pickEntry(pk, list, idPick => set(path, [...(getP(cur, path) || []), idPick], true))
      })
    })
    body.querySelector('.revert:not(.del)').onclick = async () => {
      if (!confirm('撤回这条在手机上的所有改动？\n（连带改到的别的条目不会跟着撤回，要撤到那一条里撤。）')) return
      clearTimeout(saveT); await side; await saving
      await sync.dropEdit(rel, id); await loadAll(); closeSheet(sh)
    }
    const del = body.querySelector('.del')
    if (del) del.onclick = async () => {
      const more = kind === 'char' ? '\n角色页、所属是他的牌和物件都留着，要处理在电脑上弄。' : kind === 'card' ? '\n角色的起始牌库、神识牌里有它的，一起拿掉。' : kind === 'item' ? '\n角色的起始物品、开场心法、敌人的随身物品里有它的，一起拿掉。' : ''
      if (!confirm(isNew ? '不要这条新建的？' : `删除「${cur.name || '未命名'}」？\n同步后电脑上也会删掉；电脑编辑器的条目库「已删除」里能找回。` + more)) return
      clearTimeout(saveT); await side; await saving
      await dropOrDelete()
      await loadAll(); await cleanupRefs(kind, id); await loadAll(); closeSheet(sh); toast(isNew ? '没建' : '删了，下次同步写上去'); autoSync()
    }
  }

  // 新建的可能已经同步上去了：看当下云端那份里有没有，有就删、没有就只撤手机上的
  const dropOrDelete = async () => {
    await loadAll()
    const r = S.rows[kind].find(x => x.item.id === id)
    if (r && r.base) await sync.deleteEntry(rel, id); else await sync.dropEdit(rel, id)
  }
  // 返回时先把最后一下存掉；新建的什么都没填就不留
  sh.querySelector('.back').onclick = async () => {
    clearTimeout(saveT); await side
    if (isNew && !String(cur.name || '').trim() && !String(cur.vg.text || '').trim()) { await saving; await dropOrDelete(); await loadAll(); await cleanupRefs(kind, id); await loadAll() }
    else if (dirty) await flush()
    else await saving
    closeSheet(sh)
  }
  draw()
  if (isNew) setTimeout(() => body.querySelector('.fld[data-p="name"] input')?.focus(), 300)
}

// 新建：照列表上筛的那一类填好
async function newEntry(kind) {
  const f = S.filter[kind] || 'all', vg = DEFAULTS[kind]()
  if (kind === 'card') { if (f.startsWith('k:')) { vg.kind = f.slice(2); vg.star = 0 } else if (f !== 'all') vg.owner = f }
  if (kind === 'item' && f.startsWith('t:')) vg.type = f.slice(2)
  if (kind === 'enemy' && f.startsWith('g:')) vg.group = f.slice(2)
  const e = { id: uid(KINDS[kind].prefix), name: '', lore: '', img: '', vg }
  await sync.saveEdit(KINDS[kind].rel, e.id, e)
  await loadAll(); render()
  openEditor(kind, e.id)
}

// 挑一条（随身物品、起始物品、起始牌库、神识牌用）
function pickEntry(kind, rows, cb) {
  const sh = openSheet('选一' + (kind === 'card' ? '张牌' : '件' + KINDS[kind].label), '', `<input type="search" class="pickq" placeholder="搜名字" style="width:100%;height:40px;border-radius:12px;border:1px solid var(--line);padding:0 12px;font-size:17px;margin-bottom:10px"><div class="picklist"></div>`)
  const list = sh.querySelector('.picklist'), q = sh.querySelector('.pickq')
  const draw = () => { const s = q.value.trim(); list.innerHTML = rows.filter(r => !s || (r.item.name || '').includes(s)).slice(0, 150).map(r => rowHTML(kind, r).replace('data-open=', 'data-pickitem=')).join('') }
  q.addEventListener('input', draw); draw()
  list.addEventListener('click', ev => { const b = ev.target.closest('[data-pickitem]'); if (!b) return; ev.stopPropagation(); cb(b.dataset.pickitem.split(/:(.*)/)[1]); closeSheet(sh) })
}

function fmt(v, t) { if (t === 'threat' && v == null) return '自动'; if (t === 'sel' && v === '') return '无'; if (t === 'sel' && S.chars.has(v)) return S.chars.get(v).name; return v ?? '空' }
function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px' }
function fieldHTML(kind, path, label, type, val, op, cur) {
  let inner = ''
  if (type === 'line') inner = `<input type="text" value="${esc(val)}" enterkeyhint="done">`
  else if (type === 'text') inner = `<textarea rows="2" enterkeyhint="enter">${esc(val)}</textarea><div class="rich">${rich(val)}</div>`
  else if (type === 'sel') inner = `<div class="seg wrap">${op.map(([k, l]) => `<button data-s="${esc(k)}" class="${String(val ?? '') === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`
  else if (type === 'multi') inner = `<div class="seg wrap">${op.map(([k, l]) => `<button data-m="${esc(k)}" class="${(val || []).includes(k) ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`
  else if (type === 'group') {
    const gs = [...new Set([...S.rows.enemy.map(r => r.item.vg?.group).filter(Boolean), val].filter(Boolean))]
    inner = `<div class="seg wrap">${[['', '（无）'], ...opts(gs)].map(([k, l]) => `<button data-s="${esc(k)}" class="${String(val ?? '') === k ? 'on' : ''}">${esc(l)}</button>`).join('')}<button data-newgroup>＋新分组</button></div>`
  } else if (type === 'idlist') {
    inner = `<div class="seg wrap">${(val || []).map(i => `<button data-rm="${esc(i)}">${esc(nameOf(op, i))} ×</button>`).join('')}<button data-addloot>＋添加</button></div>`
  } else if (type === 'deck') {
    const total = (val || []).reduce((s, d) => s + (d.n || 0), 0)
    label += ` · 共 ${total} 张`
    inner = `<div class="deck">${(val || []).map((d, i) => { const c = S.rows.card.find(r => r.item.id === d.card)?.item; return `<div class="dk"><span style="color:${c ? ROUTE[c.vg?.route] || 'inherit' : '#aaa'}">${esc(c ? c.name || '（未命名）' : '（已删除）')}</span><button data-dk="up" data-i="${i}" ${i ? '' : 'disabled'}>↑</button><button data-dk="-1" data-i="${i}">−</button><b>${d.n}</b><button data-dk="1" data-i="${i}">＋</button></div>` }).join('')}</div><div class="seg wrap" style="margin-top:8px"><button data-adddeck>＋加牌</button></div>`
  } else if (type === 'sxwho') {
    inner = `<div class="seg wrap">${S.rows.char.map(r => `<button data-sx="${esc(r.item.id)}" class="${(r.item.vg?.sxc || []).includes(cur.id) ? 'on' : ''}">${esc(r.item.name || '（未命名）')}</button>`).join('')}</div>`
  } else if (type === 'deckn') {
    const n = S.chars.get(cur.vg.owner)?.vg?.deck?.find(d => d.card === cur.id)?.n || 0
    inner = `<div class="step"><button data-d="-1">−</button><div class="v">${n}</div><button data-d="1">＋</button></div>`
  } else if (type === 'lore') {
    const t = loreText(kind, cur.lore || '')
    inner = t == null ? `<div class="lore">${cur.lore}</div><p class="note">这段有加粗、换行之外的格式，手机上不改，用电脑编辑器。</p>` : `<textarea class="small" rows="2">${esc(t)}</textarea>`
  }
  if (type === 'note') inner = `<textarea class="small" rows="1">${esc(val)}</textarea>`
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
  return `<div class="fld" data-p="${path}" data-t="${type}"${type === 'idlist' ? ` data-k="${op}"` : ''}><label>${esc(label)}</label>${inner}</div>`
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
  html += `<div class="box"><h3>没同步的改动 · ${edits.length}</h3>${edits.length ? edits.map(e => `<button class="row" style="--bar:${e.mine ? '#d9b56a' : '#c98a7a'}" ${e.mine ? `data-open="${kindOfRel(e.rel)}:${esc(e.id)}"` : ''}><div class="bd"><div class="nm">${e.mine ? '' : '删除：'}${!e.base ? '新建：' : ''}${esc((e.mine || e.base)?.name || '（未命名）')}</div><div class="mt">${esc(KINDS[kindOfRel(e.rel)]?.label)} · ${new Date(e.at).toLocaleString('zh-CN', { hour12: false })}</div></div></button>`).join('') : '<p class="note">没有。</p>'}</div>`
  html += `<div class="box"><h3>同步方式</h3><div class="seg">${Object.values(BACKENDS).map(x => `<button data-be="${x.id}" class="${x.id === b.id ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div><p class="note">有没同步的改动时不能换。以后回国换坚果云或小服务器，只多一种同步方式，别的不变。</p>${st.signedIn && b.id !== 'local' ? `<button class="big light" data-act="logout">${b.id === 'github' ? '清掉令牌' : '退出登录'}</button>` : ''}</div>`
  html += `<div class="box"><h3>金陵字体</h3><p class="note">${fontHas ? '已经存在手机里。' : '还没下载（约 14 MB，同步成功后自动下载一次）。'}</p>${fontHas ? '' : '<button class="big light" data-act="font">现在下载</button>'}</div>`
  html += `<div class="box"><p class="note">页面排版（拖动、新起一行、新建角色页）、用语规则用电脑编辑器。</p></div>`
  if (S.tab === 'sync' && !S.q.trim()) $('#main').innerHTML = html
}
const CF_LABEL = k => LABELS[k] || k
function cfFields(c) {
  const k = kindOfRel(c.rel), out = []
  const paths = new Set([...fieldsFor(k, c.mine || c.theirs).map(f => f[0])])
  const walk = (o, pre) => { for (const key of Object.keys(o || {})) { const p = pre ? pre + '.' + key : key; if (o[key] && typeof o[key] === 'object' && !Array.isArray(o[key])) walk(o[key], p); else paths.add(p) } }
  walk(c.mine, ''); walk(c.theirs, '')
  for (const p of paths) if (!sync.same(getP(c.mine, p), getP(c.theirs, p))) out.push(p)
  return out
}
function conflictHTML(key, c) {
  if (!c.mine) return `<div class="box cf" data-cf="${esc(key)}"><h3>${esc(c.theirs?.name)}</h3><p>手机上删了这条，电脑上又改过。</p><button class="big" data-pick="mine-all">还是删掉</button><button class="big light" data-pick="theirs-all">留着电脑版</button></div>`
  if (!c.theirs) return `<div class="box cf" data-cf="${esc(key)}"><h3>${esc(c.mine?.name)}</h3><p>电脑上把这条删掉了，手机上改过。</p><button class="big" data-pick="mine-all">恢复成手机版</button><button class="big light" data-pick="theirs-all">也删掉，不要手机的改动</button></div>`
  const fs = cfFields(c)
  return `<div class="box cf" data-cf="${esc(key)}"><h3>${esc(c.mine?.name || c.theirs?.name)}</h3><p class="note">手机、电脑都改了这条。每一格挑一版，再点保存。</p>` +
    fs.map(p => `<div class="fn">${esc(CF_LABEL(p))}</div><button class="opt on" data-f="${esc(p)}" data-side="mine"><b>手机版</b>${esc(fmtAny(getP(c.mine, p)))}</button><button class="opt" data-f="${esc(p)}" data-side="theirs"><b>电脑版</b>${esc(fmtAny(getP(c.theirs, p)))}</button>`).join('') +
    `<button class="big" data-pick="save">按选的保存</button></div>`
}
const nameAny = id => { for (const k of Object.keys(KINDS)) { const r = S.rows[k]?.find(x => x.item.id === id); if (r) return r.item.name || id } return id }
const fmtAny = v => v == null || v === '' ? '（空）' : Array.isArray(v) ? (v.length ? v.map(x => typeof x === 'string' ? nameAny(x) : x?.card ? nameAny(x.card) + '×' + x.n : JSON.stringify(x)).join('、') : '（空）') : typeof v === 'object' ? JSON.stringify(v) : S.chars.has(v) ? S.chars.get(v).name : String(v)

// ---------------- 点击 ----------------
// 词条解释：点上了色的词条（列表里点整行是打开编辑）
function hideKw() { const p = $('#kwpop'); if (p) p.hidden = true }
function showKw(name) {
  const k = KW.map.get(name); if (!k) return
  const p = $('#kwpop')
  p.innerHTML = `<div class="kh"><b${k.color ? ` style="color:${k.color}"` : ''}>${esc((KW.sym[k.cat] || '') + k.name)}</b><span>${esc(k.cat)}</span></div><p>${esc(k.desc || '（用语规则里没写解释）')}</p>`
  p.hidden = false
}
document.addEventListener('click', e => {
  const kw = e.target.closest('.kw')
  if (kw && !kw.closest('.row')) { showKw(kw.dataset.kw); e.stopPropagation(); return }
  if (!e.target.closest('#kwpop')) hideKw()
}, true)

document.addEventListener('click', async e => {
  if (e.target.closest('#fab')) { newEntry(S.tab); return }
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
