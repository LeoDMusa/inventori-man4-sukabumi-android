'use strict';

// ============================================================================
// Tampilan Layar Mobile Android: Beranda, Aset, Barang, Tempat, Lainnya,
// Peminjam, Riwayat, Ekspor & Kirim
// ============================================================================

function assetMatches(item, status) {
  if (!status) return true;
  if (status === 'available') return available(item) > 0;
  if (status === 'loaned') return item.loaned > 0;
  if (status === 'light') return item.light > 0;
  if (status === 'heavy') return item.heavy > 0;
  if (status === 'lost') return item.lost > 0;
  if (status === 'zero') return available(item) === 0;
  return true;
}

function availabilityMatches(item, status) {
  return !status || (status === 'yes') === (available(item) > 0);
}

function stockMatches(item, status) {
  return !status || (status === 'available' && available(item) > 0) ||
    (status === 'zero' && available(item) === 0);
}

function historyVisible(record) {
  return !['person_add', 'person_edit'].includes(record.type);
}

function historyPeopleOptions() {
  const people = new Map();
  for (const record of state.history) {
    if (record.personId) people.set(record.personId, record.person);
  }
  for (const person of activePeople()) people.set(person.id, person.name);
  return [...people].sort((a, b) => collate(a[1], b[1]));
}

function shiftDay(day, offset) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function periodBounds(period, today = dateKey(now())) {
  if (period === 'today') return [today, today];
  if (period === 'week') {
    const day = new Date(today + 'T00:00:00Z').getUTCDay();
    const monday = shiftDay(today, -((day + 6) % 7));
    return [monday, shiftDay(monday, 6)];
  }
  if (period === 'month') {
    const start = today.slice(0, 7) + '-01';
    const end = new Date(start + 'T00:00:00Z');
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    return [start, end.toISOString().slice(0, 10)];
  }
  if (period === 'year') return [today.slice(0, 4) + '-01-01', today.slice(0, 4) + '-12-31'];
  return ['', ''];
}

function filteredHistory(criteria = filters) {
  const query = normalize((criteria.query ?? '').trim());
  const [from, to] = criteria.period === 'custom' ? [criteria.from, criteria.to] : periodBounds(criteria.period);
  return historicalRows().filter((record) => historyVisible(record) &&
    (!criteria.kind || record.kind === criteria.kind) &&
    (!criteria.type || record.type === criteria.type || record.tags.includes(criteria.type) ||
      (criteria.type === 'item_delete' && record.type === 'archive')) &&
    (!criteria.person || record.personId === criteria.person) &&
    (!criteria.category || record.category === criteria.category) &&
    (!criteria.location || record.location === criteria.location) &&
    (!from || record.day >= from) &&
    (!to || record.day <= to) &&
    match(query, record.name, historyPerson(record), record.category, record.location, record.note, typeLabel(record)));
}

function countdownMarkup(due) {
  return due ? '<span class="countdown" data-due="' + esc(due) + '"></span>' : '<span class="countdown neutral">Tanpa tenggat</span>';
}

function countdownParts(due, timestamp) {
  const end = Date.parse(due + 'T00:00:00+07:00') + DAY_MS;
  const distance = end - timestamp;
  if (distance <= 0) {
    const days = Math.floor(-distance / DAY_MS);
    return { tone: 'late', label: days ? 'Terlambat ' + number(days) + ' hari' : 'Lewat tenggat' };
  }
  const total = Math.ceil(distance / 1000);
  const days = Math.floor(total / 86400);
  const clock = [Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60]
    .map((value) => String(value).padStart(2, '0')).join(':');
  return { tone: distance <= DAY_MS ? 'soon' : 'active', label: (days ? number(days) + ' hari ' : '') + clock };
}

function updateCountdowns() {
  const instant = Date.now();
  for (const node of document.querySelectorAll('[data-due]')) {
    const { tone, label } = countdownParts(node.dataset.due, instant);
    if (node.textContent !== label) node.textContent = label;
    if (node.dataset.tone !== tone) node.dataset.tone = tone;
  }
}

function bindReturnBudget(limit) {
  const inputs = OUTCOMES.map(([key]) => editor.elements.namedItem(key)).filter(Boolean);
  const meter = $('return-budget');
  const count = (input) => Math.max(0, Math.trunc(Number(input.value) || 0));
  function refresh(changed) {
    if (changed && changed.value !== '') {
      const others = inputs.filter((input) => input !== changed).reduce((sum, input) => sum + count(input), 0);
      const allowed = Math.max(0, limit - others);
      const value = Math.min(allowed, count(changed));
      if (Number(changed.value) !== value) changed.value = String(value);
    }
    const total = inputs.reduce((sum, input) => sum + count(input), 0);
    const left = Math.max(0, limit - total);
    for (const input of inputs) input.max = String(left + count(input));
    const label = number(total) + ' dari ' + number(limit) + ' unit dialokasikan · Sisa ' + number(left);
    if (meter.textContent !== label) meter.textContent = label;
    meter.dataset.full = String(left === 0);
  }
  for (const input of inputs) input.addEventListener('input', () => refresh(input));
  refresh();
}

