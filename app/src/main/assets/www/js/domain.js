'use strict';

// ============================================================================
// Domain Model, Validasi & Event Sourcing (apply / replay / legacyEvents)
// ============================================================================

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function clean(value, name, max = 120, optional = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  requireValue(typeof value === 'string' && text.length <= max && (optional || text), name + ' tidak valid.');
  return text;
}

function quantity(value, min = 1) {
  requireValue(Number.isInteger(value) && value >= min && value <= MAX_QUANTITY,
    'Jumlah harus berupa bilangan bulat antara ' + min + ' dan 999.999.');
  return value;
}

function dateValue(value, label = 'Tanggal') {
  const date = clean(value, label, 10, true);
  if (!date) return '';
  const parsed = new Date(date + 'T00:00:00Z');
  requireValue(/^\d{4}-\d{2}-\d{2}$/.test(date) && date >= '1900-01-01' && !Number.isNaN(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === date, label + ' tidak valid.');
  return date;
}

function itemFields(raw, kind) {
  const item = {
    code: clean(raw.code ?? '', 'Kode', 60, true),
    name: clean(raw.name, 'Nama', 120),
    category: clean(raw.category, 'Kategori', 80),
    location: clean(raw.location ?? '', 'Lokasi', 100, kind !== 'goods'),
    date: dateValue(raw.date ?? '', 'Tanggal perolehan'),
    note: clean(raw.note ?? '', 'Catatan', 1200, true)
  };
  if (kind !== 'goods') {
    item.condition = raw.condition ?? 'Baik';
    requireValue(CONDITIONS.includes(item.condition), 'Kondisi aset tidak dikenal.');
  }
  return item;
}

function personFields(raw) {
  return {
    name: clean(raw.name, 'Nama pegawai'),
    nip: clean(raw.nip ?? '', 'NIP atau ID pegawai', 60, true),
    role: clean(raw.role ?? '', 'Jabatan', 100, true)
  };
}

function emptyState() {
  return { items: new Map(), people: new Map(), loans: new Map(), requests: new Map(), history: [], ids: new Set() };
}

function itemRef(state, id) {
  const item = state.items.get(id);
  requireValue(item && !item.archived, 'Data inventori tersebut sudah tidak tersedia di daftar.');
  return item;
}

function placeRef(state, id) {
  const place = state.items.get(id);
  requireValue(place?.kind === 'place' && !place.archived, 'Pilih tempat yang terdaftar.');
  return place;
}

function resolveOptionalPlace(state, placeId, locationText) {
  if (placeId) {
    const place = state.items.get(placeId);
    if (place?.kind === 'place' && !place.archived) {
      return { placeId: place.id, location: place.name };
    }
  }
  const loc = clean(locationText ?? '', 'Lokasi', 100, true);
  if (!loc) return { placeId: '', location: '' };
  const matches = [...state.items.values()].filter(
    (entry) => entry.kind === 'place' && !entry.archived && normalize(entry.name) === normalize(loc)
  );
  if (matches.length === 1) return { placeId: matches[0].id, location: matches[0].name };
  return { placeId: '', location: loc };
}

function itemEventKind(kind) {
  return kind === 'asset' ? 'equipment' : kind;
}

function itemLocation(state, item) {
  if (item.kind === 'asset') {
    const place = item.placeId ? state.items.get(item.placeId) : null;
    return (place && !place.archived ? place.name : '') || item.location || '';
  }
  return item.kind === 'goods' ? item.location : '';
}

function personRef(state, id, optional = false) {
  if (optional && !id) return null;
  const person = state.people.get(id);
  requireValue(person && !person.deleted, 'Pilih pegawai yang terdaftar.');
  return person;
}

function available(item) {
  return item.archived || (item.kind !== 'goods' && item.condition !== 'Baik')
    ? 0 : item.total - item.loaned - item.reserved - item.given - item.light - item.heavy - item.lost;
}

function borrowableUnits(item) {
  if (item.archived) return 0;
  if (item.kind === 'asset') return available(item) + item.light + item.heavy;
  return available(item);
}

function availableByCondition(item, condition = 'good') {
  if (item.archived) return 0;
  if (condition === 'light') return item.light;
  if (condition === 'heavy') return item.heavy;
  return available(item);
}

function takeAvailable(item, amount) {
  requireValue(amount <= available(item), 'Stok tersedia hanya ' + available(item) + ' unit.');
}

function validateUnique(records, field, value, id = '', predicate = () => true) {
  if (!value) return;
  requireValue(![...records.values()].some((entry) => entry.id !== id && predicate(entry) && normalize(entry[field]) === normalize(value)),
    (field === 'nip' ? 'NIP atau ID pegawai' : 'Kode dalam daftar ini') + ' sudah digunakan.');
}

function addHistory(state, event, item, person, amount, note = '', reference = '', tags = []) {
  state.history.push({
    id: event.id, at: event.at, day: dateKey(event.at), type: event.type, tags, reference,
    itemId: item?.id ?? '', name: item?.name ?? '', kind: item?.kind ?? (person ? 'people' : ''),
    category: item?.category ?? '', location: item ? itemLocation(state, item) : '',
    personId: person?.id ?? '', person: person?.name ?? '', amount, note
  });
}

function apply(state, event) {
  requireValue(event && typeof event === 'object' && Object.hasOwn(TYPES, event.type), 'Jenis transaksi tidak dikenal.');
  const id = clean(event.id, 'ID transaksi', 80);
  requireValue(!state.ids.has(id), 'ID transaksi ganda.');
  const at = clean(event.at, 'Waktu transaksi', 30);
  const timestamp = new Date(at);
  requireValue(!Number.isNaN(timestamp.valueOf()) && timestamp.toISOString() === at, 'Waktu transaksi tidak valid.');
  const note = clean(event.note ?? '', 'Catatan', 1200, true);
  const type = event.type;
  let item;
  let person;
  let amount = null;
  let detail = note;
  let reference = '';
  let tags = [];

  switch (type) {
    case 'item_add': {
      const kind = { goods: 'goods', asset: 'place', place: 'place', equipment: 'asset' }[event.kind];
      requireValue(['goods', 'place', 'asset'].includes(kind), 'Jenis inventori tidak dikenal.');
      const fields = itemFields(event.fields, kind);
      let placeId = '';
      if (kind === 'asset') {
        const resolved = resolveOptionalPlace(state, event.placeId, fields.location);
        placeId = resolved.placeId;
        fields.location = resolved.location;
      }
      validateUnique(state.items, 'code', fields.code, '', (entry) => entry.kind === kind && !entry.archived);
      fields.date ||= dateKey(at);
      amount = quantity(event.quantity);
      requireValue(event.kind !== 'place' || amount === 1, 'Satu entri mencatat satu tempat.');
      item = { id, kind, placeId, ...fields, total: amount, loaned: 0, reserved: 0, given: 0, light: 0, heavy: 0, lost: 0, archived: false };
      state.items.set(id, item);
      detail = fields.note;
      break;
    }
    case 'item_edit': {
      item = itemRef(state, event.itemId);
      const fields = itemFields({
        code: item.code, date: item.date, location: itemLocation(state, item), condition: item.condition, ...event.fields
      }, item.kind);
      fields.date ||= item.date;
      validateUnique(state.items, 'code', fields.code, item.id, (entry) => entry.kind === item.kind && !entry.archived);
      if (item.kind !== 'goods') {
        requireValue(fields.condition === item.condition || !item.loaned, 'Aset masih dipinjam. Selesaikan pengembalian dahulu.');
      }
      if (item.kind === 'asset') {
        const hasExplicitLocation = event.fields && Object.prototype.hasOwnProperty.call(event.fields, 'location');
        const resolved = resolveOptionalPlace(
          state,
          event.placeId !== undefined ? event.placeId : (hasExplicitLocation ? '' : item.placeId),
          fields.location
        );
        item.placeId = resolved.placeId;
        fields.location = resolved.location;
      }
      Object.assign(item, fields);
      detail = fields.note;
      break;
    }
    case 'asset_move': {
      item = itemRef(state, event.itemId);
      requireValue(item.kind === 'asset', 'Pemindahan lokasi hanya tersedia untuk aset.');
      const origin = itemLocation(state, item);
      let nextPlaceId = '';
      let nextLocation = '';
      if (event.placeId) {
        const destination = placeRef(state, event.placeId);
        nextPlaceId = destination.id;
        nextLocation = destination.name;
      } else {
        const resolved = resolveOptionalPlace(state, '', event.location ?? '');
        nextPlaceId = resolved.placeId;
        nextLocation = resolved.location;
      }
      requireValue(
        normalize(origin) !== normalize(nextLocation) || item.placeId !== nextPlaceId,
        'Pilih atau ketik lokasi tujuan yang berbeda.'
      );
      item.placeId = nextPlaceId;
      item.location = nextLocation;
      detail = (origin || 'Tanpa lokasi') + ' → ' + (nextLocation || 'Tanpa lokasi') + (note ? ' · ' + note : '');
      break;
    }
    case 'stock_add': {
      item = itemRef(state, event.itemId);
      amount = quantity(event.quantity);
      quantity(item.total + amount);
      item.total += amount;
      break;
    }
    case 'stock_set': {
      item = itemRef(state, event.itemId);
      const total = quantity(event.quantity);
      const committed = item.loaned + item.reserved + item.given + item.light + item.heavy + item.lost;
      requireValue(total >= committed, 'Jumlah terdaftar minimal ' + committed + ' unit karena unit sudah tercatat pada transaksi.');
      amount = total - item.total;
      item.total = total;
      break;
    }
    case 'archive':
    case 'item_delete': {
      item = itemRef(state, event.itemId);
      requireValue(type !== 'archive' || item.kind === 'goods', 'Pengeluaran berlaku untuk daftar barang.');
      requireValue(!item.loaned && ![...state.requests.values()].some((request) =>
        request.itemId === item.id && ['pending', 'approved'].includes(request.status)),
      'Selesaikan semua pinjaman dan permintaan terkait sebelum menghapus.');
      if (item.kind === 'place') {
        for (const asset of state.items.values()) {
          if (asset.kind === 'asset' && !asset.archived && asset.placeId === item.id) {
            asset.location = item.name;
            asset.placeId = '';
          }
        }
      }
      detail = type === 'archive' ? clean(note, 'Alasan pengeluaran', 1200) : note;
      amount = available(item);
      item.archived = true;
      if (type === 'item_delete') item.deleted = true;
      break;
    }
    case 'person_add':
    case 'person_edit': {
      const fields = personFields(event.fields);
      if (type === 'person_edit') person = personRef(state, event.personId);
      validateUnique(state.people, 'nip', fields.nip, person?.id, (entry) => !entry.deleted);
      if (person) Object.assign(person, fields);
      else {
        person = { id, ...fields };
        state.people.set(id, person);
      }
      break;
    }
    case 'person_delete': {
      person = personRef(state, event.personId);
      requireValue(![...state.loans.values()].some((loan) => loan.personId === person.id && loan.remaining) &&
        ![...state.requests.values()].some((request) => request.personId === person.id && ['pending', 'approved'].includes(request.status)),
      'Selesaikan semua pinjaman dan permintaan pegawai ini sebelum menghapus.');
      person.deleted = true;
      break;
    }
    case 'loan':
    case 'checkout': {
      item = itemRef(state, event.itemId);
      requireValue(type !== 'checkout' || item.kind !== 'goods', 'Barang dicatat melalui permintaan.');
      if (type === 'checkout') tags = ['loan'];
      person = personRef(state, event.personId);
      amount = quantity(event.quantity);
      const loanCondition = event.condition ?? 'good';
      requireValue(['good', 'light', 'heavy'].includes(loanCondition), 'Kondisi unit pinjaman tidak dikenal.');
      requireValue(item.kind === 'asset' || loanCondition === 'good', 'Kondisi pinjaman hanya berlaku untuk aset.');
      if (loanCondition === 'good') {
        takeAvailable(item, amount);
      } else if (loanCondition === 'light') {
        requireValue(amount <= item.light, 'Unit rusak ringan tersedia hanya ' + item.light + ' unit.');
        item.light -= amount;
      } else if (loanCondition === 'heavy') {
        requireValue(amount <= item.heavy, 'Unit rusak berat tersedia hanya ' + item.heavy + ' unit.');
        item.heavy -= amount;
      }
      const due = dateValue(event.due ?? '', 'Batas pengembalian');
      item.loaned += amount;
      state.loans.set(id, { id, itemId: item.id, personId: person.id, amount, remaining: amount, condition: loanCondition, at, due, note });
      reference = id;
      const parts = [];
      if (item.kind === 'asset' && loanCondition !== 'good') parts.push('Kondisi ' + LOAN_CONDITIONS[loanCondition].toLowerCase());
      if (due) parts.push((item.kind === 'place' ? 'Batas pemakaian ' : 'Batas pengembalian ') + due);
      if (note) parts.push(note);
      detail = parts.join(' · ');
      break;
    }
    case 'return': {
      const loan = state.loans.get(event.loanId);
      requireValue(loan?.remaining, 'Pinjaman ini sudah selesai atau tidak ditemukan.');
      item = itemRef(state, loan.itemId);
      person = personRef(state, loan.personId);
      const amounts = OUTCOMES.map(([key]) => quantity(event.outcomes?.[key] ?? 0, 0));
      amount = amounts.reduce((sum, part) => sum + part, 0);
      requireValue(amount > 0 && amount <= loan.remaining, 'Jumlah penyelesaian harus antara 1 dan ' + loan.remaining + ' unit.');
      requireValue(item.kind !== 'place' || amounts[0] === amount, 'Tempat hanya dapat dicatat selesai digunakan.');
      loan.remaining -= amount;
      item.loaned -= amount;
      item.light += amounts[1];
      item.heavy += amounts[2];
      item.lost += amounts[3];
      reference = loan.id;
      tags = OUTCOMES.filter((_, index) => amounts[index] > 0).map(([, , tag]) => tag);
      detail = OUTCOMES.map(([, label], index) => amounts[index]
        ? (item.kind === 'place' ? 'Selesai digunakan' : label) + ' ' + amounts[index] : '')
        .filter(Boolean).concat(note ? [note] : []).join(' · ');
      break;
    }
    case 'damage_light':
    case 'damage_heavy':
    case 'lost': {
      item = itemRef(state, event.itemId);
      requireValue(item.kind !== 'place', 'Kondisi ini berlaku untuk aset.');
      person = personRef(state, event.personId, true);
      amount = quantity(event.quantity);
      const targetField = { damage_light: 'light', damage_heavy: 'heavy', lost: 'lost' }[type];
      const source = event.from ?? 'good';
      requireValue(['good', 'light', 'heavy'].includes(source), 'Kondisi asal unit tidak dikenal.');
      requireValue(source !== targetField, 'Pilih kondisi tujuan yang berbeda.');
      if (source === 'good') {
        takeAvailable(item, amount);
      } else if (source === 'light') {
        requireValue(amount <= item.light, 'Unit rusak ringan hanya ' + item.light + ' unit.');
        item.light -= amount;
      } else if (source === 'heavy') {
        requireValue(amount <= item.heavy, 'Unit rusak berat hanya ' + item.heavy + ' unit.');
        item.heavy -= amount;
      }
      item[targetField] += amount;
      if (source !== 'good') {
        detail = 'Dari ' + LOAN_CONDITIONS[source].toLowerCase() + (note ? ' · ' + note : '');
      }
      break;
    }
    case 'asset_repair': {
      item = itemRef(state, event.itemId);
      requireValue(item.kind === 'asset', 'Perbaikan hanya tersedia untuk aset.');
      person = personRef(state, event.personId, true);
      const from = event.from;
      requireValue(['light', 'heavy'].includes(from), 'Pilih kondisi kerusakan yang diperbaiki.');
      amount = quantity(event.quantity);
      requireValue(amount <= item[from], 'Unit ' + LOAN_CONDITIONS[from].toLowerCase() + ' hanya ' + item[from] + ' unit.');
      item[from] -= amount;
      detail = 'Dari ' + LOAN_CONDITIONS[from].toLowerCase() + ' → Baik' + (note ? ' · ' + note : '');
      break;
    }
    case 'asset_found': {
      item = itemRef(state, event.itemId);
      requireValue(item.kind === 'asset', 'Penemuan kembali hanya tersedia untuk aset.');
      person = personRef(state, event.personId, true);
      const foundCondition = event.condition ?? 'good';
      requireValue(['good', 'light', 'heavy'].includes(foundCondition), 'Kondisi temuan aset tidak dikenal.');
      amount = quantity(event.quantity);
      requireValue(amount <= item.lost, 'Unit hilang tercatat hanya ' + item.lost + ' unit.');
      item.lost -= amount;
      if (foundCondition === 'light') item.light += amount;
      else if (foundCondition === 'heavy') item.heavy += amount;
      detail = 'Ditemukan (' + LOAN_CONDITIONS[foundCondition] + ')' + (note ? ' · ' + note : '');
      break;
    }
    case 'request_direct': {
      item = itemRef(state, event.itemId);
      requireValue(item.kind === 'goods', 'Permintaan hanya tersedia untuk barang.');
      person = personRef(state, event.personId);
      amount = quantity(event.quantity);
      takeAvailable(item, amount);
      item.given += amount;
      state.requests.set(id, { id, itemId: item.id, personId: person.id, amount, at, note, status: 'given' });
      reference = id;
      tags = ['request', 'give'];
      break;
    }
    case 'request': {
      item = itemRef(state, event.itemId);
      requireValue(item.kind === 'goods', 'Permintaan hanya tersedia untuk barang.');
      person = personRef(state, event.personId);
      amount = quantity(event.quantity);
      state.requests.set(id, { id, itemId: item.id, personId: person.id, amount, at, note, status: 'pending' });
      reference = id;
      break;
    }
    case 'fulfill_legacy':
    case 'cancel_legacy': {
      const request = state.requests.get(event.requestId);
      requireValue(request && ['pending', 'approved'].includes(request.status), 'Permintaan ini sudah selesai atau tidak ditemukan.');
      item = itemRef(state, request.itemId);
      person = personRef(state, request.personId);
      amount = request.amount;
      reference = request.id;
      const handingOver = type === 'fulfill_legacy';
      if (request.status === 'approved') item.reserved -= amount;
      else if (handingOver) takeAvailable(item, amount);
      if (handingOver) item.given += amount;
      else detail = clean(note, 'Alasan pembatalan', 1200);
      tags = [handingOver ? 'give' : 'cancel'];
      request.status = handingOver ? 'given' : 'cancelled';
      break;
    }
    case 'approve':
    case 'reject':
    case 'cancel':
    case 'give': {
      const request = state.requests.get(event.requestId);
      requireValue(request, 'Permintaan tidak ditemukan.');
      item = itemRef(state, request.itemId);
      person = personRef(state, request.personId);
      amount = request.amount;
      reference = request.id;
      if (type === 'approve' || type === 'reject') {
        requireValue(request.status === 'pending', 'Permintaan ini sudah diproses.');
        const actor = clean(event.actor, type === 'approve' ? 'Nama pemberi persetujuan' : 'Nama pemberi keputusan');
        request.actor = actor;
        detail = (type === 'approve' ? 'Disetujui oleh ' : 'Ditolak oleh ') + actor + (note ? ' · ' + note : '');
        if (type === 'approve') {
          takeAvailable(item, amount);
          item.reserved += amount;
        }
      } else {
        requireValue(request.status === 'approved', 'Permintaan harus disetujui terlebih dahulu.');
        item.reserved -= amount;
        if (type === 'give') item.given += amount;
        else detail = clean(note, 'Alasan pembatalan', 1200);
      }
      request.status = { approve: 'approved', reject: 'rejected', cancel: 'cancelled', give: 'given' }[type];
      break;
    }
  }
  state.ids.add(id);
  addHistory(state, event, item, person, amount, detail, reference, tags);
  return state;
}

function replay(events) {
  requireValue(Array.isArray(events), 'Daftar transaksi tidak ditemukan.');
  return events.reduce((state, event, index) => {
    try {
      return apply(state, event);
    } catch (error) {
      throw new Error('Transaksi ' + (index + 1) + ' — ' + error.message);
    }
  }, emptyState());
}

function legacyEvents(records) {
  requireValue(Array.isArray(records), 'Daftar aset cadangan lama tidak ditemukan.');
  return [...records].reverse().map((entry) => ({
    id: newId(), at: now(), type: 'item_add', kind: 'asset', quantity: entry.quantity,
    fields: {
      code: entry.code, name: entry.name, category: entry.category, location: entry.location,
      date: entry.date ?? '', note: entry.notes ?? '', condition: entry.condition
    }
  }));
}

// Inisialisasi state awal setelah emptyState() didefinisikan
state = emptyState();
