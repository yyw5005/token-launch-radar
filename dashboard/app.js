// Token Radar dashboard — premium dark "radar terminal" aesthetic.
// Reads window.RADAR (written beside dashboard/ by main.ts) and renders:
//   - Ranked board with search, category/chain/tier filters, multi-column sort
//   - Detail drawer with full valuation breakdown, peer context, farm plan, risk notes
//   - URL hash deep-linking for protocol detail and filtered views
//   - Keyboard accessible (Esc closes detail, Enter/Space opens row)
// No network: every byte shown comes from data.js.

(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;

  var app = document.getElementById('board');
  var state = {
    q: '',
    category: 'all',
    chain: 'all',
    tier: 'all',
    sort: 'implied',
    dir: -1,
    selected: null,
    tab: 'pre-token'
  };

  // ---- Formatters ----
  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var abs = Math.abs(n);
    if (abs >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (abs >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtNumber(n, decimals) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return n.toFixed(decimals ?? 2);
  }

  // ---- Tier classification ----
  function impliedTier(val) {
    if (val >= 1e9) return 'xlarge';
    if (val >= 100e6) return 'large';
    if (val >= 10e6) return 'medium';
    return 'small';
  }
  function tierLabel(t) {
    return { small: 'Small (<$10M)', medium: 'Medium ($10–100M)', large: 'Large ($100M–1B)', xlarge: 'X-Large (>$1B)' }[t] || t;
  }

  // ---- DOM helpers ----
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // SVG icons
  var ICONS = {
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>',
    chevronDown: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>',
    chevronUp: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"></polyline></svg>',
    close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    external: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>',
    shield: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>',
    warning: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  };

  // ---- URL Hash deep linking ----
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tier')) state.tier = params.get('tier');
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('dir')) state.dir = parseInt(params.get('dir'), 10);
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tier !== 'all') params.set('tier', state.tier);
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.dir !== -1) params.set('dir', String(state.dir));
    if (state.selected) params.set('p', state.selected);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  window.addEventListener('popstate', function () { readHash(); render(); });

  // ---- Data filtering & sorting ----
  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) === -1) return false;
      if (state.tier !== 'all' && impliedTier(r.implied_value_usd) !== state.tier) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'confidence') { av = a.confidence; bv = b.confidence; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // ---- Unique categories & chains for filter options ----
  function uniqueCategories() {
    var set = new Set();
    DATA.rows.forEach(function (r) { if (r.category) set.add(r.category); });
    return Array.from(set).sort();
  }
  function uniqueChains() {
    var set = new Set();
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { set.add(c); }); });
    return Array.from(set).sort();
  }

  // ---- Confidence bar color ----
  function confidenceColor(score) {
    if (score >= 80) return 'var(--positive)';
    if (score >= 60) return 'var(--accent)';
    if (score >= 40) return 'var(--warning)';
    return 'var(--negative)';
  }
  function confidenceLabel(score) {
    if (score >= 80) return 'High';
    if (score >= 60) return 'Good';
    if (score >= 40) return 'Fair';
    return 'Low';
  }

  // ---- UI Components ----
  function header() {
    var totalImpliedWatchlist = DATA.rows
      .filter(function (r) { return r.watchlist; })
      .reduce(function (sum, r) { return sum + r.implied_value_usd; }, 0);
    var medianMultiple = DATA.rows.length ? DATA.rows.reduce(function (s, r) { return s + r.valuation.category_multiple; }, 0) / DATA.rows.length : 0;
    var topRow = DATA.rows[0];

    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'mark', 'aria-hidden': 'true' }),
        el('span', { class: 'brand-name', text: 'Token Radar' })
      ),
      el('div', { class: 'top-stats' },
        el('span', { text: DATA.watchlist_size + ' watchlist / ' + DATA.early_size + ' early' }),
        el('span', { text: '•' }),
        el('span', { text: 'Top: ' + (topRow ? topRow.name + ' @ ' + fmtUsd(topRow.implied_value_usd) : '—') }),
        el('span', { text: '•' }),
        el('span', { text: 'Watchlist implied: ' + fmtUsd(totalImpliedWatchlist) }),
        el('span', { text: '•' }),
        el('span', { text: 'Median mult: ' + medianMultiple.toFixed(4) + '×' }),
        el('span', { text: '•' }),
        el('span', { text: DATA.as_of })
      )
    );
  }

  function methodology() {
    var m = DATA.model;
    return el('details', { class: 'methodology' },
      el('summary', { text: 'Valuation methodology (click to expand)' }),
      el('div', { class: 'formula' },
        el('span', { class: 'comment', text: '// Peer-calibrated multiple from live protocols in same category' }),
        el('br'),
        el('span', { class: 'highlight', text: 'category_multiple' }), el('span', { text: ' = median(mcap/TVL) of live peers, clamped [' + m.ratio_floor + ', ' + m.ratio_cap + '], ≥' + m.min_peers_for_category + ' peers else global median' }),
        el('br'), el('br'),
        el('span', { class: 'comment', text: '// Adjustments (all bounded)' }),
        el('br'),
        el('span', { text: 'growth_momentum   = 1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 × ' + m.growth_weight }),
        el('br'),
        el('span', { text: 'maturity_curve    = ' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' × ' + m.maturity_range + '  // ' + m.maturity_floor + '→1.0 over ' + (m.maturity_days / 365) + ' years' }),
        el('br'),
        el('span', { text: 'chain_bonus       = 1 + min(chains, ' + m.chain_bonus_cap + ') × ' + m.chain_bonus_per_chain + '  // +' + (m.chain_bonus_per_chain * 100) + '% per chain' }),
        el('br'),
        el('span', { text: 'size_discount     = max(' + m.size_discount_floor + ', 1 - log10(TVL) / ' + m.size_discount_log_base + ')  // gentle discount for huge TVL' }),
        el('br'), el('br'),
        el('span', { class: 'highlight', text: 'implied_value' }), el('span', { text: ' = TVL × category_multiple × growth_momentum × maturity_curve × chain_bonus × size_discount' }),
        el('br'), el('br'),
        el('span', { text: 'Confidence = peer_count(' + (m.confidence_peer_weight * 100) + '%) + age(' + (m.confidence_age_weight * 100) + '%) + growth_stability(' + (m.confidence_growth_weight * 100) + '%) + chain_diversity(' + (m.confidence_chain_weight * 100) + '%). All from snapshot data only; no external inputs.' })
      )
    );
  }

  function controls() {
    var categories = uniqueCategories();
    var chains = uniqueChains();
    var tiers = ['small', 'medium', 'large', 'xlarge'];

    var search = el('input', {
      type: 'search', id: 'q', placeholder: 'Search name, category, or chain…',
      value: state.q, 'aria-label': 'Search the board',
      oninput: function () { state.q = search.value; writeHash(); render(); }
    });

    var catSelect = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSelect.addEventListener('change', function () { state.category = catSelect.value; writeHash(); render(); });

    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });

    var tierSelect = el('select', { id: 'tier', 'aria-label': 'Filter by implied value tier' },
      el('option', { value: 'all', text: 'All tiers' }),
      tiers.map(function (t) { return el('option', { value: t, text: tierLabel(t), selected: t === state.tier ? 'selected' : null }); })
    );
    tierSelect.addEventListener('change', function () { state.tier = tierSelect.value; writeHash(); render(); });

    var sortSelect = el('select', { id: 'sort', 'aria-label': 'Sort by' },
      el('option', { value: 'implied', text: 'Implied value', selected: state.sort === 'implied' ? 'selected' : null }),
      el('option', { value: 'tvl', text: 'TVL', selected: state.sort === 'tvl' ? 'selected' : null }),
      el('option', { value: 'growth', text: '7d growth', selected: state.sort === 'growth' ? 'selected' : null }),
      el('option', { value: 'age', text: 'Age', selected: state.sort === 'age' ? 'selected' : null }),
      el('option', { value: 'confidence', text: 'Confidence', selected: state.sort === 'confidence' ? 'selected' : null }),
      el('option', { value: 'name', text: 'Name', selected: state.sort === 'name' ? 'selected' : null })
    );
    sortSelect.addEventListener('change', function () {
      if (state.sort === sortSelect.value) state.dir = -state.dir;
      else { state.sort = sortSelect.value; state.dir = -1; }
      writeHash(); render();
    });

    var preBtn = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; state.selected = null; writeHash(); render(); } });
    var liveBtn = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; state.selected = null; writeHash(); render(); } });

    var list = filteredRows();
    var countText = state.tab === 'pre-token' ? list.length + ' rows shown' : DATA.live.length + ' live-token protocols';

    return el('div', { class: 'controls' },
      el('div', { class: 'field field-search' }, el('label', { for: 'q', text: 'Search' }),
        el('div', { style: 'position:relative; width:100%' },
          search,
          el('span', { style: 'position:absolute;right:12px;top:50%;transform:translateY(-50%);color:var(--muted);pointer-events:none', html: ICONS.search })
        )
      ),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSelect),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('label', { for: 'tier', text: 'Implied tier' }), tierSelect),
      el('div', { class: 'field' }, el('label', { for: 'sort', text: 'Sort' }), sortSelect),
      el('div', { class: 'field field-tabs' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, preBtn, liveBtn)),
      el('span', { class: 'count', text: countText })
    );
  }

  function sortHeader(key, label) {
    var isActive = state.sort === key;
    var icon = isActive ? (state.dir < 0 ? ICONS.chevronDown : ICONS.chevronUp) : ICONS.chevronDown;
    var ariaSort = isActive ? (state.dir < 0 ? 'descending' : 'ascending') : 'none';
    return el('th', { scope: 'col', 'aria-sort': ariaSort },
      el('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = -1; }
        render();
      }},
        label,
        el('span', { class: 'sort-icon', 'aria-hidden': 'true', html: icon })
      )
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('svg', { 'aria-hidden': 'true', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '1.5' },
          el('circle', { cx: '11', cy: '11', r: '8' }),
          el('line', { x1: '21', y1: '21', x2: '16.65', y2: '16.65' })
        ),
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or adjust filters to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.tier = 'all'; writeHash(); render(); } })
      ));
    }

    var maxImplied = list[0] ? list[0].implied_value_usd : 1;
    var tbody = el('tbody');
    list.forEach(function (r, idx) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'positive' : 'negative';
      var isTop = idx === 0 ? 'top-1' : idx === 1 ? 'top-2' : idx === 2 ? 'top-3' : '';
      var isWatchlist = r.watchlist ? 'watchlist-row' : '';
      var isSelected = state.selected === r.slug;

      var tr = el('tr', {
        'data-selected': isSelected ? 'true' : 'false',
        class: (isSelected ? 'selected ' : '') + isTop + ' ' + isWatchlist,
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name-cell' },
          el('b', { class: 'protocol-name', text: r.name }),
          el('div', { class: 'protocol-meta' },
            r.category ? el('span', { class: 'chip chip-category', text: r.category }) : null,
            r.watchlist ? el('span', { class: 'chip chip-watchlist', text: 'Watchlist' }) : null,
            el('span', { text: (r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') : '—') + (r.chains && r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') })
          )
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied-cell' },
          el('div', { class: 'implied-bar', 'aria-hidden': 'true' },
            el('span', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / maxImplied) * 100)) + '%' })
          ),
          el('span', { class: 'num implied-value', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('div', { class: 'confidence-meter' },
          el('div', { class: 'confidence-bar', 'aria-hidden': 'true' },
            el('span', { style: 'width:' + r.confidence + '%; background:' + confidenceColor(r.confidence) })
          ),
          el('span', { class: 'confidence-label', text: r.confidence })
        )),
        el('td', null, el('span', { class: 'status pre-token', text: 'pre-token' }))
      );
      tbody.appendChild(tr);
    });

    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Click or press Enter to open detail.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d change'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('confidence', 'Conf.'),
            el('th', { scope: 'col', text: 'Status' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name-cell' },
          el('b', { class: 'protocol-name', text: r.name }),
          el('div', { class: 'protocol-meta' },
            r.category ? el('span', { class: 'chip chip-category', text: r.category }) : null,
            el('span', { class: 'chip chip-live', text: 'Live token' }),
            el('span', { text: (r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') : '—') })
          )
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'positive' : 'negative'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'trading' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Live-token protocols: market cap is observed, not modeled. Set aside from pre-token ranking.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Status' }),
            el('th', { scope: 'col', text: 'Protocol' }),
            el('th', { scope: 'col', text: 'TVL' }),
            el('th', { scope: 'col', text: '7d change' }),
            el('th', { scope: 'col', text: 'Market cap' }),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  // ---- Detail drawer ----
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.find(function (r) { return r.slug === slug; });
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';

    var v = row.valuation;
    var tier = impliedTier(row.implied_value_usd);

    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' • Watchlist' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('div', { class: 'protocol-meta' },
          row.category ? el('span', { class: 'chip chip-category', text: row.category }) : null,
          row.watchlist ? el('span', { class: 'chip chip-watchlist', text: 'Watchlist' }) : null,
          el('span', { text: (row.chains && row.chains.length ? row.chains.join(', ') : '—') })
        )
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', html: ICONS.close, onclick: function () { dialog.close(); } })
    ));

    // Implied value breakdown
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value breakdown' }),
      el('div', { class: 'equation' },
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'TVL' }), el('b', { class: 'equation-value num', text: fmtUsd(v.tvl_usd) })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Category multiple' }), el('b', { class: 'equation-value num', text: v.category_multiple.toFixed(4) + '×' }, el('span', { class: 'mult', text: v.peer_source === 'category' ? v.peer_count + ' peers' : 'global fallback (' + v.peer_count + ' peers)' }))),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: '7d growth' }), el('b', { class: 'equation-value num', text: fmtPct(v.growth_pct) }, el('span', { class: 'mult', text: '×' + v.growth_multiplier.toFixed(4) }))),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Maturity curve' }), el('b', { class: 'equation-value num', text: '×' + v.maturity_multiplier.toFixed(4) })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Chain bonus' }), el('b', { class: 'equation-value num', text: '×' + v.chain_bonus_multiplier.toFixed(4) }, el('span', { class: 'mult', text: row.chains.length + ' chains' }))),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Size discount' }), el('b', { class: 'equation-value num', text: '×' + v.size_discount_multiplier.toFixed(4) })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Implied value' }), el('b', { class: 'equation-value num', text: fmtUsd(v.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': page recomputes as ' + fmtUsd(recomputeImplied(row, DATA.model)) + (recomputeImplied(row, DATA.model) === v.implied_value_usd ? ', matching board.json.' : ', DIFFERS — data may be stale.') + ' This is an estimate, not a price.' })
    ));

    // Peer context
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Peer context' }),
      el('div', { class: 'peer-context' },
        el('div', { class: 'peer-row' }, el('span', { class: 'peer-label', text: 'Category' }), el('b', { class: 'peer-value', text: row.category || 'Unknown' })),
        el('div', { class: 'peer-row' }, el('span', { class: 'peer-label', text: 'Live peers in category' }), el('b', { class: 'peer-value', text: String(v.peer_count) })),
        el('div', { class: 'peer-row' }, el('span', { class: 'peer-label', text: 'Multiple source' }), el('b', { class: 'peer-value', text: v.peer_source === 'category' ? 'Category median' : 'Global median fallback' })),
        el('div', { class: 'peer-row' }, el('span', { class: 'peer-label', text: 'Category median multiple' }), el('b', { class: 'peer-value num', text: v.category_multiple.toFixed(4) + '×' })),
        el('div', { class: 'peer-row' }, el('span', { class: 'peer-label', text: 'Global median multiple' }), el('b', { class: 'peer-value num', text: DATA.model.ratio_floor + '–' + DATA.model.ratio_cap + ' clamped' }))
      )
    ));

    // Confidence breakdown
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Confidence breakdown' }),
      el('div', { class: 'confidence-breakdown' },
        el('div', { class: 'confidence-item' },
          el('div', { class: 'confidence-item-label', text: 'Peer count' }),
          el('div', { class: 'confidence-item-value', text: row.valuation.peer_count }),
          el('div', { class: 'confidence-item-bar' }, el('span', { style: 'width:' + Math.min(100, row.valuation.peer_count * 10) + '%' }))
        ),
        el('div', { class: 'confidence-item' },
          el('div', { class: 'confidence-item-label', text: 'Age' }),
          el('div', { class: 'confidence-item-value', text: row.age_days !== null ? fmtAge(row.age_days) : 'Unknown' }),
          el('div', { class: 'confidence-item-bar' }, el('span', { style: 'width:' + (row.age_days !== null ? Math.min(100, row.age_days / 7.3) : 0) + '%' }))
        ),
        el('div', { class: 'confidence-item' },
          el('div', { class: 'confidence-item-label', text: 'Growth stability' }),
          el('div', { class: 'confidence-item-value', text: Math.max(0, 100 - Math.abs(row.change_7d || 0)) + '%' }),
          el('div', { class: 'confidence-item-bar' }, el('span', { style: 'width:' + Math.max(0, 100 - Math.abs(row.change_7d || 0)) + '%' }))
        ),
        el('div', { class: 'confidence-item' },
          el('div', { class: 'confidence-item-label', text: 'Chain diversity' }),
          el('div', { class: 'confidence-item-value', text: row.chains.length }),
          el('div', { class: 'confidence-item-bar' }, el('span', { style: 'width:' + Math.min(100, row.chains.length * 20) + '%' }))
        )
      ),
      el('p', { class: 'sub', style: 'margin-top:' + 'var(--step-3)', text: 'Overall confidence: ' + row.confidence + '/100 — ' + confidenceLabel(row.confidence) })
    ));

    // Farm plan
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan (speculative — no guaranteed airdrop)' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        var costMatch = tail.match(/^(.+?)\. Time: (.+)\.$/);
        var cost = costMatch ? costMatch[1] : '';
        var time = costMatch ? costMatch[2] : '';
        return el('li', null,
          el('b', { text: action }),
          el('div', { class: 'step-meta' },
            cost ? el('span', { class: 'step-cost', text: ICONS.external + ' Cost: ' + cost }) : null,
            time ? el('span', { class: 'step-time', text: ICONS.external + ' Time: ' + time }) : null
          ),
          el('p', { class: 'step-speculative', text: '⚠ Speculative activity. No guaranteed airdrop. Capital at risk. DYOR.' })
        );
      }))
    ));

    // Risk notes
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Risk notes' }),
      el('ul', { class: 'risk-notes' },
        el('li', null, el('span', { class: 'risk-icon', html: ICONS.warning }), el('span', { class: 'risk-text', text: 'Implied value is a model output, not a market price or prediction.' })),
        el('li', null, el('span', { class: 'risk-icon', html: ICONS.warning }), el('span', { class: 'risk-text', text: 'No token launch is guaranteed. Farming is speculative; capital can be lost to smart contract risk, market moves, or opportunity cost.' })),
        el('li', null, el('span', { class: 'risk-icon', html: ICONS.shield }), el('span', { class: 'risk-text', text: 'Use only official links. Never pay to claim rewards. Verify contract addresses before interacting.' })),
        el('li', null, el('span', { class: 'risk-icon', html: ICONS.shield }), el('span', { class: 'risk-text', text: 'Snapshot date: ' + DATA.as_of + '. Data may be stale. Always check current TVL, audit status, and team before committing capital.' }))
      )
    ));

    if (typeof dialog.showModal === 'function') {
      try { dialog.showModal(); } catch (e) {}
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function recomputeImplied(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var chainCount = Math.min(row.chains.length, model.chain_bonus_cap);
    var chainBonus = 1 + chainCount * model.chain_bonus_per_chain;
    var tvl = Math.max(row.tvl_usd, 1e6);
    var sizeDiscount = Math.max(model.size_discount_floor, 1 - Math.log10(tvl) / model.size_discount_log_base);
    return Math.max(1, Math.round(row.tvl_usd * row.valuation.category_multiple * growthMult * maturity * chainBonus * sizeDiscount));
  }

  // ---- Render ----
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(methodology());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  // ---- Init ----
  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();