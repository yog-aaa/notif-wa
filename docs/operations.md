# Operasional dan deployment NADI ITG

## Topologi yang direncanakan

```mermaid
flowchart LR
  USER[Browser operator / aplikasi internal] --> CF[DNS Cloudflare]
  CF --> NPM[Nginx Proxy Manager + HTTPS]
  NPM --> APP[NADI ITG / NestJS]
  APP --> MYSQL[(MySQL platform)]
  APP --> SIAM[(SIAM users)]
  APP --> WA[WhatsApp Web / Chromium]
```

Produksi direncanakan di **Windows Server**; staging di **Ubuntu 24**. Nginx Proxy Manager sudah tersedia sebagai reverse proxy, sedangkan Cloudflare mengelola DNS. Jika record Cloudflare dibuat *proxied*, arahkan record ke IP publik Nginx Proxy Manager dan gunakan mode SSL/TLS **Full (strict)** dengan sertifikat valid pada Nginx Proxy Manager. Jika memakai *DNS only*, browser langsung mencapai Nginx Proxy Manager, yang tetap harus menyediakan HTTPS. `PUBLIC_ORIGIN` adalah URL HTTPS yang dibuka pengguna, bukan alamat internal Node.

Nginx Proxy Manager dan NADI direncanakan berada pada server fisik yang sama. Jika keduanya berjalan pada network namespace host yang sama, `HOST=127.0.0.1` tepat. Jika Nginx Proxy Manager berjalan dalam container Docker, `127.0.0.1` di dalam container menunjuk container itu sendiri: upstream harus memakai alamat host yang dapat dijangkau container, dan NADI harus bind ke interface yang sesuai. Batasi port Node dengan firewall agar hanya proxy yang bisa mengaksesnya. HTTPS Cloudflare sampai proxy tidak otomatis mengenkripsi koneksi proxy sampai NADI bila keduanya berkomunikasi melalui jaringan lain.

Staging harus memiliki `.env`, database platform, dan direktori `LocalAuth` sendiri. Gunakan nomor WhatsApp uji dan penerima uji untuk staging agar pengujian tidak mengirim notifikasi nyata. Jangan menyalin berkas sesi WhatsApp produksi ke staging.

## Komponen yang diperlukan

- Node.js 24 untuk build dan menjalankan NestJS 11.
- MySQL untuk database platform dan akses baca ke database SIAM. Keduanya boleh berada pada server berbeda.
- Chromium/Puppeteer yang dapat dijalankan oleh akun service. `whatsapp-web.js` mengotomatiskan WhatsApp Web.
- Disk persisten untuk direktori `WWEBJS_AUTH_PATH` dan backup MySQL.
- Reverse proxy HTTPS di depan Node. Node sebaiknya bind ke `127.0.0.1`.

## Variabel `.env`

Salin `.env.example`, lalu isi nilainya pada server. Untuk pengembangan lokal gunakan `.env.local`; aplikasi membaca `.env.local` lebih dulu, lalu `.env`. Nilai environment proses tidak ditimpa. Kedua file rahasia diabaikan Git. Jangan commit isinya. Password MySQL kosong dapat ditulis sebagai `MYSQL_PASSWORD=` atau `SIAM_PASSWORD=` pada lingkungan lokal yang memang tidak memakai password.

| Variabel | Fungsi |
| --- | --- |
| `HOST`, `PORT` | Alamat lokal dan port NestJS; default `127.0.0.1:7823` |
| `PUBLIC_ORIGIN` | Origin persis yang dibuka browser, misalnya `https://wa.example.internal` |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | Database platform; perlu hak baca/tulis tabel aplikasi |
| `SIAM_HOST`, `SIAM_PORT`, `SIAM_USER`, `SIAM_PASSWORD`, `SIAM_DATABASE` | Koneksi baca ke `siam.users` |
| `WWEBJS_AUTH_PATH` | Lokasi disk persisten berkas sesi WhatsApp |
| `BROWSER_EXECUTABLE_PATH` | Opsional; path Chrome/Edge Chromium bila browser bawaan Puppeteer tidak tersedia |
| `WWEBJS_WEB_VERSION` | Opsional; pin versi WhatsApp Web yang sudah ada di `.wwebjs_cache/` untuk pemulihan kompatibilitas sementara |

