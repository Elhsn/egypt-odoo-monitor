(function () {
  'use strict';

  /* ---------- state ---------- */
  var D = null;
  var PART = {}, PNAME = {}, REF = {}, HIST = {}, BLANK = {};
  var PREFS = {}, CHP = {}, NET = {}, MULTI = {}, NORMREF = {}, REF_LAST = {};
  var IDX = { partners: 0, refs: 0, hist: 0, ch: 0 };
  var CH = [], MV = [], NOTIF = [], RUNS = [];
  var DAY0 = '', FETCHFAIL = {}, LATEST = null;
  var state = { q: '', sort: '', page: 0, from: '', to: '', tag: '', flag: '', kind: '', tier: '',
                pfrom: '', pto: '', gfrom: '', gto: '' };
  var PAGE = 40;
  var WK = { p: [], c: [] };

  /* ---------- tiny dom ---------- */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else if (k === 'data') Object.keys(attrs.data).forEach(function (d) { n.dataset[d] = attrs.data[d]; });
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function num(v) { return (v === null || v === undefined || v === '') ? '—' : Number(v).toLocaleString('en-US'); }
  function bidi(v) { return typeof v === 'string' ? '\u200E' + v + '\u200E' : v; }
  function sgn(v) { return '\u200E' + (v > 0 ? '+' : '') + v + '\u200E'; }
  function pct(v, d) { return (Math.round(v * Math.pow(10, d || 0)) / Math.pow(10, d || 0)) + '%'; }

  /* ---------- dates (Cairo) ---------- */
  var AR_MON = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var DTF = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  var PARTSC = {};
  function parts(iso) {
    var ck = String(iso);
    if (ck in PARTSC) return PARTSC[ck];
    var d = new Date(iso), o = null;
    if (!isNaN(d.getTime())) {
      o = {};
      DTF.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    }
    if (Object.keys(PARTSC).length > 900) PARTSC = {};
    PARTSC[ck] = o;
    return o;
  }
  function fmtDay(s) {
    if (!s) return '—';
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    if (!m) return '—';
    return Number(m[3]) + ' ' + AR_MON[Number(m[2]) - 1] + ' ' + m[1];
  }
  function fmtDayShort(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? Number(m[3]) + ' ' + AR_MON[Number(m[2]) - 1] : '—';
  }
  function fmtStamp(iso) {
    var p = parts(iso);
    if (!p) return '—';
    return Number(p.day) + ' ' + AR_MON[Number(p.month) - 1] + ' ' + p.year + '، ' + p.hour + ':' + p.minute;
  }
  function dayOf(iso) { var p = parts(iso); return p ? p.year + '-' + String(p.month).padStart(2, '0') + '-' + String(p.day).padStart(2, '0') : ''; }
  var SHIFTC = {};
  function shiftDay(day, n) {
    var ck = day + '|' + n, hit = SHIFTC[ck];
    if (hit) return hit;
    var d = new Date(day + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    var v = d.toISOString().slice(0, 10);
    if (Object.keys(SHIFTC).length > 400) SHIFTC = {};
    SHIFTC[ck] = v;
    return v;
  }
  function inWin(day, days) { return days ? day >= shiftDay(DAY0, -(days - 1)) : true; }

  /* ---------- tags ---------- */
  var TAGS = {
    new:      { l: 'ظهور جديد',        c: 't-new',      tip: 'العميل ظهر في قائمة الشريك العامة أثناء المراقبة. هذا أول رصد لنا، وليس دليلًا على توقيع عقد.' },
    back:     { l: 'عودة للقائمة',      c: 't-new',      tip: 'العميل كان قد اختفى من القائمة ثم ظهر مرة أخرى تحت نفس الشريك. عودة على مستوى العرض، لا تعاقد.' },
    gone:     { l: 'اختفاء من القائمة',  c: 't-gone',     tip: 'العميل لم يعد ظاهرًا في قائمة الشريك. قد يكون تنظيف قائمة أو إعادة تنظيم عرض، وليس دليلًا على إنهاء تعاقد.' },
    move:     { l: 'انتقال بين شريكين',  c: 't-move',     tip: 'نفس معرّف العميل اختفى من شريك وظهر عند شريك آخر داخل الفترة المرصودة. ليس تأكيدًا لتحويل تعاقد.' },
    meta:     { l: 'تغيّر بيانات',       c: 't-meta',     tip: 'تغيّر في وصف مشروع الشريك أو متوسط المستخدمين أو عدد الخبراء المعتمدين على صفحته العامة.' },
    pnew:     { l: 'شريك جديد',         c: 't-new',      tip: 'ملف شريك ظهر في الدليل العام بعد أن لم يكن مراقَبًا.' },
    pgone:    { l: 'خروج من الدليل',     c: 't-gone',     tip: 'ملف الشريك لم يعد مدرجًا في دليل Odoo العام لمصر، مع بقاء أو عدم بقاء صفحته.' },
    absent:   { l: 'خارج الدليل',        c: 't-warn',     tip: 'صفحة الشريك تعمل لكنه لم يعد مدرجًا في الدليل العام. مراجعه تبقى معروضة لكنها بلا تحقق جديد من الدليل.' },
    unverified:{ l: 'تعذر التحقق',       c: 't-warn',     tip: 'فشل جلب صفحة الشريك في آخر مسح كامل، فبياناته من فحص أقدم. لا يعني اختفاءً.' },
    multi:    { l: 'لدى أكثر من شريك',   c: 't-move',     tip: 'الاسم نفسه يظهر في قوائم أكثر من شريك في الوقت الحالي. قد يكون فرعًا أو اسمًا متشابهًا أو عميلًا في انتقال.' },
    listing:  { l: 'دليل فقط',           c: 't-evidence', tip: 'الدليل الوحيد هو صفحة Odoo العامة. لا تأكيد من العميل ولا من الشريك، ولا بيانات مدفوعة.' },
    steady:   { l: 'بدون تغيير',         c: 't-steady',   tip: 'لم يُرصد تغيّر في هذه القائمة خلال الفترة.' },
    tracked:  { l: 'مراقب',             c: 't-evidence', tip: 'ضمن قائمة المتابعة الخاصة بك، محفوظة على هذا الجهاز.' }
  };
  function tagItems(key) {
    if (key === 'new' || key === 'back' || key === 'gone' || key === 'move' || key === 'meta') {
      var kk = key === 'new' ? 'Added reference' : key === 'back' ? 'Returned to listing' : key === 'gone' ? 'Removed reference' : key === 'move' ? 'Moved on listing' : 'meta';
      return CH.filter(function (r) { return kindOf(r) === kk; }).sort(function (a, b) { return String(b[0]).localeCompare(String(a[0])); }).slice(0, 300).map(function (r) { return changeRow(r); });
    }
    if (key === 'multi') {
      return Object.keys(MULTI).filter(function (k) { return Object.keys(MULTI[k].partners).length > 1; }).map(function (k) {
        var m = MULTI[k], pn = Object.keys(m.partners), r = null;
        (PREFS[pn[0]] || []).forEach(function (x) { if (normName(x[1]) === k && !r) r = x; });
        return el('div', { class: 'event' }, [el('div', { class: 'line' }, [pairCell(m.name, r ? r[0] : '', pn[0])]), el('div', { class: 'note', text: 'أيضًا لدى: ' + pn.slice(1).join(' · ') })]);
      });
    }
    if (key === 'unverified') return Object.keys(FETCHFAIL).map(function (id) { return smallEvent((PART[id] || [0, id])[1], 'المعرّف ' + id); });
    if (key === 'absent') return (D.partners || []).filter(function (p) { return !p[8]; }).map(function (p) { return el('div', { class: 'event' }, [el('div', { class: 'line' }, [partnerCell(p[0], p[1])])]); });
    return null;
  }
  function tagLink(key) {
    if (key === 'new' || key === 'back' || key === 'gone' || key === 'move' || key === 'meta') {
      var kk = key === 'new' ? 'Added reference' : key === 'back' ? 'Returned to listing' : key === 'gone' ? 'Removed reference' : key === 'move' ? 'Moved on listing' : 'meta';
      return { label: 'اعرض كل السجلات بهذا الوسم', href: '#/moves?kind=' + encodeURIComponent(kk) };
    }
    if (key === 'multi') return { label: 'اعرض العملاء المشتركين', href: '#/clients?flag=multi' };
    if (key === 'unverified') return { label: 'اعرض الشركاء غير المتحققين', href: '#/partners?flag=unverified' };
    if (key === 'absent') return { label: 'اعرض الشركاء خارج الدليل', href: '#/partners?flag=absent' };
    if (key === 'listing') return { label: 'كيف تُجمع البيانات', href: '#/method' };
    return null;
  }
  function chip(key, opts) {
    var t = TAGS[key];
    if (!t) return null;
    var b = el('button', { class: 'chip ' + t.c, type: 'button', title: t.l + ' — اضغط للشرح', 'aria-label': t.l + ' — اضغط للشرح' }, [
      el('span', { text: t.l })
    ]);
    b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var o = opts || { link: tagLink(key), items: tagItems(key) };
      openTag(key, o);
    });
    return b;
  }
  function chipPlain(key) {
    var t = TAGS[key];
    return t ? el('span', { class: 'chip ' + t.c + ' plain', text: t.l }) : null;
  }
  var TIER_C = { Gold: '#8a6d1f', Silver: '#5b6b68', Ready: '#2a4f9e' };
  function tierChip(t) {
    if (!t) return null;
    var b = el('span', { class: 'chip plain tierchip', text: t });
    b.style.color = TIER_C[t] || '#5b6b68';
    return b;
  }
  function chips(list) {
    var box = el('div', { class: 'chips' });
    list.forEach(function (k) { var c = k && k.nodeType ? k : chip(k); if (c) box.appendChild(c); });
    return box;
  }
  function sectorChip(name) {
    if (!name) return null;
    var b = el('button', { class: 'chip t-sector', type: 'button', text: name });
    b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      state.tag = 'sector:' + name; state.page = 0; state.q = '';
      go('#/clients');
    });
    return b;
  }

  /* ---------- modal ---------- */
  var modal = null, mtitle = null, mbody = null;
  function openModal(title, build) {
    modal = document.getElementById('modal'); mtitle = document.getElementById('mtitle'); mbody = document.getElementById('mbody');
    mtitle.textContent = title; clear(mbody); build(mbody);
    modal.hidden = false; document.body.style.overflow = 'hidden';
    var x = document.getElementById('mclose'); if (x) x.focus();
  }
  function closeModal() {
    if (!modal) return;
    modal.hidden = true; document.body.style.overflow = '';
    clear(mbody);
  }
  function kvRows(list) {
    var dl = el('dl', { class: 'kv' });
    list.forEach(function (r) {
      dl.appendChild(el('dt', { text: r[0] }));
      var dd = el('dd');
      if (r[1] && r[1].nodeType) dd.appendChild(r[1]); else dd.textContent = r[1] == null ? '—' : String(r[1]);
      dl.appendChild(dd);
    });
    return dl;
  }
  function note(text) { return el('p', { text: text }); }
  function bulletList(items) {
    var ul = el('ul');
    items.forEach(function (t) { ul.appendChild(el('li', { text: t })); });
    return ul;
  }
  function openTag(key, opts) {
    var t = TAGS[key]; if (!t) return;
    openModal('الوسم: ' + t.l, function (b) {
      b.appendChild(note(t.tip));
      b.appendChild(el('p', { class: 'muted', text: 'كل وسم هنا يصف ما رصدناه في الدليل العام فقط. اضغط على أي سجل لعرض تفاصيله.' }));
      var link = opts && opts.link;
      if (link) {
        var go2 = el('button', { class: 'btn primary', type: 'button', text: link.label });
        go2.addEventListener('click', function () { closeModal(); go(link.href); });
        b.appendChild(go2);
      }
      var list = opts && opts.items;
      if (list && list.length) {
        b.appendChild(el('h3', { text: 'أمثلة تحمل هذا الوسم (' + num(list.length) + ')' }));
        var box = el('div');
        list.slice(0, 25).forEach(function (row) { box.appendChild(row); });
        b.appendChild(box);
        if (list.length > 25) b.appendChild(el('p', { class: 'muted', text: 'تظهر أول 25 فقط هنا.' }));
      }
    });
  }

  /* ---------- drill-down helpers ---------- */
  function drillLink(label, href) {
    var b = el('button', { class: 'btn', type: 'button', text: label });
    b.addEventListener('click', function () { closeModal(); go(href); });
    return b;
  }
  function provBtn(title, intro, kv, items, href, hrefLabel) {
    var b = el('button', { class: 'why', type: 'button', 'aria-label': 'على أي أساس؟ ' + title, text: '؟' });
    b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openModal('على أي أساس: ' + title, function (body) {
        body.appendChild(note(intro));
        if (kv && kv.length) body.appendChild(kvRows(kv));
        if (items && items.length) {
          body.appendChild(el('h3', { text: 'السجلات (' + num(items.length) + ')' }));
          var box = el('div');
          items.slice(0, 20).forEach(function (r) { box.appendChild(r); });
          body.appendChild(box);
          if (items.length > 20) body.appendChild(el('p', { class: 'muted', text: 'تظهر أول 20 سجلًا هنا.' }));
        }
        if (href) body.appendChild(drillLink(hrefLabel || 'افتح القائمة كاملة', href));
      });
    });
    return b;
  }
  function kpi(label, value, sub, prov, cls) {
    var box = el('div', { class: 'kpi' + (cls ? ' ' + cls : '') });
    box.appendChild(el('span', { class: 'klabel', text: label }));
    var ktext = typeof value === 'number' ? num(value) : bidi(value);
    if (prov) {
      var kvb = el('button', { class: 'kval kvalbtn', type: 'button', text: ktext });
      kvb.addEventListener('click', function () { prov.click(); });
      box.appendChild(kvb);
    } else {
      box.appendChild(el('strong', { class: 'kval', text: ktext }));
    }
    if (sub) box.appendChild(el('span', { class: 'ksub', text: sub }));
    if (prov) box.appendChild(prov);
    return box;
  }

  /* ---------- links / navigation ---------- */
  function go(hash) { if (window.location.hash === hash) render(); else window.location.hash = hash; }
  function route() {
    var h = (window.location.hash || '#/').replace(/^#\/?/, '').split('?')[0];
    var p = h.split('/');
    var r = p[0] || 'pulse';
    if (r === 'changes' || r === 'notifications') r = 'moves';
    if (r === 'audit') r = 'method';
    return r;
  }
  function routeId() { var p = (window.location.hash || '').replace(/^#\/?/, '').split('?')[0].split('/'); return decodeURIComponent(p[1] || ''); }

  function partnerBtn(name, cls) {
    if (!name) return null;
    var id = PNAME[name];
    var b = el('button', { class: 'partnerlabel' + (cls ? ' ' + cls : ''), type: 'button', text: name });
    if (id) b.addEventListener('click', function (ev) { ev.stopPropagation(); go('#/partner/' + id); });
    return b;
  }
  function clientBtn(id, name, cls) {
    var b = el('button', { class: 'pairname' + (cls ? ' ' + cls : ''), type: 'button', text: name || ('#' + id) });
    b.addEventListener('click', function (ev) { ev.stopPropagation(); go('#/client/' + id); });
    return b;
  }
  function monogram(name) {
    var p = String(name || '?').trim().split(/\s+/).filter(Boolean);
    var m = ((p[0] ? p[0][0] : '?') + (p[1] ? p[1][0] : '')).toUpperCase();
    return '\u200E' + m;
  }
  function logo(id, name, cls) {
    var box = el('span', { class: 'logo' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' });
    box.appendChild(el('span', { class: 'mono', text: monogram(name) }));
    if (id && !BLANK[String(id)]) {
      var img = el('img', { src: 'https://odoocdn.com/web/image/res.partner/' + id + '/image_128', alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', function () { img.style.display = 'none'; });
      box.appendChild(img);
    }
    return box;
  }
  /* client always shown together with its partner (his rule) */
  function pairCell(clientName, clientId, partnerName) {
    var wrap = el('span', { class: 'pair' });
    wrap.appendChild(logo(clientId, clientName));
    var stack = el('span', { class: 'pairstack' });
    stack.appendChild(clientBtn(clientId, clientName));
    var pl = partnerBtn(partnerName);
    if (pl) stack.appendChild(pl);
    wrap.appendChild(stack);
    return wrap;
  }
  function partnerCell(id, name) {
    var wrap = el('span', { class: 'pair' });
    wrap.appendChild(logo(id, name));
    var stack = el('span', { class: 'pairstack' });
    var b = el('button', { class: 'pairname', type: 'button', text: name });
    b.addEventListener('click', function (ev) { ev.stopPropagation(); go('#/partner/' + id); });
    stack.appendChild(b);
    wrap.appendChild(stack);
    return wrap;
  }
  function starBtn(kind, id) {
    var on = WK[kind].indexOf(String(id)) >= 0;
    var b = el('button', { class: 'star' + (on ? ' on' : ''), type: 'button', 'aria-label': on ? 'إزالة من قائمتي' : 'أضف إلى قائمتي', text: on ? '★' : '☆' });
    b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var i = WK[kind].indexOf(String(id));
      if (i >= 0) WK[kind].splice(i, 1); else WK[kind].push(String(id));
      saveWatch(); render();
    });
    return b;
  }

  /* ---------- watchlist ---------- */
  function loadWatch() {
    try { var o = JSON.parse(localStorage.getItem('eom.watch') || '{}'); WK.p = o.p || []; WK.c = o.c || []; } catch (e) { WK.p = []; WK.c = []; }
  }
  function saveWatch() { try { localStorage.setItem('eom.watch', JSON.stringify(WK)); } catch (e) {} }

  /* ---------- data preparation ---------- */
  function normName(s) {
    var t = String(s || '').toLowerCase();
    t = t.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
    t = t.replace(/\b(llc|l\.l\.c|ltd|limited|co|company|for|and|the|group|شركة|مؤسسة|ذ\.م\.م|ش\.م\.م|وشركاه)\b/g, ' ');
    return t.replace(/[^0-9a-z\u0600-\u06FF]+/g, ' ').trim();
  }
  function prepare(d) {
    D = d;
    DAY0 = dayOf(d.checkedAt);
    var ps = d.partners || [];
    for (var i = IDX.partners; i < ps.length; i++) {
      var p = ps[i];
      PART[p[0]] = p; PNAME[p[1]] = p[0];
      if (!CHP[p[1]]) CHP[p[1]] = [];
      if (!NET[p[1]]) NET[p[1]] = { added: 0, removed: 0, returned: 0, movedIn: 0, movedOut: 0 };
    }
    IDX.partners = ps.length;
    var rs = d.references || [];
    for (var j = IDX.refs; j < rs.length; j++) {
      var r = rs[j];
      REF[r[0]] = r; (PREFS[r[5]] = PREFS[r[5]] || []).push(r);
      var nn = normName(r[1]); NORMREF[r[0]] = nn;
      if (nn) { MULTI[nn] = MULTI[nn] || { name: r[1], partners: {} }; MULTI[nn].partners[r[5]] = 1; }
    }
    IDX.refs = rs.length;
    var hs = d.history || [];
    for (var k = IDX.hist; k < hs.length; k++) {
      var h = hs[k];
      (HIST[h[1]] = HIST[h[1]] || []).push(h);
    }
    IDX.hist = hs.length;
    CH = d.allChanges || []; MV = d.movements || []; NOTIF = d.notifications || []; RUNS = d.runs || [];
    for (var m = IDX.ch; m < CH.length; m++) {
      var c = CH[m], kind = c[1], names = {};
      [c[4], c[5]].forEach(function (n) { if (n && NET[n]) names[n] = 1; });
      if (!Object.keys(names).length && c[3] && NET[c[3]]) names[c[3]] = 1;
      Object.keys(names).forEach(function (n) {
        CHP[n] = CHP[n] || [];
        CHP[n].push(c);
        if (kind === 'Added reference' && c[5] === n) NET[n].added++;
        else if (kind === 'Returned to listing' && c[5] === n) NET[n].returned++;
        else if (kind === 'Removed reference' && c[4] === n) NET[n].removed++;
        else if (kind === 'Moved on listing') { if (c[5] === n) NET[n].movedIn++; if (c[4] === n) NET[n].movedOut++; }
      });
      var rid = String(c[2]);
      if (!REF_LAST[rid] || c[0] > REF_LAST[rid]) REF_LAST[rid] = c[0];
    }
    IDX.ch = CH.length;
    LATEST = RUNS.length ? RUNS[RUNS.length - 1] : null;
    FETCHFAIL = {};
    if (LATEST && LATEST[10]) {
      var fm = /Fetch errors:\s*([0-9,\s]+)/.exec(LATEST[10]);
      if (fm) fm[1].split(',').forEach(function (id) { var t = id.trim(); if (t) FETCHFAIL[t] = 1; });
    }
  }
  function resetIndex() {
    PART = {}; PNAME = {}; REF = {}; PREFS = {}; HIST = {}; NORMREF = {}; MULTI = {}; CHP = {}; NET = {}; FETCHFAIL = {}; REF_LAST = {};
    IDX = { partners: 0, refs: 0, hist: 0, ch: 0 };
  }
  function partnerLastChange(name) {
    var list = CHP[name] || [], best = '';
    list.forEach(function (r) { if (r[0] > best) best = r[0]; });
    return best;
  }
  function refLastChange(id) { return REF_LAST[String(id)] || ''; }
  function partnerRefs(name) { return PREFS[name] || []; }
  function partnerVerified(name) {
    var p = PNAME[name];
    if (p && FETCHFAIL[p]) return { ok: false, day: LATEST ? dayOf(LATEST[1] || LATEST[0]) : '' };
    return { ok: true, day: dayOf(D.fullScanAt || D.checkedAt) };
  }
  function isListed(p) { return !!p[8]; }
  function multiPartners(name) {
    var m = MULTI[normName(name)];
    return m ? Object.keys(m.partners) : [];
  }

  /* ---------- filter engine ---------- */
  var FKEYS = ['q', 'partner', 'tier', 'sector', 'kind', 'from', 'to', 'since', 'flag', 'sort'];
  var FLABEL = { q: 'بحث', partner: 'شريك', tier: 'فئة', sector: 'قطاع', kind: 'نوع التغيير', from: 'من', to: 'إلى', since: 'آخر تغيير', flag: 'حالة', sort: 'ترتيب' };
  var FLAGL = { multi: 'لدى أكثر من شريك', watch: 'في قائمتي', unverified: 'تعذر التحقق', absent: 'خارج الدليل', listed: 'مدرج في الدليل', rising: 'صاعد', falling: 'هابط', recent: 'تغيّر حديثًا' };
  var SINCE_L = { '7': 'آخر 7 أيام', '30': 'آخر 30 يومًا', '90': 'آخر 90 يومًا' };
  var KINDL = { 'Added reference': 'ظهور جديد', 'Removed reference': 'اختفاء', 'Returned to listing': 'عودة للقائمة', 'Moved on listing': 'انتقال بين شريكين', meta: 'تغيّر بيانات' };
  function kindOf(r) {
    var k = r[1];
    if (k === 'Added reference') return 'Added reference';
    if (k === 'Removed reference') return 'Removed reference';
    if (k === 'Returned to listing') return 'Returned to listing';
    if (k === 'Moved on listing') return 'Moved on listing';
    return 'meta';
  }
  function tagForKind(k) {
    if (k === 'Added reference') return 'new';
    if (k === 'Removed reference') return 'gone';
    if (k === 'Returned to listing') return 'back';
    if (k === 'Moved on listing') return 'move';
    return 'meta';
  }
  function resetFilters() { FKEYS.forEach(function (k) { state[k] = ''; }); state.page = 0; }
  function hasFilters() { return FKEYS.some(function (k) { return k !== 'sort' && state[k]; }); }
  function activeFilterChips(count, onChange) {
    var box = el('div', { class: 'activefilters' });
    var any = false;
    FKEYS.forEach(function (k) {
      if (k === 'sort' || !state[k]) return;
      any = true;
      var val = state[k];
      if (k === 'partner') val = (PART[state[k]] || [0, state[k]])[1];
      else if (k === 'since') val = SINCE_L[val] || val;
      else if (k === 'flag') val = FLAGL[val] || val;
      else if (k === 'kind') val = KINDL[val] || val;
      var c = el('button', { class: 'chip fchip', type: 'button' }, [el('span', { text: FLABEL[k] + ': ' + val }), el('span', { class: 'q', text: '✕' })]);
      c.addEventListener('click', function () { state[k] = ''; state.page = 0; onChange(); });
      box.appendChild(c);
    });
    if (any) {
      var clr = el('button', { class: 'btn ghost', type: 'button', text: 'مسح كل الفلاتر' });
      clr.addEventListener('click', function () { resetFilters(); onChange(); });
      box.appendChild(clr);
    }
    if (typeof count === 'number') box.appendChild(el('span', { class: 'countpill', text: num(count) + ' نتيجة' }));
    return box;
  }
  function syncHash() {
    var qs = FKEYS.filter(function (k) { return state[k]; }).map(function (k) { return k + '=' + encodeURIComponent(state[k]); }).join('&');
    var r = route(), id = routeId();
    var base = '#/' + (r === 'pulse' ? '' : r) + (id ? '/' + encodeURIComponent(id) : '');
    var next = base + (qs ? '?' + qs : '');
    if (window.location.hash !== next) {
      try { history.replaceState(null, '', next); } catch (e) { window.location.hash = next; }
    }
  }
  function applyHash() {
    var h = (window.location.hash || '').replace(/^#\/?/, '');
    var qi = h.indexOf('?');
    var path = qi >= 0 ? h.slice(0, qi) : h;
    var qs = qi >= 0 ? h.slice(qi + 1) : '';
    resetFilters();
    qs.split('&').forEach(function (pair) {
      if (!pair) return;
      var kv = pair.split('=');
      var k = decodeURIComponent(kv[0] || ''), v = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
      if (FKEYS.indexOf(k) >= 0) state[k] = v;
    });
    return path;
  }

  /* ---------- saved views ---------- */
  function savedViews() { try { return JSON.parse(localStorage.getItem('eom.views') || '[]'); } catch (e) { return []; } }
  function saveViews(list) { try { localStorage.setItem('eom.views', JSON.stringify(list)); } catch (e) {} }
  function savedViewsBtn() {
    var b = el('button', { class: 'btn', type: 'button', text: '★ عروض محفوظة' });
    b.addEventListener('click', function () {
      openModal('العروض المحفوظة', function (body) {
        var list = savedViews();
        body.appendChild(note('العرض المحفوظ يحتفظ بالفلاتر والتبويب كما هي الآن، ويفتح على هذا الجهاز. الرابط نفسه يحمل الفلاتر أيضًا، فيمكن مشاركته.'));
        var nameIn = el('input', { class: 'search', type: 'text', placeholder: 'اسم العرض', 'aria-label': 'اسم العرض' });
        var save = el('button', { class: 'btn primary', type: 'button', text: 'احفظ العرض الحالي' });
        save.addEventListener('click', function () {
          var n = (nameIn.value || '').trim();
          if (!n) { nameIn.focus(); return; }
          var l = savedViews();
          l.unshift({ name: n, hash: window.location.hash || '#/' });
          saveViews(l); closeModal();
        });
        var row = el('div', { class: 'row' }, [nameIn, save]);
        body.appendChild(row);
        body.appendChild(el('h3', { text: 'محفوظة (' + num(list.length) + ')' }));
        if (!list.length) body.appendChild(el('p', { class: 'muted', text: 'لا عروض محفوظة بعد.' }));
        list.forEach(function (v, i) {
          var open = el('button', { class: 'pairname', type: 'button', text: v.name });
          open.addEventListener('click', function () { closeModal(); window.location.hash = v.hash; });
          var del = el('button', { class: 'btn ghost', type: 'button', text: 'حذف' });
          del.addEventListener('click', function () { var l = savedViews(); l.splice(i, 1); saveViews(l); closeModal(); });
          body.appendChild(el('div', { class: 'event' }, [el('div', { class: 'line' }, [open, del]), el('div', { class: 'meta' }, [el('span', { class: 'muted', text: v.hash })])]));
        });
      });
    });
    return b;
  }

  /* ---------- csv ---------- */
  function csv(rows) {
    return '\ufeff' + rows.map(function (r) {
      return r.map(function (c) {
        var s = (c === null || c === undefined) ? '' : String(c);
        return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
  }
  function download(name, text) {
    var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    var a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); if (a.parentNode) a.parentNode.removeChild(a); }, 1500);
  }
  function exportBtn(label, build) {
    var b = el('button', { class: 'btn', type: 'button', text: label });
    b.addEventListener('click', function () { var r = build(); if (r) download(r.name, csv(r.rows)); });
    return b;
  }

  /* ---------- filter bar ---------- */
  function selectField(label, opts, key, onChange, extra) {
    var sel = el('select', { 'aria-label': label });
    sel.appendChild(el('option', { value: '', text: 'الكل' }));
    opts.forEach(function (o) {
      var op = el('option', { value: o[0], text: o[1] });
      if (state[key] === o[0]) op.selected = true;
      sel.appendChild(op);
    });
    sel.addEventListener('change', function () { state[key] = sel.value; state.page = 0; onChange(); });
    return el('label', { class: 'field' }, [el('span', { text: label }), sel]);
  }
  function dateField(label, key, onChange) {
    var inp = el('input', { type: 'date', value: state[key] || '', 'aria-label': label });
    inp.addEventListener('change', function () { state[key] = inp.value; state.page = 0; onChange(); });
    return el('label', { class: 'field' }, [el('span', { text: label }), inp]);
  }
  function textField(placeholder, onChange) {
    var inp = el('input', { type: 'search', placeholder: placeholder, value: state.q, 'aria-label': placeholder });
    inp.addEventListener('input', function () { state.q = inp.value; state.page = 0; onChange(); });
    return el('label', { class: 'field searchfield' }, [inp]);
  }
  function filterPanel(opts, count, onChange) {
    var det = el('details', { class: 'filters' });
    if (hasFilters()) det.setAttribute('open', 'open');
    var sum = el('summary', {}, [el('span', { text: 'فلاتر متقدمة' }), el('span', { class: 'countpill', text: num(count) + ' نتيجة' })]);
    det.appendChild(sum);
    var box = el('div', { class: 'controls' });
    if (opts.text !== false) box.appendChild(textField(opts.textPlaceholder || 'ابحث بالاسم أو المعرّف', onChange));
    if (opts.partner) {
      var names = Object.keys(PNAME).sort(function (a, b) { return partnerRefs(b).length - partnerRefs(a).length; });
      box.appendChild(selectField('الشريك', names.map(function (n) { return [PNAME[n], n]; }), 'partner', onChange));
    }
    if (opts.tier) box.appendChild(selectField('الفئة', [['Gold', 'Gold'], ['Silver', 'Silver'], ['Ready', 'Ready']], 'tier', onChange));
    if (opts.sector) {
      var secs = {};
      (D.references || []).forEach(function (r) { if (r[2]) secs[r[2]] = (secs[r[2]] || 0) + 1; });
      var list = Object.keys(secs).sort(function (a, b) { return secs[b] - secs[a]; }).map(function (s) { return [s, s + ' (' + secs[s] + ')']; });
      box.appendChild(selectField('القطاع', list, 'sector', onChange));
    }
    if (opts.kind) box.appendChild(selectField('نوع التغيير', Object.keys(KINDL).map(function (k) { return [k, KINDL[k]]; }), 'kind', onChange));
    if (opts.dates) { box.appendChild(dateField('من تاريخ', 'from', onChange)); box.appendChild(dateField('إلى تاريخ', 'to', onChange)); }
    if (opts.since) box.appendChild(selectField('آخر تغيير خلال', [['7', SINCE_L['7']], ['30', SINCE_L['30']], ['90', SINCE_L['90']]], 'since', onChange));
    if (opts.flag && opts.flag.length) box.appendChild(selectField('حالة', opts.flag.map(function (f) { return [f, FLAGL[f]]; }), 'flag', onChange));
    if (opts.sort && opts.sort.length) {
      var sel = el('select', { 'aria-label': 'ترتيب' });
      opts.sort.forEach(function (o) {
        var op = el('option', { value: o[0], text: o[1] });
        if ((state.sort || opts.sort[0][0]) === o[0]) op.selected = true;
        sel.appendChild(op);
      });
      sel.addEventListener('change', function () { state.sort = sel.value; state.page = 0; onChange(); });
      box.appendChild(el('label', { class: 'field' }, [el('span', { text: 'ترتيب' }), sel]));
    }
    det.appendChild(box);
    var foot = el('div', { class: 'row', style: 'padding-bottom:12px' });
    foot.appendChild(savedViewsBtn());
    if (opts.export) foot.appendChild(opts.export);
    det.appendChild(foot);
    return det;
  }

  /* ---------- matching ---------- */
  function netAll(name) { var n = NET[name] || { added: 0, returned: 0, removed: 0, movedIn: 0, movedOut: 0 }; return n.added + n.returned + n.movedIn - n.removed - n.movedOut; }
  function windowStats(name, days) {
    var st = { g: 0, l: 0, ret: 0, mi: 0, mo: 0, meta: 0, total: 0 };
    (CHP[name] || []).forEach(function (r) {
      if (!inWin(r[0], days)) return;
      st.total++;
      var k = r[1];
      if (k === 'Added reference' && r[5] === name) st.g++;
      else if (k === 'Returned to listing' && r[5] === name) st.ret++;
      else if (k === 'Removed reference' && r[4] === name) st.l++;
      else if (k === 'Moved on listing') { if (r[5] === name) st.mi++; if (r[4] === name) st.mo++; }
      else st.meta++;
    });
    st.net = st.g + st.ret + st.mi - st.l - st.mo;
    return st;
  }
  function partnerMatch(p) {
    var name = p[1], q = state.q.toLowerCase();
    if (state.tier && p[2] !== state.tier) return false;
    if (state.partner && p[0] !== state.partner) return false;
    if (q && (name + ' ' + p[0]).toLowerCase().indexOf(q) < 0) return false;
    if (state.flag === 'listed' && !p[8]) return false;
    if (state.flag === 'absent' && p[8]) return false;
    if (state.flag === 'unverified' && !FETCHFAIL[p[0]]) return false;
    if (state.flag === 'watch' && WK.p.indexOf(p[0]) < 0) return false;
    if (state.flag === 'rising' && netAll(name) <= 0) return false;
    if (state.flag === 'falling' && netAll(name) >= 0) return false;
    if (state.flag === 'recent' && !partnerLastChange(name)) return false;
    if (state.since) {
      var d = partnerLastChange(name);
      if (!d || d < shiftDay(DAY0, -(Number(state.since) - 1))) return false;
    }
    return true;
  }
  function clientMatch(r) {
    var q = state.q.toLowerCase();
    if (state.sector && r[2] !== state.sector) return false;
    if (state.partner && r[4] !== state.partner) return false;
    if (state.tier && r[6] !== state.tier) return false;
    if (q && (r[1] + ' ' + r[0] + ' ' + r[2] + ' ' + r[5]).toLowerCase().indexOf(q) < 0) return false;
    if (state.from && r[8] < state.from) return false;
    if (state.to && r[8] > state.to) return false;
    if (state.flag === 'multi' && multiPartners(r[1]).length < 2) return false;
    if (state.flag === 'watch' && WK.c.indexOf(String(r[0])) < 0) return false;
    if (state.flag === 'listed' && r[9] !== 'Listed') return false;
    if (state.flag === 'absent' && r[9] === 'Listed') return false;
    if (state.since) {
      var d = refLastChange(r[0]);
      if (!d || d < shiftDay(DAY0, -(Number(state.since) - 1))) return false;
    }
    return true;
  }
  function changeMatch(r) {
    var q = state.q.toLowerCase();
    var k = kindOf(r);
    if (state.kind && k !== state.kind) return false;
    if (state.from && r[0] < state.from) return false;
    if (state.to && r[0] > state.to) return false;
    if (state.partner) {
      var pn = (PART[state.partner] || [0, ''])[1];
      if (r[4] !== pn && r[5] !== pn && r[3] !== pn) return false;
    }
    if (state.tier) {
      var tp = r[5] || r[4]; var pid = PNAME[tp];
      if (!pid || PART[pid][2] !== state.tier) return false;
    }
    if (state.sector && r[2]) { var rf = REF[r[2]]; if (!rf || rf[2] !== state.sector) return false; }
    if (state.since && r[0] < shiftDay(DAY0, -(Number(state.since) - 1))) return false;
    if (state.flag === 'watch' && !(WK.p.indexOf(PNAME[r[5]]) >= 0 || WK.p.indexOf(PNAME[r[4]]) >= 0 || WK.c.indexOf(String(r[2])) >= 0)) return false;
    if (q && r.join(' ').toLowerCase().indexOf(q) < 0) return false;
    return true;
  }

  /* ---------- evidence / numbers ---------- */
  function openEvidence(title, intro, kv, items, href, hrefLabel) {
    openModal('على أي أساس: ' + title, function (body) {
      body.appendChild(note(intro));
      if (kv && kv.length) body.appendChild(kvRows(kv));
      if (items && items.length) {
        body.appendChild(el('h3', { text: 'السجلات (' + num(items.length) + ')' }));
        var box = el('div');
        items.slice(0, 25).forEach(function (r) { box.appendChild(r); });
        body.appendChild(box);
        if (items.length > 25) body.appendChild(el('p', { class: 'muted', text: 'تظهر أول 25 سجلًا فقط.' }));
      }
      if (href) body.appendChild(drillLink(hrefLabel || 'افتح القائمة كاملة', href));
    });
  }
  function numBtn(text, title, intro, items, href, hrefLabel, cls) {
    var b = el('button', { class: 'numbtn' + (cls ? ' ' + cls : ''), type: 'button', text: text });
    b.addEventListener('click', function (ev) { ev.stopPropagation(); openEvidence(title, intro, null, items, href, hrefLabel); });
    return b;
  }
  function smallEvent(title, sub) {
    return el('div', { class: 'event' }, [el('div', { class: 'line' }, [el('strong', { text: title || '' })]), el('div', { class: 'note', text: sub || '' })]);
  }

  /* ---------- change row ---------- */
  function changeRow(r, opts) {
    var k = kindOf(r), tag = tagForKind(k);
    var clientName = r[3] || (REF[r[2]] ? REF[r[2]][1] : '');
    var row = el('div', { class: 'event' });
    var meta = el('div', { class: 'meta' });
    meta.appendChild(el('span', { class: 'num', text: fmtDay(r[0]) }));
    meta.appendChild(chip(tag));
    meta.appendChild(chip('listing'));
    row.appendChild(meta);
    var line = el('div', { class: 'line' });
    if (k === 'meta') {
      var pb = partnerBtn(r[3]);
      if (pb) line.appendChild(pb);
      var det = el('button', { class: 'btn ghost', type: 'button', text: 'التفاصيل' });
      det.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openEvidence('تغيّر بيانات: ' + (r[3] || ''), 'هذا تغيّر في نص صفحة الشريك العامة، وليس تغيّرًا في قائمة عملائه.', [['قبل', r[4] || '—'], ['بعد', r[5] || '—'], ['تاريخ الرصد', fmtDay(r[0])], ['المصدر', r[6] || '—']], null, r[6] ? null : null);
      });
      line.appendChild(det);
    } else if (k === 'Moved on listing') {
      line.appendChild(pairCell(clientName, r[2], r[5] || ''));
      var from = partnerBtn(r[4]);
      if (from) line.appendChild(el('span', { class: 'muted small', text: 'من' }));
      if (from) line.appendChild(from);
    } else {
      var pn = k === 'Removed reference' ? r[4] : (r[5] || r[4]);
      line.appendChild(pairCell(clientName, r[2], pn));
    }
    row.appendChild(line);
    return row;
  }

  /* ---------- views: pulse ---------- */
  function signalCard(s, i) {
    var card = el('div', { class: 'signal sev' + s.sev });
    card.appendChild(el('div', { class: 'rank', text: String(i + 1) }));
    var body = el('div');
    body.appendChild(el('h3', { class: 'stitle', text: s.title, style: 'margin:0 0 4px;font-size:15px' }));
    if (s.tags && s.tags.length) body.appendChild(chips(s.tags));
    body.appendChild(el('p', { class: 'swhy', text: s.why }));
    var act = el('div', { class: 'sact' });
    if (s.href) {
      var b = el('button', { class: 'btn ghost', type: 'button', text: s.linkLabel || 'افتح التفاصيل ←' });
      b.addEventListener('click', function () { go(s.href); });
      act.appendChild(b);
    }
    if (s.items) {
      var v = el('button', { class: 'btn ghost', type: 'button', text: 'السجلات (' + num(s.items.length) + ')' });
      v.addEventListener('click', function () { openEvidence(s.title, s.why, null, s.items, s.href, s.linkLabel || 'افتح القائمة كاملة'); });
      act.appendChild(v);
    }
    act.appendChild(el('span', { class: 'sevtag', text: s.sev === 1 ? 'يستحق نظرة هذا الأسبوع' : s.sev === 2 ? 'متوسط الأهمية' : 'للسياق' }));
    body.appendChild(act);
    card.appendChild(body);
    return card;
  }
  function buildSignals() {
    var out = [];
    var names = Object.keys(PNAME);
    var w7 = names.map(function (n) { return { n: n, s: windowStats(n, 7) }; });
    var w30 = names.map(function (n) { return { n: n, s: windowStats(n, 30) }; });
    var top7 = w7.slice().sort(function (a, b) { return b.s.net - a.s.net; });
    var low7 = w7.slice().sort(function (a, b) { return a.s.net - b.s.net; });
    var busiest = w7.slice().sort(function (a, b) { return b.s.total - a.s.total; })[0];
    var de = 'Digital Economics';

    if (top7[0] && top7[0].s.net > 0) {
      var t = top7[0];
      var tApp = t.s.g + t.s.ret + t.s.mi, tDis = t.s.l + t.s.mo;
      out.push({ sev: 2, title: t.n + ' يتصدر الظهور هذا الأسبوع (' + sgn(t.s.net) + ' صافي)', tags: ['new', 'listing'],
        why: 'ظهر ' + tApp + ' عميلًا في قائمته واختفى ' + tDis + ' خلال 7 أيام. حركة قائمة بهذا الحجم قد تكون توسعًا أو تنظيف بيانات؛ لا تثبت تعاقدًا.',
        href: '#/partner/' + PNAME[t.n], linkLabel: 'صفحة الشريك', items: (CHP[t.n] || []).filter(function (r) { return inWin(r[0], 7) && kindOf(r) !== 'meta'; }).map(function (r) { return changeRow(r); }) });
    }
    if (low7[0] && low7[0].s.net < 0) {
      var l = low7[0];
      var lApp = l.s.g + l.s.ret + l.s.mi, lDis = l.s.l + l.s.mo;
      out.push({ sev: 1, title: l.n + ' يفقد مراجع من قائمته (' + sgn(l.s.net) + ' صافي)', tags: ['gone', 'listing'],
        why: 'اختفى ' + lDis + ' عميلًا من قائمته وظهر ' + lApp + ' خلال 7 أيام. الاختفاء قد يكون تنظيف قائمة أو تغيير عرض، وليس دليلًا على إنهاء تعاقد.',
        href: '#/partner/' + PNAME[l.n], linkLabel: 'صفحة الشريك', items: (CHP[l.n] || []).filter(function (r) { return inWin(r[0], 7) && kindOf(r) !== 'meta'; }).map(function (r) { return changeRow(r); }) });
    }
    if (busiest && busiest.s.total > 3) {
      out.push({ sev: 2, title: 'أكثر شريك حركة على صفحته: ' + busiest.n + ' (' + busiest.s.total + ' تغيّرًا في 7 أيام)', tags: ['meta', 'listing'],
        why: 'معظمها تغيّرات بيانات على الصفحة (وصف المشروع أو المستخدمون أو الخبراء). قد تدل على إعادة تنظيم عرض، وتستحق متابعة قبل أي مكالمة.',
        href: '#/partner/' + PNAME[busiest.n], linkLabel: 'صفحة الشريك', items: (CHP[busiest.n] || []).filter(function (r) { return inWin(r[0], 7); }).map(function (r) { return changeRow(r); }) });
    }
    // delistings from the largest competitors in the last 30 days
    var big = names.slice().sort(function (a, b) { return partnerRefs(b).length - partnerRefs(a).length; }).slice(0, 8).filter(function (n) { return n !== de; });
    var opp = [];
    big.forEach(function (n) {
      (CHP[n] || []).forEach(function (r) {
        if (r[1] === 'Removed reference' && r[4] === n && inWin(r[0], 30)) opp.push(r);
      });
    });
    if (opp.length) {
      out.push({ sev: 1, title: opp.length + ' عميلًا اختفوا من قوائم أكبر 8 شركاء خلال 30 يومًا', tags: ['gone', 'listing'],
        why: 'قائمة قابلة للمراجعة قبل المكالمات: اختفاء من قائمة ليس فسخًا للتعاقد، لكنه سبب معقول لسؤال عن الحساب.',
        href: '#/moves?kind=' + encodeURIComponent('Removed reference') + '&from=' + shiftDay(DAY0, -29), linkLabel: 'كل حالات الاختفاء', items: opp.slice().sort(function (a, b) { return b[0].localeCompare(a[0]); }).map(function (r) { return changeRow(r); }) });
    }
    // multi-listed clients
    var multi = Object.keys(MULTI).filter(function (k) { return Object.keys(MULTI[k].partners).length > 1; });
    if (multi.length) {
      var items = multi.map(function (k) {
        var m = MULTI[k]; var pn = Object.keys(m.partners);
        var r = null;
        (PREFS[pn[0]] || []).forEach(function (x) { if (normName(x[1]) === k && !r) r = x; });
        return el('div', { class: 'event' }, [el('div', { class: 'line' }, [pairCell(m.name, r ? r[0] : '', pn[0])]), el('div', { class: 'meta' }, [chipPlain('multi')].concat(pn.slice(1).map(function (n) { return chipPlain('multi'); }))), el('div', { class: 'note', text: 'أيضًا لدى: ' + pn.slice(1).join(' · ') })]);
      });
      out.push({ sev: 3, title: multi.length + ' اسم عميل يظهر لدى أكثر من شريك في الوقت نفسه', tags: ['multi'],
        why: 'قد يكون فرعًا أو اسمًا متشابهًا أو عميلًا في انتقال. مفيد للتحقق قبل اعتبار أي ظهور مكسبًا حصريًا.',
        href: '#/clients?flag=multi', linkLabel: 'اعرض هؤلاء العملاء', items: items });
    }
    // new partners
    var newP = CH.filter(function (r) { return (r[1] === 'New partner' || r[1] === 'Added partner') && inWin(r[0], 30); });
    if (newP.length) {
      out.push({ sev: 3, title: newP.length + ' شريكًا جديدًا في الدليل خلال 30 يومًا', tags: ['pnew'],
        why: 'شركاء جدد يعني منافسة إضافية على نفس العملاء، وأحيانًا فرقًا انتقلت من شريك آخر.',
        href: '#/partners?since=30', linkLabel: 'الشركاء النشطون', items: newP.map(function (r) { return changeRow(r); }) });
    }
    // DE position
    var deRow = PART[PNAME[de]];
    if (deRow) {
      var rank = names.slice().sort(function (a, b) { return partnerRefs(b).length - partnerRefs(a).length; }).indexOf(de) + 1;
      var ds = windowStats(de, 30);
      out.push({ sev: ds.net < 0 ? 1 : 2, title: 'Digital Economics: المرتبة ' + rank + ' بـ' + deRow[4] + ' مرجعًا', tags: ds.net < 0 ? ['gone'] : ['steady'],
        why: 'صافي التغيّر 30 يومًا: ' + sgn(ds.net) + ' (' + ds.g + ' ظهور، ' + ds.l + ' اختفاء). الفئة: ' + deRow[2] + '. ' + (rank > 1 ? 'الفارق إلى المرتبة الأعلى ' + (partnerRefs(names.slice().sort(function (a, b) { return partnerRefs(b).length - partnerRefs(a).length; })[rank - 2]) - deRow[4] + 1) + ' مرجعًا.' : ''),
        href: '#/competitors', linkLabel: 'مقارنة المنافسين' });
    }
    // concentration
    var sorted = names.slice().sort(function (a, b) { return partnerRefs(b).length - partnerRefs(a).length; });
    var total = (D.references || []).length;
    var top10 = sorted.slice(0, 10).reduce(function (s, n) { return s + partnerRefs(n).length; }, 0);
    out.push({ sev: 3, title: 'أكبر 10 شركاء يملكون ' + Math.round(top10 / total * 100) + '% من المراجع المدرجة', tags: ['listing'],
      why: 'تركّز القوائم يعني أن أغلب العملاء المعلنين تحت عدد قليل من الشركاء، والباقي موزع على ' + (names.length - 10) + ' شريكًا.',
      href: '#/partners', linkLabel: 'كل الشركاء', items: sorted.slice(0, 10).map(function (n) { return smallEvent(n, num(partnerRefs(n).length) + ' مرجعًا · ' + (PART[PNAME[n]] || [])[2]); }) });
    // data quality
    var fails = Object.keys(FETCHFAIL);
    if (fails.length) {
      out.push({ sev: 3, title: fails.length + ' شركاء تعذر التحقق منهم في آخر مسح', tags: ['unverified'],
        why: 'فشل جلب صفحاتهم في آخر مسح كامل، فبياناتهم من فحص أقدم. لا يعني اختفاءً أو تغيّرًا.',
        href: '#/partners?flag=unverified', linkLabel: 'اعرضهم', items: fails.map(function (id) { return smallEvent((PART[id] || [0, id])[1], 'المعرّف ' + id); }) });
    }
    return out.map(function (x, i) { x.i = i; return x; }).sort(function (a, b) { return a.sev - b.sev || a.i - b.i; }).slice(0, 8);
  }
  function livePanel() {
    var box = el('div', { class: 'card livecard' });
    box.appendChild(el('h3', { text: 'ما معنى «حي» هنا؟', style: 'margin-top:0' }));
    box.appendChild(el('p', { class: 'muted', text: 'Odoo لا يرسل أي إشعار عند تغيير صفحة شريك. لذلك نفحص صفحات الشركاء كل ساعة، ونجري مسحًا كاملًا لقوائم العملاء كل 3 ساعات. كل رقم على هذا الموقع يحمل تاريخ آخر رصد له.' }));
    var kv = [
      ['آخر فحص للدليل', fmtStamp(D.directoryCheckedAt || D.checkedAt) + ' (القاهرة)'],
      ['آخر مسح كامل للقوائم', fmtStamp(D.fullScanAt || D.checkedAt) + ' (القاهرة)'],
      ['بداية المراقبة', fmtDay(D.trackingStart)],
      ['أقل تردد ممكن', 'كل ساعة — لا يوجد دفع فوري من Odoo']
    ];
    box.appendChild(kvRows(kv));
    var b = el('button', { class: 'btn', type: 'button', text: 'سجل عمليات الفحص' });
    b.addEventListener('click', function () { go('#/method'); });
    box.appendChild(b);
    return box;
  }
  function pulseView() {
    var w = el('div');
    var total = (D.counts && D.counts.references) || (D.references || []).length;
    var listed = (D.partners || []).filter(isListed).length;
    var w7 = READY.changes ? Object.keys(PNAME).map(function (n) { return windowStats(n, 7); }) : [];
    var net7 = w7.reduce(function (s, x) { return s + x.net; }, 0);
    var active7 = w7.filter(function (x) { return x.total > 0; }).length;
    var PENDING = '\u2026';
    if (!READY.changes || !READY.refs || !READY.runs) RST.partial = true;
    var sorted = Object.keys(PNAME).sort(function (a, b) { return partnerRefs(b).length - partnerRefs(a).length; });
    var top10 = sorted.slice(0, 10).reduce(function (s, n) { return s + partnerRefs(n).length; }, 0);

    var kpis = el('div', { class: 'kpis' });
    kpis.appendChild(kpi('مراجع مدرجة الآن', total, 'عميل ظاهر في قائمة شريك',
      provBtn('المراجع المدرجة', 'كل صف في مجموعة البيانات يمثل عميلًا ظاهرًا في قائمة شريك على الدليل العام. العدد الحالي ' + num(total) + ' مرجعًا.', [['الحقل', 'references'], ['تاريخ الرصد', fmtStamp(D.checkedAt)]], null, '#/clients', 'اعرض كل المراجع')));
    kpis.appendChild(kpi('شركاء في الدليل', listed, 'من ' + num((D.partners || []).length) + ' ملفًا مراقَبًا',
      provBtn('الشركاء المدرجون', 'الشركاء الظاهرون في دليل Odoo لمصر الآن. الملفات التي خرجت من الدليل تبقى مراقبة بصفحاتها.', [['مدرج', listed], ['ملفات مراقبة', (D.partners || []).length]], null, '#/partners', 'اعرض الشركاء')));
    kpis.appendChild(kpi('صافي التغيّر · 7 أيام', READY.changes ? ((net7 > 0 ? '+' : '') + net7) : PENDING, 'ظهور واختفاء في القوائم',
      provBtn('صافي تغيّر 7 أيام', 'مجموع (ظهور + عودة + انتقال داخل) ناقص (اختفاء + انتقال خارج) في قوائم كل الشركاء خلال آخر 7 أيام.', [['من', fmtDay(shiftDay(DAY0, -6))], ['إلى', fmtDay(DAY0)]], null, '#/moves?since=7', 'كل التغيّرات'), net7 > 0 ? 'good' : (net7 < 0 ? 'bad' : '')));
    kpis.appendChild(kpi('شركاء تحركوا · 7 أيام', READY.changes ? active7 : PENDING, 'أي تغيّر في صفحتهم أو قائمتهم',
      provBtn('الشركاء النشطون', 'عدد الشركاء الذين رُصد لهم أي تغيّر (قائمة أو بيانات) خلال آخر 7 أيام.', null, null, '#/partners?since=7', 'اعرضهم')));
    kpis.appendChild(kpi('تركّز أعلى 10', READY.refs ? (Math.round(top10 / total * 100) + '%') : PENDING, 'من كل المراجع المدرجة',
      provBtn('تركّز القوائم', 'نسبة المراجع الموجودة عند أكبر 10 شركاء من إجمالي المراجع. مقياس تركّز، وليس حصة سوق.', [['أعلى 10', num(top10)], ['الإجمالي', num(total)]], null, '#/partners', 'قائمة الشركاء')));
    kpis.appendChild(kpi('تعذر التحقق', READY.runs ? Object.keys(FETCHFAIL).length : PENDING, 'في آخر مسح كامل',
      provBtn('تعذر التحقق', 'شركاء فشل جلب صفحتهم في آخر مسح كامل، فبياناتهم من فحص أقدم.', null, Object.keys(FETCHFAIL).map(function (id) { return smallEvent((PART[id] || [0, id])[1], 'المعرّف ' + id); }), '#/partners?flag=unverified', 'اعرضهم')));
    w.appendChild(kpis);

    w.appendChild(el('h2', { text: 'ما يستحق النظر' }));
    w.appendChild(el('p', { class: 'muted', text: 'إشارات مبنية على تغيّرات القوائم العامة فقط. كل بطاقة تفتح سجلاتها.' }));
    var sigWrap = el('div');
    if (READY.changes && READY.refs) {
      w.appendChild(sigWrap);
    } else {
      w.appendChild(loadingCard(LOADING.msg));
    }

    var head = el('div', { class: 'sechead' }, [el('h2', { text: 'أحدث ما رُصد' })]);
    var all = el('button', { class: 'btn ghost', type: 'button', text: 'كل التغيّرات ←' });
    all.addEventListener('click', function () { go('#/moves'); });
    head.appendChild(all);
    w.appendChild(head);
    var latestWrap = el('div');
    if (READY.changes) {
      w.appendChild(latestWrap);
      /* signals and change rows are the heaviest part of this screen: fill them after the
         KPI block has painted so the first view is never held back by them */
      var fill = function () {
        if (sigWrap.isConnected && !sigWrap.firstChild) {
          buildSignals().forEach(function (s, i) { sigWrap.appendChild(signalCard(s, i)); });
        }
        if (latestWrap.isConnected && !latestWrap.firstChild) {
          var box = el('div', { class: 'card' });
          CH.slice().sort(function (a, b) { return String(b[0]).localeCompare(String(a[0])); }).slice(0, 8).forEach(function (r) { box.appendChild(changeRow(r)); });
          latestWrap.appendChild(box);
        }
      };
      setTimeout(fill, 0);
    } else {
      w.appendChild(loadingCard(LOADING.msg));
    }
    w.appendChild(el('h2', { text: 'حالة البيانات' }));
    w.appendChild(livePanel());
    return w;
  }

  /* ---------- views: competitors ---------- */
  function rankList() { return Object.keys(PNAME).sort(function (a, b) { return partnerRefs(b).length - partnerRefs(a).length; }); }
  function partnerChangesIn(name, days, kinds) {
    return (CHP[name] || []).filter(function (r) { return inWin(r[0], days) && (!kinds || kinds.indexOf(kindOf(r)) >= 0); });
  }
  function competitorsView() {
    var gate = needReady(['changes', 'refs']); if (gate) return gate;
    var w = el('div');
    var DE = 'Digital Economics', deId = PNAME[DE], dp = PART[deId];
    var ranked = rankList(), rank = ranked.indexOf(DE) + 1;
    var silver = (D.partners || []).filter(function (p) { return p[2] === 'Silver'; }).map(function (p) { return p[4]; }).sort(function (a, b) { return a - b; });
    var silverMed = silver.length ? silver[Math.floor(silver.length / 2)] : 0;
    w.appendChild(el('h2', { text: 'Digital Economics مقابل السوق' }));
    if (!dp) {
      w.appendChild(el('p', { class: 'muted', text: 'لم يُعثر على ملف Digital Economics في مجموعة البيانات الحالية.' }));
      return w;
    }
    var s7 = windowStats(DE, 7), s30 = windowStats(DE, 30), sAll = windowStats(DE, 0);
    var hero = el('div', { class: 'card dehero' });
    var hrow = el('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start' });
    var left = el('div', {}, [partnerCell(deId, DE)]);
    var right = el('div', { class: 'row' }, [
      tierChip(dp[2]), chipPlain(dp[8] ? 'steady' : 'absent')
    ]);
    hrow.appendChild(left); hrow.appendChild(right);
    hero.appendChild(hrow);
    var mini = el('div', { class: 'mini' });
    mini.appendChild(miniStat('المرتبة بين الشركاء', '#' + rank, provBtn('المرتبة', 'ترتيب Digital Economics بين كل الملفات المراقبة حسب عدد المراجع المدرجة الآن.', [['المراجع', dp[4]], ['الشركاء', num(ranked.length)]], null, '#/partners', 'قائمة الشركاء')));
    mini.appendChild(miniStat('المراجع المدرجة', num(dp[4]), provBtn('مراجع Digital Economics', 'العملاء الظاهرون في قائمة Digital Economics على الدليل العام.', [['المراجع', dp[4]]], (PREFS[DE] || []).slice(0, 60).map(function (r) { return el('div', { class: 'event' }, [el('div', { class: 'line' }, [pairCell(r[1], r[0], DE)])]); }), '#/partner/' + deId, 'صفحة الشريك')));
    mini.appendChild(miniStat('صافي 30 يومًا', (s30.net > 0 ? '+' : '') + s30.net, provBtn('صافي 30 يومًا', 'ظهور واختفاء مراجع Digital Economics خلال آخر 30 يومًا.', [['ظهور', s30.g], ['عودة', s30.ret], ['اختفاء', s30.l]], partnerChangesIn(DE, 30, ['Added reference', 'Removed reference', 'Returned to listing']).map(function (r) { return changeRow(r); }), '#/partner/' + deId, 'تفاصيل الشريك')));
    mini.appendChild(miniStat('الفارق للمرتبة الأعلى', rank > 1 ? num((PREFS[ranked[rank - 2]] || []).length - dp[4] + 1) : '—', provBtn('الفارق للمرتبة الأعلى', 'عدد المراجع اللازمة لتجاوز الشريك الأعلى مباشرة في الترتيب.', rank > 1 ? [['الأعلى مباشرة', ranked[rank - 2]], ['مراجعه', (PREFS[ranked[rank - 2]] || []).length]] : null, rank > 1 ? '#/partner/' + PNAME[ranked[rank - 2]] : null, 'الشريك الأعلى')));
    hero.appendChild(mini);
    var ctx = el('p', { class: 'muted', text: 'وسيط مراجع شركاء Silver: ' + num(silverMed) + ' · مراجع Digital Economics: ' + num(dp[4]) + ' · الفئة: ' + dp[2] + '. الأرقام من قوائم الدليل العام، وليست إيرادات أو حصة سوق.' });
    hero.appendChild(ctx);
    w.appendChild(hero);

    /* peer table */
    w.appendChild(el('h2', { text: 'أكبر المنافسين' }));
    w.appendChild(el('p', { class: 'muted', text: 'كل رقم قابل للفتح: يظهر السجلات التي بُني عليها. الصافي = ظهور + عودة − اختفاء.' }));
    var peers = ranked.slice(0, 12);
    if (peers.indexOf(DE) < 0) peers.push(DE);
    var rows = peers.map(function (n) {
      var p = PART[PNAME[n]];
      var a = windowStats(n, 7), b = windowStats(n, 30), c = windowStats(n, 0);
      var tr = el('tr', { class: n === DE ? 'hl' : '' });
      tr.appendChild(el('td', {}, [partnerCell(p[0], n)]));
      tr.appendChild(el('td', { text: p[2] }));
      tr.appendChild(el('td', { class: 'n' }, [numBtn(num(p[4]), n + ' — المراجع المدرجة', 'العملاء الظاهرون في قائمة هذا الشريك الآن.', (PREFS[n] || []).slice(0, 80).map(function (r) { return el('div', { class: 'event' }, [el('div', { class: 'line' }, [pairCell(r[1], r[0], n)])]); }), '#/partner/' + p[0], 'صفحة الشريك')]));
      tr.appendChild(el('td', { class: 'n' }, [netBtn(a.net, n, 7)]));
      tr.appendChild(el('td', { class: 'n' }, [netBtn(b.net, n, 30)]));
      tr.appendChild(el('td', { class: 'n' }, [netBtn(c.net, n, 0)]));
      tr.appendChild(el('td', { class: 'n', text: p[7] == null ? '—' : num(p[7]) }));
      tr.appendChild(el('td', { class: 'n', text: p[5] == null ? '—' : num(p[5]) }));
      tr.addEventListener('click', function () { go('#/partner/' + p[0]); });
      tr.style.cursor = 'pointer';
      return tr;
    });
    var t = el('table');
    var thead = el('thead'), htr = el('tr');
    ['الشريك', 'الفئة', 'المراجع', 'صافي 7 أيام', 'صافي 30 يومًا', 'الصافي الكلي', 'خبراء معتمدون', 'متوسط المستخدمين'].forEach(function (h) { htr.appendChild(el('th', { text: h })); });
    thead.appendChild(htr); t.appendChild(thead);
    var tb = el('tbody'); rows.forEach(function (r) { tb.appendChild(r); }); t.appendChild(tb);
    w.appendChild(el('div', { class: 'scroll card' }, [t]));

    /* sector positioning */
    w.appendChild(el('h2', { text: 'أين تتمركز مراجعنا مقابل السوق' }));
    w.appendChild(el('p', { class: 'muted', text: 'لكل قطاع: عدد المراجع في السوق، وعدد مراجع Digital Economics، وحصة القطاع من قائمتها، والشريك الأقوى فيه.' }));
    var secTot = {}, secDE = {}, secLead = {};
    (D.references || []).forEach(function (r) {
      var s = r[2] || 'غير مصنّف';
      secTot[s] = (secTot[s] || 0) + 1;
      if (r[4] === deId) secDE[s] = (secDE[s] || 0) + 1;
      secLead[s] = secLead[s] || {};
      secLead[s][r[5]] = (secLead[s][r[5]] || 0) + 1;
    });
    var secRows = Object.keys(secTot).sort(function (a, b) { return secTot[b] - secTot[a]; }).map(function (s) {
      var lead = Object.keys(secLead[s]).sort(function (a, b) { return secLead[s][b] - secLead[s][a]; })[0];
      var tr = el('tr');
      tr.appendChild(el('td', {}, [sectorChip(s)]));
      tr.appendChild(el('td', { class: 'n' }, [numBtn(num(secTot[s]), 'مراجع قطاع ' + s, 'عدد المراجع المدرجة في هذا القطاع عند كل الشركاء.', null, '#/clients?sector=' + encodeURIComponent(s), 'اعرض عملاء القطاع')]));
      tr.appendChild(el('td', { class: 'n' }, [numBtn(num(secDE[s] || 0), 'مراجع Digital Economics في ' + s, 'العملاء الظاهرون في قائمة Digital Economics داخل هذا القطاع.', (PREFS[DE] || []).filter(function (r) { return (r[2] || 'غير مصنّف') === s; }).map(function (r) { return el('div', { class: 'event' }, [el('div', { class: 'line' }, [pairCell(r[1], r[0], DE)])]); }), '#/clients?sector=' + encodeURIComponent(s) + '&partner=' + deId, 'اعرضهم')]));
      tr.appendChild(el('td', { class: 'n', text: Math.round((secDE[s] || 0) / secTot[s] * 1000) / 10 + '%' }));
      tr.appendChild(el('td', {}, [partnerBtn(lead)]));
      return tr;
    });
    var st = el('table');
    var sth = el('thead'), str = el('tr');
    ['القطاع', 'مراجع السوق', 'مراجع DE', 'حصة DE', 'الأقوى في القطاع'].forEach(function (h) { sth.appendChild(el('th', { text: h })); });
    sth.appendChild(str); st.appendChild(sth);
    var stb = el('tbody'); secRows.forEach(function (r) { stb.appendChild(r); }); st.appendChild(stb);
    w.appendChild(el('div', { class: 'scroll card' }, [st]));

    /* who gained / lost */
    w.appendChild(el('h2', { text: 'من كسب ومن فقد · 30 يومًا' }));
    w.appendChild(el('p', { class: 'muted', text: 'مرتبة بصافي تغيّر المراجع في القوائم. الأرقام تفتح السجلات، والأسماء تفتح صفحة الشريك.' }));
    var movers = Object.keys(PNAME).map(function (n) { return { n: n, s: windowStats(n, 30) }; })
      .filter(function (x) { return x.s.net !== 0; })
      .sort(function (a, b) { return b.s.net - a.s.net; });
    var mbox = el('div', { class: 'card' });
    if (!movers.length) mbox.appendChild(el('p', { class: 'muted', text: 'لا تغيّر صافٍ في القوائم خلال 30 يومًا.' }));
    movers.slice(0, 8).concat(movers.slice(-8).reverse()).forEach(function (x) {
      var line = el('div', { class: 'event' });
      var top = el('div', { class: 'line' });
      top.appendChild(partnerBtn(x.n));
      top.appendChild(netBtn(x.s.net, x.n, 30));
      top.appendChild(chipPlain(x.s.net > 0 ? 'new' : 'gone'));
      line.appendChild(top);
      line.appendChild(el('div', { class: 'note', text: 'ظهور ' + x.s.g + ' · عودة ' + x.s.ret + ' · اختفاء ' + x.s.l + ' · تغيّر بيانات ' + x.s.meta }));
      mbox.appendChild(line);
    });
    w.appendChild(mbox);
    return w;
  }
  function miniStat(label, value, prov) {
    var m = el('div', { class: 'm' });
    m.appendChild(el('span', { text: label }));
    if (prov) {
      var vb = el('button', { class: 'mval numbtn', type: 'button', text: bidi(value) });
      vb.addEventListener('click', function () { prov.click(); });
      m.appendChild(vb);
    } else {
      m.appendChild(el('strong', { text: bidi(value) }));
    }
    if (prov) m.appendChild(prov);
    return m;
  }
  function netBtn(v, name, days) {
    var label = (v > 0 ? '+' : '') + v;
    var cls = v > 0 ? 'g' : (v < 0 ? 'l' : 'zero');
    var items = partnerChangesIn(name, days, ['Added reference', 'Removed reference', 'Returned to listing', 'Moved on listing']).map(function (r) { return changeRow(r); });
    return numBtn(label, name + ' — صافي ' + (days ? days + ' يومًا' : 'كل الفترة'), 'ظهور وعودة وانتقال داخل ناقص اختفاء وانتقال خارج، من تغيّرات القوائم المرصودة.', items, '#/partner/' + PNAME[name], 'صفحة الشريك', cls);
  }

  /* ---------- views: clients ---------- */
  function clientsView() {
    var gate = needReady(['refs']); if (gate) return gate;
    var w = el('div');
    var list = (D.references || []).filter(clientMatch);
    var s = state.sort || 'newest';
    list.sort(function (a, b) {
      if (s === 'oldest') return String(a[8]).localeCompare(String(b[8]));
      if (s === 'name') return a[1].localeCompare(b[1]);
      if (s === 'name-desc') return b[1].localeCompare(a[1]);
      if (s === 'partner') return a[5].localeCompare(b[5]) || a[1].localeCompare(b[1]);
      return String(b[8]).localeCompare(String(a[8])) || a[1].localeCompare(b[1]);
    });
    w.appendChild(filterPanel({
      sector: true, partner: true, tier: true, dates: true, since: true,
      flag: ['multi', 'watch', 'listed', 'absent'],
      sort: [['newest', 'الأحدث رصدًا'], ['oldest', 'الأقدم رصدًا'], ['name', 'الاسم أ-ي'], ['name-desc', 'الاسم ي-أ'], ['partner', 'الشريك أ-ي']],
      textPlaceholder: 'ابحث باسم العميل أو معرّفه أو شريكه',
      export: exportBtn('تصدير CSV', function () {
        var rows = [['العميل', 'المعرّف', 'القطاع', 'الشريك', 'فئة الشريك', 'أول رصد', 'آخر رصد', 'الحالة', 'عدد الشركاء', 'رابط الدليل']];
        list.forEach(function (r) { rows.push([r[1], r[0], r[2] || '', r[5], r[6], r[7], r[8], r[9], multiPartners(r[1]).length, r[3]]); });
        return { name: 'egypt-odoo-clients.csv', rows: rows };
      })
    }, list.length, render));
    w.appendChild(activeFilterChips(null, render));
    var rows = list.slice(0, (state.page + 1) * PAGE).map(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', {}, [pairCell(r[1], r[0], r[5])]));
      var tags = el('td', {}, [chips([sectorChip(r[2])].concat(multiPartners(r[1]).length > 1 ? [chipPlain('multi')] : []).concat(r[9] !== 'Listed' ? [chipPlain('absent')] : []))]);
      tr.appendChild(tags);
      tr.appendChild(el('td', { class: 'n', text: fmtDay(r[7]) }));
      tr.appendChild(el('td', { class: 'n', text: fmtDay(r[8]) }));
      tr.appendChild(el('td', {}, [starBtn('c', r[0])]));
      tr.addEventListener('click', function () { go('#/client/' + r[0]); });
      tr.style.cursor = 'pointer';
      return tr;
    });
    w.appendChild(tableEl(['العميل والشريك', 'الوسوم', 'أول رصد', 'آخر رصد', ''], rows));
    w.appendChild(pager(list.length, render));
    return w;
  }
  function tableEl(headers, rows) {
    var t = el('table');
    var thead = el('thead'), htr = el('tr');
    headers.forEach(function (h) { htr.appendChild(el('th', { text: h })); });
    thead.appendChild(htr); t.appendChild(thead);
    var tb = el('tbody');
    rows.forEach(function (row) {
      var tr;
      if (row && row.nodeType) tr = row;
      else {
        tr = el('tr');
        (row || []).forEach(function (cell) {
          var td = el('td');
          if (cell && cell.nodeType) td.appendChild(cell); else td.textContent = cell == null ? '—' : String(cell);
          tr.appendChild(td);
        });
      }
      for (var i = 0; i < tr.children.length; i++) { if (headers[i]) tr.children[i].setAttribute('data-label', headers[i]); }
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    return el('div', { class: 'scroll card' }, [t]);
  }
  function pager(total, onChange) {
    var box = el('div', { class: 'pager' });
    var shown = Math.min(total, (state.page + 1) * PAGE);
    box.appendChild(el('span', { class: 'muted', text: 'يظهر ' + num(shown) + ' من ' + num(total) }));
    if (shown < total) {
      var b = el('button', { class: 'btn', type: 'button', text: 'اعرض ' + PAGE + ' أكثر' });
      b.addEventListener('click', function () { state.page++; onChange(); });
      box.appendChild(b);
    }
    return box;
  }

  /* ---------- views: moves ---------- */
  function movesView() {
    var gate = needReady(['changes']); if (gate) return gate;
    var w = el('div');
    var list = CH.filter(changeMatch).sort(function (a, b) { return String(b[0]).localeCompare(String(a[0])); });
    w.appendChild(filterPanel({
      kind: true, partner: true, tier: true, sector: true, dates: true, since: true, flag: ['watch'],
      textPlaceholder: 'ابحث في التغيّرات (اسم عميل أو شريك)',
      export: exportBtn('تصدير CSV', function () {
        var rows = [['التاريخ', 'نوع التغيّر', 'العميل', 'معرّف العميل', 'من شريك', 'إلى شريك', 'الرابط']];
        list.forEach(function (r) { rows.push([r[0], KINDL[kindOf(r)], r[3], r[2], r[4], r[5], r[6]]); });
        return { name: 'egypt-odoo-changes.csv', rows: rows };
      })
    }, list.length, render));
    w.appendChild(activeFilterChips(null, render));
    var quick = el('div', { class: 'row quick' });
    [['', 'الكل'], ['Added reference', 'ظهور'], ['Removed reference', 'اختفاء'], ['Returned to listing', 'عودة'], ['Moved on listing', 'انتقال'], ['meta', 'بيانات']].forEach(function (k) {
      var b = el('button', { class: 'chip' + ((state.kind || '') === k[0] ? ' active' : ''), type: 'button', text: k[1] });
      b.addEventListener('click', function () { state.kind = k[0]; state.page = 0; render(); });
      quick.appendChild(b);
    });
    w.appendChild(quick);
    var box = el('div', { class: 'card' });
    if (!list.length) box.appendChild(el('p', { class: 'muted', text: 'لا تغيّرات مطابقة لهذه الفلاتر.' }));
    list.slice(0, (state.page + 1) * PAGE).forEach(function (r) { box.appendChild(changeRow(r)); });
    w.appendChild(box);
    w.appendChild(pager(list.length, render));
    return w;
  }

  /* ---------- views: growth ---------- */
  function growthView() {
    var gate = needReady(['changes', 'refs']); if (gate) return gate;
    var w = el('div');
    var from = state.from, to = state.to;
    w.appendChild(el('h2', { text: 'النمو والتراجع' }));
    w.appendChild(el('p', { class: 'muted', text: 'التغيّر في عدد المراجع المدرجة بين طرفي الفترة. ليس إيرادًا ولا قيمة تعاقد، والقائمة قد تظهر وتختفي دون تغيّر تجاري.' }));
    var det = el('details', { class: 'filters' });
    if (from || to) det.setAttribute('open', 'open');
    det.appendChild(el('summary', { text: 'الفترة' }));
    var box = el('div', { class: 'controls' });
    box.appendChild(dateField('من تاريخ', 'from', render));
    box.appendChild(dateField('إلى تاريخ', 'to', render));
    det.appendChild(box);
    w.appendChild(det);
    w.appendChild(activeFilterChips(null, render));
    var rows = Object.keys(PNAME).map(function (n) {
      var p = PART[PNAME[n]];
      var st = windowStats(n, 0);
      var base = p[4] - (st.g + st.ret + st.mi - st.l - st.mo);
      var before = 0, upto = 0;
      (CHP[n] || []).forEach(function (r) {
        var k = kindOf(r); if (k === 'meta') return;
        var d = r[0];
        var delta = 0;
        if (r[5] === n && (k === 'Added reference' || k === 'Returned to listing')) delta = 1;
        else if (r[4] === n && k === 'Removed reference') delta = -1;
        else if (k === 'Moved on listing') delta = r[5] === n ? 1 : (r[4] === n ? -1 : 0);
        if (to && d <= to) upto += delta;
        if (from && d < from) before += delta;
      });
      var start = base + before;
      var end = to ? base + upto : p[4];
      var inP = (CHP[n] || []).filter(function (r) { return kindOf(r) !== 'meta' && (!from || r[0] >= from) && (!to || r[0] <= to); });
      return { n: n, p: p, start: start, end: end, net: end - start, changes: inP };
    });
    var ranked = rows.sort(function (a, b) { return b.net - a.net || b.end - a.end; });
    var head = ['الشريك', 'البداية', 'النهاية', 'الصافي', '% من البداية'];
    function toRow(x) {
      var tr = el('tr');
      tr.appendChild(el('td', {}, [partnerCell(x.p[0], x.n)]));
      tr.appendChild(el('td', { class: 'n', text: num(x.start) }));
      tr.appendChild(el('td', { class: 'n' }, [numBtn(num(x.end), x.n + ' — النهاية', 'عدد المراجع في نهاية الفترة.', null, '#/partner/' + x.p[0], 'صفحة الشريك')]));
      tr.appendChild(el('td', { class: 'n' }, [numBtn((x.net > 0 ? '+' : '') + x.net, x.n + ' — الصافي', 'صافي التغيّر في المراجع داخل الفترة المختارة، من تغيّرات القوائم المرصودة.', x.changes.map(function (r) { return changeRow(r); }), '#/partner/' + x.p[0], 'صفحة الشريك', x.net > 0 ? 'g' : (x.net < 0 ? 'l' : 'zero'))]));
      tr.appendChild(el('td', { class: 'n', text: x.start ? (Math.round(x.net / x.start * 1000) / 10) + '%' : '—' }));
      tr.addEventListener('click', function () { go('#/partner/' + x.p[0]); });
      tr.style.cursor = 'pointer';
      return tr;
    }
    var grow = ranked.filter(function (x) { return x.net > 0; }).slice(0, 10);
    var decl = ranked.filter(function (x) { return x.net < 0; }).slice(-10).reverse();
    w.appendChild(el('h3', { text: 'الأسرع نموًا' }));
    w.appendChild(grow.length ? tableEl(head, grow.map(toRow)) : el('p', { class: 'muted', text: 'لا شريك نما في هذه الفترة.' }));
    w.appendChild(el('h3', { text: 'الأكثر تراجعًا' }));
    w.appendChild(decl.length ? tableEl(head, decl.map(toRow)) : el('p', { class: 'muted', text: 'لا شريك تراجع في هذه الفترة.' }));
    w.appendChild(el('h3', { text: 'كل الشركاء' }));
    w.appendChild(tableEl(head, ranked.slice(0, (state.page + 1) * PAGE).map(toRow)));
    w.appendChild(pager(ranked.length, render));
    return w;
  }

  /* ---------- views: partners ---------- */
  function partnersView() {
    var gate = needReady(['changes']); if (gate) return gate;
    var w = el('div');
    var list = (D.partners || []).filter(partnerMatch);
    var s = state.sort || 'refs';
    list.sort(function (a, b) {
      if (s === 'gains') return (NET[b[1]].added + NET[b[1]].returned) - (NET[a[1]].added + NET[a[1]].returned) || b[4] - a[4];
      if (s === 'losses') return NET[b[1]].removed - NET[a[1]].removed || b[4] - a[4];
      if (s === 'net') return netAll(b[1]) - netAll(a[1]);
      if (s === 'name') return a[1].localeCompare(b[1]);
      if (s === 'recent') return String(partnerLastChange(b[1])).localeCompare(String(partnerLastChange(a[1])));
      return b[4] - a[4];
    });
    w.appendChild(filterPanel({
      tier: true, since: true,
      flag: ['listed', 'absent', 'unverified', 'rising', 'falling', 'watch'],
      sort: [['refs', 'الأكثر مراجع'], ['gains', 'الأكثر ظهورًا'], ['losses', 'الأكثر اختفاءً'], ['net', 'الصافي'], ['recent', 'آخر تغيّر'], ['name', 'الاسم أ-ي']],
      textPlaceholder: 'ابحث باسم الشريك أو معرّفه',
      export: exportBtn('تصدير CSV', function () {
        var rows = [['الشريك', 'المعرّف', 'الفئة', 'المراجع', 'ظهور', 'عودة', 'اختفاء', 'الصافي', 'آخر تغيّر', 'الحالة', 'رابط الدليل']];
        list.forEach(function (p) {
          var n = NET[p[1]];
          rows.push([p[1], p[0], p[2], p[4], n.added, n.returned, n.removed, netAll(p[1]), partnerLastChange(p[1]), p[8] ? 'مدرج' : 'خارج الدليل', p[3]]);
        });
        return { name: 'egypt-odoo-partners.csv', rows: rows };
      })
    }, list.length, render));
    w.appendChild(activeFilterChips(null, render));
    var rows = list.slice(0, (state.page + 1) * PAGE).map(function (p) {
      var n = NET[p[1]], lc = partnerLastChange(p[1]), v = partnerVerified(p[1]);
      var tr = el('tr');
      tr.appendChild(el('td', {}, [partnerCell(p[0], p[1])]));
      tr.appendChild(el('td', {}, [chips([tierChip(p[2])].concat(p[8] ? [] : [chipPlain('absent')]).concat(v.ok ? [] : [chipPlain('unverified')]))]));
      tr.appendChild(el('td', { class: 'n' }, [numBtn(num(p[4]), p[1] + ' — المراجع', 'العملاء الظاهرون في قائمة الشريك الآن.', (PREFS[p[1]] || []).slice(0, 80).map(function (r) { return el('div', { class: 'event' }, [el('div', { class: 'line' }, [pairCell(r[1], r[0], p[1])])]); }), '#/partner/' + p[0], 'صفحة الشريك')]));
      tr.appendChild(el('td', { class: 'n' }, [numBtn('+' + (n.added + n.returned), p[1] + ' — ظهور', 'ظهور جديد + عودة للقائمة منذ بداية المراقبة.', partnerChangesIn(p[1], 0, ['Added reference', 'Returned to listing']).map(function (r) { return changeRow(r); }), '#/partner/' + p[0], 'صفحة الشريك', 'g')]));
      tr.appendChild(el('td', { class: 'n' }, [numBtn('−' + n.removed, p[1] + ' — اختفاء', 'اختفاء من القائمة منذ بداية المراقبة.', partnerChangesIn(p[1], 0, ['Removed reference']).map(function (r) { return changeRow(r); }), '#/partner/' + p[0], 'صفحة الشريك', 'l')]));
      tr.appendChild(el('td', { class: 'n' }, [numBtn((netAll(p[1]) > 0 ? '+' : '') + netAll(p[1]), p[1] + ' — الصافي', 'ظهور + عودة − اختفاء منذ بداية المراقبة.', null, '#/partner/' + p[0], 'صفحة الشريك', netAll(p[1]) > 0 ? 'g' : (netAll(p[1]) < 0 ? 'l' : 'zero'))]));
      tr.appendChild(el('td', { class: 'n', text: lc ? fmtDay(lc) : '—' }));
      tr.appendChild(el('td', {}, [starBtn('p', p[0])]));
      tr.addEventListener('click', function () { go('#/partner/' + p[0]); });
      tr.style.cursor = 'pointer';
      return tr;
    });
    w.appendChild(tableEl(['الشريك', 'الوسوم', 'المراجع', 'ظهور', 'اختفاء', 'الصافي', 'آخر تغيّر', ''], rows));
    w.appendChild(pager(list.length, render));
    return w;
  }

  /* ---------- views: watchlist ---------- */
  function watchView() {
    var gate = needReady(['refs', 'changes']); if (gate) return gate;
    var w = el('div');
    w.appendChild(el('h2', { text: 'قائمتي' }));
    w.appendChild(el('p', { class: 'muted', text: 'محفوظة على هذا الجهاز. اضغط النجمة على أي شريك أو عميل لإضافته، ثم افتح القائمة قبل مكالمة أو زيارة.' }));
    var ps = WK.p.map(function (id) { return PART[id]; }).filter(Boolean);
    var cs = WK.c.map(function (id) { return REF[id]; }).filter(Boolean);
    var head = el('div', { class: 'sechead' }, [el('h3', { text: 'شركاء (' + num(ps.length) + ')' })]);
    var ex = exportBtn('تصدير CSV', function () {
      var rows = [['النوع', 'الاسم', 'المعرّف', 'الشريك', 'المراجع', 'آخر تغيّر']];
      ps.forEach(function (p) { rows.push(['شريك', p[1], p[0], '', p[4], partnerLastChange(p[1])]); });
      cs.forEach(function (r) { rows.push(['عميل', r[1], r[0], r[5], '', refLastChange(r[0])]); });
      return { name: 'egypt-odoo-watchlist.csv', rows: rows };
    });
    head.appendChild(ex);
    w.appendChild(head);
    if (!ps.length) w.appendChild(el('p', { class: 'muted', text: 'لا شركاء في قائمتك بعد.' }));
    ps.forEach(function (p) {
      var line = el('div', { class: 'event' });
      var top = el('div', { class: 'line' });
      top.appendChild(partnerCell(p[0], p[1]));
      var s30 = windowStats(p[1], 30);
      top.appendChild(el('span', { class: 'muted small', text: 'المراجع ' + num(p[4]) + ' · صافي 30 يومًا ' + sgn(s30.net) + ' · آخر تغيّر ' + (partnerLastChange(p[1]) ? fmtDay(partnerLastChange(p[1])) : '—') }));
      top.appendChild(starBtn('p', p[0]));
      line.appendChild(top);
      w.appendChild(line);
    });
    w.appendChild(el('h3', { text: 'عملاء (' + num(cs.length) + ')' }));
    if (!cs.length) w.appendChild(el('p', { class: 'muted', text: 'لا عملاء في قائمتك بعد.' }));
    var box = el('div', { class: 'card' });
    cs.forEach(function (r) {
      var line = el('div', { class: 'event' });
      var top = el('div', { class: 'line' });
      top.appendChild(pairCell(r[1], r[0], r[5]));
      top.appendChild(starBtn('c', r[0]));
      line.appendChild(top);
      var lc = refLastChange(r[0]);
      line.appendChild(el('div', { class: 'note', text: 'آخر رصد ' + fmtDay(r[8]) + (lc ? ' · آخر تغيّر ' + fmtDay(lc) : ' · لا تغيّر مرصود') }));
      box.appendChild(line);
    });
    w.appendChild(box);
    return w;
  }

  /* ---------- views: method ---------- */
  function methodView() {
    var gate = needReady(['runs']); if (gate) return gate;
    var w = el('div');
    w.appendChild(el('h2', { text: 'كيف تُجمع البيانات' }));
    var card = el('div', { class: 'card' });
    card.appendChild(kvRows([
      ['المصدر', 'دليل شركاء Odoo العام لمصر (odoo.com/partners) وصفحات العملاء المعلنة'],
      ['فحص الدليل', 'كل ساعة'],
      ['مسح كامل للقوائم', 'كل 3 ساعات'],
      ['آخر فحص', fmtStamp(D.directoryCheckedAt || D.checkedAt) + ' (القاهرة)'],
      ['آخر مسح كامل', fmtStamp(D.fullScanAt || D.checkedAt) + ' (القاهرة)'],
      ['بداية المراقبة', fmtDay(D.trackingStart)],
      ['بيانات مدفوعة', 'لا يوجد']
    ]));
    w.appendChild(card);
    w.appendChild(el('p', { class: 'muted', text: 'Odoo لا يرسل إشعارًا عند تغيير صفحة. «حي» هنا تعني: فحص كل ساعة ومسح كامل كل 3 ساعات، وتاريخ آخر رصد بجانب كل سجل. ما قبل ' + fmtDay(D.trackingStart) + ' غير مغطى ولا ندّعي معرفته.' }));

    w.appendChild(el('h2', { text: 'دليل الوسوم' }));
    w.appendChild(el('p', { class: 'muted', text: 'كل وسم يشرح نفسه عند الضغط عليه، ويمكن من هناك عرض كل السجلات التي تحمله.' }));
    var tagbox = el('div', { class: 'card taglist' });
    ['new', 'back', 'gone', 'move', 'meta', 'pnew', 'pgone', 'absent', 'unverified', 'multi', 'listing', 'steady', 'tracked'].forEach(function (k) {
      var row = el('div', { class: 'tagrow' });
      row.appendChild(chip(k));
      row.appendChild(el('span', { class: 'muted', text: TAGS[k].tip }));
      tagbox.appendChild(row);
    });
    w.appendChild(tagbox);

    w.appendChild(el('h2', { text: 'ما لا نعرفه' }));
    w.appendChild(el('div', { class: 'card' }, [bulletList([
      'لا نعرف قيمة أي تعاقد أو إيراد؛ الأرقام هنا عدد مراجع معلنة فقط.',
      'الظهور في قائمة ليس توقيع عقد، والاختفاء منها ليس إنهاء تعاقد. قد يكون تنظيف قائمة أو تغيير عرض.',
      'لا يوجد في الدليل العام موقع جغرافي أو محافظة للعميل، ولا بيانات تواصل، لذلك لا توجد فلاتر لهذه الحقول.',
      'تاريخ أول رصد هو تاريخ ملاحظتنا، وليس تاريخ بدء التعامل.',
      'ثلاثة شركاء يتعذر جلب صفحتهم بانتظام، وبياناتهم تُعرض بحالة «تعذر التحقق».'
    ])]));

    w.appendChild(el('h2', { text: 'سجل عمليات الفحص' }));
    var runs = RUNS.slice().reverse();
    var rows = runs.map(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', { class: 'n', text: fmtStamp(r[0]) }));
      tr.appendChild(el('td', { text: r[3] || '—' }));
      tr.appendChild(el('td', { class: 'n', text: num(r[5]) }));
      tr.appendChild(el('td', { class: 'n', text: (r[7] ? '+' + r[7] : '0') + ' / ' + (r[8] ? '−' + r[8] : '0') }));
      var cell = el('td', {});
      var d = el('button', { class: 'btn ghost', type: 'button', text: 'التفاصيل' });
      d.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openEvidence('عملية فحص ' + fmtStamp(r[0]), r[10] || 'لا تفاصيل.', [['الحالة', r[3]], ['شركاء الدليل', r[4]], ['مراجع', r[5]], ['إضافة', r[7]], ['إزالة', r[8]], ['انتقال', r[9]]], null, null, null);
      });
      cell.appendChild(d);
      tr.appendChild(cell);
      return tr;
    });
    w.appendChild(tableEl(['الوقت', 'الحالة', 'مراجع', 'إضافة / إزالة', ''], rows));
    return w;
  }

  /* ---------- detail: partner ---------- */
  function partnerDetail(id) {
    var gate = needReady(['refs', 'changes', 'hist']); if (gate) return gate;
    var p = PART[id], w = el('div');
    var back = el('button', { class: 'back', type: 'button', text: '→ كل الشركاء' });
    back.addEventListener('click', function () { go('#/partners'); });
    w.appendChild(back);
    if (!p) { w.appendChild(el('p', { class: 'muted', text: 'لا شريك بهذا المعرّف.' })); return w; }
    var name = p[1], v = partnerVerified(name), lc = partnerLastChange(name);
    var head = el('div', { class: 'detailhead' });
    head.appendChild(logo(p[0], name, 'lg'));
    var stack = el('div');
    stack.appendChild(el('h2', { text: name }));
    stack.appendChild(el('div', { class: 'chips', style: 'margin-top:4px' }, [tierChip(p[2])].concat(p[8] ? [] : [chipPlain('absent')]).concat(v.ok ? [] : [chipPlain('unverified')])));
    var subline = el('div', { class: 'sub subrow' });
    [['معرّف الشريك ' + p[0]], ['آخر تحقق ' + (v.ok ? fmtStamp(D.fullScanAt || D.checkedAt) : 'تعذر في آخر مسح (' + fmtDay(v.day) + ')')], ['آخر تغيّر ' + (lc ? fmtDay(lc) : '—')]].forEach(function (t) {
      subline.appendChild(el('span', { text: t[0] }));
    });
    stack.appendChild(subline);
    head.appendChild(stack);
    var star = starBtn('p', p[0]); head.appendChild(star);
    w.appendChild(head);

    var st = windowStats(name, 0);
    var mini = el('div', { class: 'mini' });
    mini.appendChild(miniStat('المراجع الآن', num(p[4]), null));
    mini.appendChild(miniStat('ظهور + عودة', '+' + (st.g + st.ret), null));
    mini.appendChild(miniStat('اختفاء', '−' + st.l, null));
    mini.appendChild(miniStat('الصافي', (netAll(name) > 0 ? '+' : '') + netAll(name), null));
    mini.appendChild(miniStat('متوسط المستخدمين', p[5] == null ? '—' : num(p[5]), null));
    mini.appendChild(miniStat('أكبر مشروع', p[6] == null ? '—' : '~' + num(p[6]), null));
    mini.appendChild(miniStat('خبراء معتمدون', p[7] == null ? '—' : num(p[7]), null));
    mini.appendChild(miniStat('صافي 30 يومًا', (windowStats(name, 30).net > 0 ? '+' : '') + windowStats(name, 30).net, null));
    w.appendChild(mini);

    /* period for gained/lost */
    var pf = el('div', { class: 'row', style: 'margin:6px 0 10px' });
    var fIn = el('input', { type: 'date', value: state.pfrom || '', 'aria-label': 'من تاريخ' });
    fIn.addEventListener('change', function () { state.pfrom = fIn.value; render(); });
    var tIn = el('input', { type: 'date', value: state.pto || '', 'aria-label': 'إلى تاريخ' });
    tIn.addEventListener('change', function () { state.pto = tIn.value; render(); });
    pf.appendChild(el('label', { class: 'field' }, [el('span', { text: 'الفترة من' }), fIn]));
    pf.appendChild(el('label', { class: 'field' }, [el('span', { text: 'الفترة إلى' }), tIn]));
    if (state.pfrom || state.pto) {
      var clr = el('button', { class: 'btn', type: 'button', text: 'مسح الفترة' });
      clr.addEventListener('click', function () { state.pfrom = ''; state.pto = ''; render(); });
      pf.appendChild(clr);
    }
    w.appendChild(pf);
    var inP = function (d) { return (!state.pfrom || d >= state.pfrom) && (!state.pto || d <= state.pto); };
    var gained = partnerChangesIn(name, 0, ['Added reference', 'Returned to listing', 'Moved on listing']).filter(function (r) { return inP(r[0]) && r[5] === name; }).sort(function (a, b) { return String(b[0]).localeCompare(String(a[0])); });
    var lost = partnerChangesIn(name, 0, ['Removed reference', 'Moved on listing']).filter(function (r) { return inP(r[0]) && r[4] === name; }).sort(function (a, b) { return String(b[0]).localeCompare(String(a[0])); });

    w.appendChild(el('h3', { text: 'كسب (' + num(gained.length) + ')' }));
    var gbox = el('div', { class: 'card' });
    if (!gained.length) gbox.appendChild(el('p', { class: 'muted', text: 'لا ظهور في هذه الفترة.' }));
    gained.forEach(function (r) { gbox.appendChild(changeRow(r)); });
    w.appendChild(gbox);
    w.appendChild(el('h3', { text: 'فقد (' + num(lost.length) + ')' }));
    var lbox = el('div', { class: 'card' });
    if (!lost.length) lbox.appendChild(el('p', { class: 'muted', text: 'لا اختفاء في هذه الفترة.' }));
    lost.forEach(function (r) { lbox.appendChild(changeRow(r)); });
    w.appendChild(lbox);

    var mine = (PREFS[name] || []).slice().sort(function (a, b) { return String(b[8]).localeCompare(String(a[8])); });
    var mh = el('div', { class: 'sechead' }, [el('h3', { text: 'المراجع الحالية (' + num(mine.length) + ')' })]);
    var mhEx = exportBtn('تصدير CSV', function () {
      var rows = [['العميل', 'المعرّف', 'القطاع', 'أول رصد', 'آخر رصد', 'الحالة']];
      mine.forEach(function (r) { rows.push([r[1], r[0], r[2] || '', r[7], r[8], r[9]]); });
      return { name: 'partner-' + id + '-references.csv', rows: rows };
    });
    mh.appendChild(mhEx);
    w.appendChild(mh);
    var mrows = mine.slice(0, (state.page + 1) * PAGE).map(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', {}, [pairCell(r[1], r[0], name)]));
      tr.appendChild(el('td', {}, [chips([sectorChip(r[2])].concat(multiPartners(r[1]).length > 1 ? [chipPlain('multi')] : []))]));
      tr.appendChild(el('td', { class: 'n', text: fmtDay(r[7]) }));
      tr.appendChild(el('td', { class: 'n', text: fmtDay(r[8]) }));
      tr.addEventListener('click', function () { go('#/client/' + r[0]); });
      tr.style.cursor = 'pointer';
      return tr;
    });
    w.appendChild(tableEl(['العميل', 'الوسوم', 'أول رصد', 'آخر رصد'], mrows));
    w.appendChild(pager(mine.length, render));
    if (p[3]) w.appendChild(el('p', { style: 'margin-top:14px' }, [el('a', { href: p[3], target: '_blank', rel: 'noopener', text: 'صفحة الشريك على دليل Odoo ↗' })]));
    return w;
  }

  /* ---------- detail: client ---------- */
  function clientDetail(id) {
    var gate = needReady(['refs', 'hist', 'changes']); if (gate) return gate;
    var r = REF[id], w = el('div');
    var back = el('button', { class: 'back', type: 'button', text: '→ كل العملاء' });
    back.addEventListener('click', function () { go('#/clients'); });
    w.appendChild(back);
    var hist = (HIST[id] || []).slice().sort(function (a, b) { return String(a[4]).localeCompare(String(b[4])); });
    if (!r && !hist.length) { w.appendChild(el('p', { class: 'muted', text: 'لا سجل بهذا المعرّف.' })); return w; }
    var name = r ? r[1] : hist[0][3];
    var partnersNow = multiPartners(name);
    var head = el('div', { class: 'detailhead' });
    head.appendChild(logo(id, name, 'lg'));
    var stack = el('div');
    stack.appendChild(el('h2', { text: name }));
    var taglist = [sectorChip(r ? r[2] : (hist[0] && hist[0][9]))].filter(Boolean);
    if (partnersNow.length > 1) taglist.push(chipPlain('multi'));
    if (r && r[9] !== 'Listed') taglist.push(chipPlain('absent'));
    stack.appendChild(el('div', { class: 'chips', style: 'margin-top:4px' }, taglist));
    stack.appendChild(el('div', { class: 'sub', text: 'معرّف العميل ' + id + (r ? ' · أول رصد ' + fmtDay(r[7]) + ' · آخر رصد ' + fmtDay(r[8]) : '') }));
    head.appendChild(stack);
    head.appendChild(starBtn('c', id));
    w.appendChild(head);

    if (r) {
      var prow = el('div', { class: 'card', style: 'display:flex;gap:12px;align-items:center;flex-wrap:wrap' });
      prow.appendChild(el('span', { class: 'muted small', text: 'الشريك المعلن حاليًا' }));
      var pbtn = partnerBtn(r[5], 'pairname'); if (pbtn) prow.appendChild(pbtn);
      prow.appendChild(tierChip(r[6]));
      var lc = refLastChange(id);
      prow.appendChild(el('span', { class: 'muted small', text: lc ? 'آخر تغيّر مرصود: ' + fmtDay(lc) : 'لا تغيّر مرصود' }));
      w.appendChild(prow);
    }
    if (partnersNow.length > 1) {
      var mb = el('div', { class: 'card' });
      mb.appendChild(el('div', { class: 'chips' }, [chipPlain('multi')]));
      mb.appendChild(el('p', { class: 'muted', text: 'الاسم نفسه يظهر لدى: ' }));
      var ml = el('div', { class: 'row' });
      partnersNow.forEach(function (n) { var b = partnerBtn(n, 'pairname'); if (b) ml.appendChild(b); });
      mb.appendChild(ml);
      w.appendChild(mb);
    }

    w.appendChild(el('h3', { text: 'السجل مع كل شريك' }));
    if (hist.length) {
      var rows = hist.map(function (h) {
        var tr = el('tr');
        tr.appendChild(el('td', {}, [partnerBtn(h[2])]));
        tr.appendChild(el('td', { class: 'n', text: fmtDay(h[4]) }));
        tr.appendChild(el('td', { class: 'n', text: fmtDay(h[5]) }));
        tr.appendChild(el('td', {}, [chips([h[6] === 'Active' ? chipPlain('steady') : (h[6].indexOf('Not listed') === 0 ? chipPlain('gone') : chipPlain('unverified'))])]));
        tr.addEventListener('click', function () { if (PNAME[h[2]]) go('#/partner/' + PNAME[h[2]]); });
        tr.style.cursor = 'pointer';
        return tr;
      });
      w.appendChild(tableEl(['الشريك', 'أول رصد', 'آخر رصد', 'الحالة'], rows));
    } else w.appendChild(el('p', { class: 'muted', text: 'لا سجل تاريخي لهذا العميل.' }));

    var moves = CH.filter(function (c) { return String(c[2]) === String(id) && kindOf(c) !== 'meta'; }).sort(function (a, b) { return String(b[0]).localeCompare(String(a[0])); });
    w.appendChild(el('h3', { text: 'ما رُصد على هذا العميل (' + num(moves.length) + ')' }));
    var cbox = el('div', { class: 'card' });
    if (!moves.length) cbox.appendChild(el('p', { class: 'muted', text: 'لا تغيّر مرصود لهذا العميل منذ بداية المراقبة.' }));
    moves.forEach(function (c) { cbox.appendChild(changeRow(c)); });
    w.appendChild(cbox);
    if (r && r[3]) w.appendChild(el('p', { style: 'margin-top:14px' }, [el('a', { href: r[3], target: '_blank', rel: 'noopener', text: 'صفحة العميل على دليل Odoo ↗' })]));
    return w;
  }

  /* ---------- chrome ---------- */
  var TABS = [
    ['pulse', 'نبض السوق'], ['competitors', 'المنافسون'], ['clients', 'العملاء'],
    ['moves', 'التحرّكات'], ['growth', 'النمو'], ['partners', 'الشركاء'],
    ['watch', 'قائمتي'], ['method', 'المنهجية']
  ];
  function tabs() {
    var nav = document.getElementById('tabs'); clear(nav);
    var r = route();
    var cur = (r === 'partner') ? 'partners' : (r === 'client' ? 'clients' : r);
    TABS.forEach(function (t) {
      var b = el('button', { type: 'button', text: t[1], 'aria-selected': cur === t[0] ? 'true' : 'false' });
      b.addEventListener('click', function () {
        state.page = 0;
        go('#/' + (t[0] === 'pulse' ? '' : t[0]));
      });
      nav.appendChild(b);
    });
  }
  function liveStrip() {
    var box = document.getElementById('live'); clear(box);
    var p1 = el('span', { class: 'livepill' }, [el('span', { class: 'livedot' }), el('span', { text: 'فحص الدليل ' + fmtStamp(D.directoryCheckedAt || D.checkedAt) })]);
    var p2 = el('span', { class: 'livepill' }, [el('span', { text: 'مسح كامل ' + fmtStamp(D.fullScanAt || D.checkedAt) })]);
    box.appendChild(p1); box.appendChild(p2);
    var la = D.lastAttempt;
    if (la && la.at) {
      var laBad = la.completed === false;
      var laKids = [el('span', { class: 'livedot' + (laBad ? ' bad' : '') }), el('span', { text: 'آخر محاولة ' + (laBad ? 'فشلت ' : 'نجحت ') + fmtStamp(la.at) })];
      if (laBad && la.failure) laKids.push(el('span', { class: 'chip t-warn', text: String(la.failure).slice(0, 80) }));
      box.appendChild(el('span', { class: 'livepill', title: (la.kind || '') + (laBad ? '' : ' · اكتملت بنجاح') }, laKids));
    }
    if (LOADING.active) box.appendChild(el('span', { class: 'livepill loadpill' }, [el('span', { class: 'livedot spin' }), el('span', { text: LOADING.msg })]));
    if (UPDATED) {
      var ub = el('button', { class: 'livebtn upbtn', type: 'button', text: 'فحص أحدث متاح — تحديث' });
      ub.addEventListener('click', function () { location.reload(); });
      box.appendChild(ub);
    }
    var b = el('button', { class: 'livebtn', type: 'button', text: 'ما معنى «حي»؟' });
    b.addEventListener('click', function () {
      openModal('ما معنى «حي» هنا؟', function (body) {
        body.appendChild(note('Odoo لا يرسل إشعارًا عند تغيير صفحة شريك أو قائمة عملاء. لذلك «الحي» عندنا يعني فحصًا دوريًا، لا بثًا فوريًا.'));
        body.appendChild(kvRows([
          ['فحص صفحات الشركاء', 'كل ساعة'],
          ['مسح كامل لقوائم العملاء', 'كل 3 ساعات'],
          ['آخر فحص', fmtStamp(D.directoryCheckedAt || D.checkedAt) + ' (القاهرة)'],
          ['آخر مسح كامل', fmtStamp(D.fullScanAt || D.checkedAt) + ' (القاهرة)'],
          ['آخر رصد لكل عميل', 'مكتوب على سطره وفي صفحته'],
          ['آخر تحقق لكل شريك', 'مكتوب في صفحته وفي قائمة الشركاء']
        ]));
        body.appendChild(note('أي تغيير يحدث بين فحصين يظهر في الفحص التالي. ما قبل ' + fmtDay(D.trackingStart) + ' غير مغطى.'));
        body.appendChild(drillLink('سجل عمليات الفحص', '#/method'));
      });
    });
    box.appendChild(b);
    var sv = el('button', { class: 'livebtn', type: 'button', text: '★ عروض محفوظة' });
    sv.addEventListener('click', function () { savedViewsBtn().click(); });
    box.appendChild(sv);
  }
  function footline() {
    document.getElementById('footline').textContent = 'آخر مسح كامل ' + fmtStamp(D.fullScanAt || D.checkedAt) + ' (القاهرة) · مراقبة من ' + fmtDay(D.trackingStart) + ' · المصدر العام فقط.';
  }
  function ledeLine() {
    document.getElementById('lede').textContent = num((D.partners || []).filter(isListed).length) + ' شريكًا في الدليل · ' + num((D.references || []).length) + ' مرجع عميل معلن · كل رقم قابل للفتح لسجلاته.';
  }

  /* ---------- global search ---------- */
  function wireSearch() {
    var inp = document.getElementById('q'), box = document.getElementById('results');
    function hide() { box.hidden = true; clear(box); }
    function show() {
      var q = (inp.value || '').trim().toLowerCase();
      if (q.length < 2) { hide(); return; }
      clear(box);
      var ps = (D.partners || []).filter(function (p) { return (p[1] + ' ' + p[0]).toLowerCase().indexOf(q) >= 0; }).slice(0, 6);
      var cs = (D.references || []).filter(function (r) { return (r[1] + ' ' + r[0]).toLowerCase().indexOf(q) >= 0; }).slice(0, 8);
      if (ps.length) {
        box.appendChild(el('div', { class: 'rgroup', text: 'شركاء' }));
        ps.forEach(function (p) {
          var b = el('button', { type: 'button' }, [logo(p[0], p[1]), el('span', { text: p[1] }), el('span', { class: 'rmeta', text: num(p[4]) + ' مرجعًا · ' + p[2] })]);
          b.addEventListener('click', function () { hide(); go('#/partner/' + p[0]); });
          box.appendChild(b);
        });
      }
      if (cs.length) {
        box.appendChild(el('div', { class: 'rgroup', text: 'عملاء' }));
        cs.forEach(function (r) {
          var b = el('button', { type: 'button' }, [logo(r[0], r[1]), el('span', { text: r[1] }), el('span', { class: 'rmeta', text: r[5] })]);
          b.addEventListener('click', function () { hide(); go('#/client/' + r[0]); });
          box.appendChild(b);
        });
      }
      if (!ps.length && !cs.length) box.appendChild(el('div', { class: 'rgroup', text: 'لا نتائج' }));
      box.hidden = false;
    }
    inp.addEventListener('input', show);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        state.q = inp.value; state.page = 0; hide();
        state.from = ''; state.to = '';
        go('#/clients?q=' + encodeURIComponent(inp.value));
        render();
      }
      if (e.key === 'Escape') hide();
    });
    document.addEventListener('click', function (e) {
      if (!box.contains(e.target) && e.target !== inp) hide();
    });
  }

  /* ---------- render ---------- */
  function render() {
    var r = route(), id = routeId(), v = document.getElementById('view');
    clear(v);
    RST.gated = false; RST.partial = false; RST.loading = LOADING.active;
    tabs(); liveStrip(); ledeLine(); footline();
    if (!D || !READY.meta) { v.appendChild(loadingCard('جارٍ تحميل مجموعة البيانات…')); return; }
    try {
      if (r === 'partners') v.appendChild(partnersView());
      else if (r === 'partner') v.appendChild(partnerDetail(id));
      else if (r === 'clients') v.appendChild(clientsView());
      else if (r === 'client') v.appendChild(clientDetail(id));
      else if (r === 'moves') v.appendChild(movesView());
      else if (r === 'growth') v.appendChild(growthView());
      else if (r === 'competitors') v.appendChild(competitorsView());
      else if (r === 'watch') v.appendChild(watchView());
      else if (r === 'method') v.appendChild(methodView());
      else v.appendChild(pulseView());
    } catch (e) {
      v.appendChild(el('p', { class: 'muted', text: 'تعذر عرض هذا القسم: ' + e.message }));
    }
    syncHash();
    window.scrollTo(0, 0);
  }


  /* ---------- progressive data load ---------- */
  var READY = { meta: false, refs: false, changes: false, hist: false, runs: false, done: false };
  var LOADING = { active: true, msg: 'جارٍ تحميل مجموعة البيانات…' };
  var UPDATED = false, SEARCHWIRED = false, FIRSTPAINT = false;
  var NEED_MORE = { need: true };
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function loadingCard(msg) {
    return el('div', { class: 'card loadingcard' }, [
      el('div', { class: 'loadbar' }, [el('span')]),
      el('p', { class: 'muted', text: msg })
    ]);
  }
  var RST = { gated: false, partial: false, loading: false };
  function needReady(list) {
    for (var i = 0; i < list.length; i++) {
      if (!READY[list[i]]) { RST.gated = true; return loadingCard(LOADING.msg); }
    }
    return null;
  }
  function firstPaint() {
    if (FIRSTPAINT) return;
    FIRSTPAINT = true;
    applyHash();
    if (!SEARCHWIRED) { SEARCHWIRED = true; wireSearch(); }
    render();
  }
  function refresh() {
    if (!FIRSTPAINT || !D || !READY.meta) return;
    if (!RST.gated && !RST.partial && RST.loading === LOADING.active) return;
    var y = window.scrollY || 0;
    render();
    window.scrollTo(0, y);
  }

  /* Incremental JSON reader: emits each top-level key and each array element as it
     arrives, so the first screen can render long before the last byte lands. */
  function streamParser(cb) {
    var buf = '', pos = 0, st = 'start', key = null, arrKey = null, done = false;
    function fail(m) { throw new Error(m); }
    function skipWs() {
      while (pos < buf.length) { var c = buf.charCodeAt(pos);
        if (c === 32 || c === 10 || c === 13 || c === 9) pos++; else break; }
    }
    function scanString(i) {
      var j = i + 1;
      while (j < buf.length) {
        var c = buf[j];
        if (c === '\\') { j += 2; continue; }
        if (c === '"') return j + 1;
        j++;
      }
      return -1;
    }
    function any() {
      skipWs();
      if (pos >= buf.length) throw NEED_MORE;
      var c = buf[pos];
      if (c === '"') {
        var e = scanString(pos);
        if (e < 0) throw NEED_MORE;
        var v = JSON.parse(buf.slice(pos, e));
        pos = e;
        return v;
      }
      if (c === '{') {
        pos++;
        var o = {};
        for (;;) {
          skipWs(); if (pos >= buf.length) throw NEED_MORE;
          if (buf[pos] === '}') { pos++; return o; }
          if (buf[pos] === ',') { pos++; continue; }
          var k = any();
          skipWs(); if (pos >= buf.length) throw NEED_MORE;
          if (buf[pos] !== ':') fail('expected :');
          pos++;
          o[k] = any();
        }
      }
      if (c === '[') {
        pos++;
        var a = [];
        for (;;) {
          skipWs(); if (pos >= buf.length) throw NEED_MORE;
          if (buf[pos] === ']') { pos++; return a; }
          if (buf[pos] === ',') { pos++; continue; }
          a.push(any());
        }
      }
      var start = pos;
      while (pos < buf.length) {
        var d = buf[pos];
        if (d === ',' || d === ']' || d === '}' || d === ' ' || d === '\n' || d === '\r' || d === '\t') break;
        pos++;
      }
      if (pos >= buf.length) { pos = start; throw NEED_MORE; }
      var raw = buf.slice(start, pos);
      if (!raw) fail('empty token');
      if (raw === 'null') return null;
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      var n = Number(raw);
      if (!isFinite(n)) fail('bad number');
      return n;
    }
    function step() {
      if (done) return false;
      if (st === 'start') {
        skipWs(); if (pos >= buf.length) return false;
        if (buf[pos] !== '{') fail('expected {');
        pos++; st = 'key'; return true;
      }
      if (st === 'key') {
        skipWs(); if (pos >= buf.length) return false;
        if (buf[pos] === '}') { pos++; done = true; if (cb.done) cb.done(); return true; }
        if (buf[pos] === ',') { pos++; return true; }
        key = any(); st = 'colon'; return true;
      }
      if (st === 'colon') {
        skipWs(); if (pos >= buf.length) return false;
        if (buf[pos] !== ':') fail('expected :');
        pos++; st = 'value'; return true;
      }
      if (st === 'value') {
        skipWs(); if (pos >= buf.length) return false;
        if (buf[pos] === '[') {
          pos++; arrKey = key; key = null; st = 'item';
          if (cb.array) cb.array(arrKey);
          return true;
        }
        var v = any(); var kk = key; key = null; st = 'key';
        if (cb.value) cb.value(kk, v);
        return true;
      }
      if (st === 'item') {
        skipWs(); if (pos >= buf.length) return false;
        if (buf[pos] === ']') {
          pos++; var ak = arrKey; arrKey = null; st = 'key';
          if (cb.end) cb.end(ak);
          return true;
        }
        if (buf[pos] === ',') { pos++; return true; }
        var it = any();
        if (cb.item) cb.item(arrKey, it);
        return true;
      }
      return false;
    }
    return {
      feed: function (text) {
        buf += text;
        for (;;) {
          var unit = pos;
          try { if (!step()) break; }
          catch (e) { if (e === NEED_MORE) { pos = unit; break; } throw e; }
          if (pos > 200000) { buf = buf.slice(pos); pos = 0; }
        }
        return done;
      },
      finish: function () { return done; }
    };
  }

  var HANDLERS = {
    value: function (k, v) { D[k] = v; },
    array: function (k) { D[k] = []; },
    item: function (k, it) { if (!D[k]) D[k] = []; D[k].push(it); },
    end: function (k) { stageDone(k); },
    done: function () { finishLoad(); }
  };

  function stageDone(k) {
    if (k === 'partners') {
      READY.meta = true;
      LOADING.msg = 'جارٍ تحميل المراجع…';
      prepare(D); firstPaint();
    } else if (k === 'references') {
      READY.refs = true;
      LOADING.msg = 'جارٍ تحميل سجل التغييرات…';
      prepare(D); refresh();
    } else if (k === 'history') {
      READY.hist = true;
      prepare(D); refresh();
    } else if (k === 'allChanges') {
      READY.changes = true;
      LOADING.msg = 'جارٍ تحميل بقية السجلات…';
      prepare(D); refresh();
    } else if (k === 'runs') {
      READY.runs = true;
      prepare(D); refresh();
    }
  }
  function finishLoad() {
    READY.meta = READY.refs = READY.changes = READY.hist = READY.runs = READY.done = true;
    LOADING.active = false;
    prepare(D);
    if (!FIRSTPAINT) firstPaint(); else refresh();
  }
  function applyFull(d) { D = d || {}; finishLoad(); }

  function readStream(r) {
    var reader = r.body.getReader(), dec = new TextDecoder('utf-8');
    var all = '', parser = streamParser(HANDLERS);
    var SLICE = 65536, BUDGET = 12;
    function feedChunk(chunk) {
      var i = 0, t0 = now();
      function slice() {
        var end = Math.min(i + SLICE, chunk.length);
        parser.feed(chunk.slice(i, end));
        i = end;
        if (i < chunk.length && now() - t0 > BUDGET) {
          return new Promise(function (r) { setTimeout(r, 0); }).then(function () { t0 = now(); return slice(); });
        }
        if (i < chunk.length) return slice();
      }
      return slice();
    }
    function pump() {
      return reader.read().then(function (res) {
        if (res.done) return;
        var chunk = dec.decode(res.value, { stream: true });
        all += chunk;
        return Promise.resolve(feedChunk(chunk)).then(pump);
      });
    }
    return pump().then(function () {
      if (!parser.finish()) throw new Error('incomplete dataset');
      all = '';
    }).catch(function (e) {
      try { reader.cancel(); } catch (x) {}
      if (all) { try { applyFull(JSON.parse(all)); return; } catch (x) {} }
      throw e;
    });
  }

  function beginLoad() {
    D = {};
    resetIndex();
    READY = { meta: false, refs: false, changes: false, hist: false, runs: false, done: false };
    LOADING.active = true; LOADING.msg = 'جارٍ تحميل مجموعة البيانات…';
    fetch('logoblanks.json', { cache: 'default' }).then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (b) {
        ((b && b.blank) || []).forEach(function (id) { BLANK[String(id)] = 1; });
        if (FIRSTPAINT) refresh();
      });
    fetch('data.json', { cache: 'default' }).then(function (r) {
      if (!r.ok) throw new Error('data ' + r.status);
      if (!r.body || typeof r.body.getReader !== 'function' || typeof TextDecoder === 'undefined') {
        return r.json().then(applyFull);
      }
      return readStream(r);
    }).catch(function (e) {
      var v = document.getElementById('view');
      if (v) v.textContent = 'تعذر تحميل مجموعة البيانات. ' + e.message;
    });
  }

  /* ---------- boot ---------- */
  document.addEventListener('click', function (e) {
    var m = document.getElementById('modal');
    if (m && !m.hidden && (e.target === m)) closeModal();
  });
  document.getElementById('mclose').addEventListener('click', closeModal);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
  window.addEventListener('hashchange', function () { applyHash(); state.page = 0; state.pfrom = ''; state.pto = ''; render(); });

  loadWatch();
  if ('serviceWorker' in navigator && navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'eom-data-updated') { UPDATED = true; liveStrip(); }
    });
  }
  beginLoad();
})();
