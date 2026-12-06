'use strict';

// ============================================================================
// Konfigurasi Utama, Konstanta, Ikon SVG, Helper Format & State UI Android
// ============================================================================

const FORMAT = 'man4-sukabumi-inventori';
const STORAGE_KEY = FORMAT + '-desktop-v2';
const LEGACY_KEY = FORMAT + '-v1';
const MAX_FILE = 50 * 1024 * 1024;
const MAX_QUANTITY = 999999;

const TYPES = {
  item_add: 'Pendaftaran',
  item_edit: 'Perubahan data',
  stock_add: 'Penambahan stok',
  stock_set: 'Penyesuaian stok',
  archive: 'Hapus barang',
  item_delete: 'Hapus data inventori',
  asset_move: 'Pemindahan aset',
  asset_repair: 'Perbaikan aset',
  asset_found: 'Aset ditemukan',
  person_delete: 'Hapus pegawai',
  loan: 'Peminjaman',
  checkout: 'Peminjaman',
  return: 'Pengembalian',
  damage_light: 'Rusak ringan',
  damage_heavy: 'Rusak berat',
  lost: 'Hilang',
  request: 'Pengajuan permintaan',
  request_direct: 'Permintaan barang',
  fulfill_legacy: 'Penyerahan',
  cancel_legacy: 'Pembatalan',
  approve: 'Persetujuan',
  reject: 'Penolakan',
  cancel: 'Pembatalan',
  give: 'Penyerahan',
  person_add: 'Pendaftaran pegawai',
  person_edit: 'Perubahan data pegawai'
};

const CONDITIONS = ['Baik', 'Rusak Ringan', 'Rusak Berat'];
const LOAN_CONDITIONS = {
  good: 'Baik',
  light: 'Rusak ringan',
  heavy: 'Rusak berat'
};
const OUTCOMES = [
  ['good', 'Kembali baik', 'return'],
  ['light', 'Rusak ringan', 'damage_light'],
  ['heavy', 'Rusak berat', 'damage_heavy'],
  ['lost', 'Hilang', 'lost']
];

const normalize = (value) => value.normalize('NFKC').toLocaleLowerCase('id-ID');
const now = () => new Date().toISOString();
const dateKeyFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' });
const dateKey = (value) => dateKeyFormat.format(new Date(value));
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>',
  more: '<circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/>',
  arrowLeft: '<path d="M19 12H5m6-7-7 7 7 7"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4m0-11-6.8 4"/>',
  whatsapp: '<path d="M20.5 11.7a8.5 8.5 0 0 1-12.5 7.5L4 20.5l1.3-3.9A8.5 8.5 0 1 1 20.5 11.7Z"/><path d="M9.5 9.2c.2-.5.5-.5.8-.5h.5c.2 0 .4.1.5.4l.7 1.7c.1.2.1.4 0 .6l-.4.6c-.1.2-.2.3 0 .6.4.8 1.2 1.5 2 1.9.3.1.4.1.6-.1l.6-.6c.2-.2.4-.2.6-.1l1.6.8c.2.1.4.3.4.5 0 .6-.4 1.4-1.2 1.6-.7.2-1.7.1-3-.5-1.6-.7-3-2.2-3.7-3.8-.6-1.3-.6-2.4-.4-3Z"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  trash: '<path d="M3 6h18M8 6V3h8v3m3 0-1 15H6L5 6m5 4v7m4-7v7"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2M16 5a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v2"/>',
  box: '<path d="m12 3 9 4.5v9L12 21l-9-4.5v-9L12 3Z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9M7.5 5.25l9 4.5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  school: '<path d="M3 21V10l9-7 9 7v11M2 21h20M9 21v-6h6v6"/><circle cx="12" cy="9" r="1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  clipboard: '<rect x="7" y="3" width="10" height="4" rx="1"/><path d="M17 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m0 7h10M7 16h6"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  alert: '<path d="M10.3 4.4a2 2 0 0 1 3.4 0l7.7 13.3a2 2 0 0 1-1.7 3H4.3a2 2 0 0 1-1.7-3Z"/><path d="M12 9v4m0 4h.01"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  edit: '<path d="m14 6 4 4M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5Z"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 10v7m0-10h.01"/>'
};

