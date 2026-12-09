import { createClient } from '@supabase/supabase-js'
import './style.css'

const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
const ST = ['รอรับเรื่อง', 'กำลังดำเนินการ', 'รออะไหล่/รอผู้อื่น', 'เสร็จสิ้น']
const DAY = 86400000
const $ = s => document.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmt = d => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
const cc = c => (c === 'IT' ? 'it' : 'bl')
const today = () => new Date().toISOString().slice(0, 10)

let me = null, role = 'user', name = '', view = 'dash'
let tix = [], plans = []
const flt = { c: '', s: '', q: '', pc: '', ps: '' }
const staff = () => role !== 'user'
const due = p => new Date(p.last_done).getTime() + p.freq_days * DAY
const left = p => Math.ceil((due(p) - Date.now()) / DAY)
const pst = p => (left(p) < 0 ? 'over' : left(p) <= 14 ? 'soon' : 'ok')

// ---------- auth ----------
sb.auth.onAuthStateChange((ev, s) => {
  if (!['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT'].includes(ev)) return
  if (ev === 'SIGNED_IN' && s?.user?.id === me?.id) return
  setTimeout(() => boot(s), 0) // หลีกเลี่ยงการเรียก Supabase ภายใน callback โดยตรง
})

async function boot(session) {
  me = session?.user || null
  if (!me) return loginView()
  const { data } = await sb.from('profiles').select('role,full_name').eq('id', me.id).maybeSingle()
  role = data?.role || 'user'
  name = data?.full_name || me.email
  await load()
  shell()
  sb.channel('tickets-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, async () => {
      await load()
      if (view !== 'new') render()
    })
    .subscribe()
}

function loginView(msg = '', signup = false) {
  $('#app').innerHTML = `<div class="login"><div class="panel"><h2>${signup ? 'สมัครใช้งาน' : 'เข้าสู่ระบบ'}</h2>
  <form id="lf">${signup ? '<label class="w">ชื่อ-นามสกุล<input name="fn" required></label>' : ''}
  <label class="w">อีเมล<input name="em" type="email" required autocomplete="email"></label>
  <label class="w">รหัสผ่าน (อย่างน้อย 6 ตัว)<input name="pw" type="password" minlength="6" required autocomplete="${signup ? 'new-password' : 'current-password'}"></label>
  <div class="w"><button class="btn" style="width:100%">${signup ? 'สมัครใช้งาน' : 'เข้าสู่ระบบ'}</button></div></form>
  <p class="msg er" id="lm">${esc(msg)}</p>
  <button class="btn s o" id="sw">${signup ? 'มีบัญชีแล้ว เข้าสู่ระบบ' : 'ยังไม่มีบัญชี สมัครใช้งาน'}</button></div></div>`
  $('#sw').onclick = () => loginView('', !signup)
  $('#lf').onsubmit = async e => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const r = signup
      ? await sb.auth.signUp({ email: f.em, password: f.pw, options: { data: { full_name: f.fn } } })
      : await sb.auth.signInWithPassword({ email: f.em, password: f.pw })
    if (r.error) return loginView('ไม่สำเร็จ: ' + r.error.message, signup)
    if (signup && !r.data.session) loginView('สมัครแล้ว กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ')
  }
}

// ---------- data ----------
async function load() {
  const t = await sb.from('tickets').select('*').order('created_at', { ascending: false })
  tix = t.data || []
  if (staff()) {
    const p = await sb.from('pm_plans').select('*, pm_logs(done_at)').order('id')
    plans = p.data || []
  }
}

// ---------- shell ----------
function shell() {
  const tabs = [['dash', 'ภาพรวม'], ['new', 'แจ้งปัญหา'], ['tix', 'รายการแจ้ง']]
  if (staff()) tabs.push(['pm', 'แผน PM'])
  $('#app').innerHTML = `<header><h1>ศูนย์แจ้งซ่อมและ PM</h1>
  <nav>${tabs.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</nav>
  <span class="who">${esc(name)} (${role})</span><button class="btn s o" id="out">ออกจากระบบ</button></header><main id="v"></main>`
  document.querySelector('nav').onclick = e => { if (e.target.dataset.v) { view = e.target.dataset.v; render() } }
  $('#out').onclick = () => sb.auth.signOut()
  $('#v').onclick = onClick
  $('#v').onchange = onChange
  $('#v').onsubmit = onSubmit
  $('#v').oninput = e => { if (e.target.id === 'fq') { flt.q = e.target.value; drawTix() } }
  render()
}

function render() {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === view))
  if (view === 'pm' && !staff()) view = 'dash'
  const v = $('#v')
  if (view === 'dash') v.innerHTML = dash()
  if (view === 'new') v.innerHTML = newForm()
  if (view === 'tix') { v.innerHTML = tixShell(); drawTix() }
  if (view === 'pm') { v.innerHTML = pmShell(); drawPm() }
}

