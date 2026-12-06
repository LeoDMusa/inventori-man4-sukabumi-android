# Inventori MAN 4 Sukabumi — Proyek Android APK (100% Offline)

Aplikasi Android siap-compile untuk mengelola **Daftar Aset (multi-unit)**, **Daftar Barang (habis pakai)**, **Daftar Tempat**, **Daftar Peminjam**, dan **Daftar Riwayat** secara 100% offline.

## Fitur Utama Versi Android
- **Navigasi 5 Tab Bawah:** `Beranda`, `Aset`, `Barang`, `Tempat`, dan `Lainnya`.
- **Database Lokal Permanen:** Tersimpan langsung di memori internal aplikasi Android (`inventori-local.json`) + IndexedDB, aman walau tanpa internet.
- **Ekspor ke Folder Download:** Menyimpan file `.xlsx` maupun `.pdf` langsung ke folder **`Download/InventoriMAN4/`** di HP Android.
- **Kirim Langsung ke WhatsApp:** Tombol **Kirim ke WhatsApp** melampirkan file Excel/PDF langsung ke WhatsApp (atau menu berbagi Android).
- **Kompatibel Penuh dengan Versi Laptop (v6):** File **Cadangan Lengkap (.xlsx)** yang dikirim dari HP via WhatsApp dapat langsung diimpor ke aplikasi laptop melalui **Cadangan Data → Impor Data dari Excel**, dan sebaliknya.

## Cara Mengubah Jadi File `.apk` (2 Pilihan)

### Cara 1 — Otomatis Lewat GitHub Actions (Tanpa Instal Android Studio, 100% Gratis)
1. Buat repository baru di GitHub (boleh **Private**).
2. Unggah seluruh isi folder `inventori-man4-sukabumi-android` ini ke repository tersebut (pastikan folder `.github/workflows/build-apk.yml` ikut terunggah).
3. Buka tab **Actions** di GitHub → klik workflow **Build Android APK** (tunggu ~2 menit hingga centang hijau).
4. Klik bagian **Artifacts** → unduh **`Inventori-MAN4-Sukabumi-APK`**, ekstrak, lalu salin **`Inventori-MAN4-Sukabumi.apk`** ke HP Android dan instal.

### Cara 2 — Build Lokal Lewat Android Studio
1. Buka **Android Studio** → **Open** → pilih folder `inventori-man4-sukabumi-android`.
2. Tunggu Gradle Sync selesai.
3. Klik menu **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. File `.apk` tersedia di `app/build/outputs/apk/debug/app-debug.apk`.

## Coba Tampilan Android Langsung di Laptop
Klik dua kali **`Preview-Di-Browser.bat`** di folder ini untuk langsung mencoba seluruh menu, input data, ekspor Excel/PDF, dan impor Excel versi Android di Chrome sebelum dicompile menjadi APK.
