// Menu, orders and reviews API for Vercel. Uses the same Upstash Redis and SETUP_KEY as the timesheet.
const crypto = require('crypto');

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const SETUP_KEY = process.env.SETUP_KEY || '';
const SECRET = process.env.SESSION_SECRET || SETUP_KEY + '|' + TOKEN;
const TZ = process.env.TIMEZONE || 'Asia/Phnom_Penh';
const K = { menu: 'mn:menu', set: 'mn:settings', admin: 'mn:admin', rev: 'mn:reviews' };
const STATUSES = ['new', 'preparing', 'ready', 'done', 'cancelled'];

function err(status, msg) { const e = new Error(msg); e.status = status; return e; }
async function redis(...cmd) {
  if (!URL_ || !TOKEN) throw err(500, 'The database is not connected. Add Upstash Redis to this Vercel project.');
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
function pairs(a) { const o = {}; for (let i = 0; i < (a || []).length; i += 2) o[a[i]] = JSON.parse(a[i + 1]); return o; }
const rid = () => crypto.randomBytes(5).toString('hex');
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(String(pw).slice(0, 200), salt, 32, (e, k) => e ? no(e) : ok(k.toString('hex'))));
async function mkAdmin(username, pw) { const salt = crypto.randomBytes(16).toString('hex'); return { username, salt, hash: await scrypt(pw, salt) }; }