Password SIAM diverifikasi terhadap hash bcrypt Laravel. Kolom `akses` harus berupa array JSON yang mengandung string `ALL`, misalnya `["ALL"]`. Akun MySQL SIAM sebaiknya hanya mendapat `SELECT` pada `users`; platform tidak mengubah data SIAM.

## Persiapan MySQL

1. Buat database platform, contoh `wa_notifications`, dengan charset `utf8mb4`.
2. Jalankan `npm run db:setup` untuk menerapkan [sql/schema.sql](../sql/schema.sql) di database tersebut.
3. Buat akun platform dengan hak hanya pada database platform. Buat akun SIAM terpisah dengan hak baca minimum.
4. Pastikan waktu server dan MySQL tersinkron; antrean retry memakai `UTC_TIMESTAMP()`.

Jalankan `node scripts/check-db.js` untuk memeriksa kedua koneksi dan keberadaan tabel platform tanpa mengubah data. Bila koneksi berhasil tetapi tabel platform belum lengkap, jalankan `npm run db:setup` sebelum menyalakan aplikasi. Script hanya menjalankan SQL dari repository dan memakai koneksi platform, bukan koneksi SIAM.

Tabel `applications` menyimpan hash kunci API; `jobs` dan `recipients` menyimpan pekerjaan serta pesan hasil render; `delivery_attempts` menyimpan hasil percobaan; `panel_sessions` menyimpan hash token login. `LocalAuth` **tidak** disimpan di MySQL.

## Menjalankan

```text
npm ci
npm run build
npm test
npm start
```

Gunakan service manager agar proses otomatis hidup kembali. Arahkan reverse proxy ke `HOST:PORT`, aktifkan HTTPS, dan teruskan header `Host`/`Origin` secara benar. `PUBLIC_ORIGIN` harus sama persis dengan origin browser; jika berbeda, POST panel akan ditolak `403`. Jangan jalankan `serverWa.bat` untuk NestJS karena itu entrypoint lama.

Di Windows Server, jalankan build dan aplikasi di bawah akun service yang mempunyai izin pada direktori aplikasi, cache browser Puppeteer, dan `WWEBJS_AUTH_PATH`. Di Ubuntu 24, jalankan lewat service manager seperti systemd dengan direktori kerja repository dan user khusus; pastikan dependensi Linux untuk Chromium/Puppeteer terpasang. Perintah build dan start sama pada kedua OS, tetapi path `WWEBJS_AUTH_PATH` disesuaikan per mesin. Setelah instalasi dependensi, periksa bahwa browser Puppeteer benar-benar tersedia sebelum menguji QR.

Jika `npm ci` memberi peringatan bahwa skrip instalasi Puppeteer belum dijalankan dan startup gagal dengan `Could not find Chrome`, isi `BROWSER_EXECUTABLE_PATH` dengan path Chrome/Edge Chromium yang sudah terpasang, atau pasang browser Puppeteer sesuai panduan resminya. Nilai ini berbeda antara Windows dan Ubuntu; jangan salin path Windows ke staging Linux.

Jalankan `node scripts/check-browser.js` untuk memeriksa bahwa Chromium dapat dibuka tanpa menghubungi WhatsApp. Pada Windows, bila Edge bawaan gagal dengan error Puppeteer, gunakan Chrome for Testing yang versinya sesuai Puppeteer. Cache browser lokal dapat disimpan pada `.puppeteer-cache/` dan direktori ini diabaikan Git.