// ---------- views ----------
function dash() {
  const open = tix.filter(t => t.status !== 'เสร็จสิ้น')
  const urgent = open.filter(t => t.priority === 'ด่วนมาก').length
  let h = `<div class="grid">
  <div class="stat"><b>${open.length}</b><span>เรื่องที่ยังเปิดอยู่</span></div>
  <div class="stat"><b class="${urgent ? 'er' : ''}">${urgent}</b><span>ด่วนมาก</span></div>
  <div class="stat"><b class="it">${open.filter(t => t.category === 'IT').length}</b><span>งาน IT ค้าง</span></div>
  <div class="stat"><b class="bl">${open.filter(t => t.category !== 'IT').length}</b><span>งานอาคารค้าง</span></div>`
  if (staff()) {
    h += `<div class="stat"><b class="${plans.some(p => pst(p) === 'over') ? 'er' : ''}">${plans.filter(p => pst(p) === 'over').length}</b><span>PM เลยกำหนด</span></div>
    <div class="stat"><b class="wa">${plans.filter(p => pst(p) === 'soon').length}</b><span>PM ใกล้ถึงกำหนด</span></div>`
  }
  h += '</div>'
  if (staff()) {
    const l = plans.filter(p => pst(p) !== 'ok').sort((a, b) => due(a) - due(b))
    h += `<div class="panel"><h2>PM ที่ต้องดำเนินการ</h2>${l.map(p => `<div class="meta"><span class="tag ${cc(p.category)}">${esc(p.category)}</span> ${esc(p.asset)} – ${esc(p.task)} · <b class="${pst(p) === 'over' ? 'er' : 'wa'}">${left(p) < 0 ? 'เลย ' + -left(p) + ' วัน' : 'อีก ' + left(p) + ' วัน'}</b></div>`).join('') || '<div class="empty">ไม่มี PM ที่ใกล้ถึงกำหนด</div>'}</div>`
  }
  return h + `<div class="panel"><h2>เรื่องแจ้งล่าสุด</h2>${tix.slice(0, 5).map(t => `<div class="meta"><span class="tag ${cc(t.category)}">${esc(t.category)}</span> #${t.id} ${esc(t.title)} · ${esc(t.status)}</div>`).join('') || '<div class="empty">ยังไม่มีเรื่องแจ้ง</div>'}</div>`
}

function newForm() {
  return `<div class="panel"><h2>แจ้งปัญหาใหม่</h2><form id="nf">
  <label>ประเภทงาน<select name="category"><option value="IT">งาน IT</option><option value="อาคาร">งานอาคาร</option></select></label>
  <label>หัวข้อปัญหา<input name="title" required placeholder="เช่น เครื่องพิมพ์ไม่ทำงาน"></label>
  <label>สถานที่/แผนก<input name="location" required placeholder="เช่น ชั้น 3 ฝ่ายบัญชี"></label>
  <label>ผู้แจ้ง<input name="reporter_name" required value="${esc(name)}"></label>
  <label>ความเร่งด่วน<select name="priority"><option>ปกติ</option><option>ด่วน</option><option>ด่วนมาก</option></select></label>
  <label>เบอร์ติดต่อ<input name="phone"></label>
  <label class="w">รายละเอียด<textarea name="description" rows="3"></textarea></label>
  <div class="w"><button class="btn">ส่งเรื่องแจ้ง</button><p class="msg er" id="nm"></p></div></form></div>`
}

function tixShell() {
  return `<div class="bar"><select id="fc"><option value="">ทุกประเภท</option><option>IT</option><option>อาคาร</option></select>
  <select id="fs"><option value="">ทุกสถานะ</option>${ST.map(s => `<option>${s}</option>`).join('')}</select>
  <input id="fq" placeholder="ค้นหา" value="${esc(flt.q)}"></div><div id="tl"></div>`
}

function drawTix() {
  const q = flt.q.toLowerCase()
  const l = tix.filter(t => (!flt.c || t.category === flt.c) && (!flt.s || t.status === flt.s) &&
    (!q || (t.title + t.location + t.reporter_name).toLowerCase().includes(q)))
  $('#fc').value = flt.c; $('#fs').value = flt.s
  $('#tl').innerHTML = l.map(t => `<div class="row ${t.category === 'IT' ? '' : 'b'}">
  <div class="t"><span>#${t.id} ${esc(t.title)}</span><span><span class="tag ${cc(t.category)}">${esc(t.category)}</span> <span class="tag ${t.priority === 'ปกติ' ? '' : 'er'}">${esc(t.priority)}</span></span></div>
  <div class="meta">${esc(t.location)} · ผู้แจ้ง ${esc(t.reporter_name)}${t.phone ? ' (' + esc(t.phone) + ')' : ''} · ${fmt(t.created_at)}</div>
  ${t.description ? `<div>${esc(t.description)}</div>` : ''}
  ${staff()
    ? `<div class="act"><select data-st="${t.id}" aria-label="สถานะ">${ST.map(x => `<option${x === t.status ? ' selected' : ''}>${x}</option>`).join('')}</select>
       <input data-as="${t.id}" value="${esc(t.assignee)}" placeholder="ผู้รับผิดชอบ" style="width:160px" aria-label="ผู้รับผิดชอบ"></div>`
    : `<div class="meta">สถานะ: <b>${esc(t.status)}</b>${t.assignee ? ' · ผู้รับผิดชอบ ' + esc(t.assignee) : ''}</div>`}
  </div>`).join('') || '<div class="empty">ไม่พบรายการ ลองเปลี่ยนตัวกรอง หรือแจ้งปัญหาใหม่</div>'
}