const b64 = s => Buffer.from(s).toString('base64url');
function sign(u) { const p = b64(JSON.stringify({ u, e: Date.now() + 12 * 3600e3 })); return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url'); }
function verify(t) {
  if (typeof t !== 'string' || !t.includes('.')) return null;
  const [p, s] = t.split('.');
  const ok = crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
  if (!s || s.length !== ok.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(ok))) return null;
  try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.e > Date.now() ? o.u : null; } catch { return null; }
}
function nowLocal() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const g = t => p.find(x => x.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}` };
}
async function limit(key, max, secs) {
  const n = await redis('INCR', key);
  if (n === 1) await redis('EXPIRE', key, secs);
  if (n > max) throw err(429, 'Too many requests. Please wait a few minutes and try again.');
}
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const okUser = u => /^[a-z0-9._-]{3,20}$/.test(u);
const okPw = p => typeof p === 'string' && p.length >= 6 && p.length <= 100;
const okDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const okOrderId = i => typeof i === 'string' && /^\d{4}-\d{2}-\d{2}-\d{1,6}$/.test(i);

function defaultMenu() {
  return [
    ['Starters', 'Fresh Spring Rolls', 'Rice paper, shrimp, herbs and peanut sauce', 3.5],
    ['Starters', 'Crispy Fried Spring Rolls', 'Pork and vegetables with sweet chili dip', 3.5],
    ['Mains', 'Fish Amok', 'Steamed fish curry in banana leaf with coconut cream', 6.5],
    ['Mains', 'Beef Lok Lak', 'Stir-fried beef, lime-pepper dip, rice and fried egg', 7],
    ['Mains', 'Chicken Fried Rice', 'Wok-fried rice with egg and vegetables', 4.5],
    ['Noodles', 'Num Banh Chok', 'Khmer rice noodles, fish gravy and fresh herbs', 3],
    ['Noodles', 'Beef Noodle Soup', 'Slow-cooked beef broth with rice noodles', 4],
    ['Drinks', 'Iced Coffee with Milk', 'Strong Khmer coffee over ice', 2],
    ['Drinks', 'Fresh Coconut', 'Served in the shell', 2],
    ['Drinks', 'Lime Soda', 'Fresh lime, soda and a little sugar', 1.5],
    ['Dessert', 'Mango Sticky Rice', 'Sweet coconut sticky rice with ripe mango', 3.5],
    ['Dessert', 'Tropical Fruit Plate', 'Seasonal fruit', 3]
  ].map(a => ({ id: rid(), cat: a[0], name: a[1], desc: a[2], price: a[3], avail: true }));
}
async function loadMenu() {
  const raw = await redis('GET', K.menu);
  if (raw) return JSON.parse(raw);
  const m = defaultMenu();
  await redis('SET', K.menu, JSON.stringify(m));
  return m;
}
async function loadSettings() { const r = await redis('GET', K.set); return r ? JSON.parse(r) : { name: 'Our Menu' }; }
const ipOf = req => String((req.headers && req.headers['x-forwarded-for']) || 'ip').split(',')[0].trim().slice(0, 45);

async function handle(b, req) {
  const a = b.action, ip = ipOf(req);

  // ---------- public ----------
  if (a === 'menu') {
    const [items, settings, revs] = await Promise.all([loadMenu(), loadSettings(), redis('HGETALL', K.rev)]);
    const ratings = {};
    Object.values(pairs(revs)).forEach(r => { const x = ratings[r.item] = ratings[r.item] || { sum: 0, count: 0 }; x.sum += r.rating; x.count++; });
    Object.keys(ratings).forEach(k => { ratings[k] = { avg: Math.round(ratings[k].sum / ratings[k].count * 10) / 10, count: ratings[k].count }; });
    return { settings, items, ratings };
  }
  if (a === 'reviews') {
    const list = Object.values(pairs(await redis('HGETALL', K.rev))).filter(r => r.item === b.item).sort((x, y) => y.at - x.at).slice(0, 30);
    return { reviews: list.map(r => ({ name: r.name, rating: r.rating, comment: r.comment, at: r.at })) };
  }
  if (a === 'review') {
    const menu = await loadMenu();
    if (!menu.some(m => m.id === b.item)) throw err(400, 'Item not found.');
    const rating = Math.round(Number(b.rating));
    if (!(rating >= 1 && rating <= 5)) throw err(400, 'Please choose 1 to 5 stars.');
    await limit('mn:rl:rev:' + ip, 20, 3600);
    const id = rid();
    let order = '';
    if (okOrderId(b.order)) {
      const ro = await redis('HGET', 'mn:o:' + b.order.slice(0, 10), b.order);
      if (ro && JSON.parse(ro).status === 'done') order = b.order;
    }
    await redis('HSET', K.rev, id, JSON.stringify({ id, item: b.item, order, name: clean(b.name, 40) || 'Guest', rating, comment: clean(b.comment, 300), at: Date.now() }));
    return { ok: true };
  }
  if (a === 'order') {
    const name = clean(b.name, 60), phone = clean(b.phone, 20);
    if (!name) throw err(400, 'Please enter your name.');
    if (!/^[0-9+\-\s()]{6,20}$/.test(phone)) throw err(400, 'Please enter a valid phone number.');
    const req_ = Array.isArray(b.items) ? b.items.slice(0, 40) : [];
    if (!req_.length) throw err(400, 'Your order is empty.');
    const menu = await loadMenu(), lines = [];
    let total = 0;
    for (const it of req_) {
      const m = menu.find(x => x.id === it.id), q = Math.floor(Number(it.qty));
      if (!m || !m.avail || !(q >= 1 && q <= 20)) throw err(400, 'An item is no longer available. Please refresh the menu.');
      lines.push({ id: m.id, name: m.name, price: m.price, qty: q });
      total += m.price * q;
    }
    total = Math.round(total * 100) / 100;
    await limit('mn:rl:ord:' + ip, 10, 3600);
    await limit('mn:rl:ph:' + phone.replace(/\D/g, ''), 5, 600);
    const now = nowLocal();
    const n = await redis('INCR', 'mn:seq:' + now.date);
    if (n === 1) await redis('EXPIRE', 'mn:seq:' + now.date, 172800);
    const id = now.date + '-' + n;
    const order = { id, number: n, date: now.date, time: now.time, name, phone, table: clean(b.table, 10), note: clean(b.note, 200), items: lines, total, status: 'new' };
    await redis('HSET', 'mn:o:' + now.date, id, JSON.stringify(order));
    return { id, number: n, total };
  }
  if (a === 'track') {
    if (!okOrderId(b.id)) throw err(400, 'Bad request.');
    const raw = await redis('HGET', 'mn:o:' + b.id.slice(0, 10), b.id);
    if (!raw) throw err(404, 'Order not found.');
    const o = JSON.parse(raw);
    return { number: o.number, status: o.status };
  }

  // ---------- reception login ----------
  if (a === 'adminStatus') {
    if (!URL_ || !TOKEN) return { configured: false };
    return { configured: true, hasAdmin: !!(await redis('GET', K.admin)) };
  }
  if (a === 'setup' || a === 'recover') {
    if (!SETUP_KEY) throw err(500, 'Add a SETUP_KEY setting in Vercel first, then redeploy.');
    if (b.key !== SETUP_KEY) throw err(403, 'Wrong setup key.');
    if (!okPw(b.password)) throw err(400, 'Password must be at least 6 characters.');
    const existing = await redis('GET', K.admin);
    if (a === 'setup') {
      const u = clean(b.username, 20).toLowerCase();
      if (!okUser(u)) throw err(400, 'Username: 3–20 letters, numbers, dot, dash or underscore.');
      if (existing) throw err(409, 'A reception account already exists.');
      await redis('SET', K.admin, JSON.stringify(await mkAdmin(u, b.password)));
      return { token: sign(u) };
    }
    if (!existing) throw err(404, 'There is no reception account yet.');
    await redis('SET', K.admin, JSON.stringify(await mkAdmin(JSON.parse(existing).username, b.password)));
    return { ok: true };
  }
  if (a === 'login') {
    const u = clean(b.username, 30).toLowerCase(), fk = 'mn:fail:' + u;
    if (Number(await redis('GET', fk) || 0) >= 5) throw err(429, 'Too many tries. Please wait 10 minutes.');
    const raw = await redis('GET', K.admin), rec = raw ? JSON.parse(raw) : null;
    if (!rec || rec.username !== u || (await scrypt(b.password || '', rec.salt)) !== rec.hash) {
      if (await redis('INCR', fk) === 1) await redis('EXPIRE', fk, 600);
      throw err(401, 'Wrong username or password.');
    }
    await redis('DEL', fk);
    return { token: sign(u) };
  }

  // ---------- reception (needs login) ----------
  const who = verify(b.token), raw = who && await redis('GET', K.admin);
  if (!raw || JSON.parse(raw).username !== who) throw err(401, 'Please log in again.');

  if (a === 'orders') {
    const now = nowLocal(), date = okDate(b.date) ? b.date : now.date;
    const list = Object.values(pairs(await redis('HGETALL', 'mn:o:' + date))).sort((x, y) => y.number - x.number);
    const live = list.filter(o => o.status !== 'cancelled');
    return { date, today: now.date, orders: list, summary: { count: live.length, total: Math.round(live.reduce((s, o) => s + o.total, 0) * 100) / 100 } };
  }
  if (a === 'setStatus') {
    if (!okOrderId(b.id) || !STATUSES.includes(b.status)) throw err(400, 'Bad request.');
    const key = 'mn:o:' + b.id.slice(0, 10), r = await redis('HGET', key, b.id);
    if (!r) throw err(404, 'Order not found.');
    const o = JSON.parse(r); o.status = b.status;
    await redis('HSET', key, b.id, JSON.stringify(o));
    return { ok: true };
  }
  if (a === 'saveItem') {
    const it = b.item || {}, price = Math.round(Number(it.price) * 100) / 100;
    const name = clean(it.name, 60), cat = clean(it.cat, 30);
    if (!name || !cat || !(price >= 0 && price <= 10000)) throw err(400, 'Enter a name, a category and a price.');
    const menu = await loadMenu(), i = menu.findIndex(x => x.id === it.id);
    const item = { id: i >= 0 ? menu[i].id : rid(), name, cat, price, desc: clean(it.desc, 200), avail: it.avail !== false };
    if (i >= 0 && menu[i].imgv) item.imgv = menu[i].imgv;
    if (i >= 0) menu[i] = item; else menu.push(item);
    await redis('SET', K.menu, JSON.stringify(menu));
    return { ok: true, id: item.id };
  }
  if (a === 'deleteItem') {
    await redis('SET', K.menu, JSON.stringify((await loadMenu()).filter(x => x.id !== b.id)));
    await redis('DEL', 'mn:img:' + String(b.id).slice(0, 20));
    return { ok: true };
  }
  if (a === 'setImage') {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
    if (!m || m[2].length > 340000) throw err(400, 'Please choose a smaller photo.');
    const menu = await loadMenu(), i = menu.findIndex(x => x.id === b.id);
    if (i < 0) throw err(404, 'Dish not found.');
    await redis('SET', 'mn:img:' + b.id, b.data);
    menu[i].imgv = Date.now();
    await redis('SET', K.menu, JSON.stringify(menu));
    return { ok: true };
  }
  if (a === 'removeImage') {
    const menu = await loadMenu(), i = menu.findIndex(x => x.id === b.id);
    if (i < 0) throw err(404, 'Dish not found.');
    await redis('DEL', 'mn:img:' + b.id);
    delete menu[i].imgv;
    await redis('SET', K.menu, JSON.stringify(menu));
    return { ok: true };
  }
  if (a === 'saveSettings') {
    const cur = await loadSettings();
    const s = { name: clean(b.name, 60) || 'Our Menu', tagline: clean(b.tagline, 120) };
    if (cur.bannerv) s.bannerv = cur.bannerv;
    await redis('SET', K.set, JSON.stringify(s));
    return { ok: true };
  }
  if (a === 'setBanner') {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
    if (!m || m[2].length > 340000) throw err(400, 'Please choose a smaller picture.');
    await redis('SET', 'mn:img:banner', b.data);
    await redis('SET', K.set, JSON.stringify({ ...(await loadSettings()), bannerv: Date.now() }));
    return { ok: true };
  }
  if (a === 'removeBanner') {
    const s = await loadSettings(); delete s.bannerv;
    await redis('DEL', 'mn:img:banner');
    await redis('SET', K.set, JSON.stringify(s));
    return { ok: true };
  }
  if (a === 'allReviews') {
    const menu = await loadMenu(), names = Object.fromEntries(menu.map(m => [m.id, m.name]));
    const list = Object.values(pairs(await redis('HGETALL', K.rev))).sort((x, y) => y.at - x.at).slice(0, 100);
    return { reviews: list.map(r => ({ ...r, itemName: names[r.item] || '(removed item)' })) };
  }
  if (a === 'deleteReview') { await redis('HDEL', K.rev, String(b.id)); return { ok: true }; }

  throw err(400, 'Unknown action.');
}

module.exports = async (req, res) => {
  if (req.method === 'GET' && req.query && req.query.img) {   // dish photos: /api/menu?img=ID&v=VERSION
    try {
      const id = String(req.query.img);
      const d = /^([a-f0-9]{10}|banner)$/.test(id) && await redis('GET', 'mn:img:' + id);
      const m = d && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(d);
      if (!m) return res.status(404).end();
      res.setHeader('Content-Type', m[1]);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.status(200).end(Buffer.from(m[2], 'base64'));
    } catch (e) { return res.status(500).end(); }
  }
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  try {
    let b = req.body || {};
    if (typeof b === 'string') b = JSON.parse(b);
    res.status(200).json(await handle(b, req));
  } catch (e) {
    if (!e.status) console.error(e);
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Server error. Please try again.' });
  }
};
