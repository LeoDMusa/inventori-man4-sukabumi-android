'use strict';

// ============================================================================
// Formulir Bottom-Sheet, Detail Aset/Barang/Tempat/Peminjam/Pinjaman & Unduh
// ============================================================================

function summary(rows) {
  return '<dl class="detail-summary">' + rows.map(([label, value]) =>
    '<div><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>').join('') + '</dl>';
}

function detailActions(buttons) {
  return '<div class="detail-actions">' + buttons.filter(Boolean).join('') + '</div>';
}

function field(label, name, { type = 'text', value = '', max = 120, min, required = false, entries, placeholder, suggestions } = {}) {
  const rules = ' name="' + name + '"' + (required ? ' required' : '');
  let control;
  const listId = suggestions?.length ? 'suggest-' + name : '';
  if (entries) {
    const choices = placeholder !== undefined ? [['', placeholder], ...entries] : entries;
    control = '<select' + rules + '>' + choices.map(([key, text]) =>
      '<option value="' + esc(key) + '"' + (key === value ? ' selected' : '') + '>' + esc(text) + '</option>').join('') + '</select>';
  } else if (type === 'textarea') {
    control = '<textarea' + rules + ' rows="3" maxlength="' + max + '">' + esc(value) + '</textarea>';
  } else {
    const limits = type === 'number' || type === 'date'
      ? ' min="' + esc(min ?? (type === 'date' ? '1900-01-01' : 1)) + '" max="' + esc(max) + '"'
      : ' maxlength="' + max + '"';
    const inputMode = type === 'number' ? ' inputmode="numeric"' : '';
    control = '<input type="' + type + '"' + rules + limits + inputMode + (listId ? ' list="' + listId + '" autocomplete="off"' : '') +
      ' value="' + esc(value) + '">';
  }
  const datalist = listId ? '<datalist id="' + listId + '">' + options(suggestions.map((s) => [s, s])) + '</datalist>' : '';
  return '<label>' + esc(label) + control + datalist + '</label>';
}

function formGrid(parts) {
  return '<div class="form-grid">' + parts.join('') + '</div>';
}

function noteField(label = 'Catatan', required = false, value = '') {
  return field(label, 'note', { type: 'textarea', required, max: 1200, value });
}

function amountField(label = 'Jumlah unit', value = '1', max = MAX_QUANTITY, min = 1) {
  return field(label, 'quantity', { type: 'number', required: true, max, min, value });
}

function bindQuantityLimit(input, getLimit, hintEl = null, labelPrefix = 'Tersedia') {
  function sync(clampEmpty = false) {
    const max = Math.max(0, Math.trunc(Number(getLimit()) || 0));
    input.min = max > 0 ? '1' : '0';
    input.max = String(max);
    input.disabled = max <= 0;
    if (max <= 0) {
      input.value = '0';
      if (hintEl) {
        hintEl.textContent = 'Pilih data dengan stok tersedia terlebih dahulu.';
        hintEl.dataset.full = 'false';
      }
      return;
    }
    const raw = input.value;
    if (raw !== '' || clampEmpty) {
      let val = Math.trunc(Number(raw) || 0);
      if (val > max) val = max;
      if (clampEmpty && val < 1) val = 1;
      if (val >= 1 && String(val) !== raw) input.value = String(val);
    }
    if (hintEl) {
      hintEl.textContent = labelPrefix + ': ' + number(max) + ' unit (maksimal ' + number(max) + ')';
      hintEl.dataset.full = String(Number(input.value) >= max);
    }
  }
  input.addEventListener('input', () => sync(false));
  input.addEventListener('change', () => sync(true));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowUp') {
      const max = Math.max(0, Math.trunc(Number(getLimit()) || 0));
      if (Number(input.value) >= max) event.preventDefault();
    }
  });
  return sync;
}

function openDialog(title, content, onSubmit = null, submitLabel = 'Simpan', dangerous = false) {
  $('dialog-title').textContent = title;
  $('dialog-body').innerHTML = content;
  $('form-error').hidden = true;
  submitDialog = onSubmit;
  $('dialog-actions').innerHTML = '<div>' + action(onSubmit ? 'Batal' : 'Tutup', 'close') +
    (onSubmit ? '<button id="form-submit" type="submit" class="button ' +
      (dangerous ? 'danger solid' : 'primary') + '">' + esc(submitLabel) + '</button>' : '') + '</div>';
  if (!dialog.open) dialog.showModal();
  $('dialog-body').scrollTop = 0;
}

