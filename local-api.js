/* Demo mode: used only when a page is opened as a file from your computer (or with ?demo=1).
   Everything is saved in this browser only. On Vercel the real server (api/menu.js) is used instead. */
(function () {
  var K = 'menu-demo-v1';
  window.DEMO = /[?&]demo=1\b/.test(location.search);
  function load() { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } }
  function save(d) { try { localStorage.setItem(K, JSON.stringify(d)); } catch (e) {} }
  function rid() { return Math.random().toString(16).slice(2, 12); }
  function p(n) { return String(n).padStart(2, '0'); }
  function dateStr(d) { return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function fail(msg, status) { var e = new Error(msg); e.status = status || 400; return e; }
  function clean(v, n) { return String(v == null ? '' : v).trim().slice(0, n); }

  function seed(d) {
    if (!d.menu) {
      d.menu = [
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
        ['Drinks', 'Mango Smoothie', 'Ripe mango blended with ice', 2.5],
        ['Dessert', 'Mango Sticky Rice', 'Sweet coconut sticky rice with ripe mango', 3.5],
        ['Dessert', 'Tropical Fruit Plate', 'Seasonal fruit', 3]
      ].map(function (a) { return { id: rid(), cat: a[0], name: a[1], desc: a[2], price: a[3], avail: true }; });
      d.settings = { name: 'Our Menu' };
      d.orders = {}; d.reviews = {}; d.seq = {};
      save(d);
    }
    return d;
  }

  async function hashPw(pw) {
    try { var u = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('demo:' + pw)); return Array.from(new Uint8Array(u)).map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
    catch (e) { return 'b64:' + btoa(unescape(encodeURIComponent(pw))); }
  }
  function need(b) { if (b.token !== 'demo-ok') throw fail('Please log in again.', 401); }

  window.localApi = async function (action, b) {
    b = b || {};
    var d = seed(load()), i;
    if (action === 'menu') {
      var rt = {};
      Object.keys(d.reviews).forEach(function (k) { var r = d.reviews[k], x = rt[r.item] = rt[r.item] || { sum: 0, count: 0 }; x.sum += r.rating; x.count++; });
      Object.keys(rt).forEach(function (k) { rt[k] = { avg: Math.round(rt[k].sum / rt[k].count * 10) / 10, count: rt[k].count }; });
      return { settings: d.settings, items: d.menu, ratings: rt };
    }
    if (action === 'reviews') {
      return { reviews: Object.keys(d.reviews).map(function (k) { return d.reviews[k]; }).filter(function (r) { return r.item === b.item; }).sort(function (x, y) { return y.at - x.at; }).slice(0, 30) };
    }
    if (action === 'review') {
      var rating = Math.round(Number(b.rating));
      if (!d.menu.some(function (m) { return m.id === b.item; })) throw fail('Item not found.');
      if (!(rating >= 1 && rating <= 5)) throw fail('Please choose 1 to 5 stars.');
      var rv = rid(); d.reviews[rv] = { id: rv, item: b.item, name: clean(b.name, 40) || 'Guest', rating: rating, comment: clean(b.comment, 300), at: Date.now() };
      save(d); return { ok: true };
    }
    if (action === 'order') {
      var name = clean(b.name, 60), phone = clean(b.phone, 20);
      if (!name) throw fail('Please enter your name.');
      if (!/^[0-9+\-\s()]{6,20}$/.test(phone)) throw fail('Please enter a valid phone number.');
      if (!Array.isArray(b.items) || !b.items.length) throw fail('Your order is empty.');
      var lines = [], total = 0;
      b.items.forEach(function (it) {
        var m = d.menu.filter(function (x) { return x.id === it.id; })[0], q = Math.floor(Number(it.qty));
        if (!m || !m.avail || !(q >= 1 && q <= 20)) throw fail('An item is no longer available. Please refresh the menu.');
        lines.push({ id: m.id, name: m.name, price: m.price, qty: q }); total += m.price * q;
      });
      total = Math.round(total * 100) / 100;
      var now = new Date(), date = dateStr(now);
      d.seq[date] = (d.seq[date] || 0) + 1;
      var id = date + '-' + d.seq[date];
      d.orders[id] = { id: id, number: d.seq[date], date: date, time: p(now.getHours()) + ':' + p(now.getMinutes()), name: name, phone: phone, table: clean(b.table, 10), note: clean(b.note, 200), items: lines, total: total, status: 'new' };
      save(d); return { id: id, number: d.seq[date], total: total };
    }
    if (action === 'track') {
      var o = d.orders[b.id]; if (!o) throw fail('Order not found.', 404);
      return { number: o.number, status: o.status };
    }
    // ----- reception (no password in demo mode) -----
    if (action === 'adminStatus') return { configured: true, hasAdmin: !!d.admin };
    if (action === 'setup') {
      var un = clean(b.username, 20).toLowerCase();
      if (d.admin) throw fail('A reception account already exists.', 409);
      if (!/^[a-z0-9._-]{3,20}$/.test(un)) throw fail('Username: 3–20 letters, numbers, dot, dash or underscore.');
      if (String(b.password || '').length < 6) throw fail('Password must be at least 6 characters.');
      d.admin = { username: un, hash: await hashPw(b.password) }; save(d); return { token: 'demo-ok' };
    }
    if (action === 'login') {
      if (!d.admin || d.admin.username !== clean(b.username, 30).toLowerCase() || d.admin.hash !== await hashPw(b.password || '')) throw fail('Wrong username or password.', 401);
      return { token: 'demo-ok' };
    }
    if (action === 'recover') {
      if (!d.admin) throw fail('There is no reception account yet.', 404);
      if (String(b.password || '').length < 6) throw fail('Password must be at least 6 characters.');
      d.admin.hash = await hashPw(b.password); save(d); return { ok: true };
    }
    need(b);
    if (action === 'setImage') {
      i = d.menu.findIndex(function (x) { return x.id === b.id; });
      if (i < 0) throw fail('Dish not found.', 404);
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(String(b.data || '')) || b.data.length > 340000) throw fail('Please choose a smaller photo.');
      d.menu[i].img = b.data; save(d); return { ok: true };
    }
    if (action === 'removeImage') {
      i = d.menu.findIndex(function (x) { return x.id === b.id; });
      if (i < 0) throw fail('Dish not found.', 404);
      delete d.menu[i].img; save(d); return { ok: true };
    }
    if (action === 'orders') {
      var dt = b.date || dateStr(new Date());
      var list = Object.keys(d.orders).map(function (k) { return d.orders[k]; }).filter(function (x) { return x.date === dt; }).sort(function (x, y) { return y.number - x.number; });
      var live = list.filter(function (x) { return x.status !== 'cancelled'; });
      return { date: dt, today: dateStr(new Date()), orders: list, summary: { count: live.length, total: Math.round(live.reduce(function (s, x) { return s + x.total; }, 0) * 100) / 100 } };
    }
    if (action === 'setStatus') {
      if (!d.orders[b.id]) throw fail('Order not found.', 404);
      d.orders[b.id].status = b.status; save(d); return { ok: true };
    }
    if (action === 'saveItem') {
      var it = b.item || {}, price = Math.round(Number(it.price) * 100) / 100;
      if (!clean(it.name, 60) || !clean(it.cat, 30) || !(price >= 0)) throw fail('Enter a name, a category and a price.');
      var item = { id: it.id || rid(), name: clean(it.name, 60), cat: clean(it.cat, 30), price: price, desc: clean(it.desc, 200), avail: it.avail !== false };
      i = d.menu.findIndex(function (x) { return x.id === item.id; });
      if (i >= 0 && d.menu[i].img) item.img = d.menu[i].img;
      if (i >= 0) d.menu[i] = item; else d.menu.push(item);
      save(d); return { ok: true, id: item.id };
    }
    if (action === 'deleteItem') { d.menu = d.menu.filter(function (x) { return x.id !== b.id; }); save(d); return { ok: true }; }
    if (action === 'saveSettings') { d.settings.name = clean(b.name, 60) || 'Our Menu'; d.settings.tagline = clean(b.tagline, 120); save(d); return { ok: true }; }
    if (action === 'setBanner') {
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(String(b.data || '')) || b.data.length > 340000) throw fail('Please choose a smaller picture.');
      d.settings.img = b.data; save(d); return { ok: true };
    }
    if (action === 'removeBanner') { delete d.settings.img; save(d); return { ok: true }; }
    if (action === 'allReviews') {
      var names = {}; d.menu.forEach(function (m) { names[m.id] = m.name; });
      return { reviews: Object.keys(d.reviews).map(function (k) { var r = d.reviews[k]; return Object.assign({}, r, { itemName: names[r.item] || '(removed item)' }); }).sort(function (x, y) { return y.at - x.at; }) };
    }
    if (action === 'deleteReview') { delete d.reviews[b.id]; save(d); return { ok: true }; }
    throw fail('Unknown action.');
  };

  window.fetchN = function () {
    return fetch.apply(null, arguments).catch(function (e) { e.network = true; throw e; });
  };
  window.showDemo = function () {
    if (document.getElementById('demoBar')) return;
    var bar = document.createElement('div');
    bar.id = 'demoBar';
    bar.style.cssText = 'background:#FCEFD9;color:#7A4108;padding:8px 16px;text-align:center;font:600 14px system-ui,sans-serif;position:sticky;top:0;z-index:40';
    bar.textContent = 'Demo mode: orders are saved only in this browser. Put the files on Vercel for real orders from customers.';
    document.body.insertBefore(bar, document.body.firstChild);
  };
  // api() tries the real server first. Only when the page is opened as a file from a computer does it fall back to demo mode.
  window.api = async function (action, body) {
    var local = function () { return window.localApi(action, Object.assign({ token: window.token }, body)); };
    if (window.DEMO) return local();
    try { return await window.apiRemote(action, body); }
    catch (e) {
      if (e.network && location.protocol === 'file:') { window.DEMO = true; window.showDemo(); return local(); }
      throw e;
    }
  };
  if (window.DEMO) window.showDemo();
})();
