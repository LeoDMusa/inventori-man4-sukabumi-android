'use strict';

// ============================================================================
// Laporan PDF & Excel, Simpan ke Download Android, Kirim ke WhatsApp & Impor
// ============================================================================

const REPORT = {
  goods: {
    title: 'Daftar Barang', slug: 'daftar-barang', sheetInfo: 'Impor data baru dari kolom A–E. Unit terdaftar menjadi stok awal.',
    columns: [
      ['name', 'Nama barang', 30], ['category', 'Kategori', 20], ['location', 'Lokasi', 22], ['note', 'Catatan', 32],
      ['total', 'Unit terdaftar', 16, 'number'], ['id', 'ID referensi', 18, 'hidden'], ['date', 'Tanggal perolehan', 19],
      ['available', 'Tersedia', 14, 'number'], ['given', 'Diserahkan', 15, 'number']
    ],
    pdf: ['name', 'category', 'location', 'available', 'given', 'date', 'note'],
    required: ['name', 'category', 'location', 'total']
  },
  asset: {
    title: 'Daftar Aset', slug: 'daftar-aset', sheetInfo: 'Impor aset baru dari kolom A–E. Lokasi aset opsional; Unit terdaftar menjadi jumlah awal (default 1).',
    columns: [
      ['name', 'Nama aset', 30], ['category', 'Kategori', 20], ['location', 'Lokasi aset', 24], ['note', 'Catatan', 30],
      ['total', 'Unit terdaftar', 16, 'number'], ['id', 'ID referensi', 18, 'hidden'], ['placeId', 'ID lokasi', 18, 'hidden'],
      ['date', 'Tanggal perolehan', 19], ['available', 'Tersedia', 13, 'number'], ['loaned', 'Dipinjam', 13, 'number'],
      ['light', 'Rusak ringan', 16, 'number'], ['heavy', 'Rusak berat', 16, 'number'], ['lost', 'Hilang', 12, 'number']
    ],
    pdf: ['name', 'category', 'location', 'available', 'loaned', 'light', 'heavy', 'lost', 'note'],
    required: ['name', 'category']
  },
  place: {
    title: 'Daftar Tempat', slug: 'daftar-tempat', sheetInfo: 'Impor tempat baru dari kolom A–C. Kolom Tersedia mengikuti pemakaian.',
    columns: [
      ['name', 'Nama tempat', 32], ['category', 'Kategori', 22], ['note', 'Catatan', 35],
      ['id', 'ID referensi', 18, 'hidden'], ['date', 'Tanggal perolehan', 20], ['availability', 'Tersedia', 15]
    ],
    pdf: ['name', 'category', 'availability', 'date', 'note'],
    required: ['name', 'category']
  },
  people: {
    title: 'Daftar Peminjam', slug: 'daftar-peminjam', sheetInfo: 'Impor pegawai baru dari kolom A–C. NIP dipakai untuk mengenali data yang sudah ada.',
    columns: [
      ['name', 'Nama pegawai', 32], ['nip', 'NIP', 25], ['role', 'Jabatan', 27],
      ['id', 'ID referensi', 18, 'hidden'], ['active', 'Pinjaman aktif', 18, 'number']
    ],
    pdf: ['name', 'nip', 'role', 'active'],
    required: ['name', 'nip', 'role']
  },
  history: {
    title: 'Daftar Riwayat', slug: 'daftar-riwayat', sheetInfo: 'Laporan transaksi. Cadangan Excel Lengkap bisa memulihkan riwayat saat inventori kosong.',
    columns: [
      ['date', 'Tanggal (WIB)', 17], ['time', 'Waktu (WIB)', 15], ['type', 'Transaksi', 26], ['kind', 'Jenis', 14],
      ['name', 'Nama inventori', 29], ['category', 'Kategori', 18], ['location', 'Lokasi', 20],
      ['person', 'Pegawai', 25], ['amount', 'Unit', 11, 'number'], ['note', 'Keterangan', 38]
    ],
    pdf: ['date', 'time', 'type', 'kind', 'name', 'category', 'person', 'amount', 'note']
  }
};