function formError(error) {
  $('form-error').textContent = error.message;
  $('form-error').hidden = false;
}

function register(title, parts, type, map, { label = 'Simpan', intro = '', dangerous = false, target, extraBody = '' } = {}) {
  openDialog(title, (intro ? '<p class="form-intro">' + esc(intro) + '</p>' : '') + formGrid(parts) + extraBody,
    async (fields) => {
      await save(type, map(fields));
      if (target) go(...target);
      else render();
      notify('Tersimpan · ' + TYPES[type]);
    }, label, dangerous);
}

function itemEditor(kind, item) {
  const goods = kind === 'goods';
  const asset = kind === 'asset';
  const categories = goods ? [] : [...new Map([...activeItems('goods'), ...activeItems('asset'), ...activeItems('place')]
    .map((entry) => [normalize(entry.category), entry.category])).values()].sort(collate);
  const placeSuggestions = asset ? sorted(activeItems('place'), 'name').map((place) => place.name) : [];
  const fields = [
    field('Nama ' + kindLabel(kind).toLowerCase(), 'name', { value: item?.name, required: true }),
    field('Kategori', 'category', { value: item?.category, max: 80, required: true, suggestions: categories })
  ];
  if (goods) {
    fields.push(field('Lokasi', 'location', { value: item?.location, max: 100, required: true }));
    if (!item) fields.push(amountField('Jumlah unit awal'));
  }
  if (asset) {
    fields.push(field('Lokasi aset', 'location', {
      value: item ? itemLocation(state, item) : '',
      max: 100,
      required: false,
      suggestions: placeSuggestions
    }));
    if (!item) fields.push(amountField('Jumlah unit awal'));
  }
  fields.push(noteField('Catatan', false, item?.note));
  const intro = asset
    ? (placeSuggestions.length ? 'Lokasi aset boleh dikosongkan, diketik bebas, atau dipilih dari Daftar Tempat.' : 'Lokasi aset boleh dikosongkan atau diketik langsung.')
    : (categories.length ? 'Pilih kategori yang ada atau ketik kategori baru.' : '');
  register((item ? 'Ubah ' : 'Tambah ') + kindLabel(kind), fields, item ? 'item_edit' : 'item_add',
    ({ quantity: count, ...value }) => item ? { itemId: item.id, fields: value }
      : { kind: itemEventKind(kind), fields: value, quantity: (goods || asset) ? Number(count) : 1 },
    { target: item ? undefined : [kind], intro });
}

function showItem(id) {
  const item = itemRef(state, id);
  const { kind } = item;
  const canUse = available(item) > 0;
  const canBorrowAsset = kind === 'asset' && borrowableUnits(item) > 0;
  const rows = [['Kategori', item.category], ['Tanggal perolehan', displayDate(item.date)]];
  if (kind === 'goods') {
    rows.push(
      ['Lokasi', item.location],
      ['Unit tersedia', number(available(item))],
      ['Sudah diserahkan', number(item.given)]
    );
  } else if (kind === 'asset') {
    rows.push(
      ['Lokasi', itemLocation(state, item) || '—'],
      ['Total unit', number(item.total)],
      ['Tersedia (baik)', number(available(item))],
      ['Sedang dipinjam', number(item.loaned)],
      ['Rusak ringan', number(item.light)],
      ['Rusak berat', number(item.heavy)],
      ['Hilang', number(item.lost)]
    );
  } else {
    const linkedAssets = activeItems('asset').filter(
      (asset) => asset.placeId === item.id || (itemLocation(state, asset) && normalize(itemLocation(state, asset)) === normalize(item.name))
    ).length;
    rows.push(
      ['Tersedia', canUse ? 'Ya' : 'Tidak'],
      ['Aset di tempat ini', number(linkedAssets)]
    );
  }
  const values = { id, kind };
  const buttons = [action('Ubah Data', 'item-edit', values)];
  if (kind === 'goods') {
    buttons.push(action('Tambah Stok', 'stock-add', values));
    if (canUse) buttons.push(action('Catat Permintaan', 'request', values, 'primary full-span'));
  } else if (kind === 'asset') {
    buttons.push(action('Tambah Unit', 'stock-add', values));
    if (canBorrowAsset) buttons.push(action('Pinjamkan', 'loan', values, 'primary'));
    if (canBorrowAsset) buttons.push(action('Rusak / Hilang', 'condition', values));
    if (item.light + item.heavy > 0) buttons.push(action('Perbaiki Aset', 'asset-repair', values));
    if (item.lost > 0) buttons.push(action('Tandai Ditemukan', 'asset-found', values));
    buttons.push(action('Pindah Lokasi', 'move-asset', values));
  } else if (canUse) {
    buttons.push(action('Gunakan Tempat', 'loan', values, 'primary'));
  }
  buttons.push(action('Hapus ' + kindLabel(kind), 'delete-item', values, 'danger full-span'));
  openDialog(item.name, summary(rows) + (item.note ? '<p class="data-line">' + esc(item.note) + '</p>' : '') + detailActions(buttons));
}

