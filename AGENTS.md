# Panduan agent untuk repository ini

## Konteks produk

Nama resmi aplikasi adalah **NADI ITG — Notifikasi Aplikasi dan Informasi**. Ini adalah platform notifikasi WhatsApp internal ITG, bukan layanan publik. Satu nomor WhatsApp dipakai beberapa aplikasi internal. AISnet mengirim batch notifikasi gaji sekitar 100 penerima dengan satu template dan nama per penerima. Daftar nomor tetap milik AISnet. Panel hanya untuk pengguna `siam.users` dengan `akses` JSON yang memuat `ALL`.

Rencana infrastruktur: DNS Cloudflare, reverse proxy Nginx Proxy Manager pada server yang sama dengan NADI, produksi Windows Server, staging Ubuntu 24. Lihat `docs/operations.md` sebelum mengubah bind address, HTTPS, service manager, atau sesi browser. Jika Nginx Proxy Manager berjalan dalam container, “server yang sama” belum berarti container dapat menjangkau `127.0.0.1` host Windows.

## Baca sebelum mengubah kode

1. [README.md](README.md) untuk perintah dan indeks dokumentasi.
2. [docs/architecture.md](docs/architecture.md) untuk alur dan batas sistem.
3. [docs/api.md](docs/api.md) sebelum mengubah kontrak API.
4. [docs/operations.md](docs/operations.md) sebelum mengubah konfigurasi, sesi, atau deployment.

## Peta kode

- `src/main.ts`: bootstrap NestJS, middleware keamanan, static panel, worker, dan client WhatsApp.
- `src/app.module.ts`: modul root. `src/nest/`: controller API/panel dan guard.
- `src/auth.js`: login SIAM, bcrypt Laravel, sesi panel, serta lookup API key.
- `src/jobs.js`: validasi nomor, render template, idempotensi, dan query pekerjaan.
- `src/worker.js`: satu worker serial, retry lookup, dan status `needs_review`.
- `src/whatsapp.js`: lifecycle `whatsapp-web.js` dan status QR/koneksi.
- `scripts/setup-db.js`: membuat tabel platform secara idempoten; `scripts/check-db.js` dan `scripts/check-browser.js`: pemeriksaan lokal.
- `src/db.js`, `sql/schema.sql`: pool MySQL dan skema platform.
- `public/`: panel tanpa build frontend; `test/`: tes lokal.

Helper JavaScript di atas sengaja dipertahankan saat migrasi HTTP ke NestJS: logika yang sudah diuji tidak ditulis ulang bersamaan dengan perubahan framework. Mereka dikompilasi ke `dist/` oleh TypeScript `allowJs`. Jangan membuat implementasi kedua untuk aturan batch atau autentikasi.

## Invarian yang harus dijaga

- `request_id` unik per aplikasi; request ulang dengan isi sama memakai job lama, isi berbeda ditolak.
- `202 Accepted` berarti job tersimpan, bukan WhatsApp sudah mengirim.
- Satu proses memegang MySQL `GET_LOCK` dan satu sesi `LocalAuth`. Jangan menjalankan dua worker pada auth path yang sama.
- Item `sending` saat restart menjadi `needs_review`; jangan otomatis mengirim ulang hasil yang tidak pasti.
- Jangan log atau menaruh API key, cookie sesi, kata sandi SIAM, isi pesan gaji, atau berkas `LocalAuth` ke Git.
- Aplikasi hanya dapat membaca pekerjaannya sendiri. QR dan operasi panel wajib melalui guard SIAM.
- `server.js` akar dan `serverWa.bat` adalah legacy. Entry point baru: `npm run build` lalu `npm start`.
- Pada uji Windows 2026-11-26, WhatsApp Web terbaru tidak memberi Socket yang ditunggu library. `WWEBJS_WEB_VERSION` dapat menunjuk versi HTML yang memang ada di `.wwebjs_cache/`; profil LocalAuth baru memunculkan QR. Jangan hapus sesi lama secara otomatis. Pin/cache/browser lokal tidak otomatis tersedia di staging/produksi.

## Cara memeriksa perubahan

Jalankan `npm test` dan `npm run build`. Untuk uji baca saja kedua database dengan `.env.local`, jalankan `node scripts/check-db.js`; jangan tampilkan nilai kredensial atau data `siam.users`. Tes WhatsApp nyata memerlukan lingkungan integrasi. Perbarui referensi API serta dokumen operasional bila mengubah endpoint, status, environment variable, atau skema. Hindari menambah Redis, ORM, atau framework frontend tanpa kebutuhan nyata; volume awal satu nomor dan sekitar 100 penerima per batch.