function uint8ToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < arr.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, arr.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function reportInventory(item) {
  const units = available(item);
  return { ...item, location: itemLocation(state, item), available: units, availability: units > 0 ? 'Ya' : 'Tidak' };
}

function reportPerson(person) {
  return { ...person, active: liveLoans().filter((loan) => loan.personId === person.id).length };
}

function reportHistory(record) {
  return {
    ...record, date: record.day, time: localTime.format(new Date(record.at)), type: typeLabel(record),
    kind: kindLabel(record.kind), person: historyPerson(record)
  };
}

function reportRows(scope, selection = null) {
  if (['goods', 'asset', 'place'].includes(scope)) return (selection ?? sorted(activeItems(scope), 'name')).map(reportInventory);
  if (scope === 'people') return (selection ?? sorted(activePeople(), 'name')).map(reportPerson);
  return (selection ?? historicalRows().filter(historyVisible)).map(reportHistory);
}

function reportTimestamp() {
  const at = now();
  return displayDate(at) + ' · ' + localTime.format(new Date(at)) + ' WIB';
}

function sheetBand(sheet, rowIndex, count, text, style, font) {
  sheet.mergeCells(rowIndex, 1, rowIndex, count);
  const cell = sheet.getCell(rowIndex, 1);
  cell.value = text;
  cell.font = { name: 'Calibri', ...font };
  cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: style } };
}

function addReportSheet(workbook, scope, rows, stamp) {
  const spec = REPORT[scope];
  const sheet = workbook.addWorksheet(spec.title, {
    properties: { tabColor: { argb: scope === 'history' ? 'FF52726C' : 'FF16745B' } },
    views: [{ state: 'frozen', ySplit: EXCEL_HEADER, showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: scope === 'people' ? 'portrait' : 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:5' }
  });
  for (const [index, [, , width, mode]] of spec.columns.entries()) {
    const column = sheet.getColumn(index + 1);
    column.width = width;
    if (mode === 'hidden') column.hidden = true;
    if (mode !== 'number') column.numFmt = '@';
  }
  const count = spec.columns.length;
  sheetBand(sheet, 1, count, spec.title + ' | MAN 4 Sukabumi', 'FF134D40', { size: 17, color: { argb: 'FFFFFFFF' }, bold: true });
  sheetBand(sheet, 2, count, 'Diekspor ' + stamp + '  |  ' + number(rows.length) + ' catatan', 'FFE7F3ED',
    { size: 11, color: { argb: 'FF224A3F' }, bold: true });
  sheetBand(sheet, 3, count, spec.sheetInfo, 'FFF1F7F4', { size: 10, color: { argb: 'FF47625A' } });
  sheet.getRow(1).height = 34;
  sheet.getRow(2).height = 22;
  sheet.getRow(3).height = 20;
  sheet.getRow(4).height = 7;
  const heading = sheet.getRow(EXCEL_HEADER);
  heading.values = spec.columns.map(([, label]) => label);
  heading.height = 25;
  heading.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, color: { argb: 'FFFFFFFF' }, bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF20735D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  });
  for (const [index, record] of rows.entries()) {
    const row = sheet.getRow(EXCEL_HEADER + index + 1);
    row.values = spec.columns.map(([key]) => record[key] ?? '');
    let lines = 1;
    row.eachCell({ includeEmpty: true }, (cell, cellIndex) => {
      const [, , width, mode] = spec.columns[cellIndex - 1];
      cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF18332C' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: index % 2 ? 'FFF0F7F4' : 'FFFFFFFF' } };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFD3E6DB' } } };
      cell.alignment = { vertical: 'middle', horizontal: mode === 'number' ? 'right' : 'left', indent: 1, wrapText: true };
      if (mode === 'number') cell.numFmt = '#,##0;[Red]-#,##0;0';
      else if (mode !== 'hidden') {
        const wrapped = String(cell.value ?? '').split('\n').reduce((size, line) => size + Math.max(1, Math.ceil(line.length / (width - 4))), 0);
        lines = Math.max(lines, wrapped);
      }
    });
    row.height = Math.min(210, Math.max(20, (lines * 14) + 5));
  }
  sheet.autoFilter = { from: { row: EXCEL_HEADER, column: 1 }, to: { row: EXCEL_HEADER + rows.length, column: count } };
  return sheet;
}