const badge = (label, tone = 'green') => '<span class="badge ' + tone + '">' + esc(label) + '</span>';
const statusBadge = (status) => badge(...requestStatuses[status]);
const typeLabel = (record) => record.type === 'item_delete' ? 'Hapus ' + kindLabel(record.kind).toLowerCase() :
  record.kind === 'place' && ['checkout', 'loan', 'return'].includes(record.type) ? (record.type === 'return' ? 'Pemakaian selesai' : 'Pemakaian tempat') :
  record.type === 'return' && !record.tags.includes('return')
  ? record.tags.map((tag) => TYPES[tag]).join(' / ') : TYPES[record.type];
const historyPerson = (record) => record.person ||
  (['damage_light', 'damage_heavy', 'lost', 'asset_repair', 'asset_found', 'archive', 'item_delete'].includes(record.type) ? 'Manual' : '');
const kindLabel = (kind) => ({ goods: 'Barang', asset: 'Aset', place: 'Tempat', people: 'Pegawai' })[kind] ?? '—';
const activePeople = () => [...state.people.values()].filter((person) => !person.deleted);
const personName = (id) => state.people.get(id)?.name || '—';
const sorted = (entries, field) => [...entries].sort((a, b) => collate(a[field], b[field]));
const activeItems = (kind) => [...state.items.values()].filter((item) => item.kind === kind && !item.archived);
const liveLoans = (kind) => [...state.loans.values()].reverse().filter((loan) => {
  const item = state.items.get(loan.itemId);
  return loan.remaining && item && item.kind !== 'goods' && (!kind || item.kind === kind);
});
const liveRequests = () => [...state.requests.values()].filter((request) => ['pending', 'approved'].includes(request.status));
const historicalRows = () => [...state.history].reverse();

function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function action(label, name, values = {}, style = 'secondary', glyph = '') {
  const attrs = Object.entries(values).map(([key, value]) => ' data-' + key + '="' + esc(value) + '"').join('');
  return '<button type="button" class="button ' + style + '" data-action="' + name + '"' + attrs + '>' +
    (glyph ? symbol(glyph) : '') + esc(label) + '</button>';
}

function pageButton(label, target, tab = 'list', style = 'secondary') {
  return '<button type="button" class="button ' + style + '" data-page="' + target + '" data-tab="' +
    tab + '">' + esc(label) + '</button>';
}

function options(entries, placeholder) {
  return (placeholder !== undefined ? '<option value="">' + esc(placeholder) + '</option>' : '') +
    entries.map(([value, label]) => '<option value="' + esc(value) + '">' + esc(label) + '</option>').join('');
}

function match(query, ...values) {
  return !query || values.some((value) => normalize(String(value ?? '')).includes(query));
}

function orderedRows(rows) {
  const selector = filters.order;
  if (!selector) return rows;
  const order = {
    oldest: (a, b) => a.at.localeCompare(b.at),
    due: (a, b) => (a.due || '9999-12-31').localeCompare(b.due || '9999-12-31'),
    'name-desc': (a, b) => collate(b.name, a.name),
    'available-desc': (a, b) => available(b) - available(a),
    'available-asc': (a, b) => available(a) - available(b)
  };
  if (selector === 'loans-desc') {
    const counts = new Map();
    for (const loan of liveLoans()) counts.set(loan.personId, (counts.get(loan.personId) || 0) + 1);
    return [...rows].sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0));
  }
  return order[selector] ? [...rows].sort(order[selector]) : rows;
}

function go(target, tab = 'list', initial = {}) {
  if (!Object.hasOwn(pageMeta, target)) return;
  if (target === 'goods' && tab === 'loans') tab = 'list';
  activePage = target;
  activeTab = tab;
  filters = { ...initial };
  page = 1;
  render();
  window.scrollTo(0, 0);
}