Saat boot, program mengecek MySQL dan mengambil advisory lock `wa-notifications-single-worker`. Jika lock sudah dipegang proses lain, server gagal start. Ini mencegah dua proses mengendalikan antrean dan sesi WhatsApp yang sama. Siapkan satu instance aplikasi; jangan buat beberapa replika dengan auth path yang sama.

## Pemeriksaan setelah deploy

1. Masuk ke panel memakai akun SIAM `ALL`; pastikan akun lain ditolak.
2. Pastikan panel menampilkan QR bila belum terhubung, lalu pindai dengan nomor WhatsApp pengirim.
3. Buat aplikasi internal uji dan simpan API key di secret store aplikasi asal.
4. Kirim pesan ke nomor uji internal, pantau ID job dan status item.
5. Uji batch kecil, putuskan koneksi sementara, dan periksa bahwa antrean menunggu lalu melanjutkan.
6. Uji restart ketika tidak ada item `sending`, lalu pastikan job lama masih dapat dibaca.

## Backup dan pemulihan

Cadangkan database platform dan direktori `WWEBJS_AUTH_PATH` secara berkala. Batasi akses backup karena berisi nomor, isi pesan, dan sesi WhatsApp. Pada pemulihan, hentikan proses lama, pulihkan database serta sesi pada server tujuan, lalu jalankan **satu** proses baru. Jika sesi WhatsApp tidak dapat dipulihkan, panel akan meminta QR ulang. Item `sending` yang tertinggal berubah menjadi `needs_review`, bukan otomatis dikirim ulang.

## Masalah umum

| Gejala | Periksa |
| --- | --- |
| Server gagal start | Kredensial MySQL, tabel skema, dan apakah advisory lock dipegang proses lain |
| Login selalu gagal | Koneksi baca SIAM, hash bcrypt, format `akses`, serta keberadaan email |
| Panel tidak dapat POST | Kesesuaian `PUBLIC_ORIGIN`, HTTPS, dan header Origin browser |
| QR terus muncul | Disk `LocalAuth` persisten, izin tulis, dan sesi perangkat WhatsApp |
| Batch berhenti `queued` | Status koneksi panel; worker menunggu WhatsApp `ready` |
| Item `needs_review` | Periksa percobaan dan chat pada perangkat sebelum memilih kirim ulang |
| API `409` | Aplikasi asal memakai `request_id` lama untuk isi yang berubah |

`npm audit` saat migrasi masih melaporkan advisori pada sebagian dependensi transitif, terutama rantai Puppeteer/`whatsapp-web.js`. Periksa ulang advisori dan versi yang aman sebelum membuka layanan pada domain publik. Jangan menjalankan `npm audit fix --force` tanpa tes regresi sesi WhatsApp.

Jika profil `LocalAuth` lama gagal memuat WhatsApp Web setelah pergantian browser atau library, gunakan direktori sesi baru melalui `WWEBJS_AUTH_PATH` dan pindai QR ulang. Jangan hapus profil lama sebelum login baru benar-benar siap. Pada pengujian Windows 2026-11-26 dengan `whatsapp-web.js` 1.34.8, versi WhatsApp Web terbaru tidak menyediakan `WAWebSocketModel.Socket` yang ditunggu library; pin ke versi HTML yang tersedia di `.wwebjs_cache/` berhasil memunculkan QR dengan profil baru. Pin ini hanya jalan jika file cache versi tersebut tersedia pada mesin yang menjalankan aplikasi. Perlakukan sebagai solusi sementara dan uji ulang saat library atau WhatsApp Web berubah.

## Rujukan infrastruktur

- [Cloudflare: status proxy DNS](https://developers.cloudflare.com/dns/proxy-status/) dan [mode SSL/TLS](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/).
- [Nginx Proxy Manager: guide](https://nginxproxymanager.com/guide/) untuk proxy host dan sertifikat.
- [Puppeteer: troubleshooting](https://pptr.dev/troubleshooting) untuk dependensi dan sandbox Chromium pada Linux; [instalasi](https://pptr.dev/guides/installation) untuk browser yang diunduh saat pemasangan paket.