function worksheetChunks(text) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + 24000, text.length);
    if (end < text.length && text.charCodeAt(end - 1) >= 0xd800 && text.charCodeAt(end - 1) <= 0xdbff) end--;
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

async function createExcel(scope, rows) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MAN 4 Sukabumi';
  workbook.created = new Date();
  const stamp = reportTimestamp();
  if (scope === 'backup') {
    for (const key of ['asset', 'goods', 'place', 'people', 'history']) addReportSheet(workbook, key, reportRows(key), stamp);
    const sheet = workbook.addWorksheet(EXCEL_BACKUP_SHEET, { state: 'veryHidden' });
    const chunks = worksheetChunks(pack(events));
    sheet.addRow([EXCEL_BACKUP_MARKER, chunks.length]);
    for (const chunk of chunks) sheet.addRow([chunk]);
  } else {
    addReportSheet(workbook, scope, rows, stamp);
  }
  return workbook.xlsx.writeBuffer();
}

function createPdf(scope, rows) {
  const spec = REPORT[scope];
  const columns = spec.columns.filter(([key]) => spec.pdf.includes(key));
  const doc = new jspdf.jsPDF({ orientation: scope === 'people' ? 'portrait' : 'landscape', unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true });
  for (const [style, data] of Object.entries(REPORT_FONTS)) {
    const name = 'Report-' + style + '.ttf';
    doc.addFileToVFS(name, data);
    doc.addFont(name, 'Report', style);
  }
  doc.setProperties({ title: spec.title + ' - MAN 4 Sukabumi', creator: 'Inventori MAN 4 Sukabumi' });
  const width = doc.internal.pageSize.getWidth();
  const stamp = reportTimestamp();
  doc.autoTable({
    margin: { top: 37, right: 11, bottom: 16, left: 11 },
    head: [columns.map(([, label]) => label)],
    body: rows.length ? rows.map((record) => columns.map(([key, , , mode]) =>
      record[key] === null || record[key] === undefined || record[key] === '' ? '—' : mode === 'number' ? number(record[key]) : String(record[key])))
      : [[{ content: 'Belum ada catatan pada tampilan ini.', colSpan: columns.length }]],
    styles: { font: 'Report', fontSize: 8.6, cellPadding: 2, overflow: 'linebreak', valign: 'middle', textColor: [27, 51, 44] },
    headStyles: { fillColor: [22, 103, 82], fontStyle: 'bold', textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [237, 246, 242] },
    columnStyles: Object.fromEntries(columns.flatMap(([, , , mode], index) => mode === 'number' ? [[index, { halign: 'right' }]] : [])),
    willDrawPage: () => {
      doc.setFillColor(17, 72, 59).roundedRect(11, 9, width - 22, 16, 2, 2, 'F');
      doc.setTextColor(255, 255, 255).setFont('Report', 'bold').setFontSize(14).text(spec.title, 15, 19);
      doc.setFont('Report', 'normal').setFontSize(9).text('MAN 4 SUKABUMI', width - 15, 19, { align: 'right' });
      doc.setTextColor(46, 80, 70).setFontSize(8.5).text('Diekspor ' + stamp + '  |  ' + number(rows.length) + ' catatan', 11, 31);
    },
    didDrawPage: ({ pageNumber }) => {
      const bottom = doc.internal.pageSize.getHeight() - 8;
      doc.setDrawColor(207, 224, 215).line(11, bottom - 4, width - 11, bottom - 4);
      doc.setTextColor(65, 92, 82).setFont('Report', 'normal').setFontSize(8);
      doc.text('Inventori Barang & Aset', 11, bottom);
      doc.text('Halaman ' + pageNumber, width - 11, bottom, { align: 'right' });
    }
  });
  return new Uint8Array(doc.output('arraybuffer'));
}

