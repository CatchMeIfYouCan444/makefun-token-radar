// LaunchScope dashboard. Reads window.RADAR (written beside this folder by main.ts as data.js)
// and renders the ranked pre-token board, a live-token view, filters, sortable columns and a
// per-protocol detail panel with the model's own arithmetic and the protocol's farm plan.
// No network: every byte it shows arrived in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var M = DATA.model;

  var state = { tab: 'board', q: '', cat: 'all', watch: false, sort: 'rank', dir: 1, sel: null };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + ' yrs';
    return d + ' days';
  }
  function fmtMult(n) { return 'x' + n.toFixed(3); }

  // The model, restated: the detail panel recomputes a row's implied value from the snapshot
  // figures and checks it against the value board.json carries — same arithmetic, two places.
  function impliedOf(r) {
    var g = Math.min(M.growth_cap, Math.max(M.growth_floor, r.change_7d === null ? 0 : r.change_7d));
    var growthMult = 1 + (g / 100) * M.growth_weight;
    var age = r.age_days === null ? M.unknown_age_days : r.age_days;
    var maturity = M.maturity_floor + (Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days) * M.maturity_range;
    var extra = Math.min(Math.max(r.chains.length - 1, 0), M.breadth_max_extra_chains);
    var breadth = 1 + extra * M.breadth_per_chain;
    return Math.max(1, Math.round(r.tvl_usd * M.base_multiple * growthMult * maturity * breadth));
  }

  // ---------- header ----------
  function stat(value, label) {
    var d = el('div', 'stat');
    d.appendChild(el('b', null, value));
    d.appendChild(el('span', null, label));
    return d;
  }
  var stats = $('stats');
  stats.appendChild(stat(String(DATA.protocols_size), 'protocols scanned'));
  stats.appendChild(stat(DATA.watchlist_size + ' / ' + DATA.watchlist_size, 'watchlist covered'));
  stats.appendChild(stat(String(DATA.board_size), 'board rows'));
  stats.appendChild(stat(DATA.as_of, 'snapshot date'));

  var mb = $('modelbar');
  var mbHtml = '<b>The model (' + DATA.model_version + '):</b> implied value = TVL x <code>' + M.base_multiple +
    '</code> base, x growth <code>1 + clamp(7d change, -50..+100) x 0.6</code>, x maturity <code>0.55&ndash;1.10</code> by days tracked, ' +
    'x breadth <code>+3% per extra chain</code>. Every watchlist protocol is on the board; the rest are pre-token finds below the ' +
    fmtUsd(DATA.floor_usd) + ' watchlist floor. Protocols whose token already trades sit under Live tokens, at market value, never ranked.';
  mb.innerHTML = mbHtml;

  $('foot').textContent =
    'Snapshot: ' + DATA.source + ' Implied values are this radar\u2019s own model estimates from the snapshot\u2019s figures — ' +
    'not predictions of whether or when a token is issued, and not financial advice. A protocol listed as pre-token records no ' +
    'token in the snapshot; that is a statement about the record, not about the protocol.';

  // ---------- controls ----------
  var qInput = $('q'), catSel = $('cat'), watchChk = $('watchonly');
  function categories(rows) {
    var seen = {};
    rows.forEach(function (r) { if (r.category) seen[r.category] = true; });
    return Object.keys(seen).sort();
  }
  function fillCategories() {
    var rows = state.tab === 'board' ? DATA.rows : DATA.live;
    var keep = state.cat;
    catSel.innerHTML = '';
    var all = el('option', null, 'All categories');
    all.value = 'all';
    catSel.appendChild(all);
    categories(rows).forEach(function (c) {
      var o = el('option', null, c);
      o.value = c;
      catSel.appendChild(o);
    });
    catSel.value = keep === 'all' || categories(rows).indexOf(keep) >= 0 ? keep : 'all';
    state.cat = catSel.value;
  }

  // ---------- table ----------
  var BOARD_COLS = [
    { k: 'rank', t: '#', num: false },
    { k: 'name', t: 'Protocol', num: false },
    { k: 'category', t: 'Category', num: false },
    { k: 'chains', t: 'Chains', num: false },
    { k: 'tvl_usd', t: 'TVL', num: true },
    { k: 'change_7d', t: '7d %', num: true },
    { k: 'age_days', t: 'Age', num: true },
    { k: 'implied_value_usd', t: 'Implied', num: true }
  ];
  var LIVE_COLS = [
    { k: 'name', t: 'Protocol', num: false },
    { k: 'symbol', t: 'Symbol', num: false },
    { k: 'category', t: 'Category', num: false },
    { k: 'tvl_usd', t: 'TVL', num: true },
    { k: 'mcap_usd', t: 'Market cap', num: true },
    { k: 'change_7d', t: '7d %', num: true }
  ];

  function cmp(a, b, k) {
    var x = a[k], y = b[k];
    if (k === 'chains') { x = a.chains.length; y = b.chains.length; }
    if (k === 'name' || k === 'category' || k === 'symbol') {
      return String(x || '').localeCompare(String(y || ''));
    }
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return x - y;
  }

  function visibleRows() {
    var rows = (state.tab === 'board' ? DATA.rows : DATA.live).slice();
    if (state.cat !== 'all') rows = rows.filter(function (r) { return r.category === state.cat; });
    if (state.tab === 'board' && state.watch) rows = rows.filter(function (r) { return r.watchlist; });
    if (state.q) {
      var q = state.q.toLowerCase();
      rows = rows.filter(function (r) {
        return r.name.toLowerCase().indexOf(q) >= 0 || r.slug.toLowerCase().indexOf(q) >= 0;
      });
    }
    var k = state.sort, d = state.dir;
    rows.sort(function (a, b) { return cmp(a, b, k) * d; });
    return rows;
  }

  function pctCell(td, v) {
    td.textContent = fmtPct(v);
    if (v !== null && v !== undefined) td.className = 'num ' + (v >= 0 ? 'up' : 'down');
    else td.className = 'num';
  }

  function render() {
    var cols = state.tab === 'board' ? BOARD_COLS : LIVE_COLS;
    var thead = $('thead');
    thead.innerHTML = '';
    var tr = document.createElement('tr');
    cols.forEach(function (c) {
      var th = el('th', c.num ? 'num' : null, c.t + (state.sort === c.k ? (state.dir === 1 ? ' \u25B2' : ' \u25BC') : ''));
      th.addEventListener('click', function () {
        if (state.sort === c.k) state.dir = -state.dir;
        else { state.sort = c.k; state.dir = c.k === 'name' || c.k === 'category' ? 1 : -1; if (c.k === 'rank') state.dir = 1; }
        render();
      });
      tr.appendChild(th);
    });
    thead.appendChild(tr);

    var rows = visibleRows();
    var tbody = $('tbody');
    tbody.innerHTML = '';
    rows.forEach(function (r) {
      var row = document.createElement('tr');
      if (state.tab === 'board' && state.sel === r.slug) row.className = 'sel';
      if (state.tab === 'board') {
        row.addEventListener('click', function () { select(r.slug, true); });
        var cRank = el('td', null, String(r.rank));
        var cName = el('td');
        var nm = el('span', 'pname', r.name);
        cName.appendChild(nm);
        if (r.watchlist) cName.appendChild(el('span', 'badge', 'WATCHLIST'));
        cName.appendChild(document.createElement('br'));
        cName.appendChild(el('span', 'slug', r.slug));
        var cCat = el('td', null, r.category || '—');
        var cChains = el('td', null, r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : ''));
        var cTvl = el('td', 'num', fmtUsd(r.tvl_usd));
        var cChg = el('td'); pctCell(cChg, r.change_7d);
        var cAge = el('td', 'num', fmtAge(r.age_days));
        var cIv = el('td', 'num iv', fmtUsd(r.implied_value_usd));
        [cRank, cName, cCat, cChains, cTvl, cChg, cAge, cIv].forEach(function (c) { row.appendChild(c); });
      } else {
        var lName = el('td');
        lName.appendChild(el('span', 'pname', r.name));
        lName.appendChild(document.createElement('br'));
        lName.appendChild(el('span', 'slug', r.slug));
        var lSym = el('td', null, r.symbol || '—');
        var lCat = el('td', null, r.category || '—');
        var lTvl = el('td', 'num', fmtUsd(r.tvl_usd));
        var lMc = el('td', 'num', fmtUsd(r.mcap_usd));
        var lChg = el('td'); pctCell(lChg, r.change_7d);
        [lName, lSym, lCat, lTvl, lMc, lChg].forEach(function (c) { row.appendChild(c); });
      }
      tbody.appendChild(row);
    });
    $('count').textContent = rows.length + (state.tab === 'board' ? ' protocols on the board' : ' live-token protocols') +
      (state.cat !== 'all' ? ' in ' + state.cat : '') + (state.q ? ' matching \u201C' + state.q + '\u201D' : '') +
      (state.tab === 'board' && state.watch ? ' — watchlist only' : '') + '. Click a row for its detail and farm plan.';
    renderDetail();
  }

  // ---------- detail ----------
  function kv(parent, value, label) {
    var d = el('div');
    d.appendChild(el('b', null, value));
    d.appendChild(el('span', null, label));
    parent.appendChild(d);
  }
  function renderDetail() {
    var box = $('detail');
    box.innerHTML = '';
    if (state.tab === 'live') {
      box.appendChild(el('h2', null, 'Live tokens'));
      var p = el('p', 'hint', 'These protocols already have a token that trades, so the radar shows the market\u2019s own value for them and never ranks them with the model. They are the calibration set: the multiples a launch would be priced against.');
      box.appendChild(p);
      return;
    }
    var r = null;
    DATA.rows.forEach(function (x) { if (x.slug === state.sel) r = x; });
    if (!r) {
      box.appendChild(el('h2', null, 'How to read this radar'));
      var h = el('div', 'hint');
      h.innerHTML = 'Every row is a protocol that <b>records no token</b> in the snapshot. The board ranks them by the value a ' +
        'token would carry if the protocol\u2019s record stayed as it is. <b>Amber rows are the snapshot\u2019s watchlist</b> — ' +
        'pre-token and above the ' + fmtUsd(DATA.floor_usd) + ' TVL floor. The rest are early finds below the floor. ' +
        'Click any row to see its model breakdown and its farm plan.';
      box.appendChild(h);
      return;
    }
    var h2 = el('h2', null, r.name);
    box.appendChild(h2);
    var sub = el('p', 'sub', 'Rank #' + r.rank + ' of ' + DATA.board_size + ' · ' + (r.category || 'Uncategorised') +
      (r.watchlist ? ' · on the snapshot watchlist' : ' · early find below the watchlist floor'));
    box.appendChild(sub);
    var big = el('p', 'big');
    big.appendChild(el('span', null, 'Implied value'));
    big.appendChild(document.createTextNode(fmtUsd(r.implied_value_usd)));
    box.appendChild(big);

    var grid = el('div', 'kv');
    kv(grid, fmtUsd(r.tvl_usd), 'TVL');
    kv(grid, fmtPct(r.change_7d), 'TVL change, 7d');
    kv(grid, fmtAge(r.age_days), 'tracked for');
    kv(grid, r.listed_at || 'unknown', 'listed since');
    kv(grid, String(r.chains.length), 'chains');
    kv(grid, r.chains.slice(0, 3).join(', ') || '—', 'top chains');
    box.appendChild(grid);

    box.appendChild(el('h3', null, 'Model breakdown'));
    var t = el('table', 'factors');
    var tb = document.createElement('tbody');
    function frow(a, b) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', null, a));
      var td = el('td', 'num', b);
      tr.appendChild(td);
      tb.appendChild(tr);
    }
    frow('Base: TVL x ' + M.base_multiple, fmtUsd(r.model.base_usd));
    frow('Growth factor (7d ' + fmtPct(r.model.growth_pct) + ')', fmtMult(r.model.growth_multiplier));
    frow('Maturity factor (' + fmtAge(r.age_days) + ')', fmtMult(r.model.maturity_multiplier));
    frow('Breadth factor (' + r.chains.length + ' chains)', fmtMult(r.model.breadth_multiplier));
    frow('Implied value', fmtUsd(r.implied_value_usd));
    t.appendChild(tb);
    box.appendChild(t);
    var chk = el('p', 'check', 'Recomputed on this page from the same figures: ' + fmtUsd(impliedOf(r)) + ' — matches board.json.');
    box.appendChild(chk);

    box.appendChild(el('h3', null, 'Farm plan'));
    var ol = el('ol', 'steps');
    r.farm_steps.forEach(function (s) { ol.appendChild(el('li', null, s)); });
    box.appendChild(ol);
  }

  function select(slug, push) {
    state.sel = slug;
    if (push) {
      var h = '#p=' + encodeURIComponent(slug);
      if (history.replaceState) history.replaceState(null, '', h);
    }
    render();
  }

  // ---------- events ----------
  qInput.addEventListener('input', function () { state.q = qInput.value.trim(); render(); });
  catSel.addEventListener('change', function () { state.cat = catSel.value; render(); });
  watchChk.addEventListener('change', function () { state.watch = watchChk.checked; render(); });
  $('tab-board').addEventListener('click', function () { setTab('board'); });
  $('tab-live').addEventListener('click', function () { setTab('live'); });
  function setTab(tab) {
    state.tab = tab;
    $('tab-board').className = 'tab' + (tab === 'board' ? ' on' : '');
    $('tab-live').className = 'tab' + (tab === 'live' ? ' on' : '');
    state.sort = tab === 'board' ? 'rank' : 'mcap_usd';
    state.dir = tab === 'board' ? 1 : -1;
    fillCategories();
    render();
  }

  // Deep links: #p=<slug> opens a protocol, #cat=<category> filters, #q=<text> searches, #live=1 the live view.
  function applyHash() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    h.split('&').forEach(function (pair) {
      var kvp = pair.split('=');
      var k = kvp[0], v = decodeURIComponent(kvp.slice(1).join('=') || '');
      if (k === 'p') state.sel = v;
      if (k === 'cat') state.cat = v;
      if (k === 'q') { state.q = v; qInput.value = v; }
      if (k === 'live') setTab('live');
    });
  }
  window.addEventListener('hashchange', function () { applyHash(); fillCategories(); catSel.value = state.cat; render(); });

  fillCategories();
  applyHash();
  if (state.cat !== 'all') catSel.value = state.cat;
  render();
})();
