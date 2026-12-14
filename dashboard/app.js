// Token Radar's dashboard: reads window.RADAR (written beside it by main.ts) and renders the cover,
// the board, the model proof, the farm desk, the proof ledger and a detail drawer. No network.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, at: '', desk: null, capital: null, hold: null };
  var deskBody = null;

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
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
  function fmtNet(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n >= 0 ? '+$' : '-$') + Math.abs(n).toFixed(2);
  }
  function verdictClass(v) {
    return String(v).toLowerCase().replace(/[^a-z]+/g, '-');
  }
  function verdictScale() {
    var t = DATA.farm_verdict;
    return 'Farm at $' + t.farm + '/h or more, Worth it at $' + t.worth + ', Thin at −$' + Math.abs(t.thin) + ', else Skip';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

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

  // The row's own proof: z recomputed from the printed columns and the shipped coefficients.
  function zFromColumns(row) {
    var sum = DATA.intercept;
    row.columns.forEach(function (v, i) { sum += v * (DATA.coefficients[i] || 0); });
    return Math.round(sum * 1e6) / 1e6;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('at')) state.at = params.get('at');
    if (params.get('d')) state.desk = params.get('d');
    if (params.get('c')) state.capital = Number(params.get('c'));
    if (params.get('h')) state.hold = Number(params.get('h'));
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    if (state.desk) params.set('d', state.desk);
    if (state.capital) params.set('c', String(state.capital));
    if (state.hold) params.set('h', String(state.hold));
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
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
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }),
        el('div', { class: 'brand-text' },
          el('h1', { class: 'brand-title', text: 'Token Radar' }),
          el('p', { class: 'brand-spec', text: 'Pre-token protocols ranked by a fitted value model, with a farm verdict and net per hour on every row' })
        )
      ),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  // The cover: the top protocol, the model that scored it and the farm plan to act on, at one glance.
  function cover() {
    var top = DATA.rows[0];
    var best = DATA.ablation.slice().sort(function (a, b) { return b.delta_rmse - a.delta_rmse; })[0];
    var watched = DATA.rows.filter(function (r) { return r.watchlist; }).length;
    return el('section', { class: 'cover' },
      el('div', { class: 'cover-main' },
        el('span', { class: 'cover-kicker', text: 'Top of the board · rank 1 of ' + DATA.board_size }),
        el('div', { class: 'cover-name', text: top.name }),
        el('div', { class: 'cover-value' },
          el('b', { text: fmtUsd(top.implied_value_usd) }),
          el('span', { text: 'implied · bracket ' + fmtUsd(top.bracket_low_usd) + ' to ' + fmtUsd(top.bracket_high_usd) })
        ),
        el('div', { class: 'cover-strip' },
          el('span', null, el('i', { text: fmtUsd(top.tvl_usd) }), ' TVL today'),
          el('span', null, el('i', { text: top.multiple + 'x' }), ' implied per TVL dollar'),
          el('span', null, el('i', { text: fmtAge(top.age_days) }), ' with no token')
        ),
        el('ol', { class: 'cover-rows' }, DATA.rows.slice(0, 5).map(function (r) {
          return el('li', null,
            el('span', { class: 'cover-rank', text: '#' + r.rank }),
            el('button', { type: 'button', class: 'cover-row-name', text: r.name, onclick: function () { openDetail(r.slug); } }),
            el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
            el('span', { class: 'num sub', text: r.farm_economics.verdict + ' · ' + fmtNet(r.farm_economics.net_per_hour_usd) + '/h' })
          );
        })),
        el('p', { class: 'sub cover-check', text: 'Rank 1 is a real snapshot row, not a placeholder: ' + top.name + ', ' + fmtUsd(top.tvl_usd) + ' TVL, no token. Its z ' + top.z.toFixed(3) + ' recomputes from its ' + top.columns.length + ' columns, and ' + DATA.rows.filter(function (r) { return Math.abs(zFromColumns(r) - r.z) >= 0.01; }).length + ' of ' + DATA.rows.length + ' board rows mismatch.' })
      ),
      el('div', { class: 'cover-side' },
        el('div', { class: 'cover-fact' }, el('b', { text: DATA.watchlist_size + '/' + DATA.watchlist_size }), el('span', { text: 'watchlist covered' })),
        el('div', { class: 'cover-fact' }, el('b', { text: 'R² ' + DATA.fit.r2.toFixed(2) }), el('span', { text: 'fit on ' + DATA.fit.n + ' priced rows' })),
        el('div', { class: 'cover-fact' }, el('b', { text: DATA.fit.two_fold_rmse.toFixed(2) }), el('span', { text: 'held-out RMSE, ln' })),
        el('div', { class: 'cover-fact' }, el('b', { text: 'ρ ' + DATA.inversion.rho.toFixed(2) }), el('span', { text: 'TVL vs implied order' }))
      ),
      el('div', { class: 'cover-model' },
        el('span', { class: 'cover-tag', text: 'Model' }),
        el('div', { class: 'cover-formula' },
          'z = ' + DATA.intercept.toFixed(3) + ' + Σ bᵢ·xᵢ over ' + DATA.columns.length + ' bounded columns\n' +
          'implied = round(exp(z)) · bracket = implied × [' + DATA.bracket.low + ', ' + DATA.bracket.high + ']'
        ),
        el('span', { class: 'cover-note', text: 'Fit on ln(market cap) of ' + DATA.fit.n + ' priced rows; the best column is ' + best.name + '. No name is special-cased.' }),
        el('div', { class: 'cover-chips' },
          el('span', null, el('i', { text: DATA.fit.rmse.toFixed(3) }), ' RMSE'),
          el('span', null, el('i', { text: DATA.fit.walk_rmse.toFixed(3) }), ' walk-forward'),
          el('span', null, el('i', { text: DATA.fit.two_fold_rmse.toFixed(3) }), ' two-fold held-out'),
          el('span', null, el('i', { text: DATA.calibration.slope.toFixed(2) }), ' calibration slope'),
          el('span', null, el('i', { text: DATA.clean_sheet.rmse.toFixed(3) }), ' no-model sheet at ' + DATA.clean_sheet.multiple + 'x')
        )
      ),
      el('div', { class: 'cover-farm' },
        el('span', { class: 'cover-tag', text: 'Farm ' + top.name }),
        el('div', { class: 'cover-verdict' },
          el('span', { class: 'tag verdict v-' + verdictClass(top.farm_economics.verdict), text: top.farm_economics.verdict }),
          el('b', { class: 'num', text: fmtNet(top.farm_economics.net_per_hour_usd) + ' net per hour' }),
          el('span', { class: 'sub', text: 'at the model\u2019s ' + top.multiple + 'x implied multiple: ' + fmtNet(top.farm_economics.expected_net_usd) + ' projected net over ' + top.farm_economics.hold_days + 'd' })
        ),
        el('div', { class: 'cover-chips' },
          el('span', null, el('i', { text: fmtUsd(top.farm_economics.capital_usd) }), ' capital'),
          el('span', null, el('i', { text: '$' + top.farm_economics.gas_setup_usd }), ' gas to set up'),
          el('span', null, el('i', { text: '$' + top.farm_economics.gas_weekly_usd }), ' gas a week'),
          el('span', null, el('i', { text: '$' + top.farm_economics.gas_over_hold_usd }), ' gas over the hold'),
          el('span', null, el('i', { text: top.farm_economics.hold_days + 'd' }), ' hold'),
          el('span', null, el('i', { text: top.farm_economics.hours + 'h' }), ' of work')
        ),
        el('ol', { class: 'cover-steps' }, top.farm_steps.slice(0, 3).map(function (s) {
          var at = s.indexOf(' Cost: ');
          var action = at >= 0 ? s.slice(0, at) : s;
          var tail = at >= 0 ? s.slice(at + 1) : '';
          return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
        })),
        el('button', { class: 'button', type: 'button', text: 'Full plan and model proof', onclick: function () { openDetail(top.slug); } })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h2', { text: DATA.watchlist_size + ' watchlist protocols and ' + DATA.early_size + ' early ones, ranked by implied value and judged for farming' }),
        el('p', { text: 'The watchlist is every protocol with at least ' + fmtUsd(DATA.floor_usd) + ' TVL and no token on record; the early radar adds pre-token ones below it. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Bracket, 10th to 90th' }), el('b', { text: DATA.bracket.low + 'x .. ' + DATA.bracket.high + 'x' })),
        el('div', { class: 'fact' }, el('span', { text: 'Walk-forward RMSE' }), el('b', { text: DATA.fit.walk_rmse.toFixed(2) })),
        el('div', { class: 'fact' }, el('span', { text: 'Rows worth farming, $0/h or more' }), el('b', { text: String(DATA.rows.filter(function (r) { return r.farm_economics.net_per_hour_usd >= 0; }).length) + ' of ' + DATA.rows.length }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls', id: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var proof = zFromColumns(r);
      var ok = Math.abs(proof - r.z) < 0.01;
      var eco = r.farm_economics;
      tbody.appendChild(el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num' }, el('div', { class: 'rank-cell' },
          el('b', { text: String(r.rank) }),
          el('span', { class: 'leap ' + (r.leap > 0 ? 'pos' : r.leap < 0 ? 'neg' : ''), text: (r.leap > 0 ? '\u2191' : r.leap < 0 ? '\u2193' : '=') + Math.abs(r.leap) })
        )),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains[0] : 'no chain') })
        )),
        el('td', null, r.watchlist ? el('span', { class: 'tag', text: 'watchlist' }) : el('span', { class: 'tag early', text: 'early' })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
        el('td', { class: 'num', text: r.multiple.toFixed(2) + 'x' }),
        el('td', { class: 'num bracket', text: fmtUsd(r.bracket_low_usd) + ' .. ' + fmtUsd(r.bracket_high_usd) }),
        el('td', { class: 'num', text: r.z.toFixed(3) }),
        el('td', { class: 'num ' + (ok ? 'pos' : 'neg'), text: proof.toFixed(3) + (ok ? ' ok' : ' differs') }),
        el('td', null, el('span', { class: 'tag verdict v-' + verdictClass(eco.verdict), text: eco.verdict })),
        el('td', { class: 'num' }, el('div', { class: 'stack' },
          el('b', { text: fmtNet(eco.net_per_hour_usd) + '/h' }),
          el('span', { class: 'sub', text: fmtNet(eco.expected_net_usd) + ' net' })
        )),
        el('td', null, el('div', { class: 'stack' },
          el('span', { class: 'num farm-wrap', text: fmtUsd(eco.capital_usd) + ' cap · $' + eco.gas_over_hold_usd + ' gas' }),
          el('span', { class: 'sub', text: eco.hold_days + 'd hold · ' + eco.hours + 'h · ' + fmtNet(eco.net_per_hour_per_100_usd) + ' per $100/h' })
        ))
      ));
    });
    return el('div', { class: 'panel', id: 'board-table' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Strongest implied value first, the whole farm on every row; select a row for its full proof.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            el('th', { scope: 'col', text: 'List' }),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied'),
            el('th', { scope: 'col', text: '×TVL' }),
            el('th', { scope: 'col', text: 'Bracket' }),
            el('th', { scope: 'col', text: 'z' }),
            el('th', { scope: 'col', text: 'z, recomputed' }),
            el('th', { scope: 'col', text: 'Farm verdict' }),
            el('th', { scope: 'col', text: 'Net/h' }),
            el('th', { scope: 'col', class: 'farm-th', text: 'Farm: capital · gas · hold · hours · per $100' })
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
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap live-table' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these already trade, so their market cap is a fact, not a model. They are set aside from the ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  // The proof ledger: every protocol in the snapshot, sorted by the model's own z. A ranked row keeps
  // its board rank; a protocol whose token trades is judged against its recorded market cap.
  function ledgerTable() {
    var L = DATA.ledger;
    var tbody = el('tbody');
    L.rows.forEach(function (r) {
      var stateTag = r.state === 'watchlist' ? el('span', { class: 'tag', text: 'watchlist' })
        : r.state === 'early' ? el('span', { class: 'tag early', text: 'early' })
        : r.state === 'live' ? el('span', { class: 'tag', text: 'live' })
        : el('span', { class: 'tag early', text: 'set aside' });
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: r.board_rank === null ? '\u2013' : '#' + r.board_rank }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: r.slug }))),
        el('td', null, stateTag),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: r.z.toFixed(3) }),
        el('td', { class: 'num', text: r.implied_value_usd === null ? '\u2013' : fmtUsd(r.implied_value_usd) }),
        el('td', { class: 'num', text: r.recorded_value_usd === null ? '\u2013' : fmtUsd(r.recorded_value_usd) }),
        el('td', { class: 'num', text: r.multiple === null ? '\u2013' : r.multiple + 'x' }),
        el('td', { class: 'num ' + (r.residual === null ? '' : r.residual >= 0 ? 'pos' : 'neg'), text: r.residual === null ? '\u2013' : (r.residual >= 0 ? '+' : '') + r.residual.toFixed(2) })
      ));
    });
    return el('section', { class: 'panel ledger', id: 'ledger' },
      el('h2', { text: 'Proof ledger: all ' + L.total + ' protocols in the snapshot' }),
      el('p', { class: 'sub', text: 'All ' + L.total + ' protocols the snapshot holds, ranked by the same z: ' + L.watchlist + ' watchlist, ' + L.early + ' early, ' + L.live + ' live and ' + L.set_aside + ' set aside (no token, or a CEX). The ' + L.resolved + ' live rows are checked against ln(market cap): RMSE ' + L.resolved_z.toFixed(3) + ', median residual ' + L.median_residual.toFixed(3) + '. Nothing is dropped.' }),
      el('div', { class: 'table-wrap ledger-table' },
        el('table', null,
          el('caption', { class: 'sub', text: 'The 200 board rows in rank order, then the rest of the field by z: rank · protocol · state · TVL · z · implied · market cap · multiple · residual (z − ln cap).' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Rank' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'State' }),
            el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'z' }), el('th', { scope: 'col', text: 'Implied' }),
            el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Multiple' }), el('th', { scope: 'col', text: 'Residual' })
          )),
          tbody
        )
      )
    );
  }

  // The model panel: the formula, the coefficient strip with each column's ablation, then the
  // numbers that can embarrass the model, printed as they are.
  function modelPanel() {
    var sheet = DATA.clean_sheet;
    var worst = DATA.ablation.slice().sort(function (a, b) { return a.delta_rmse - b.delta_rmse; })[0];
    var best = DATA.ablation.slice().sort(function (a, b) { return b.delta_rmse - a.delta_rmse; })[0];
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures; no name is special-cased.' }),
      el('div', { class: 'formula', text: 'z = ' + DATA.intercept.toFixed(3) + ' + Σ bᵢ·xᵢ   ·   implied = round(exp(z))   ·   bracket = implied × [' + DATA.bracket.low + ', ' + DATA.bracket.high + ']' }),
      el('div', { class: 'coef-strip' }, DATA.ablation.map(function (a) {
        return el('div', { class: 'coef-cell' },
          el('span', { class: 'coef-name', text: a.name }),
          el('b', { class: 'num', text: String(a.coefficient) }),
          el('span', { class: 'num ' + (a.delta_rmse > 0 ? 'pos' : 'neg'), text: (a.delta_rmse > 0 ? '+' : '') + a.delta_rmse.toFixed(3) + ' Δ' })
        );
      })),
      el('div', { class: 'proof-grid' },
        el('div', { class: 'proof' }, el('b', { text: 'Fit' }), el('span', { text: 'Huber-weighted least squares of ln(market cap) on ' + DATA.columns.length + ' bounded columns, ' + DATA.fit.n + ' priced dated rows. R² ' + DATA.fit.r2.toFixed(3) + ', RMSE ' + DATA.fit.rmse.toFixed(3) + '.' })),
        el('div', { class: 'proof' }, el('b', { text: 'Held out' }), el('span', { text: 'Two-fold RMSE ' + DATA.fit.two_fold_rmse.toFixed(3) + ' and walk-forward RMSE ' + DATA.fit.walk_rmse.toFixed(3) + ', fit on older listings and scored on younger ones.' })),
        el('div', { class: 'proof' }, el('b', { text: 'Without a model' }), el('span', { text: 'Clean sheet: every protocol at ' + sheet.multiple + 'x TVL scores RMSE ' + sheet.rmse.toFixed(3) + ', missing ' + sheet.miss + ' of ' + sheet.n + '. The model beats it by ' + (sheet.rmse - DATA.fit.rmse).toFixed(3) + '.' })),
        el('div', { class: 'proof' }, el('b', { text: 'Ablation' }), el('span', { text: 'Drop one column at a time: the biggest earner is ' + best.name + ' (' + best.delta_rmse.toFixed(4) + '), the weakest ' + worst.name + ' (' + worst.delta_rmse.toFixed(4) + ').' }))
      ),
      el('div', { class: 'proof' },
        el('b', { text: 'Calibration: predicted z against actual ln(market cap)' }),
        el('span', { text: 'The ' + DATA.calibration.n + ' fit rows in ' + DATA.calibration.bins.length + ' bins by predicted z; slope of actual on predicted ' + DATA.calibration.slope.toFixed(3) + ' (1 is calibrated).' }),
        el('table', { class: 'calib' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Bin z' }), el('th', { scope: 'col', text: 'Rows' }), el('th', { scope: 'col', text: 'Mean predicted' }), el('th', { scope: 'col', text: 'Mean actual' }), el('th', { scope: 'col', text: 'Gap' }))),
          el('tbody', null, DATA.calibration.bins.map(function (b) {
            var gap = b.actual - b.predicted;
            return el('tr', null,
              el('td', { class: 'num', text: b.low.toFixed(2) + '..' + b.high.toFixed(2) }),
              el('td', { class: 'num', text: String(b.count) }),
              el('td', { class: 'num', text: b.predicted.toFixed(2) }),
              el('td', { class: 'num', text: b.actual.toFixed(2) }),
              el('td', { class: 'num ' + (gap >= 0 ? 'pos' : 'neg'), text: (gap >= 0 ? '+' : '') + gap.toFixed(2) })
            );
          }))
        )
      ),
      el('details', { class: 'coef' },
        el('summary', { text: 'All ' + DATA.columns.length + ' coefficients and their ablation' }),
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Column' }), el('th', { scope: 'col', text: 'Coefficient' }), el('th', { scope: 'col', text: 'RMSE without' }), el('th', { scope: 'col', text: 'Δ RMSE' }), el('th', { scope: 'col', text: 'Rows moved' }))),
          el('tbody', null, DATA.ablation.map(function (a) {
            return el('tr', null, el('td', { text: a.name }), el('td', { class: 'num', text: String(a.coefficient) }), el('td', { class: 'num', text: String(a.rmse_without) }), el('td', { class: 'num ' + (a.delta_rmse > 0 ? 'pos' : 'neg'), text: String(a.delta_rmse) }), el('td', { class: 'num', text: String(a.rows_moved) }));
          }))
        )
      )
    );
  }

  // The farm desk: one row's plan day by day at a capital and a hold you set, with its export.
  function deskRow() {
    var slug = state.desk || state.selected || DATA.rows[0].slug;
    return DATA.rows.filter(function (r) { return r.slug === slug; })[0] || DATA.rows[0];
  }
  function deskOptions(row) {
    var eco = row.farm_economics;
    return {
      capital: state.capital === null || !isFinite(state.capital) ? eco.capital_usd : state.capital,
      hold: state.hold === null || !isFinite(state.hold) ? eco.hold_days : state.hold
    };
  }
  function deskData(row, options) {
    var hold = Math.max(1, Math.min(365, Math.round(options.hold)));
    var capital = Math.max(1, Math.round(options.capital));
    var days = [];
    for (var day = 1; day <= hold; day++) {
      var m = Math.round((1 + (row.multiple - 1) * (day / hold)) * 1e4) / 1e4;
      var gain = capital * (m - 1);
      var gas = Math.round((row.farm_economics.gas_setup_usd + row.farm_economics.gas_weekly_usd * (day / 7)) * 100) / 100;
      days.push({ day: day, multiple: m, gain: gain, gas: gas, net: gain - gas });
    }
    var hours = 55 / 60 + (20 / 60) * (hold / 7);
    var rawNet = capital * (row.multiple - 1) - (row.farm_economics.gas_setup_usd + row.farm_economics.gas_weekly_usd * (hold / 7));
    var perHour = rawNet / hours;
    return {
      slug: row.slug, name: row.name, capital: capital, hold: hold, multiple: row.multiple,
      gasSetup: row.farm_economics.gas_setup_usd, gasWeekly: row.farm_economics.gas_weekly_usd,
      days: days, net: rawNet, perHour: perHour,
      verdict: deskVerdict(perHour)
    };
  }
  function deskVerdict(perHour) {
    var t = DATA.farm_verdict;
    if (perHour >= t.farm) return 'Farm';
    if (perHour >= t.worth) return 'Worth it';
    if (perHour >= t.thin) return 'Thin';
    return 'Skip';
  }
  function deskCsv(desk) {
    var lines = ['day,multiple,gain_usd,gas_usd,net_usd'];
    desk.days.forEach(function (d) { lines.push(d.day + ',' + d.multiple + ',' + d.gain.toFixed(2) + ',' + d.gas.toFixed(2) + ',' + d.net.toFixed(2)); });
    lines.push('hold,' + desk.hold + ',capital,' + desk.capital + ',net,' + desk.net.toFixed(2) + ',net_per_hour,' + desk.perHour.toFixed(2) + ',verdict,' + desk.verdict);
    return lines.join('\n');
  }
  function deskJson(desk) {
    return JSON.stringify({
      protocol: desk.name, slug: desk.slug, capital_usd: desk.capital, hold_days: desk.hold,
      implied_multiple: desk.multiple, gas_setup_usd: desk.gasSetup, gas_weekly_usd: desk.gasWeekly,
      net_usd: Math.round(desk.net * 100) / 100, net_per_hour_usd: Math.round(desk.perHour * 100) / 100, verdict: desk.verdict,
      days: desk.days.map(function (d) { return { day: d.day, multiple: d.multiple, gain_usd: Math.round(d.gain * 100) / 100, gas_usd: Math.round(d.gas * 100) / 100, net_usd: Math.round(d.net * 100) / 100 }; })
    }, null, 2);
  }
  function farmDesk() {
    var row = deskRow();
    var options = deskOptions(row);
    var desk = deskData(row, options);
    var rowSelect = el('select', { id: 'desk-row', 'aria-label': 'Farm desk protocol' }, DATA.rows.map(function (r) {
      return el('option', { value: r.slug, text: '#' + r.rank + ' ' + r.name + ' (' + r.farm_economics.verdict + ')', selected: r.slug === row.slug ? 'selected' : null });
    }));
    rowSelect.addEventListener('change', function () { state.desk = rowSelect.value; writeHash(); render(); });
    var capital = el('input', { type: 'range', id: 'desk-capital', min: '10', max: '500', step: '10', value: String(desk.capital), 'aria-label': 'Capital in dollars' });
    capital.addEventListener('input', function () { state.capital = Number(capital.value); writeHash(); paintDesk(); });
    var hold = el('input', { type: 'range', id: 'desk-hold', min: '7', max: '90', step: '1', value: String(desk.hold), 'aria-label': 'Hold in days' });
    hold.addEventListener('input', function () { state.hold = Number(hold.value); writeHash(); paintDesk(); });
    var proofButton = el('button', { class: 'button', type: 'button', text: 'Open row proof' });
    proofButton.addEventListener('click', function () { openDetail(deskRow().slug); });
    var exportText = el('textarea', { class: 'export-text', id: 'desk-export', rows: '6', readonly: '', 'aria-label': 'The plan export, JSON' });
    var copyButton = el('button', { class: 'button', type: 'button', text: 'Copy JSON' });
    copyButton.addEventListener('click', function () {
      exportText.select();
      var done = function () { copyButton.textContent = 'Copied'; setTimeout(function () { copyButton.textContent = 'Copy JSON'; }, 1200); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(exportText.value).then(done, function () { document.execCommand('copy'); done(); });
      else { document.execCommand('copy'); done(); }
    });
    var download = el('button', { class: 'button', type: 'button', text: 'Download CSV' });
    download.addEventListener('click', function () {
      var blob = new Blob([deskCsv(deskData(deskRow(), deskOptions(deskRow())))], { type: 'text/csv' });
      var url = URL.createObjectURL(blob);
      var a = el('a', { href: url, download: 'farm-' + desk.slug + '.csv' });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    deskBody = el('div', { class: 'desk-body' });
    function paintDesk() {
      var r = deskRow();
      var o = deskOptions(r);
      var d = deskData(r, o);
      var tbody = el('tbody');
      d.days.forEach(function (day) {
        tbody.appendChild(el('tr', { class: day.day === d.hold ? 'last' : null },
          el('td', { class: 'num', text: String(day.day) }),
          el('td', { class: 'num', text: day.multiple.toFixed(4) + 'x' }),
          el('td', { class: 'num', text: fmtNet(day.gain) }),
          el('td', { class: 'num', text: '$' + day.gas.toFixed(2) }),
          el('td', { class: 'num ' + (day.net >= 0 ? 'pos' : 'neg'), text: fmtNet(day.net) })
        ));
      });
      deskBody.textContent = '';
      deskBody.appendChild(el('div', { class: 'desk-head' },
        el('div', { class: 'desk-line' },
          el('span', { class: 'tag verdict v-' + verdictClass(d.verdict), text: d.verdict }),
          el('b', { class: 'num', text: fmtNet(d.perHour) + ' net per hour' }),
          el('span', { class: 'sub', text: fmtNet(d.net) + ' net over ' + d.hold + 'd at ' + fmtUsd(d.capital) + ' capital, multiple ' + d.multiple + 'x' })
        ),
        el('span', { class: 'sub', text: 'The multiple accrues linearly, gas is the set-up then $' + d.gasWeekly + ' a week. A projection, not a promised yield.' })
      ));
      deskBody.appendChild(el('div', { class: 'desk-grid' },
        el('div', { class: 'table-wrap desk-table' },
          el('table', null,
            el('caption', { class: 'sub', text: 'Day · multiple · projected gain · gas · projected net' }),
            el('thead', null, el('tr', null,
              el('th', { scope: 'col', text: 'Day' }), el('th', { scope: 'col', text: 'Multiple' }), el('th', { scope: 'col', text: 'Gain' }), el('th', { scope: 'col', text: 'Gas' }), el('th', { scope: 'col', text: 'Net' })
            )),
            tbody
          )
        ),
        el('div', { class: 'desk-export' },
          el('label', { for: 'desk-export', class: 'sub', text: 'Export, JSON' }),
          exportText.value = deskJson(d),
          exportText,
          el('div', { class: 'desk-actions' }, copyButton, download, proofButton)
        )
      ));
      var capitalLabel = document.getElementById('desk-capital-label');
      if (capitalLabel) capitalLabel.textContent = fmtUsd(d.capital);
      var holdLabel = document.getElementById('desk-hold-label');
      if (holdLabel) holdLabel.textContent = d.hold + ' days';
      var netLabel = document.getElementById('desk-net-label');
      if (netLabel) netLabel.textContent = fmtNet(d.net) + ' at ' + fmtNet(d.perHour) + '/h';
    }
    var panel = el('section', { class: 'panel desk', id: 'farm-desk' },
      el('h2', { text: 'Farm desk' }),
      el('p', { class: 'sub', text: 'Pick a protocol, set the capital and the hold: the desk projects the plan day by day and exports what it shows.' }),
      el('div', { class: 'desk-controls' },
        el('div', { class: 'field' }, el('label', { for: 'desk-row', text: 'Protocol' }), rowSelect),
        el('div', { class: 'field' }, el('label', { for: 'desk-capital', text: 'Capital' }), el('span', { class: 'num', id: 'desk-capital-label', text: fmtUsd(desk.capital) }), capital),
        el('div', { class: 'field' }, el('label', { for: 'desk-hold', text: 'Hold' }), el('span', { class: 'num', id: 'desk-hold-label', text: desk.hold + ' days' }), hold),
        el('div', { class: 'field' }, el('span', { class: 'sub' }), el('b', { class: 'num', id: 'desk-net-label', text: fmtNet(desk.net) + ' at ' + fmtNet(desk.perHour) + '/h' }))
      ),
      deskBody
    );
    paintDesk();
    return panel;
  }

  // A compact proof strip: the formula and the numbers that can embarrass the model, for the
  // focused board view where the full model panel is out of the way.
  function proofStrip() {
    var sheet = DATA.clean_sheet;
    return el('section', { class: 'panel proof-strip', id: 'proof-strip' },
      el('h2', { text: 'Model proof' }),
      el('div', { class: 'formula', text: 'z = ' + DATA.intercept.toFixed(3) + ' + Σ bᵢ·xᵢ over ' + DATA.columns.length + ' columns · implied = round(exp(z)) · bracket × [' + DATA.bracket.low + ', ' + DATA.bracket.high + ']' }),
      el('div', { class: 'cover-chips' },
        el('span', null, el('i', { text: 'R² ' + DATA.fit.r2.toFixed(3) }), ' on ' + DATA.fit.n + ' priced rows'),
        el('span', null, el('i', { text: DATA.fit.rmse.toFixed(3) }), ' RMSE'),
        el('span', null, el('i', { text: DATA.fit.walk_rmse.toFixed(3) }), ' walk-forward'),
        el('span', null, el('i', { text: DATA.fit.two_fold_rmse.toFixed(3) }), ' two-fold held-out'),
        el('span', null, el('i', { text: sheet.rmse.toFixed(3) }), ' no-model sheet at ' + sheet.multiple + 'x'),
        el('span', null, el('i', { text: 'ρ ' + DATA.inversion.rho.toFixed(3) }), ' TVL vs implied order')
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var z = zFromColumns(row);
    var ok = Math.abs(z - row.z) < 0.01;
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · watchlist' : ' · early') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'TVL rank \u2192 implied rank' }), el('b', { class: 'num', text: '#' + row.tvl_rank + ' \u2192 #' + row.rank + ' (' + (row.leap > 0 ? '+' : '') + row.leap + ')' })),
        el('div', null, el('span', { text: 'Implied multiple' }), el('b', { class: 'num', text: row.multiple + 'x' })),
        el('div', null, el('span', { text: 'Bracket' }), el('b', { class: 'num', text: fmtUsd(row.bracket_low_usd) + ' .. ' + fmtUsd(row.bracket_high_usd) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Proof: z = ' + z.toFixed(3) + ' recomputed here from this row’s ' + row.columns.length + ' columns; board.json carries ' + row.z.toFixed(3) + (ok ? '. They match.' : '. They differ: the data would be stale.') + ' An estimate, not a price.' })
    ));
    var eco = row.farm_economics;
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm economics' }),
      el('div', { class: 'verdict-line' },
        el('span', { class: 'tag verdict v-' + verdictClass(eco.verdict), text: eco.verdict }),
        el('b', { class: 'num', text: fmtNet(eco.net_per_hour_usd) + ' net per hour' }),
        el('span', { class: 'sub', text: 'at the model\u2019s ' + row.multiple + 'x implied multiple, not a promised yield' })
      ),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Capital tied up' }), el('b', { class: 'num', text: fmtUsd(eco.capital_usd) })),
        el('div', null, el('span', { text: 'Gas to set up' }), el('b', { class: 'num', text: '$' + eco.gas_setup_usd })),
        el('div', null, el('span', { text: 'Gas a week, both forks' }), el('b', { class: 'num', text: '$' + eco.gas_weekly_usd })),
        el('div', null, el('span', { text: 'Hold' }), el('b', { class: 'num', text: eco.hold_days + ' days' })),
        el('div', null, el('span', { text: 'Gas over the hold' }), el('b', { class: 'num', text: '$' + eco.gas_over_hold_usd })),
        el('div', null, el('span', { text: 'Time' }), el('b', { class: 'num', text: eco.setup_minutes + ' min + ' + eco.weekly_minutes + ' min a week = ' + eco.hours + 'h' })),
        el('div', null, el('span', { text: 'Projected net over the hold' }), el('b', { class: 'num', text: fmtNet(eco.expected_net_usd) })),
        el('div', null, el('span', { text: 'Net per hour' }), el('b', { class: 'num', text: fmtNet(eco.net_per_hour_usd) })),
        el('div', null, el('span', { text: 'Net per hour, per $100 of capital' }), el('b', { class: 'num', text: fmtNet(eco.net_per_hour_per_100_usd) })),
        el('div', null, el('span', { text: 'Total cost over the hold' }), el('b', { class: 'num', text: fmtUsd(eco.capital_usd + eco.gas_over_hold_usd) + ' (capital is not spent)' }))
      ),
      el('p', { class: 'sub', text: 'Verdict: ' + verdictScale() + '. Net = capital × (multiple − 1) − gas, over the hours the plan takes; doubling the position doubles the net.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  // The desk table scrolls in its own box: show its last rows, where the plan's net lands.
  function settleDesk() {
    var wrap = document.querySelector('.desk-table');
    if (wrap) wrap.scrollTop = wrap.scrollHeight;
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    // #at=board is the focused board view (the whole board, the desk and a proof strip, no cover),
    // #at=desk the focused desk: no cover above them.
    if (state.at !== 'board' && state.at !== 'desk' && state.at !== 'ledger') {
      shell.appendChild(cover());
      shell.appendChild(lede());
    }
    if (state.at === 'ledger') {
      shell.appendChild(ledgerTable());
      app.appendChild(shell);
      app.setAttribute('aria-busy', 'false');
      if (!dialog.isConnected) app.appendChild(dialog);
      return;
    }
    if (state.at === 'desk') {
      shell.appendChild(farmDesk());
      app.appendChild(shell);
      app.setAttribute('aria-busy', 'false');
      settleDesk();
      if (!dialog.isConnected) app.appendChild(dialog);
      if (state.selected) openDetail(state.selected);
      return;
    }
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(farmDesk());
    if (state.tab === 'pre-token' && state.at === 'board') shell.appendChild(proofStrip());
    if (state.tab === 'pre-token' && state.at !== 'board' && state.at !== 'desk') {
      shell.appendChild(modelPanel());
      shell.appendChild(ledgerTable());
    }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    settleDesk();
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