async function generateExportPayload(scope, format, criteria = {}) {
  requireValue(!storageError, storageError);
  const actualFormat = scope === 'backup' ? 'xlsx' : format;
  const rows = scope === 'backup' ? null : exportRows(scope, criteria);
  const datePart = dateKey(now());
  if (actualFormat === 'xlsx') {
    const contents = await createExcel(scope, rows);
    const slug = scope === 'backup' ? 'cadangan-lengkap' : REPORT[scope].slug;
    return {
      filename: slug + '-man4-' + datePart + '.xlsx',
      mimeType: EXCEL_TYPE,
      contents: new Uint8Array(contents)
    };
  }
  return {
    filename: REPORT[scope].slug + '-man4-' + datePart + '.pdf',
    mimeType: 'application/pdf',
    contents: createPdf(scope, rows)
  };
}

async function executeExport(mode) {
  if (reportBusy) return;
  reportBusy = true;
  notify(mode === 'whatsapp' ? 'Menyiapkan file untuk WhatsApp…' : 'Menyimpan file laporan…');
  try {
    await new Promise((resolve) => setTimeout(resolve, 20));
    const { scope, format, criteria } = exportConfig;
    const { filename, mimeType, contents } = await generateExportPayload(scope, format, criteria);

    if (mode === 'whatsapp') {
      if (hasAndroidBridge() && typeof window.AndroidBridge.shareToWhatsApp === 'function') {
        const raw = window.AndroidBridge.shareToWhatsApp(filename, mimeType, uint8ToBase64(contents));
        let res = null;
        try { res = JSON.parse(raw); } catch { res = null; }
        if (!res?.ok) throw new Error(res?.error || 'Gagal membuka WhatsApp.');
        notify(res.message || 'Membuka WhatsApp…');
      } else if (typeof navigator.share === 'function' && typeof File === 'function') {
        const file = new File([contents], filename, { type: mimeType });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'Laporan Inventori MAN 4 Sukabumi',
            text: 'Laporan ' + filename
          });
          notify('File siap dibagikan.');
        } else {
          download(filename, mimeType, contents);
          notify('File diunduh. Lampirkan dari folder Download ke WhatsApp.');
        }
      } else {
        download(filename, mimeType, contents);
        notify('File diunduh. Kirim lewat WhatsApp dari folder Download.');
      }
    } else {
      if (hasAndroidBridge() && typeof window.AndroidBridge.saveToDownloads === 'function') {
        const raw = window.AndroidBridge.saveToDownloads(filename, mimeType, uint8ToBase64(contents));
        let res = null;
        try { res = JSON.parse(raw); } catch { res = null; }
        if (!res?.ok) throw new Error(res?.error || 'Gagal menyimpan ke folder Download.');
        notify('Tersimpan di ' + (res.path || ('Download/InventoriMAN4/' + filename)));
      } else {
        download(filename, mimeType, contents);
        notify('File ' + filename + ' siap diunduh.');
      }
    }
  } catch (error) {
    if (error?.name !== 'AbortError') {
      notify(error?.message || 'Gagal membuat laporan.');
    }
  } finally {
    reportBusy = false;
  }
}

function cellText(cell) {
  const value = cell?.value;
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  requireValue(false, 'Gunakan teks, angka, atau tanggal biasa pada sel ' + cell.address + '.');
}

