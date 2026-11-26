# NADI ITG

**Notifikasi Aplikasi dan Informasi** adalah platform notifikasi internal Institut Teknologi Garut. Satu nomor WhatsApp menerima pekerjaan dari AISnet dan aplikasi lain melalui API; operator memantau koneksi serta hasil pengiriman melalui panel web. Backend memakai **NestJS 11 + TypeScript** di atas adapter Express, MySQL untuk pekerjaan dan sesi panel, serta `whatsapp-web.js` untuk pengiriman.

> Status: pengembangan. Build, tes lokal, koneksi MySQL platform/SIAM, skema platform, dan startup hingga QR telah diverifikasi pada lingkungan Windows lokal. Login SIAM melalui panel, pemindaian QR, serta pengiriman nyata masih perlu diuji sebelum domain publik dipakai.

Rencana deployment: DNS Cloudflare → Nginx Proxy Manager → NADI ITG. Produksi memakai Windows Server, staging memakai Ubuntu 24. Detail bind address, HTTPS, disk sesi, dan perbedaan kedua lingkungan ada di [panduan operasional](docs/operations.md).

## Mulai membaca

| Dokumen | Isi |
| --- | --- |
| [Arsitektur](docs/architecture.md) | Komponen, alur data, status, batas keamanan, dan alasan keputusan teknis |
| [Panduan NestJS](docs/nestjs-guide.md) | Modul, controller, guard, lifecycle, dan jalur belajar pada kode proyek ini |
| [Referensi API](docs/api.md) | Autentikasi aplikasi, contoh AISnet, respons, idempotensi, dan status |
| [Operasional](docs/operations.md) | Konfigurasi, MySQL, deployment, backup, pemantauan, dan pemulihan |
| [Spesifikasi awal](docs/superpowers/specs/2026-11-26-platform-notifikasi-whatsapp-internal-design.md) | Kebutuhan dan keputusan produk yang disetujui |
| [AGENTS.md](AGENTS.md) | Konteks singkat dan aturan kerja untuk agent AI berikutnya |

## Menjalankan lokal

1. Siapkan Node.js 24, MySQL, dan browser Chromium yang dapat digunakan Puppeteer.
2. Jalankan `npm ci` (menggunakan `package-lock.json`).
3. Buat database platform. Salin `.env.example` menjadi `.env.local` untuk pengembangan, atau `.env` untuk server, lalu isi koneksi platform, koneksi baca SIAM, dan `PUBLIC_ORIGIN`. Nilai dari environment proses tetap didahulukan; bila kedua file ada, `.env.local` didahulukan.
4. Jalankan `npm run db:setup` untuk menerapkan [sql/schema.sql](sql/schema.sql) pada database platform.
5. Jalankan `npm run build`, lalu `npm start`. Buka alamat pada `HOST` dan `PORT`.
6. Masuk dengan akun SIAM yang kolom `akses`-nya memuat `ALL`, lalu hubungkan WhatsApp melalui QR bila diminta.

`npm test` membangun TypeScript dan menjalankan tes lokal. Server menolak start bila MySQL tidak tersedia atau worker WhatsApp lain sudah memegang kunci proses. `server.js` dan `serverWa.bat` di akar repo adalah API lama selama masa migrasi; **jangan gunakan keduanya untuk menjalankan platform NestJS**.

Pada lingkungan lokal Windows yang diuji 2026-11-26, NADI memerlukan Chrome for Testing, direktori sesi baru, dan pin versi WhatsApp Web yang tersedia di `.wwebjs_cache/`. Lihat bagian pemulihan kompatibilitas pada [panduan operasional](docs/operations.md). Nilai path browser dan versi cache tersebut **tidak otomatis tersedia** pada staging atau produksi.

Untuk mengecek koneksi database tanpa membaca data pengguna atau mengirim pesan, jalankan `node scripts/check-db.js`. Pemeriksaan ini memakai `.env.local`, menjalankan query baca saja pada kedua database, dan melaporkan apakah tabel platform sudah dibuat.

## Lingkup versi ini

- API pesan tunggal dan batch hingga 200 penerima per request.
- Satu template untuk batch, dengan placeholder data bersama dan data per penerima.
- `request_id` per aplikasi untuk mencegah pekerjaan ganda.
- Antrean MySQL, pemulihan setelah restart, dan pemeriksaan manual bila hasil pengiriman tidak pasti.
- Login panel menggunakan akun SIAM berakses `ALL`; kunci API terpisah untuk setiap aplikasi internal.
- Panel responsif untuk status koneksi, QR, pekerjaan, dan kunci aplikasi.

Daftar nomor gaji tetap berada di AISnet. AISnet mengirim satu batch ketika operator menekan tombol di sana. Platform ini tidak menjadwalkan penggajian sendiri.