function moveAsset(id) {
  const item = itemRef(state, id);
  const currentLoc = itemLocation(state, item);
  const suggestions = sorted(activeItems('place'), 'name').map((place) => place.name);
  register('Pindahkan Lokasi Aset', [
    field('Lokasi tujuan', 'location', { value: '', max: 100, suggestions }),
    noteField()
  ], 'asset_move',
    ({ location, note }) => ({ itemId: id, location, note }), {
      label: 'Simpan Pemindahan',
      intro: item.name + ' · Lokasi saat ini: ' + (currentLoc || 'Tanpa lokasi')
    });
}

function staffEditor(person) {
  const title = person ? 'Ubah Data Pegawai' : 'Tambah Pegawai';
  register(title, [
    field('Nama pegawai', 'name', { value: person?.name, required: true }),
    field('NIP', 'nip', { value: person?.nip, max: 60 }),
    field('Jabatan', 'role', { value: person?.role, max: 100 })
  ], person ? 'person_edit' : 'person_add', (fields) => ({ personId: person?.id, fields }));
}

function showPerson(id) {
  const person = personRef(state, id);
  const loans = liveLoans().filter((loan) => loan.personId === id);
  openDialog(person.name, summary([
    ['NIP', person.nip || '—'], ['Jabatan', person.role || '—'], ['Pinjaman aktif', number(loans.length)],
    ['Permintaan terbuka', number(liveRequests().filter((request) => request.personId === id).length)]
  ]) + (loans.length ? '<div class="dialog-card-stack">' + loans.map((loan) => {
    const cond = loan.condition && loan.condition !== 'good' ? ' · ' + LOAN_CONDITIONS[loan.condition] : '';
    return '<div class="dialog-card"><h3>' + esc(state.items.get(loan.itemId).name) + '</h3><p>' + number(loan.remaining) +
      ' unit belum kembali' + esc(cond) + ' ' + countdownMarkup(loan.due) + '</p>' + action('Proses Kembali', 'loan-detail', { id: loan.id }, 'secondary sm') + '</div>';
  }).join('') + '</div>' : '') +
    detailActions([
      action('Ubah Data', 'person-edit', { id }),
      action('Lihat Riwayat', 'person-history', { id }),
      action('Hapus Pegawai', 'delete-person', { id }, 'danger full-span')
    ]));
  updateCountdowns();
}

function peopleField(optional = false) {
  return field(optional ? 'Pegawai terkait' : 'Pegawai', 'personId', {
    required: !optional,
    placeholder: optional ? 'Tanpa nama pegawai' : 'Pilih pegawai',
    entries: sorted(activePeople(), 'name').map((person) =>
      [person.id, person.name + (person.nip ? ' · ' + person.nip : '')])
  });
}

function assetBorrowLabel(item) {
  const parts = [];
  if (available(item) > 0) parts.push('Baik ' + number(available(item)));
  if (item.light > 0) parts.push('Rusak ringan ' + number(item.light));
  if (item.heavy > 0) parts.push('Rusak berat ' + number(item.heavy));
  const loc = itemLocation(state, item);
  return item.name + (loc ? ' · ' + loc : '') + ' · ' + parts.join(', ');
}