function parseMasterSheet(sheet, scope) {
  const spec = REPORT[scope];
  const headings = new Map(spec.columns.map(([key, label]) => [label, key]));
  headings.set('Kode inventaris', 'legacyCode');
  headings.set('NIP / ID pegawai', 'nip');
  if (scope === 'place') headings.set('Nama aset', 'name');
  let matched = null;
  let header;
  for (let index = 1; index <= Math.min(12, sheet.rowCount); index++) {
    const fields = new Map();
    sheet.getRow(index).eachCell((cell, column) => {
      const key = headings.get(String(cell.value).trim());
      if (key && !fields.has(key)) fields.set(key, column);
    });
    if (spec.required.every((key) => fields.has(key))) {
      header = index;
      matched = fields;
      break;
    }
  }
  requireValue(matched, 'Judul kolom lembar ' + sheet.name + ' tidak sesuai dengan hasil ekspor.');
  requireValue(sheet.rowCount - header <= EXCEL_ROWS, 'Lembar ' + sheet.name + ' melebihi ' + number(EXCEL_ROWS) + ' baris.');
  const visibleImportKeys = scope === 'people' ? ['id', 'name', 'nip', 'role'] :
    scope === 'goods' ? ['id', 'legacyCode', 'name', 'category', 'location', 'note', 'total'] :
      scope === 'asset' ? ['id', 'placeId', 'name', 'category', 'location', 'note', 'total'] : ['id', 'legacyCode', 'name', 'category', 'note'];
  const columns = visibleImportKeys.filter((key) => matched.has(key));
  const parsed = [];
  for (let index = header + 1; index <= sheet.rowCount; index++) {
    const row = sheet.getRow(index);
    const cells = Object.fromEntries(columns.map((key) => [key, row.getCell(matched.get(key))]));
    if (columns.some((key) => {
      const value = cells[key].value;
      return key !== 'id' && value !== null && value !== undefined && (typeof value !== 'string' || value.trim());
    })) parsed.push({ row: index, cells });
  }
  return parsed;
}

async function readExcel(file) {
  requireValue(/\.xlsx$/i.test(file.name), 'Pilih file Excel .xlsx dari hasil ekspor.');
  requireValue(file.size <= EXCEL_LIMIT, 'Ukuran file Excel melebihi 12 MB.');
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error('File Excel tidak dapat dibaca.');
  }
  const recovery = workbook.getWorksheet(EXCEL_BACKUP_SHEET);
  let backup = null;
  if (recovery) {
    requireValue(cellText(recovery.getCell('A1')) === EXCEL_BACKUP_MARKER, 'Format cadangan Excel tidak dikenali.');
    const count = Number(cellText(recovery.getCell('B1')));
    requireValue(Number.isInteger(count) && count > 0 && count <= Math.ceil(MAX_FILE / 23999) && count === recovery.rowCount - 1,
      'Data pemulihan Excel tidak lengkap.');
    const text = Array.from({ length: count }, (_, index) => {
      const value = recovery.getCell(index + 2, 1).value;
      requireValue(typeof value === 'string', 'Data pemulihan Excel tidak lengkap.');
      return value;
    }).join('');
    requireValue(new Blob([text]).size <= MAX_FILE, 'Data cadangan melebihi batas penyimpanan.');
    backup = unpack(JSON.parse(text));
  }
  const assetSheet = workbook.getWorksheet('Daftar Aset');
  const legacyAssetSheet = assetSheet && !Array.from({ length: Math.min(12, assetSheet.rowCount) }, (_, index) =>
    assetSheet.getRow(index + 1).values.includes('Lokasi aset')).some(Boolean);
  const sheets = [['place', workbook.getWorksheet('Daftar Tempat')],
    ...(legacyAssetSheet ? [['place', assetSheet]] : [['asset', assetSheet]]),
    ['goods', workbook.getWorksheet('Daftar Barang')], ['people', workbook.getWorksheet('Daftar Peminjam')]]
    .filter(([, sheet]) => sheet).map(([scope, sheet]) => ({ scope, name: sheet.name, rows: parseMasterSheet(sheet, scope) }));
  requireValue(backup || sheets.length, workbook.getWorksheet(REPORT.history.title)
    ? 'Untuk memulihkan riwayat, impor Cadangan Excel Lengkap saat inventori kosong.'
    : 'Lembar Daftar Aset, Daftar Barang, Daftar Tempat, atau Daftar Peminjam tidak ditemukan.');
  return { backup, sheets };
}

function inventoryIdentity(item, kind) {
  const parts = [item.name, item.category];
  if (kind === 'goods') parts.push(item.location);
  if (kind === 'asset') parts.push(item.placeId || item.location || '');
  return JSON.stringify(parts.map((value) => normalize(String(value ?? ''))));
}