function updateChrome() {
  const [title, subtitle, navKey, showBack] = pageMeta[activePage] || pageMeta.home;
  $('app-title').textContent = title;
  $('app-subtitle').textContent = subtitle;
  $('app-back-btn').hidden = !showBack;
  $('storage-error').textContent = storageError;
  $('storage-error').hidden = !storageError;

  document.querySelectorAll('.bnav-item').forEach((btn) => {
    const active = btn.dataset.page === navKey;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  const fab = $('fab');
  if (activePage === 'asset') {
    fab.hidden = false;
    fab.dataset.action = activeTab === 'loans' ? 'loan' : 'item-add';
    fab.dataset.kind = 'asset';
    fab.setAttribute('aria-label', activeTab === 'loans' ? 'Catat peminjaman aset' : 'Tambah aset');
  } else if (activePage === 'goods') {
    fab.hidden = false;
    fab.dataset.action = activeTab === 'requests' ? 'request' : 'item-add';
    fab.dataset.kind = 'goods';
    fab.setAttribute('aria-label', activeTab === 'requests' ? 'Catat permintaan barang' : 'Tambah barang');
  } else if (activePage === 'place') {
    fab.hidden = false;
    fab.dataset.action = activeTab === 'loans' ? 'loan' : 'item-add';
    fab.dataset.kind = 'place';
    fab.setAttribute('aria-label', activeTab === 'loans' ? 'Catat pemakaian tempat' : 'Tambah tempat');
  } else if (activePage === 'people') {
    fab.hidden = false;
    fab.dataset.action = 'person-add';
    delete fab.dataset.kind;
    fab.setAttribute('aria-label', 'Tambah pegawai');
  } else {
    fab.hidden = true;
    delete fab.dataset.action;
    delete fab.dataset.kind;
  }
}

function render() {
  updateChrome();
  const root = $('page-root');
  if (activePage === 'home') {
    root.innerHTML = buildHomeHtml();
  } else if (activePage === 'more') {
    root.innerHTML = buildMoreHtml();
  } else if (activePage === 'export') {
    root.innerHTML = buildExportHtml();
  } else {
    root.innerHTML = buildListShellHtml();
    renderListContent();
  }
  updateCountdowns();
}

function buildHomeHtml() {
  const goods = activeItems('goods');
  const assets = activeItems('asset');
  const places = activeItems('place');
  const loans = liveLoans();
  const requests = liveRequests().length;
  const overdue = loans.filter((loan) => loan.due && loan.due < dateKey(now())).length;
  const recent = historicalRows().filter((record) => historyVisible(record) && record.type !== 'item_edit').slice(0, 5);

  const setupHtml = activePeople().length === 0 ? (
    '<div class="setup-card">' +
      symbol('users', 'metric-icon green') +
      '<div><strong>Daftarkan Pegawai</strong><p>Diperlukan untuk mencatat peminjaman &amp; penyerahan.</p></div>' +
      action('Tambah', 'person-add', {}, 'primary sm', 'plus') +
    '</div>'
  ) : '';

  const queueRows = [
    ...(requests ? [['Permintaan belum diserahkan', requests, 'goods', 'requests', 'clipboard', 'gold']] : []),
    ['Pinjaman aset aktif', liveLoans('asset').length, 'asset', 'loans', 'layers', 'blue'],
    ['Tempat sedang dipakai', places.filter((p) => p.loaned > 0).length, 'place', 'loans', 'school', 'blue']
  ];

  const lightSum = assets.reduce((s, a) => s + a.light, 0);
  const heavySum = assets.reduce((s, a) => s + a.heavy, 0);
  const lostSum = assets.reduce((s, a) => s + a.lost, 0);

  return (
    '<section class="hero-card">' +
      '<p class="hero-sub">Kelola aset, barang habis pakai, dan tempat madrasah secara offline.</p>' +
      '<div class="quick-actions">' +
        '<button type="button" class="quick-btn solid" data-action="item-add" data-kind="asset">' + symbol('plus') + 'Aset</button>' +
        '<button type="button" class="quick-btn" data-action="item-add" data-kind="goods">' + symbol('plus') + 'Barang</button>' +
        '<button type="button" class="quick-btn" data-action="item-add" data-kind="place">' + symbol('plus') + 'Tempat</button>' +
      '</div>' +
    '</section>' +
    setupHtml +
    '<div class="metrics-grid">' +
      '<button type="button" class="metric-card" data-page="asset">' +
        symbol('layers', 'metric-icon blue') +
        '<div><strong>' + number(assets.reduce((s, i) => s + available(i), 0)) + '</strong><span class="metric-label">Unit aset baik</span></div>' +
      '</button>' +
      '<button type="button" class="metric-card" data-page="goods">' +
        symbol('box', 'metric-icon green') +
        '<div><strong>' + number(goods.reduce((s, i) => s + available(i), 0)) + '</strong><span class="metric-label">Stok barang</span></div>' +
      '</button>' +
      '<button type="button" class="metric-card" data-page="place">' +
        symbol('school', 'metric-icon green') +
        '<div><strong>' + number(places.length) + '</strong><span class="metric-label">Tempat terdaftar</span></div>' +
      '</button>' +
      '<button type="button" class="metric-card" data-page="asset" data-tab="loans">' +
        symbol('clipboard', 'metric-icon gold') +
        '<div><strong>' + number(loans.length) + '</strong><span class="metric-label">Pinjaman aktif</span></div>' +
      '</button>' +
    '</div>' +
    '<section class="section-card">' +
      '<div class="section-head"><h2>Kondisi Aset</h2><button type="button" class="link-btn" data-page="asset">Lihat Aset</button></div>' +
      '<div class="cond-grid">' +
        '<div class="cond-box"><div class="cond-box-top"><span class="legend-dot light"></span>Rusak ringan</div><strong>' + number(lightSum) + '</strong></div>' +
        '<div class="cond-box"><div class="cond-box-top"><span class="legend-dot heavy"></span>Rusak berat</div><strong>' + number(heavySum) + '</strong></div>' +
        '<div class="cond-box"><div class="cond-box-top"><span class="legend-dot lost"></span>Hilang</div><strong>' + number(lostSum) + '</strong></div>' +
      '</div>' +
    '</section>' +
    '<section class="section-card">' +
      '<div class="section-head"><h2>Perlu Ditindaklanjuti</h2></div>' +
      '<div class="row-list">' +
        queueRows.map(([label, val, target, tab, glyph, tone]) =>
          '<button type="button" class="queue-row" data-page="' + target + '" data-tab="' + tab + '">' +
            symbol(glyph, 'metric-icon ' + tone) + '<span>' + esc(label) + '</span><strong>' + number(val) + '</strong>' +
          '</button>'
        ).join('') +
      '</div>' +
      (overdue ? '<p class="overdue-note">' + number(overdue) + ' pinjaman melewati batas pengembalian.</p>' : '') +
    '</section>' +
    '<section class="section-card">' +
      '<div class="section-head"><h2>Riwayat Terbaru</h2><button type="button" class="link-btn" data-page="history">Semua</button></div>' +
      (recent.length
        ? recent.map((record) =>
            '<div class="recent-row">' +
              '<div class="recent-main"><strong>' + esc(record.name || record.person) + '</strong>' +
              '<small>' + esc([record.person && record.name ? record.person : '', displayDate(record.at)].filter(Boolean).join(' · ')) + '</small></div>' +
              '<span class="badge neutral">' + esc(typeLabel(record)) + '</span>' +
            '</div>'
          ).join('')
        : '<p class="form-intro" style="margin:0">Belum ada aktivitas tercatat.</p>') +
    '</section>'
  );
}

function buildMoreHtml() {
  const peopleCount = activePeople().length;
  const historyCount = state.history.filter(historyVisible).length;
  return (
    '<div class="menu-group">' +
      '<button type="button" class="menu-row" data-page="people">' +
        symbol('users', 'metric-icon green') +
        '<div class="menu-row-text"><strong>Daftar Peminjam</strong><small>' + number(peopleCount) + ' pegawai terdaftar</small></div>' +
        symbol('chevronRight', 'menu-chevron') +
      '</button>' +
      '<button type="button" class="menu-row" data-page="history">' +
        symbol('clipboard', 'metric-icon blue') +
        '<div class="menu-row-text"><strong>Daftar Riwayat</strong><small>' + number(historyCount) + ' catatan transaksi</small></div>' +
        symbol('chevronRight', 'menu-chevron') +
      '</button>' +
    '</div>' +
    '<div class="menu-group">' +
      '<button type="button" class="menu-row" data-page="export">' +
        symbol('share', 'metric-icon green') +
        '<div class="menu-row-text"><strong>Ekspor &amp; Kirim Laporan</strong><small>Simpan Excel/PDF ke Download atau WhatsApp</small></div>' +
        symbol('chevronRight', 'menu-chevron') +
      '</button>' +
      '<button type="button" class="menu-row" data-action="import-excel">' +
        symbol('upload', 'metric-icon green') +
        '<div class="menu-row-text"><strong>Impor Data dari Excel</strong><small>Tambah data atau pulihkan Cadangan (.xlsx)</small></div>' +
        symbol('chevronRight', 'menu-chevron') +
      '</button>' +
      '<button type="button" class="menu-row" data-action="db-status">' +
        symbol('database', 'metric-icon green') +
        '<div class="menu-row-text"><strong>Database Lokal Offline</strong><small>' + esc(dbRuntime.engineLabel) + '</small></div>' +
        '<span class="badge green">Aktif</span>' +
      '</button>' +
    '</div>' +
    '<div class="menu-group">' +
      '<button type="button" class="menu-row danger-row" data-action="delete-all">' +
        symbol('trash', 'metric-icon red') +
        '<div class="menu-row-text"><strong>Hapus Semua Data</strong><small>Kosongkan seluruh data inventori di perangkat</small></div>' +
        symbol('chevronRight', 'menu-chevron') +
      '</button>' +
    '</div>'
  );
}

function buildExportHtml() {
  const scopes = [
    ['backup', 'Cadangan Lengkap'],
    ['asset', 'Daftar Aset'],
    ['goods', 'Daftar Barang'],
    ['place', 'Daftar Tempat'],
    ['people', 'Daftar Peminjam'],
    ['history', 'Daftar Riwayat']
  ];
  const isBackup = exportConfig.scope === 'backup';
  const currentFormat = isBackup ? 'xlsx' : exportConfig.format;
  const countLabel = isBackup
    ? number(events.length) + ' transaksi · semua lembar + data pemulihan'
    : number(exportRows(exportConfig.scope, exportConfig.criteria).length) + ' catatan siap diekspor';

  let extraFilterHtml = '';
  if (exportConfig.scope === 'history') {
    const p = exportConfig.criteria.period || '';
    extraFilterHtml =
      '<div class="section-card">' +
        '<p class="export-section-title">Periode Riwayat</p>' +
        '<div class="chip-bar" style="margin-bottom:0">' +
          PERIODS.map(([val, lbl]) =>
            '<button type="button" class="chip" data-action="export-period" data-value="' + val + '" aria-pressed="' + (p === val) + '">' + esc(lbl) + '</button>'
          ).join('') +
        '</div>' +
      '</div>';
  }

  return (
    '<div class="section-card">' +
      '<p class="export-section-title">Pilih Laporan</p>' +
      '<div class="export-pills">' +
        scopes.map(([key, label]) =>
          '<button type="button" class="export-pill" data-action="export-scope" data-value="' + key + '" aria-pressed="' + (exportConfig.scope === key) + '">' + esc(label) + '</button>'
        ).join('') +
      '</div>' +
    '</div>' +
    '<div class="section-card">' +
      '<p class="export-section-title">Format File</p>' +
      '<div class="format-toggle">' +
        '<button type="button" class="format-btn" data-action="export-format" data-value="xlsx" aria-pressed="' + (currentFormat === 'xlsx') + '">' + symbol('file') + 'Excel (.xlsx)</button>' +
        '<button type="button" class="format-btn" data-action="export-format" data-value="pdf" aria-pressed="' + (currentFormat === 'pdf') + '"' + (isBackup ? ' disabled' : '') + '>' + symbol('file') + 'PDF (.pdf)</button>' +
      '</div>' +
      (isBackup ? '<p class="form-intro" style="margin:8px 0 0">Cadangan Lengkap memakai format Excel (.xlsx) agar bisa langsung diimpor ke laptop TU.</p>' : '') +
      '<p class="return-budget" style="margin-top:10px">' + esc(countLabel) + '</p>' +
    '</div>' +
    extraFilterHtml +
    '<div class="info-box">' +
      symbol('folder') +
      '<div><strong>Folder tujuan di HP:</strong> <code>Download/InventoriMAN4</code>. File Excel Cadangan Lengkap dari HP bisa langsung dikirim via WhatsApp dan diimpor ke aplikasi laptop.</div>' +
    '</div>' +
    '<div class="export-cta-stack">' +
      '<button type="button" class="button dark full" data-action="export-download">' + symbol('download') + 'Simpan ke Folder Download</button>' +
      '<button type="button" class="button whatsapp full" data-action="export-whatsapp">' + symbol('whatsapp') + 'Kirim ke WhatsApp</button>' +
    '</div>'
  );
}

function buildListShellHtml() {
  const inventory = ['asset', 'goods', 'place'].includes(activePage);
  const goods = activePage === 'goods';
  const asset = activePage === 'asset';
  const place = activePage === 'place';
  const people = activePage === 'people';
  const history = activePage === 'history';

  let segHtml = '';
  if (inventory) {
    const secondKey = goods ? 'requests' : 'loans';
    const secondLabel = goods ? 'Permintaan' : place ? 'Pemakaian' : 'Peminjaman';
    const secondCount = goods ? liveRequests().length : liveLoans(activePage).length;
    segHtml =
      '<div class="seg-tabs">' +
        '<button type="button" class="seg-tab" data-page="' + activePage + '" data-tab="list" aria-pressed="' + (activeTab === 'list') + '">' +
          (goods ? 'Stok Barang' : 'Inventaris ' + kindLabel(activePage)) +
        '</button>' +
        '<button type="button" class="seg-tab" data-page="' + activePage + '" data-tab="' + secondKey + '" aria-pressed="' + (activeTab === secondKey) + '">' +
          secondLabel + (secondCount ? '<span class="tab-count">' + number(secondCount) + '</span>' : '') +
        '</button>' +
      '</div>';
  }

  let chipsHtml = '';
  let selectsHtml = '';

  if (history) {
    const p = filters.period ?? '';
    chipsHtml = '<div class="chip-bar">' + PERIODS.map(([val, lbl]) =>
      '<button type="button" class="chip" data-action="chip-filter" data-key="period" data-value="' + val + '" aria-pressed="' + (p === val) + '">' + esc(lbl) + '</button>'
    ).join('') + '</div>';
    selectsHtml = '<div class="filter-select-row">' +
      compactSelect('kind', 'Semua jenis', KIND_CHOICES) +
      compactSelect('type', 'Semua transaksi', HISTORY_CHOICES) +
      '</div>';
  } else if (inventory && activeTab === 'list') {
    const list = activeItems(activePage);
    const categories = [...new Set(list.map((i) => i.category))].sort(collate);
    if (asset) {
      const st = filters.assetStatus ?? '';
      chipsHtml = '<div class="chip-bar">' + [['', 'Semua'], ...ASSET_STATUS_CHOICES].map(([val, lbl]) =>
        '<button type="button" class="chip" data-action="chip-filter" data-key="assetStatus" data-value="' + val + '" aria-pressed="' + (st === val) + '">' + esc(lbl) + '</button>'
      ).join('') + '</div>';
      const locs = [...new Set(list.map((i) => itemLocation(state, i)).filter(Boolean))].sort(collate);
      if (categories.length || locs.length) {
        selectsHtml = '<div class="filter-select-row">' +
          compactSelect('category', 'Semua kategori', categories) +
          compactSelect('location', 'Semua lokasi', locs) +
          '</div>';
      }
    } else if (goods) {
      const st = filters.stock ?? '';
      chipsHtml = '<div class="chip-bar">' + [['', 'Semua'], ...STOCK_CHOICES].map(([val, lbl]) =>
        '<button type="button" class="chip" data-action="chip-filter" data-key="stock" data-value="' + val + '" aria-pressed="' + (st === val) + '">' + esc(lbl) + '</button>'
      ).join('') + '</div>';
      const locs = [...new Set(list.map((i) => i.location).filter(Boolean))].sort(collate);
      if (categories.length || locs.length) {
        selectsHtml = '<div class="filter-select-row">' +
          compactSelect('category', 'Semua kategori', categories) +
          compactSelect('location', 'Semua lokasi', locs) +
          '</div>';
      }
    } else if (place) {
      const av = filters.availability ?? '';
      chipsHtml = '<div class="chip-bar">' + [['', 'Semua'], ['yes', 'Tersedia'], ['no', 'Dipakai']].map(([val, lbl]) =>
        '<button type="button" class="chip" data-action="chip-filter" data-key="availability" data-value="' + val + '" aria-pressed="' + (av === val) + '">' + esc(lbl) + '</button>'
      ).join('') + '</div>';
      if (categories.length) {
        selectsHtml = '<div class="filter-select-row single">' + compactSelect('category', 'Semua kategori', categories) + '</div>';
      }
    }
  } else if (inventory && activeTab === 'loans') {
    const st = filters.status ?? 'active';
    chipsHtml = '<div class="chip-bar">' + [['active', 'Aktif'], ['overdue', 'Lewat batas'], ['closed', 'Selesai'], ['', 'Semua']].map(([val, lbl]) =>
      '<button type="button" class="chip" data-action="chip-filter" data-key="status" data-value="' + val + '" aria-pressed="' + (st === val) + '">' + esc(lbl) + '</button>'
    ).join('') + '</div>';
  } else if (inventory && activeTab === 'requests') {
    const st = filters.status ?? '';
    chipsHtml = '<div class="chip-bar">' + [['', 'Semua'], ['given', 'Diserahkan'], ['pending', 'Belum diserahkan'], ['cancelled', 'Dibatalkan']].map(([val, lbl]) =>
      '<button type="button" class="chip" data-action="chip-filter" data-key="status" data-value="' + val + '" aria-pressed="' + (st === val) + '">' + esc(lbl) + '</button>'
    ).join('') + '</div>';
  }

  const placeholder = people ? 'Cari nama, NIP, atau jabatan…'
    : history ? 'Cari nama, pegawai, atau transaksi…'
    : place ? (activeTab === 'list' ? 'Cari nama tempat atau kategori…' : 'Cari tempat atau pegawai…')
    : goods ? 'Cari barang habis pakai…'
    : 'Cari nama aset, kategori, atau lokasi…';

  return (
    segHtml +
    '<label class="search-box">' + symbol('search') +
      '<input type="search" data-filter="query" placeholder="' + esc(placeholder) + '" value="' + esc(filters.query || '') + '">' +
    '</label>' +
    chipsHtml +
    selectsHtml +
    '<div id="result-summary" class="result-bar"></div>' +
    '<div id="results"></div>' +
    '<div id="pagination" class="pagination" hidden></div>'
  );
}

function compactSelect(key, label, entries) {
  const converted = entries.map((e) => Array.isArray(e) ? e : [e, e]);
  const selected = filters[key] ?? '';
  return '<select class="compact-select" data-filter="' + key + '" aria-label="' + esc(label) + '">' +
    [['', label], ...converted].map(([v, t]) =>
      '<option value="' + esc(v) + '"' + (selected === v ? ' selected' : '') + '>' + esc(t) + '</option>'
    ).join('') + '</select>';
}

function getCurrentListRows() {
  const query = normalize((filters.query ?? '').trim());
  if (activePage === 'people') {
    return sorted(activePeople(), 'name').filter((p) => match(query, p.name, p.nip, p.role));
  }
  if (activePage === 'history') {
    return filteredHistory();
  }
  if (activeTab === 'loans') {
    const today = dateKey(now());
    const status = filters.status ?? 'active';
    return [...state.loans.values()].reverse().filter((loan) => {
      const item = state.items.get(loan.itemId);
      const validStatus = !status || (status === 'active' && loan.remaining) || (status === 'closed' && !loan.remaining) ||
        (status === 'overdue' && loan.remaining && loan.due && loan.due < today);
      return item && item.kind === activePage && validStatus && match(query, item.name, item.category, itemLocation(state, item), personName(loan.personId));
    });
  }
  if (activeTab === 'requests') {
    return [...state.requests.values()].reverse().filter((req) => {
      const item = state.items.get(req.itemId);
      return (!filters.status || req.status === filters.status) && match(query, item.name, item.location, personName(req.personId));
    });
  }
  const list = sorted(activeItems(activePage), 'name').filter((i) => !filters.category || i.category === filters.category);
  if (activePage === 'asset') {
    return list.filter((i) => assetMatches(i, filters.assetStatus) &&
      (!filters.location || filters.location === itemLocation(state, i)) &&
      match(query, i.name, i.category, itemLocation(state, i)));
  }
  if (activePage === 'place') {
    return list.filter((i) => availabilityMatches(i, filters.availability) && match(query, i.name, i.category));
  }
  return list.filter((i) => (!filters.location || i.location === filters.location) &&
    stockMatches(i, filters.stock) && match(query, i.name, i.category, i.location));
}

function renderCard(row) {
  if (activePage === 'people') {
    const activeCount = liveLoans().filter((l) => l.personId === row.id).length;
    return (
      '<article class="item-card">' +
        '<div class="person-card-head">' +
          '<div class="avatar-circle">' + esc(initialsOf(row.name)) + '</div>' +
          '<div class="item-card-info">' +
            '<div class="item-card-title">' + esc(row.name) + '</div>' +
            '<div class="item-card-sub">' + esc([row.nip || 'Tanpa NIP', row.role || ''].filter(Boolean).join(' · ')) + '</div>' +
          '</div>' +
          badge(activeCount ? number(activeCount) + ' Pinjaman' : 'Aktif', activeCount ? 'gold' : 'green') +
        '</div>' +
        '<div class="item-card-foot">' +
          '<div class="item-card-actions">' +
            action('Riwayat', 'person-history', { id: row.id }, 'secondary sm') +
            action('Detail', 'person-detail', { id: row.id }, 'primary sm') +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  if (activePage === 'history') {
    const tone = ['damage_heavy', 'lost', 'item_delete', 'person_delete'].includes(row.type) ? 'red'
      : ['damage_light', 'loan', 'checkout'].includes(row.type) ? 'gold'
      : ['asset_repair', 'asset_found', 'asset_move'].includes(row.type) ? 'blue' : 'green';
    return (
      '<article class="item-card">' +
        '<div class="item-card-top">' +
          '<div class="item-card-info">' +
            '<div class="item-card-title">' + esc(row.name || row.person || 'Transaksi') + '</div>' +
            '<div class="item-card-sub">' + esc([kindLabel(row.kind), historyPerson(row), row.amount !== null ? number(row.amount) + ' unit' : ''].filter(Boolean).join(' · ')) + '</div>' +
          '</div>' +
          badge(typeLabel(row), tone) +
        '</div>' +
        (row.note ? '<p class="item-card-note">' + esc(row.note) + '</p>' : '') +
        '<div class="item-card-foot"><small class="item-card-sub">' + displayDate(row.at) + ' · ' + localTime.format(new Date(row.at)) + ' WIB</small></div>' +
      '</article>'
    );
  }

  if (activeTab === 'loans') {
    const item = state.items.get(row.itemId);
    const isPlace = activePage === 'place';
    const condBadge = !isPlace && row.condition && row.condition !== 'good'
      ? badge('Pinjam: ' + (LOAN_CONDITIONS[row.condition] || row.condition), row.condition === 'heavy' ? 'red' : 'gold') : '';
    return (
      '<article class="item-card">' +
        '<div class="item-card-top">' +
          '<div class="item-card-info">' +
            '<div class="item-card-title">' + esc(item?.name || '—') + '</div>' +
            '<div class="item-card-sub">' + esc(personName(row.personId)) + ' · ' + displayDate(row.at) + '</div>' +
          '</div>' +
          (row.remaining
            ? badge(isPlace ? 'Dipakai' : number(row.remaining) + '/' + number(row.amount) + ' unit', 'gold')
            : badge('Selesai', 'green')) +
        '</div>' +
        '<div class="pill-row">' +
          (row.remaining ? countdownMarkup(row.due) : badge('Selesai', 'neutral')) +
          condBadge +
        '</div>' +
        '<div class="item-card-foot">' +
          '<small class="item-card-sub">' + (row.due ? (isPlace ? 'Batas: ' : 'Kembali: ') + displayDate(row.due) : 'Tanpa tenggat') + '</small>' +
          '<div class="item-card-actions">' +
            action(row.remaining ? (isPlace ? 'Akhiri' : 'Kembalikan') : 'Detail', 'loan-detail', { id: row.id }, row.remaining ? 'primary sm' : 'secondary sm') +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  if (activeTab === 'requests') {
    const item = state.items.get(row.itemId);
    return (
      '<article class="item-card">' +
        '<div class="item-card-top">' +
          '<div class="item-card-info">' +
            '<div class="item-card-title">' + esc(item?.name || '—') + '</div>' +
            '<div class="item-card-sub">' + esc(personName(row.personId)) + ' · ' + number(row.amount) + ' unit · ' + displayDate(row.at) + '</div>' +
          '</div>' +
          statusBadge(row.status) +
        '</div>' +
        '<div class="item-card-foot">' +
          '<div class="item-card-actions">' +
            action('Detail', 'request-detail', { id: row.id }, 'secondary sm') +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  if (activePage === 'asset') {
    const loc = itemLocation(state, row);
    const avail = available(row);
    const damaged = row.light + row.heavy;
    return (
      '<article class="item-card">' +
        '<div class="item-card-top">' +
          '<div class="item-card-info">' +
            '<div class="item-card-title">' + esc(row.name) + '</div>' +
            '<div class="item-card-sub">' + esc(row.category) + ' · ' + esc(loc || 'Tanpa lokasi') + '</div>' +
          '</div>' +
          badge('Total ' + number(row.total), 'neutral') +
        '</div>' +
        '<div class="pill-row">' +
          badge(number(avail) + ' Baik', avail > 0 ? 'green' : 'neutral') +
          (row.loaned > 0 ? badge(number(row.loaned) + ' Dipinjam', 'blue') : '') +
          (row.light > 0 ? badge(number(row.light) + ' Rusak ringan', 'gold') : '') +
          (row.heavy > 0 ? badge(number(row.heavy) + ' Rusak berat', 'red') : '') +
          (row.lost > 0 ? badge(number(row.lost) + ' Hilang', 'red') : '') +
        '</div>' +
        '<div class="item-card-foot">' +
          '<div class="item-card-actions">' +
            (borrowableUnits(row) > 0 ? action('Pinjamkan', 'loan', { id: row.id, kind: 'asset' }, 'secondary sm') : '') +
            (damaged > 0 ? action('Perbaiki', 'asset-repair', { id: row.id, kind: 'asset' }, 'secondary sm') : '') +
            (row.lost > 0 ? action('Ditemukan', 'asset-found', { id: row.id, kind: 'asset' }, 'secondary sm') : '') +
            action('Kelola', 'item-detail', { id: row.id }, 'primary sm') +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  if (activePage === 'goods') {
    const avail = available(row);
    return (
      '<article class="item-card">' +
        '<div class="item-card-top">' +
          '<div class="item-card-info">' +
            '<div class="item-card-title">' + esc(row.name) + '</div>' +
            '<div class="item-card-sub">' + esc(row.category) + ' · ' + esc(row.location) + '</div>' +
          '</div>' +
          badge(number(avail) + ' Tersedia', avail > 0 ? 'green' : 'red') +
        '</div>' +
        '<div class="pill-row">' +
          badge(number(row.given) + ' Diserahkan', 'neutral') +
        '</div>' +
        '<div class="item-card-foot">' +
          '<div class="item-card-actions">' +
            (avail > 0 ? action('Minta', 'request', { id: row.id, kind: 'goods' }, 'secondary sm') : '') +
            action('Kelola', 'item-detail', { id: row.id }, 'primary sm') +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  // place
  const avail = available(row) > 0;
  return (
    '<article class="item-card">' +
      '<div class="item-card-top">' +
        '<div class="item-card-info">' +
          '<div class="item-card-title">' + esc(row.name) + '</div>' +
          '<div class="item-card-sub">' + esc(row.category) + '</div>' +
        '</div>' +
        badge(avail ? 'Tersedia' : 'Dipakai', avail ? 'green' : 'gold') +
      '</div>' +
      '<div class="item-card-foot">' +
        '<div class="item-card-actions">' +
          (avail ? action('Gunakan', 'loan', { id: row.id, kind: 'place' }, 'secondary sm') : '') +
          action('Kelola', 'item-detail', { id: row.id }, 'primary sm') +
        '</div>' +
      '</div>' +
    '</article>'
  );
}

function emptyListingHtml(activeFilters) {
  if (activeFilters) {
    return '<div class="empty-card">' + symbol('search', 'metric-icon green') +
      '<strong>Tidak ada hasil</strong><p>Coba kata kunci lain atau atur ulang filter.</p>' +
      action('Atur Ulang Filter', 'reset-filters', {}, 'secondary sm') + '</div>';
  }
  const title = activePage === 'history' ? 'Belum ada riwayat transaksi'
    : activePage === 'people' ? 'Belum ada pegawai terdaftar'
    : activeTab === 'loans' ? 'Belum ada data peminjaman'
    : activeTab === 'requests' ? 'Belum ada permintaan barang'
    : 'Belum ada ' + kindLabel(activePage).toLowerCase() + ' terdaftar';
  const desc = activePage === 'history' ? 'Seluruh aktivitas inventori akan tercatat otomatis di sini.'
    : 'Ketuk tombol + hijau di pojok kanan bawah untuk menambahkan data baru.';
  return '<div class="empty-card">' + symbol(activePage === 'people' ? 'users' : 'box', 'metric-icon green') +
    '<strong>' + esc(title) + '</strong><p>' + esc(desc) + '</p></div>';
}

function renderListContent() {
  const rows = orderedRows(getCurrentListRows());
  const activeFilters = Object.entries(filters).filter(([k, v]) => {
    if (k === 'order') return false;
    if (activeTab === 'loans' && k === 'status' && v === 'active') return false;
    return String(v ?? '').trim() !== '';
  }).length;

  $('result-summary').innerHTML =
    '<span>' + number(rows.length) + ' data ditampilkan</span>' +
    (activeFilters ? action('Reset', 'reset-filters', {}, 'text-button') : '');

  const maxPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  page = Math.max(1, Math.min(page, maxPage));
  const start = (page - 1) * PAGE_SIZE;

  $('results').innerHTML = rows.length
    ? '<div class="card-list">' + rows.slice(start, start + PAGE_SIZE).map(renderCard).join('') + '</div>'
    : emptyListingHtml(activeFilters);

  const pag = $('pagination');
  pag.hidden = maxPage <= 1;
  pag.innerHTML = maxPage > 1
    ? '<span>Hal ' + number(page) + ' / ' + number(maxPage) + '</span><div>' +
      (page > 1 ? action('Sebelumnya', 'previous', {}, 'secondary sm') : '') +
      (page < maxPage ? action('Berikutnya', 'next', {}, 'secondary sm') : '') + '</div>'
    : '';
  updateCountdowns();
}