function assetConditionEntries(item) {
  if (!item) return [];
  const list = [];
  if (available(item) > 0) list.push(['good', 'Baik (' + number(available(item)) + ' unit)']);
  if (item.light > 0) list.push(['light', 'Rusak ringan (' + number(item.light) + ' unit)']);
  if (item.heavy > 0) list.push(['heavy', 'Rusak berat (' + number(item.heavy) + ' unit)']);
  return list;
}

function entryDialog(type, kind, selectedId) {
  const requesting = type === 'request';
  const goods = kind === 'goods';
  const asset = kind === 'asset';
  const place = kind === 'place';
  requireValue(requesting === goods, 'Pilih transaksi yang sesuai dengan jenis inventori.');
  const title = requesting ? 'Catat Permintaan Barang' : place ? 'Catat Pemakaian Tempat' : 'Catat Peminjaman Aset';
  const inventory = sorted(
    activeItems(kind).filter((item) => asset ? borrowableUnits(item) > 0 : available(item) > 0),
    'name'
  );
  if (!activePeople().length || !inventory.length) {
    const missing = !activePeople().length
      ? 'Tambahkan pegawai sebelum mencatat transaksi.'
      : asset
        ? 'Belum ada unit aset yang dapat dipinjam (unit hilang perlu ditandai ditemukan dahulu).'
        : 'Belum ada pilihan yang tersedia untuk transaksi ini.';
    return openDialog(title, '<p class="form-intro">' + esc(missing) + '</p>' +
      detailActions(!activePeople().length ? [pageButton('Buka Daftar Peminjam', 'people', 'list', 'primary full-span')] : [pageButton('Buka ' + pageNames[kind], kind, 'list', 'primary full-span')]));
  }
  const hasQuantity = goods || asset || (place && inventory.some((item) => available(item) > 1));
  const initialItem = (selectedId && inventory.find((item) => item.id === selectedId)) || null;
  const parts = [
    field(kindLabel(kind), 'itemId', {
      required: true,
      value: initialItem ? initialItem.id : '',
      placeholder: 'Pilih ' + kindLabel(kind).toLowerCase(),
      entries: inventory.map((item) => [
        item.id,
        goods
          ? item.name + ' · ' + item.location + ' · ' + number(available(item)) + ' tersedia'
          : asset
            ? assetBorrowLabel(item)
            : item.name + ' · ' + item.category
      ])
    }),
    peopleField()
  ];
  if (asset) {
    parts.push(field('Kondisi unit yang dipinjam', 'condition', {
      required: true,
      entries: initialItem ? assetConditionEntries(initialItem) : [],
      placeholder: initialItem ? undefined : 'Pilih aset dahulu'
    }));
  }
  if (hasQuantity) parts.push(amountField('Jumlah unit'));
  if (!requesting) parts.push(field(place ? 'Batas pemakaian' : 'Batas pengembalian', 'due', {
    type: 'date', min: dateKey(now()), max: '9999-12-31'
  }));
  parts.push(noteField());
  const extraBody = (goods || asset) ? '<output id="qty-budget" class="return-budget" aria-live="polite"></output>' : '';

  register(title, parts, requesting ? 'request_direct' : 'checkout', (values) => {
    if (!requesting && values.due) requireValue(values.due >= dateKey(now()), 'Pilih batas hari ini atau sesudahnya.');
    return { ...values, condition: asset ? (values.condition || 'good') : 'good', quantity: Number(values.quantity ?? 1) };
  }, {
    label: requesting ? 'Catat Penyerahan' : place ? 'Simpan Pemakaian' : 'Simpan Peminjaman',
    intro: requesting
      ? 'Simpan ketika barang diserahkan. Barang habis pakai tidak perlu dikembalikan.'
      : asset
        ? 'Unit baik maupun rusak ringan/berat dapat dipinjam. Batas pengembalian boleh dikosongkan.'
        : '',
    target: [kind, requesting ? 'requests' : 'loans'],
    extraBody
  });

  const selection = editor.elements.namedItem('itemId');
  if (initialItem) selection.value = initialItem.id;

  if (goods) {
    const amount = editor.elements.namedItem('quantity');
    const syncQty = bindQuantityLimit(
      amount,
      () => {
        const selected = state.items.get(selection.value);
        return selected ? available(selected) : 0;
      },
      $('qty-budget'),
      'Stok tersedia'
    );
    selection.addEventListener('change', () => syncQty(true));
    syncQty(true);
  } else if (asset) {
    const condSelect = editor.elements.namedItem('condition');
    const amount = editor.elements.namedItem('quantity');
    const syncQty = bindQuantityLimit(
      amount,
      () => {
        const selected = state.items.get(selection.value);
        return selected && condSelect.value ? availableByCondition(selected, condSelect.value) : 0;
      },
      $('qty-budget'),
      'Unit tersedia pada kondisi ini'
    );
    const syncConditions = () => {
      const selected = state.items.get(selection.value);
      const entries = assetConditionEntries(selected);
      const prev = condSelect.value;
      condSelect.innerHTML = entries.length ? options(entries) : options([], 'Pilih aset dahulu');
      if (entries.some(([key]) => key === prev)) condSelect.value = prev;
      else if (entries.length) condSelect.value = entries[0][0];
      condSelect.disabled = !entries.length;
      syncQty(true);
    };
    selection.addEventListener('change', syncConditions);
    condSelect.addEventListener('change', () => syncQty(true));
    syncConditions();
  } else if (place && hasQuantity) {
    const amount = editor.elements.namedItem('quantity');
    const setQuantity = () => {
      const selected = state.items.get(selection.value);
      const remaining = selected ? available(selected) : 0;
      amount.closest('label').hidden = remaining <= 1;
      amount.disabled = remaining <= 1;
      amount.max = String(Math.max(1, remaining));
      amount.value = '1';
    };
    selection.addEventListener('change', setQuantity);
    setQuantity();
  }
}