function previewMasters(sheets) {
  const records = [...events];
  const model = replay(records);
  const totals = { added: 0, skipped: 0 };
  for (const { scope, name, rows } of sheets) {
    const staff = scope === 'people';
    const existing = staff ? [...model.people.values()].filter((person) => !person.deleted)
      : [...model.items.values()].filter((item) => item.kind === scope && !item.deleted);
    const codes = new Set(existing.map((entry) => normalize(staff ? entry.nip : entry.code)).filter(Boolean));
    const ids = new Set(existing.map((entry) => entry.id));
    const names = staff ? new Set(existing.map((entry) => normalize(entry.name))) : null;
    const stockKeys = staff ? null : new Set(existing.map((item) => inventoryIdentity({
      ...item, location: itemLocation(model, item)
    }, scope)));

    for (const { row, cells } of rows) {
      try {
        const reference = typeof cells.id?.value === 'string' ? cells.id.value.trim() : '';
        if (ids.has(reference)) {
          totals.skipped++;
          continue;
        }
        const code = normalize(cellText(staff ? cells.nip : cells.legacyCode));
        const personName = staff && !code ? normalize(cellText(cells.name)) : '';
        if ((code && codes.has(code)) || (personName && names.has(personName))) {
          totals.skipped++;
          continue;
        }
        let placeId = '';
        let resolvedLocation = cellText(cells.location);
        if (scope === 'asset' && (resolvedLocation || cellText(cells.placeId))) {
          const resolved = resolveOptionalPlace(model, cellText(cells.placeId), resolvedLocation);
          placeId = resolved.placeId;
          resolvedLocation = resolved.location;
        }
        const stockKey = staff ? '' : inventoryIdentity({
          name: cellText(cells.name), category: cellText(cells.category), location: resolvedLocation, placeId
        }, scope);
        if (!staff && stockKeys.has(stockKey)) {
          totals.skipped++;
          continue;
        }
        const fields = Object.fromEntries(Object.entries(cells)
          .filter(([key]) => !['id', 'legacyCode', 'placeId'].includes(key))
          .map(([key, cell]) => [key, cellText(cell)]));
        if (scope === 'asset') fields.location = resolvedLocation;
        const unitQty = scope === 'goods'
          ? quantity(Number(fields.total))
          : scope === 'asset'
            ? (fields.total !== undefined && fields.total !== '' ? quantity(Number(fields.total)) : 1)
            : 1;
        const base = { id: newId(), at: now() };
        const event = staff ? { ...base, type: 'person_add', fields: personFields(fields) }
          : { ...base, type: 'item_add', kind: itemEventKind(scope), placeId, fields: itemFields(fields, scope), quantity: unitQty };
        apply(model, event);
        records.push(event);
        if (code) codes.add(code);
        if (staff) names.add(normalize(event.fields.name));
        else stockKeys.add(stockKey);
        totals.added++;
      } catch (error) {
        throw new Error(name + ' baris ' + row + ' — ' + error.message);
      }
    }
  }
  return { records, model, totals };
}

function confirmDeleteAll() {
  const base = stored;
  openDialog('Hapus Semua Data',
    '<p class="data-reset-note">Tindakan ini menghapus aset, barang, tempat, pegawai, dan riwayat dari database lokal aplikasi.</p>' +
    '<p class="form-intro">Jika diperlukan, buat salinan dahulu lewat Ekspor &amp; Kirim → Cadangan Lengkap (.xlsx).</p>' +
    formGrid([field('Ketik KONFIRMASI untuk melanjutkan', 'confirmation', { required: true, max: 12 })]),
    async ({ confirmation }) => {
      requireValue(confirmation === 'KONFIRMASI', 'Ketik KONFIRMASI dengan huruf kapital.');
      await withLock(async () => {
        requireValue(base === (await getCurrentRevision()), 'Data berubah. Buka kembali konfirmasi penghapusan.');
        await storeData([], emptyState());
        try { localStorage.removeItem(LEGACY_KEY); } catch {}
      });
      go('home');
      notify('Semua data inventori dihapus.');
    }, 'Hapus Semua Data', true);
  const input = dialog.querySelector('[name="confirmation"]');
  const confirm = $('form-submit');
  confirm.disabled = true;
  input.addEventListener('input', () => { confirm.disabled = input.value !== 'KONFIRMASI'; });
}