function pmShell() {
  return `<div class="panel"><h2>เพิ่มแผน PM</h2><form id="pf">
  <label>ประเภทงาน<select name="category"><option value="IT">งาน IT</option><option value="อาคาร">งานอาคาร</option></select></label>
  <label>อุปกรณ์/ระบบ<input name="asset" required placeholder="เช่น เครื่องปรับอากาศ ชั้น 2"></label>
  <label>งานที่ต้องทำ<input name="task" required placeholder="เช่น ล้างแอร์ ตรวจน้ำยา"></label>
  <label>รอบ (วัน)<input name="freq_days" type="number" min="1" value="90" required></label>
  <label>ทำล่าสุดเมื่อ<input name="last_done" type="date" value="${today()}" required></label>
  <label>ผู้รับผิดชอบ<input name="owner"></label>
  <div class="w"><button class="btn">บันทึกแผน</button></div></form></div>
  <div class="bar"><select id="pc"><option value="">ทุกประเภท</option><option>IT</option><option>อาคาร</option></select>
  <select id="ps"><option value="">ทุกสถานะ</option><option value="over">เลยกำหนด</option><option value="soon">ใกล้ถึงกำหนด (14 วัน)</option><option value="ok">ปกติ</option></select></div><div id="pl"></div>`
}

function drawPm() {
  $('#pc').value = flt.pc; $('#ps').value = flt.ps
  const l = plans.filter(p => (!flt.pc || p.category === flt.pc) && (!flt.ps || pst(p) === flt.ps)).sort((a, b) => due(a) - due(b))
  $('#pl').innerHTML = l.map(p => {
    const s = pst(p), n = left(p)
    const hist = (p.pm_logs || []).map(x => x.done_at).sort().slice(-3).reverse()
    return `<div class="row ${p.category === 'IT' ? '' : 'b'}"><div class="t"><span>${esc(p.asset)}</span>
    <span class="tag ${s === 'over' ? 'er' : s === 'soon' ? 'wa' : 'ok'}">${s === 'over' ? 'เลยกำหนด ' + -n + ' วัน' : s === 'soon' ? 'อีก ' + n + ' วัน' : 'ปกติ (อีก ' + n + ' วัน)'}</span></div>
    <div>${esc(p.task)}</div>
    <div class="meta"><span class="tag ${cc(p.category)}">${esc(p.category)}</span> ทุก ${p.freq_days} วัน · ทำล่าสุด ${fmt(p.last_done)} · ครบกำหนด ${fmt(due(p))}${p.owner ? ' · ' + esc(p.owner) : ''}</div>
    <div class="act"><button class="btn s" data-done="${p.id}">บันทึกว่าทำแล้ว</button><button class="btn s o" data-pdel="${p.id}">ลบแผน</button></div>
    ${hist.length ? `<ul class="hist">${hist.map(x => `<li>ทำเมื่อ ${fmt(x)}</li>`).join('')}</ul>` : ''}</div>`
  }).join('') || '<div class="empty">ไม่พบแผน PM ตามตัวกรอง</div>'
}

// ---------- events ----------
async function onSubmit(e) {
  e.preventDefault()
  const f = Object.fromEntries(new FormData(e.target))
  if (e.target.id === 'nf') {
    const { error } = await sb.from('tickets').insert(f)
    if (error) return ($('#nm').textContent = 'ส่งไม่สำเร็จ: ' + error.message)
    await load(); view = 'tix'; render()
  }
  if (e.target.id === 'pf') {
    const { error } = await sb.from('pm_plans').insert({ ...f, freq_days: +f.freq_days })
    if (error) return alert('บันทึกไม่สำเร็จ: ' + error.message)
    await load(); render()
  }
}

async function onChange(e) {
  const d = e.target.dataset, id = e.target.id
  if (id === 'fc') { flt.c = e.target.value; drawTix() }
  if (id === 'fs') { flt.s = e.target.value; drawTix() }
  if (id === 'pc') { flt.pc = e.target.value; drawPm() }
  if (id === 'ps') { flt.ps = e.target.value; drawPm() }
  if (d.st) await sb.from('tickets').update({ status: e.target.value }).eq('id', d.st)
  if (d.as) await sb.from('tickets').update({ assignee: e.target.value }).eq('id', d.as)
}

async function onClick(e) {
  const b = e.target, d = b.dataset
  if (d.done) {
    const p = plans.find(x => x.id == d.done)
    await sb.from('pm_logs').insert({ plan_id: p.id, done_at: today() })
    await sb.from('pm_plans').update({ last_done: today() }).eq('id', p.id)
    await load(); render()
  }
  if (d.pdel) {
    if (d.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'กดอีกครั้งเพื่อลบ'; return }
    await sb.from('pm_plans').delete().eq('id', d.pdel)
    await load(); render()
  }
}