function showLoan(id) {
  const loan = state.loans.get(id);
  requireValue(loan, 'Transaksi tidak ditemukan.');
  const item = state.items.get(loan.itemId);
  const place = item.kind === 'place';
  const asset = item.kind === 'asset';
  const rows = [
    [kindLabel(item.kind), item.name], ['Pegawai', personName(loan.personId)],
    [place ? 'Dipakai sejak' : 'Dipinjam pada', displayDate(loan.at)],
    [place ? 'Batas pemakaian' : 'Batas pengembalian', displayDate(loan.due)]
  ];
  if (asset) rows.push(['Kondisi pinjam', LOAN_CONDITIONS[loan.condition || 'good'] || 'Baik']);
  if (asset || loan.amount > 1) rows.push(['Jumlah tercatat', number(loan.amount)], ['Belum kembali', number(loan.remaining)]);
  const related = state.history.filter((entry) => entry.reference === id && entry.type === 'return');
  const messages = related.map((entry) => '<p class="data-line">' + displayDate(entry.at) + ' · ' + esc(entry.note) + '</p>').join('');
  const contents = summary(rows) + (loan.note ? '<p class="data-line">' + esc(loan.note) + '</p>' : '') + messages;
  if (!loan.remaining) return openDialog(place ? 'Pemakaian Selesai' : 'Pinjaman Selesai', contents);
  const quantitative = (!place && loan.remaining > 1) || (place && loan.remaining > 1);
  const fields = quantitative
    ? (place ? [['good', 'Jumlah selesai']] : OUTCOMES).map(([key, title]) =>
      field(title, key, { type: 'number', min: 0, max: loan.remaining, value: place ? loan.remaining : '0' }))
    : place ? [] : [field('Hasil pengembalian', 'outcome', {
      entries: OUTCOMES.map(([key, label]) => [key, label]),
      value: loan.condition || 'good'
    })];
  openDialog(place ? 'Akhiri Pemakaian Tempat' : 'Proses Pengembalian', contents +
    (loan.due ? '<p class="return-deadline">Sisa waktu ' + countdownMarkup(loan.due) + '</p>' : '') +
    (quantitative ? '<p class="outcomes-label">Jumlah unit yang diproses</p><p id="return-budget" class="return-budget" aria-live="polite"></p>' : '') +
    formGrid([...fields, noteField()]), async (values) => {
    const outcomes = quantitative
      ? Object.fromEntries(OUTCOMES.map(([key]) => [key, Number(values[key] || 0)]))
      : { [place ? 'good' : values.outcome]: 1 };
    await save('return', { loanId: id, note: values.note, outcomes });
    render();
    notify(place ? 'Pemakaian selesai dicatat.' : 'Pengembalian tercatat.');
  }, place ? 'Simpan Akhir' : 'Simpan Pengembalian');
  if (quantitative) bindReturnBudget(loan.remaining);
  updateCountdowns();
}

