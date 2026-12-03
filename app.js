(function () {
  'use strict';
  var DATA = null, REF = {}, PART = {}, HIST = {};
  var state = { q: '', from: '', to: '', sort: '', tag: '', page: 0, pfrom: '', pto: '', pjump: '', gfrom: '', gto: '' };
  var SORTS = {
    clients: [['newest', 'Newest first (last seen)'], ['oldest', 'Oldest first (last seen)'], ['name', 'Name A to Z'], ['name-desc', 'Name Z to A'], ['partner', 'Partner A to Z']],
    changes: [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['name', 'Name A to Z'], ['name-desc', 'Name Z to A']],
    partners: [['refs', 'Most references'], ['gains', 'Most gained'], ['losses', 'Most lost'], ['name', 'Name A to Z']]
  };
  var DEFAULTS = { clients: 'newest', changes: 'newest', partners: 'refs' };
  var PAGE = 60;

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function num(n) { return (n === null || n === undefined || n === '') ? '—' : Number(n).toLocaleString('en-US'); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parse(iso) {
    if (!iso) return null;
    var s = String(iso);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00Z';
    if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  function cairo(d) { return new Date(d.getTime() + 120 * 60000); }
  function fmtDate(iso) {
    var d = parse(iso); if (!d) return 'unknown';
    var c = cairo(d);
    return c.getUTCDate() + ' ' + MON[c.getUTCMonth()] + ' ' + c.getUTCFullYear();
  }
  function fmtDateTime(iso) {
    var d = parse(iso); if (!d) return 'unknown';
    var c = cairo(d);
    return fmtDate(iso) + ', ' + String(c.getUTCHours()).padStart(2, '0') + ':' + String(c.getUTCMinutes()).padStart(2, '0');
  }
  function dayKey(iso) { var d = parse(iso); return d ? d.toISOString().slice(0, 10) : ''; }
  function inRange(iso) {
    if (!state.from && !state.to) return true;
    var k = dayKey(iso);
    if (!k) return false;
    if (state.from && k < state.from) return false;
    if (state.to && k > state.to) return false;
    return true;
  }
  function go(hash) { window.location.hash = hash; }

  function chips(list, cls) {
    var box = el('div', { class: 'chips' });
    list.forEach(function (t) {
      if (!t) return;
      var b = el('button', { class: 'chip ' + (cls || ''), type: 'button', text: t });
      b.addEventListener('click', function (ev) { ev.preventDefault(); state.tag = (state.tag === t ? '' : t); state.page = 0; if (route() !== 'clients') go('#/clients'); else render(); });
      box.appendChild(b);
    });
    return box;
  }
  function refTags(r) { return [r[2], r[9], r[6]]; }

  var PNAME = {};
  var BLANK = {};
  function partnerLink(name, cls) {
    if (!name) return null;
    var id = PNAME[name];
    var b = el('button', { class: 'linkbtn partnerlabel' + (cls ? ' ' + cls : ''), type: 'button', text: name });
    if (id) b.addEventListener('click', function () { go('#/partner/' + id); });
    return b;
  }
  function monogram(name) {
    var parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    return ((parts[0] ? parts[0][0] : '?') + (parts[1] ? parts[1][0] : '')).toUpperCase();
  }
  function logoBox(id, name, cls) {
    var box = el('span', { class: 'logo' + (cls ? ' ' + cls : '') });
    box.appendChild(el('span', { class: 'mono', 'aria-hidden': 'true', text: monogram(name) }));
    if (id && !BLANK[String(id)]) {
      var img = el('img', { src: 'https://odoocdn.com/web/image/res.partner/' + id + '/image_128', alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', function () { img.setAttribute('hidden', 'hidden'); img.style.display = 'none'; });
      box.appendChild(img);
    }
    return box;
  }
  function pairCell(name, id, partnerName) {
    var wrap = el('span', { class: 'pair' });
    wrap.appendChild(logoBox(id, name));
    var stack = el('span', { class: 'pairstack' });
    var a = el('button', { class: 'linkbtn pairname', type: 'button', text: name || '' });
    if (id) a.addEventListener('click', function () { go('#/client/' + id); });
    stack.appendChild(a);
    var pl = partnerLink(partnerName);
    if (pl) stack.appendChild(pl);
    wrap.appendChild(stack);
    return wrap;
  }
  function rowPartner(r) {
    if (!r[2]) return null;
    var ref = REF[r[2]];
    if (ref && ref[5]) return ref[5];
    if (r[5] && PNAME[r[5]]) return r[5];
    if (r[4] && PNAME[r[4]]) return r[4];
    return null;
  }

  function route() {
    var h = (window.location.hash || '#/').replace(/^#\/?/, '');
    var parts = h.split('/');
    if (!parts[0]) return 'overview';
    return parts[0];
  }
  function routeId() { var p = (window.location.hash || '').replace(/^#\/?/, '').split('/'); return p[1] || ''; }

  function header() {
    var c = DATA.counts || {};
    document.getElementById('fact').textContent = num(c.directoryPartners) + ' directory-listed partners · ' + num(c.clients) + ' observed client IDs';
    var r = document.getElementById('retired');
    r.hidden = true;
    r.textContent = '';
    var f = document.getElementById('freshness'); f.innerHTML = '';
    f.appendChild(el('span', { text: 'Directory checked ' + fmtDateTime(DATA.directoryCheckedAt || DATA.checkedAt) + ' Cairo' }));
    f.appendChild(el('span', { text: 'Full reference scan ' + fmtDateTime(DATA.fullScanAt || DATA.checkedAt) + ' Cairo' }));
    document.getElementById('footnote').textContent = 'Latest full scan ' + fmtDateTime(DATA.fullScanAt || DATA.checkedAt) + ' Cairo · public source, no paid data services.';
  }

  var TABS = [['overview', 'Overview'], ['partners', 'Partners'], ['growth', 'Growth'], ['clients', 'Clients'], ['changes', 'Changes'], ['notifications', 'Notifications'], ['audit', 'Audit']];
  function tabs() {
    var nav = document.getElementById('tabs'); nav.innerHTML = '';
    var cur = route() === 'client' || route() === 'partner' ? 'clients' : route();
    TABS.forEach(function (t) {
      var b = el('button', { type: 'button', text: t[1], 'aria-selected': cur === t[0] ? 'true' : 'false' });
      b.addEventListener('click', function () { state.q = ''; state.from = ''; state.to = ''; state.tag = ''; state.page = 0; state.sort = DEFAULTS[t[0]] || ''; go('#/' + (t[0] === 'overview' ? '' : t[0])); if (route() === t[0]) render(); });
      nav.appendChild(b);
    });
  }

  function sortSelect(kind, onChange) {
    var sel = el('select', { 'aria-label': 'Sort' });
    SORTS[kind].forEach(function (o) {
      var opt = el('option', { value: o[0], text: o[1] });
      if ((state.sort || DEFAULTS[kind]) === o[0]) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () { state.sort = sel.value; state.page = 0; onChange(); });
    return sel;
  }
  function filterPanel(kind, onChange, withDate, dateLabel) {
    var wrap = el('details', { class: 'filters' });
    var openNow = (state.q || state.from || state.to || state.tag);
    if (openNow) wrap.setAttribute('open', 'open');
    wrap.appendChild(el('summary', { text: 'Filters and sort' }));
    var box = el('div', { class: 'controls' });
    var q = el('input', { type: 'search', placeholder: 'Search by name or ID', value: state.q });
    q.addEventListener('input', function () { state.q = q.value; state.page = 0; onChange(); });
    box.appendChild(q);
    if (withDate) {
      var f = el('input', { type: 'date', 'aria-label': 'From date', value: state.from });
      f.addEventListener('change', function () { state.from = f.value; state.page = 0; onChange(); });
      var t = el('input', { type: 'date', 'aria-label': 'To date', value: state.to });
      t.addEventListener('change', function () { state.to = t.value; state.page = 0; onChange(); });
      box.appendChild(el('label', { class: 'datefield' }, [el('span', { text: (dateLabel || 'Date') + ' from' }), f]));
      box.appendChild(el('label', { class: 'datefield' }, [el('span', { text: (dateLabel || 'Date') + ' to' }), t]));
    }
    box.appendChild(el('label', { class: 'sortfield' }, [el('span', { text: 'Sort' }), sortSelect(kind, onChange)]));
    wrap.appendChild(box);
    if (state.tag) {
      var active = el('div', { class: 'chips' });
      var b = el('button', { class: 'chip active', type: 'button', text: 'Tag: ' + state.tag + ' ✕' });
      b.addEventListener('click', function () { state.tag = ''; state.page = 0; onChange(); });
      active.appendChild(b);
      wrap.appendChild(active);
    }
    return wrap;
  }
  function table(headers, rows) {
    var t = el('table', {}), thead = el('thead', {}), tr = el('tr', {});
    headers.forEach(function (h) { tr.appendChild(el('th', { text: h })); });
    thead.appendChild(tr); t.appendChild(thead);
    var tb = el('tbody', {});
    rows.forEach(function (r) {
      var row = el('tr', {});
      r.forEach(function (cell, i) {
        var td = el('td', {});
        if (cell && cell.nodeType) td.appendChild(cell);
        else td.textContent = (cell === null || cell === undefined) ? '—' : String(cell);
        if (headers[i]) td.setAttribute('data-label', headers[i]);
        row.appendChild(td);
      });
      tb.appendChild(row);
    });
    t.appendChild(tb);
    return el('div', { class: 'scroll' }, [t]);
  }
  function pager(total, onChange) {
    var box = el('div', { class: 'pager' });
    var shown = Math.min(total, (state.page + 1) * PAGE);
    box.appendChild(el('p', { class: 'muted', text: 'Showing ' + num(shown) + ' of ' + num(total) + ' matching records' }));
    if (shown < total) {
      var more = el('button', { class: 'more', type: 'button', text: 'Show ' + PAGE + ' more' });
      more.addEventListener('click', function () { state.page++; onChange(); });
      box.appendChild(more);
    }
    return box;
  }

  function metrics() {
    var c = DATA.counts || {}, box = el('div', { class: 'metrics' });
    [['Directory-listed partners', c.directoryPartners], ['Monitored profiles', c.monitoredProfiles], ['Unique client IDs', c.clients], ['Client references', c.references]].forEach(function (m) {
      box.appendChild(el('div', { class: 'metric' }, [el('span', { text: m[0] }), el('strong', { text: num(m[1]) })]));
    });
    return box;
  }
  function overview() {
    var w = el('div', {});
    w.appendChild(metrics());
    w.appendChild(el('h2', { text: 'Where references are concentrated' }));
    w.appendChild(el('p', { class: 'muted', text: 'Counts are client references currently listed, not revenue or market share of all ERP customers. Click a sector to filter the client list.' }));
    var bars = el('div', { class: 'bars' });
    Object.keys(DATA.sectors).map(function (k) { return [k, DATA.sectors[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).forEach(function (r) {
      var b = el('button', { class: 'bar linkbtn', type: 'button' }, [el('span', { text: r[0] }), el('strong', { text: num(r[1]) })]);
      b.addEventListener('click', function () { state.tag = r[0]; state.page = 0; state.q = ''; state.from = ''; state.to = ''; go('#/clients'); if (route() === 'clients') render(); });
      bars.appendChild(b);
    });
    w.appendChild(bars);
    w.appendChild(el('h2', { text: 'Largest partner portfolios' }));
    var pb = el('div', { class: 'bars' });
    DATA.partners.slice(0, 10).forEach(function (p) {
      var b = el('button', { class: 'bar linkbtn', type: 'button' }, [el('span', { text: p[1] }), el('strong', { text: num(p[4]) })]);
      b.addEventListener('click', function () { go('#/partner/' + p[0]); });
      pb.appendChild(b);
    });
    w.appendChild(pb);
    w.appendChild(el('h2', { text: 'Latest changes' }));
    w.appendChild(changeCards(DATA.allChanges.slice(-12).reverse()));
    return w;
  }
  function changeCards(rows) {
    var box = el('div', {});
    rows.forEach(function (r) {
      var a = el('article', { class: 'event' });
      a.appendChild(el('div', { class: 'kind', text: fmtDate(r[0]) + ' · ' + r[1] }));
      var line = el('p', {}, [el('strong', { text: r[3] || '' })]);
      var pl = partnerLink(rowPartner(r));
      if (pl) { line.appendChild(el('span', { class: 'sep', text: '·' })); line.appendChild(pl); }
      a.appendChild(line);
      if (r[7]) a.appendChild(el('p', { class: 'muted', text: r[7] }));
      box.appendChild(a);
    });
    return box;
  }

  function partnersView() {
    var w = el('div', {});
    w.appendChild(el('p', { class: 'muted', text: 'Gained and lost are counts of observed listing changes since ' + fmtDate(DATA.trackingStart) + '. They record what the public listing showed, not deals won or lost.' }));
    var list = DATA.partners.filter(function (p) {
      return (p[1] + ' ' + p[0]).toLowerCase().indexOf(state.q.toLowerCase()) >= 0 && (!state.tag || p[2] === state.tag || (p[8] ? 'Listed' : 'Directory absent / profile live') === state.tag);
    });
    var s = state.sort || DEFAULTS.partners;
    list.sort(function (a, b) {
      if (s === 'gains') return b[9] - a[9] || b[4] - a[4];
      if (s === 'losses') return b[10] - a[10] || b[4] - a[4];
      if (s === 'name') return a[1].localeCompare(b[1]);
      return b[4] - a[4];
    });
    w.appendChild(filterPanel('partners', render, false));
    var rows = list.slice(0, (state.page + 1) * PAGE).map(function (p) {
      var name = el('button', { class: 'linkbtn', type: 'button', text: p[1] });
      name.addEventListener('click', function () { go('#/partner/' + p[0]); });
      var nameCell = el('span', { class: 'pair' }, [logoBox(p[0], p[1]), el('span', { class: 'pairstack' }, [name])]);
      var gl = el('span', { class: 'gl' }, [
        el('span', { class: 'g', text: '+' + p[9] }),
        el('span', { class: 'l', text: '−' + p[10] })
      ]);
      return [nameCell, p[2], p[4], gl, p[8] ? 'Listed' : 'Directory absent'];
    });
    w.appendChild(table(['Partner', 'Tier', 'References', 'Gained / lost since ' + fmtDate(DATA.trackingStart), 'Status'], rows));
    w.appendChild(pager(list.length, render));
    return w;
  }

  function clientsView() {
    var w = el('div', {});
    w.appendChild(filterPanel('clients', render, true, 'Last seen'));
    var list = DATA.references.filter(function (r) {
      if (!inRange(r[8])) return false;
      var s = (r[1] + ' ' + r[0] + ' ' + r[2] + ' ' + r[5]).toLowerCase();
      if (state.q && s.indexOf(state.q.toLowerCase()) < 0) return false;
      if (state.tag && refTags(r).indexOf(state.tag) < 0) return false;
      return true;
    });
    var s = state.sort || DEFAULTS.clients;
    list.sort(function (a, b) {
      if (s === 'oldest') return (dayKey(a[8]) || '').localeCompare(dayKey(b[8]) || '');
      if (s === 'name') return a[1].localeCompare(b[1]);
      if (s === 'name-desc') return b[1].localeCompare(a[1]);
      if (s === 'partner') return a[5].localeCompare(b[5]) || a[1].localeCompare(b[1]);
      return (dayKey(b[8]) || '').localeCompare(dayKey(a[8]) || '');
    });
    var rows = list.slice(0, (state.page + 1) * PAGE).map(function (r) {
      return [pairCell(r[1], r[0], r[5]), chips([r[2], r[9]], 'sm'), fmtDate(r[7]), fmtDate(r[8])];
    });
    w.appendChild(table(['Client', 'Tags', 'First seen', 'Last seen'], rows));
    w.appendChild(pager(list.length, render));
    return w;
  }

  function clientPage(id) {
    var r = REF[id], w = el('div', {});
    if (!r) {
      var hrows = HIST[id] || [];
      if (!hrows.length) { w.appendChild(el('p', { class: 'muted', text: 'No reference with ID ' + id + ' in the current collection.' })); return w; }
    }
    var hrows = (HIST[id] || []).slice().sort(function (a, b) { return String(a[4]).localeCompare(String(b[4])); });
    var name = r ? r[1] : (hrows[0] ? hrows[0][3] : id);
    var back = el('button', { class: 'linkbtn', type: 'button', text: '← Back to clients' });
    back.addEventListener('click', function () { go('#/clients'); });
    w.appendChild(back);
    var head = el('h2', {}, [logoBox(r ? r[0] : id, name, 'lg'), el('span', { text: name })]);
    if (r && r[5]) { var hp = partnerLink(r[5], 'h2partner'); if (hp) head.appendChild(hp); }
    w.appendChild(head);
    w.appendChild(el('p', { class: 'muted', text: 'Client ID ' + id + (r ? ' · first observed ' + fmtDate(r[7]) + ' · last observed ' + fmtDate(r[8]) : '') }));
    if (r) w.appendChild(chips([r[2], r[9], r[5], r[6]], ''));
    var moves = (DATA.movements || []).filter(function (m) { return String(m[2]) === String(id); });
    w.appendChild(el('h3', { text: 'Recorded history' }));
    if (hrows.length) {
      w.appendChild(table(['Partner', 'First observed', 'Last observed', 'Status'], hrows.map(function (h) {
        var b = el('button', { class: 'linkbtn', type: 'button', text: h[2] });
        b.addEventListener('click', function () { go('#/partner/' + h[0]); });
        return [b, fmtDate(h[4]), fmtDate(h[5]), h[6]];
      })));
    } else { w.appendChild(el('p', { class: 'muted', text: 'No history rows recorded for this ID.' })); }
    w.appendChild(el('h3', { text: 'Moves between partners' }));
    if (moves.length) {
      var list = el('div', {});
      moves.forEach(function (m) {
        list.appendChild(el('article', { class: 'event' }, [
          el('div', { class: 'kind', text: fmtDate(m[0]) }),
          el('p', { text: 'Listed under ' + (m[4] || 'an unrecorded partner') + ' before, ' + (m[5] || 'an unrecorded partner') + ' after. ' + (m[7] || '') })
        ]));
      });
      w.appendChild(list);
    } else if (hrows.length > 1) {
      w.appendChild(el('p', { text: 'This reference appears under more than one partner in the recorded history, but the records do not establish a move between partners: no dated transfer was observed. The rows above show each partner listing with its own first and last observation dates.' }));
    } else {
      w.appendChild(el('p', { text: 'The recorded history shows no move between partners for this reference. It has been observed under one partner only, since monitoring started on ' + fmtDate(DATA.trackingStart) + '.' }));
    }
    if (r) {
      w.appendChild(el('h3', { text: 'Source' }));
      w.appendChild(el('p', {}, [el('a', { href: r[3], target: '_blank', rel: 'noopener', text: 'Reference page on the Odoo listing' })]));
    }
    return w;
  }

  function firstObserved(id, fallback) { var r = REF[id]; return r ? r[7] : fallback; }
  function lastSeenOf(id, fallback) {
    var hs = HIST[id] || [], best = null;
    hs.forEach(function (h) { if (h[5] && (!best || String(h[5]) > String(best))) best = h[5]; });
    return best || fallback;
  }
  function glBlock(label, list, dateLabel, key) {
    var box = el('div', { class: 'glblock' + (state.pjump === key ? ' flash' : '') });
    box.appendChild(el('h4', { class: 'glhead', text: label + ' in this period (' + num(list.length) + ')' }));
    if (!list.length) {
      box.appendChild(el('p', { class: 'muted', text: 'No references ' + key + ' in this period.' }));
      return box;
    }
    box.appendChild(table(['Client', 'Client ID', dateLabel], list.map(function (r) {
      var b = el('button', { class: 'linkbtn pairname', type: 'button', text: r[3] || '' });
      b.addEventListener('click', function () { go('#/client/' + r[2]); });
      var d = r[0];
      return [b, String(r[2]), fmtDate(d)];
    })));
    return box;
  }
  function partnerPage(id) {
    var p = PART[id], w = el('div', {});
    if (!p) { w.appendChild(el('p', { class: 'muted', text: 'No partner with ID ' + id + '.' })); return w; }
    var back = el('button', { class: 'linkbtn', type: 'button', text: '← Back to partners' });
    back.addEventListener('click', function () { go('#/partners'); });
    w.appendChild(back);
    w.appendChild(el('h2', {}, [logoBox(p[0], p[1], 'lg'), el('span', { text: p[1] })]));
    w.appendChild(el('p', { class: 'muted', text: 'Partner ID ' + p[0] + ' · ' + (p[2] || 'tier unrecorded') + ' · ' + num(p[4]) + ' references · ' + (p[8] ? 'directory listed' : 'directory absent, profile live') }));
    var gAll = DATA.allChanges.filter(function (r) { return r[1] === 'Added reference' && r[5] === p[1]; });
    var lAll = DATA.allChanges.filter(function (r) { return r[1] === 'Removed reference' && r[4] === p[1]; });
    var sum = el('p', {});
    sum.appendChild(el('span', { text: 'Observed listing changes since ' + fmtDate(DATA.trackingStart) + ': ' }));
    var gb = el('button', { class: 'linkbtn', type: 'button', text: p[9] + ' reference(s) added' });
    gb.addEventListener('click', function () { state.pfrom = ''; state.pto = ''; state.pjump = 'gained'; render(); });
    sum.appendChild(gb);
    sum.appendChild(el('span', { text: ', ' }));
    var lb = el('button', { class: 'linkbtn', type: 'button', text: p[10] + ' removed' });
    lb.addEventListener('click', function () { state.pfrom = ''; state.pto = ''; state.pjump = 'lost'; render(); });
    sum.appendChild(lb);
    sum.appendChild(el('span', { text: '. Click a total for the exact references.' }));
    w.appendChild(sum);
    w.appendChild(el('h3', { text: 'References gained and lost' }));
    w.appendChild(el('p', { class: 'muted', text: 'Observed directory listing changes in the chosen period: which references appeared under ' + p[1] + ' and which stopped appearing. Listing observations only, not confirmed contract wins or losses.' }));
    var pf = el('div', { class: 'controls period' });
    var fIn = el('input', { type: 'date', 'aria-label': 'Period from', value: state.pfrom || '' });
    fIn.addEventListener('change', function () { state.pfrom = fIn.value; render(); });
    var tIn = el('input', { type: 'date', 'aria-label': 'Period to', value: state.pto || '' });
    tIn.addEventListener('change', function () { state.pto = tIn.value; render(); });
    pf.appendChild(el('label', { class: 'datefield' }, [el('span', { text: 'Period from' }), fIn]));
    pf.appendChild(el('label', { class: 'datefield' }, [el('span', { text: 'Period to' }), tIn]));
    if (state.pfrom || state.pto) {
      var clr = el('button', { class: 'more', type: 'button', text: 'Clear period' });
      clr.addEventListener('click', function () { state.pfrom = ''; state.pto = ''; render(); });
      pf.appendChild(clr);
    }
    w.appendChild(pf);
    var inP = function (iso) { var k = dayKey(iso); return (!state.pfrom || k >= state.pfrom) && (!state.pto || k <= state.pto); };
    var newestFirst = function (a, b) { return String(b[0]).localeCompare(String(a[0])); };
    var gIn = gAll.filter(function (r) { return inP(r[0]); }).sort(newestFirst);
    var lIn = lAll.filter(function (r) { return inP(r[0]); }).sort(newestFirst);
    var periodText = (state.pfrom || state.pto)
      ? 'for ' + (state.pfrom ? fmtDate(state.pfrom) : fmtDate(DATA.trackingStart)) + ' to ' + (state.pto ? fmtDate(state.pto) : 'today')
      : 'since ' + fmtDate(DATA.trackingStart);
    w.appendChild(el('p', { class: 'muted', text: 'Showing ' + periodText + '. Dates are the scan that observed the addition or the removal.' }));
    w.appendChild(glBlock('Gained', gIn, 'Date observed', 'gained'));
    w.appendChild(glBlock('Lost', lIn, 'Date observed', 'lost'));
    state.pjump = '';
    if (p[3]) w.appendChild(el('p', {}, [el('a', { href: p[3], target: '_blank', rel: 'noopener', text: 'Partner page on the Odoo listing' })]));
    var mine = DATA.references.filter(function (r) { return r[4] === id; });
    w.appendChild(el('h3', { text: 'Current references (' + num(mine.length) + ')' }));
    w.appendChild(table(['Client', 'Industry', 'First seen', 'Last seen'], mine.sort(function (a, b) { return a[1].localeCompare(b[1]); }).map(function (r) {
      return [pairCell(r[1], r[0], r[5]), r[2] || 'Unclassified', fmtDate(r[7]), fmtDate(r[8])];
    })));
    var evs = DATA.allChanges.filter(function (r) { return (r[5] === p[1]) || (r[4] === p[1] && r[1] === 'Removed reference'); }).slice(-25).reverse();
    w.appendChild(el('h3', { text: 'Recorded changes' }));
    w.appendChild(evs.length ? changeCards(evs) : el('p', { class: 'muted', text: 'No reference changes recorded for this partner.' }));
    return w;
  }

  function periodControls(fromKey, toKey, onChange, extraClass) {
    var box = el('div', { class: 'controls period' + (extraClass ? ' ' + extraClass : '') });
    var f = el('input', { type: 'date', 'aria-label': 'Period from', value: state[fromKey] || '' });
    f.addEventListener('change', function () { state[fromKey] = f.value; onChange(); });
    var t = el('input', { type: 'date', 'aria-label': 'Period to', value: state[toKey] || '' });
    t.addEventListener('change', function () { state[toKey] = t.value; onChange(); });
    box.appendChild(el('label', { class: 'datefield' }, [el('span', { text: 'Period from' }), f]));
    box.appendChild(el('label', { class: 'datefield' }, [el('span', { text: 'Period to' }), t]));
    if (state[fromKey] || state[toKey]) {
      var c = el('button', { class: 'more', type: 'button', text: 'Clear period' });
      c.addEventListener('click', function () { state[fromKey] = ''; state[toKey] = ''; onChange(); });
      box.appendChild(c);
    }
    return box;
  }
  function partnerStats(p, from, to) {
    var base = p[4] - (p[9] - p[10]);
    var g = 0, l = 0, before = 0, upto = 0;
    DATA.allChanges.forEach(function (r) {
      var isG = r[1] === 'Added reference' && r[5] === p[1];
      var isL = r[1] === 'Removed reference' && r[4] === p[1];
      if (!isG && !isL) return;
      var d = dayKey(r[0]), delta = isG ? 1 : -1;
      if (to && d <= to) upto += delta;
      if (from && d < from) before += delta;
      if ((!from || d >= from) && (!to || d <= to)) { if (isG) g++; else l++; }
    });
    var start = base + before;
    var end = to ? (base + upto) : p[4];
    return { partner: p, gained: g, lost: l, net: end - start, start: start, end: end };
  }
  function growthView() {
    var w = el('div', {});
    w.appendChild(el('h2', { text: 'Partner growth and decline' }));
    w.appendChild(el('p', { class: 'muted', text: 'Growth is the change in the number of references observed on the public Odoo listing between the start and the end of the chosen period. It is not revenue, contract value or proof that a partner won or lost a customer: a listing can appear, disappear or return without any commercial change.' }));
    var from = state.gfrom, to = state.gto;
    w.appendChild(periodControls('gfrom', 'gto', render));
    var periodText = (from || to)
      ? 'Period ' + (from ? fmtDate(from) : fmtDate(DATA.trackingStart)) + ' to ' + (to ? fmtDate(to) : 'today')
      : 'Period ' + fmtDate(DATA.trackingStart) + ' to today (since tracking started)';
    w.appendChild(el('p', { class: 'muted', text: periodText + '. Starting and ending counts are the references observed at each end of the period, derived from the recorded listing changes.' }));
    var rows = DATA.partners.map(function (p) { return partnerStats(p, from, to); });
    var ranked = rows.slice().sort(function (a, b) { return b.net - a.net || b.end - a.end; });
    var pct = function (s) {
      if (!s.start) return '—';
      var v = Math.round((s.net / s.start) * 1000) / 10;
      return (v > 0 ? '+' : '') + v + '%';
    };
    var toRow = function (s) {
      var name = el('button', { class: 'linkbtn', type: 'button', text: s.partner[1] });
      name.addEventListener('click', function () { go('#/partner/' + s.partner[0]); });
      var netTxt = (s.net > 0 ? '+' : '') + s.net;
      var small = s.start > 0 && s.start < 5 ? ' *' : '';
      return [name, num(s.gained), num(s.lost), netTxt, num(s.start), num(s.end), pct(s) + small];
    };
    var head = ['Partner', 'Gained', 'Lost', 'Net', 'Start', 'End', '% of start'];
    var growing = ranked.filter(function (s) { return s.net > 0; }).slice(0, 10);
    var declining = ranked.filter(function (s) { return s.net < 0; }).slice(-10).reverse();
    w.appendChild(el('h3', { text: 'Fastest growing (top 10 by net references gained)' }));
    w.appendChild(growing.length ? table(head, growing.map(toRow)) : el('p', { class: 'muted', text: 'No partner gained references in this period.' }));
    w.appendChild(el('h3', { text: 'Declining (top 10 by net references lost)' }));
    w.appendChild(declining.length ? table(head, declining.map(toRow)) : el('p', { class: 'muted', text: 'No partner lost references in this period.' }));
    w.appendChild(el('p', { class: 'muted', text: 'Ranked by net change in references, never by percentage: a partner with a small base can show a large percentage from a single listing. * marks a partner that started the period with fewer than 5 references.' }));
    w.appendChild(el('h3', { text: 'All partners ranked by net change' }));
    w.appendChild(table(head, ranked.slice(0, (state.page + 1) * PAGE).map(toRow)));
    w.appendChild(pager(ranked.length, render));
    return w;
  }

  function changesView() {
    var w = el('div', {});
    w.appendChild(filterPanel('changes', render, true, 'Change date'));
    var list = DATA.allChanges.filter(function (r) {
      if (!inRange(r[0])) return false;
      var s = r.join(' ').toLowerCase();
      return !state.q || s.indexOf(state.q.toLowerCase()) >= 0;
    });
    var s = state.sort || DEFAULTS.changes;
    list = list.slice().sort(function (a, b) {
      if (s === 'oldest') return String(a[0]).localeCompare(String(b[0]));
      if (s === 'name') return String(a[3] || '').localeCompare(String(b[3] || ''));
      if (s === 'name-desc') return String(b[3] || '').localeCompare(String(a[3] || ''));
      return String(b[0]).localeCompare(String(a[0]));
    });
    var rows = list.slice(0, (state.page + 1) * PAGE).map(function (r) {
      var cell;
      if (r[2]) {
        var ref = REF[r[2]];
        cell = pairCell(r[3] || (ref ? ref[1] : ''), r[2], rowPartner(r));
      } else {
        cell = partnerLink(r[3]) || (r[3] || '');
      }
      return [fmtDate(r[0]), r[1], cell, r[7] || ''];
    });
    w.appendChild(table(['Date', 'Change', 'Client or partner', 'Note'], rows));
    w.appendChild(pager(list.length, render));
    return w;
  }

  function notificationsView() {
    var w = el('div', {});
    w.appendChild(el('p', { class: 'muted', text: 'Each entry records a detected change with the date it was seen and the caveat that applies.' }));
    var box = el('div', {});
    DATA.notifications.slice().reverse().slice(0, 80).forEach(function (n) {
      var a = el('article', { class: 'event' });
      a.appendChild(el('div', { class: 'kind', text: fmtDateTime(n.detectedAt) + ' Cairo' }));
      a.appendChild(el('p', {}, [el('strong', { text: n.title || '' })]));
      if (n.detail) a.appendChild(el('p', { text: n.detail }));
      box.appendChild(a);
    });
    w.appendChild(box);
    return w;
  }
  function auditView() {
    var w = el('div', {});
    w.appendChild(el('p', { class: 'muted', text: 'Every completed full scan is recorded with its collection window and what it found.' }));
    DATA.runs.slice().reverse().forEach(function (r) {
      var a = el('article', { class: 'event' });
      a.appendChild(el('div', { class: 'kind', text: fmtDateTime(r[0]) + ' Cairo · ' + (r[3] || '') }));
      a.appendChild(el('p', { text: r[10] || '' }));
      w.appendChild(a);
    });
    w.appendChild(el('p', { class: 'muted', text: 'Tracking starts ' + fmtDate(DATA.trackingStart) + '; no history before that date is claimed.' }));
    return w;
  }

  function render() {
    var v = document.getElementById('view'), r = route();
    v.innerHTML = '';
    tabs();
    if (r === 'partners') v.appendChild(partnersView());
    else if (r === 'growth') v.appendChild(growthView());
    else if (r === 'clients') v.appendChild(clientsView());
    else if (r === 'changes') v.appendChild(changesView());
    else if (r === 'notifications') v.appendChild(notificationsView());
    else if (r === 'audit') v.appendChild(auditView());
    else if (r === 'client') v.appendChild(clientPage(routeId()));
    else if (r === 'partner') v.appendChild(partnerPage(routeId()));
    else v.appendChild(overview());
  }

  window.addEventListener('hashchange', function () { state.page = 0; state.q = ''; state.from = ''; state.to = ''; state.tag = ''; state.pfrom = ''; state.pto = ''; state.pjump = ''; state.gfrom = ''; state.gto = ''; render(); });

  fetch('data.json', { cache: 'no-store' }).then(function (r) {
    if (!r.ok) throw new Error('data ' + r.status);
    return r.json();
  }).then(function (d) {
    DATA = d;
    d.references.forEach(function (r) { REF[r[0]] = r; });
    d.partners.forEach(function (p) { PART[p[0]] = p; PNAME[p[1]] = p[0]; });
    (d.history || []).forEach(function (h) { (HIST[h[1]] = HIST[h[1]] || []).push(h); });
    return fetch('logoblanks.json', { cache: 'no-store' }).then(function (b) { return b.ok ? b.json() : null; }).catch(function () { return null; });
  }).then(function (b) {
    ((b && b.blank) || []).forEach(function (id) { BLANK[String(id)] = 1; });
    header(); render();
  }).catch(function (e) {
    document.getElementById('view').textContent = 'The current collection could not be loaded. ' + e.message;
  });
})();