async function importExcel(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file || importingExcel) return;
  importingExcel = true;
  notify('Membaca file Excel…');
  try {
    const result = await readExcel(file);
    const base = stored;
    requireValue(!storageError, storageError);
    if (result.backup && events.length === 0) {
      const { records, model } = result.backup;
      openDialog('Pulihkan Cadangan Excel', '<p class="form-intro">' + esc(file.name) + ' berisi ' + number(records.length) +
        ' catatan, termasuk riwayat. Cadangan dapat dipulihkan karena inventori saat ini kosong.</p>',
      async () => {
        await withLock(async () => {
          requireValue(base === (await getCurrentRevision()), 'Data berubah. Buka kembali file Excel.');
          await storeData(records, model);
        });
        go('home');
        notify('Cadangan Excel dipulihkan.');
      }, 'Pulihkan Data');
      return;
    }
    const { records, model, totals } = previewMasters(result.sheets);
    const info = '<p class="form-intro">' + esc(file.name) + '</p>' + summary([
      ['Data baru', number(totals.added)], ['Data yang dilewati', number(totals.skipped)]
    ]) + (result.backup ? '<p class="form-intro">Impor ini menambahkan aset, barang, tempat, dan pegawai baru. Riwayat cadangan dipulihkan saat inventori kosong.</p>' : '');
    if (!totals.added) {
      openDialog('Pratinjau Impor Excel', info + '<p class="form-intro">Tidak ada data baru dalam file ini.</p>');
      return;
    }
    openDialog('Pratinjau Impor Excel', info +
      '<p class="form-intro">Data yang sudah terdaftar otomatis dilewati.</p>',
    async () => {
      await withLock(async () => {
        requireValue(!storageError, storageError);
        requireValue(base === (await getCurrentRevision()), 'Data berubah. Buka kembali file Excel.');
        await storeData(records, model);
      });
      const destination = result.sheets.length === 1 ? result.sheets[0].scope : 'home';
      go(destination);
      notify(number(totals.added) + ' data baru diimpor dari Excel.');
    }, 'Tambahkan Data');
  } catch (error) {
    openDialog('Impor Data dari Excel', '<p class="form-intro">Pilih file Excel (.xlsx) dari hasil Ekspor Excel aplikasi.</p>');
    formError(error);
  } finally {
    importingExcel = false;
  }
}

function exportRows(scope, criteria = {}) {
  const query = normalize((criteria.query ?? '').trim());
  if (scope === 'history') return reportRows(scope, filteredHistory(criteria));
  if (scope === 'people') {
    const borrowing = new Set(liveLoans().map((loan) => loan.personId));
    return reportRows(scope, sorted(activePeople(), 'name').filter((person) =>
      (!criteria.role || person.role === criteria.role) &&
      (!criteria.loans || (criteria.loans === 'active') === borrowing.has(person.id)) &&
      match(query, person.name, person.nip, person.role)));
  }
  const items = sorted(activeItems(scope), 'name').filter((item) => !criteria.category || item.category === criteria.category);
  if (scope === 'place') return reportRows(scope, items.filter((item) =>
    availabilityMatches(item, criteria.availability) && match(query, item.name, item.category)));
  if (scope === 'asset') return reportRows(scope, items.filter((item) =>
    (!criteria.location || criteria.location === itemLocation(state, item)) &&
    assetMatches(item, criteria.assetStatus) &&
    match(query, item.name, item.category, itemLocation(state, item))));
  return reportRows(scope, items.filter((item) => (!criteria.location || item.location === criteria.location) &&
    stockMatches(item, criteria.stock) && match(query, item.name, item.category, item.location)));
}