function showRequest(id) {
  const request = state.requests.get(id);
  requireValue(request, 'Permintaan tidak ditemukan.');
  const item = state.items.get(request.itemId);
  const rows = [
    ['Barang', item.name], ['Pegawai', personName(request.personId)],
    ['Dicatat pada', displayDate(request.at)], ['Jumlah unit', number(request.amount)]
  ];
  if (request.actor) rows.push(['Pemberi keputusan', request.actor]);
  const buttons = [];
  if (['pending', 'approved'].includes(request.status)) {
    rows.push(['Stok tersedia', number(available(item))]);
    buttons.push(action('Serahkan', 'request-step', { id, type: 'fulfill_legacy' }, 'primary'),
      action('Batalkan', 'request-step', { id, type: 'cancel_legacy' }, 'danger'));
  }
  const notes = state.history.filter((record) => record.reference === id && record.note).map((record) =>
    '<p class="data-line">' + esc(TYPES[record.type] + ' · ' + record.note) + '</p>').join('');
  openDialog('Permintaan Barang', '<div class="status-header">' + statusBadge(request.status) + '</div>' +
    summary(rows) + notes + detailActions(buttons));
}

function requestStep(id, type) {
  const request = state.requests.get(id);
  requireValue(request, 'Permintaan tidak ditemukan.');
  const item = state.items.get(request.itemId);
  const cancelling = type === 'cancel_legacy';
  const title = cancelling ? 'Batalkan Permintaan' : 'Catat Penyerahan';
  const intro = cancelling ? 'Unit pada permintaan ini kembali ke stok tersedia.' : 'Unit yang diserahkan dicatat sebagai stok keluar.';
  register(title, [noteField(cancelling ? 'Alasan pembatalan' : 'Catatan', cancelling)], type,
    (values) => ({ ...values, requestId: id }), {
      label: cancelling ? 'Batalkan' : 'Simpan', dangerous: cancelling,
      intro: item.name + ' · ' + number(request.amount) + ' unit · ' + personName(request.personId) + '. ' + intro
    });
}

function stockForm(id) {
  const item = itemRef(state, id);
  const asset = item.kind === 'asset';
  register(asset ? 'Tambah Unit Aset' : 'Tambah Stok Barang', [amountField('Unit tambahan'), noteField()], 'stock_add',
    (values) => ({ itemId: id, quantity: Number(values.quantity), note: values.note }), {
      intro: item.name + ' · ' + number(available(item)) + ' unit tersedia (total ' + number(item.total) + ' unit).'
    });
}

function conditionForm(id) {
  const item = itemRef(state, id);
  requireValue(item.kind === 'asset', 'Pencatatan kerusakan/kehilangan hanya untuk aset.');
  const sourceEntries = assetConditionEntries(item);
  requireValue(sourceEntries.length > 0, 'Tidak ada unit aset yang dapat diubah kondisinya.');

  const targetChoicesFor = (src) => {
    const list = [];
    if (src === 'good') list.push(['damage_light', 'Rusak ringan']);
    if (src === 'good' || src === 'light') list.push(['damage_heavy', 'Rusak berat']);
    list.push(['lost', 'Hilang']);
    return list;
  };

  openDialog('Catat Aset Rusak / Hilang',
    '<p class="form-intro">' + esc(item.name) + ' · Baik ' + number(available(item)) +
    ' · Rusak ringan ' + number(item.light) + ' · Rusak berat ' + number(item.heavy) + '</p>' +
    formGrid([
      field('Dari kondisi', 'from', { required: true, entries: sourceEntries, value: sourceEntries[0][0] }),
      field('Ubah menjadi', 'type', { required: true, entries: targetChoicesFor(sourceEntries[0][0]) }),
      amountField('Jumlah unit', '1', availableByCondition(item, sourceEntries[0][0])),
      peopleField(true),
      noteField()
    ]) + '<output id="qty-budget" class="return-budget" aria-live="polite"></output>',
    async ({ from, type, quantity: count, ...values }) => {
      await save(type, { ...values, itemId: id, from, quantity: Number(count) });
      render();
      notify('Kondisi aset dicatat.');
    }, 'Simpan Kondisi');

  const fromSelect = editor.elements.namedItem('from');
  const typeSelect = editor.elements.namedItem('type');
  const amount = editor.elements.namedItem('quantity');
  const syncQty = bindQuantityLimit(
    amount,
    () => availableByCondition(item, fromSelect.value),
    $('qty-budget'),
    'Unit pada kondisi asal'
  );
  fromSelect.addEventListener('change', () => {
    const nextTargets = targetChoicesFor(fromSelect.value);
    typeSelect.innerHTML = options(nextTargets);
    typeSelect.value = nextTargets[0][0];
    syncQty(true);
  });
  syncQty(true);
}