const EXCEL_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const EXCEL_LIMIT = 12 * 1024 * 1024;
const EXCEL_HEADER = 5;
const EXCEL_ROWS = 30000;
const EXCEL_BACKUP_SHEET = '_Pemulihan';
const EXCEL_BACKUP_MARKER = FORMAT + ':excel';

const PERIODS = [
  ['', 'Semua'], ['today', 'Hari ini'], ['week', 'Minggu ini'], ['month', 'Bulan ini'], ['year', 'Tahun ini']
];
const DAY_MS = 86400000;
const HISTORY_CHOICES = [
  ['loan', 'Peminjaman / pemakaian'], ['return', 'Pengembalian / selesai pakai'], ['request', 'Permintaan barang'], ['give', 'Penyerahan'],
  ['damage_light', 'Rusak ringan'], ['damage_heavy', 'Rusak berat'], ['lost', 'Hilang'],
  ['asset_repair', 'Perbaikan aset'], ['asset_found', 'Aset ditemukan'],
  ['item_add', 'Pendaftaran inventori'], ['item_edit', 'Perubahan data inventori'], ['asset_move', 'Pemindahan aset'],
  ['stock_add', 'Penambahan stok'], ['stock_set', 'Penyesuaian stok'], ['item_delete', 'Hapus data inventori'], ['person_delete', 'Hapus pegawai']
];
const STOCK_CHOICES = [['available', 'Tersedia'], ['zero', 'Habis']];
const KIND_CHOICES = [['asset', 'Aset'], ['goods', 'Barang'], ['place', 'Tempat'], ['people', 'Pegawai']];
const AVAILABILITY_CHOICES = [['yes', 'Ya'], ['no', 'Tidak']];
const ASSET_STATUS_CHOICES = [
  ['available', 'Tersedia'],
  ['loaned', 'Dipinjam'],
  ['light', 'Rusak ringan'],
  ['heavy', 'Rusak berat'],
  ['lost', 'Hilang'],
  ['zero', 'Habis baik']
];

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const icon = (key) => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[key] || '') + '</svg>';
const symbol = (key, classes = 'icon-inline') => '<span class="' + classes + '">' + icon(key) + '</span>';
const number = new Intl.NumberFormat('id-ID').format;
const collate = new Intl.Collator('id-ID', { sensitivity: 'base', numeric: true }).compare;
const localDay = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });
const localTime = new Intl.DateTimeFormat('id-ID', { timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const displayDate = (value) => value ? localDay.format(new Date(value.length === 10 ? value + 'T00:00:00Z' : value)) : '—';

const pageMeta = {
  home: ['Inventori', 'MAN 4 Sukabumi', 'home', false],
  asset: ['Daftar Aset', 'Multi-unit, pinjaman & perbaikan', 'asset', false],
  goods: ['Daftar Barang', 'Stok barang habis pakai', 'goods', false],
  place: ['Daftar Tempat', 'Ruang & fasilitas madrasah', 'place', false],
  more: ['Menu Lainnya', 'Data pegawai, riwayat & laporan', 'more', false],
  people: ['Daftar Peminjam', 'Data pegawai MAN 4 Sukabumi', 'more', true],
  history: ['Daftar Riwayat', 'Log transaksi inventori', 'more', true],
  export: ['Ekspor & Kirim', 'Excel (.xlsx) & PDF ke Download / WA', 'more', true]
};

const pageNames = {
  home: 'Beranda', asset: 'Daftar Aset', goods: 'Daftar Barang', place: 'Daftar Tempat',
  more: 'Lainnya', people: 'Daftar Peminjam', history: 'Daftar Riwayat', export: 'Ekspor & Kirim'
};

const requestStatuses = {
  pending: ['Belum diserahkan', 'gold'],
  approved: ['Menunggu penyerahan', 'blue'],
  rejected: ['Ditolak', 'red'],
  cancelled: ['Dibatalkan', 'red'],
  given: ['Diserahkan', 'green']
};

const PAGE_SIZE = 50;
const dialog = $('dialog');
const editor = $('editor');
let state = null;
let events = [];
let stored = null;
let storageError = '';
let activePage = 'home';
let activeTab = 'list';
let filters = {};
let page = 1;
let exportConfig = { scope: 'backup', format: 'xlsx', criteria: {} };
let submitDialog = null;
let saving = false;
let toastTimer;
let reportBusy = false;
let importingExcel = false;

function notify(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3800);
}