function repairForm(id) {
  const item = itemRef(state, id);
  requireValue(item.kind === 'asset', 'Perbaikan hanya tersedia untuk aset.');
  const damagedEntries = [];
  if (item.light > 0) damagedEntries.push(['light', 'Rusak ringan (' + number(item.light) + ' unit)']);
  if (item.heavy > 0) damagedEntries.push(['heavy', 'Rusak berat (' + number(item.heavy) + ' unit)']);
  requireValue(damagedEntries.length > 0, 'Tidak ada unit aset yang rusak.');

  openDialog('Perbaiki Aset',
    '<p class="form-intro">' + esc(item.name) + ' · Unit yang diperbaiki kembali ke stok tersedia (baik).</p>' +
    formGrid([
      field('Kondisi yang diperbaiki', 'from', { required: true, entries: damagedEntries, value: damagedEntries[0][0] }),
      amountField('Jumlah unit diperbaiki', '1', item[damagedEntries[0][0]]),
      peopleField(true),
      noteField('Catatan perbaikan')
    ]) + '<output id="qty-budget" class="return-budget" aria-live="polite"></output>',
    async ({ from, quantity: count, ...values }) => {
      await save('asset_repair', { ...values, itemId: id, from, quantity: Number(count) });
      render();
      notify('Perbaikan aset dicatat.');
    }, 'Simpan Perbaikan');

  const fromSelect = editor.elements.namedItem('from');
  const amount = editor.elements.namedItem('quantity');
  const syncQty = bindQuantityLimit(amount, () => item[fromSelect.value] || 0, $('qty-budget'), 'Unit rusak');
  fromSelect.addEventListener('change', () => syncQty(true));
  syncQty(true);
}

function foundForm(id) {
  const item = itemRef(state, id);
  requireValue(item.kind === 'asset' && item.lost > 0, 'Tidak ada unit aset yang tercatat hilang.');

  openDialog('Tandai Aset Ditemukan',
    '<p class="form-intro">' + esc(item.name) + ' · Tercatat hilang sebanyak ' + number(item.lost) + ' unit.</p>' +
    formGrid([
      amountField('Jumlah unit ditemukan', '1', item.lost),
      field('Kondisi saat ditemukan', 'condition', {
        required: true,
        entries: [
          ['good', 'Baik (siap digunakan)'],
          ['light', 'Rusak ringan'],
          ['heavy', 'Rusak berat']
        ],
        value: 'good'
      }),
      peopleField(true),
      noteField('Catatan penemuan')
    ]) + '<output id="qty-budget" class="return-budget" aria-live="polite"></output>',
    async ({ condition, quantity: count, ...values }) => {
      await save('asset_found', { ...values, itemId: id, condition, quantity: Number(count) });
      render();
      notify('Aset ditemukan kembali dicatat.');
    }, 'Simpan Penemuan');

  const amount = editor.elements.namedItem('quantity');
  const syncQty = bindQuantityLimit(amount, () => item.lost, $('qty-budget'), 'Unit tercatat hilang');
  syncQty(true);
}

function deleteRecord(id, person = false) {
  const record = person ? personRef(state, id) : itemRef(state, id);
  const label = 'Hapus ' + (person ? 'Pegawai' : kindLabel(record.kind));
  register(label + '?', [noteField('Alasan penghapusan')], person ? 'person_delete' : 'item_delete',
    (values) => ({ ...values, [person ? 'personId' : 'itemId']: id }), {
      label, dangerous: true,
      intro: '“' + record.name + '” dihapus dari daftar. Riwayat transaksi sebelumnya tetap tersimpan.'
    });
}

function download(name, type, contents) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
