# Arsitektur NADI ITG

## Gambaran

```mermaid
flowchart LR
  AIS[AISnet / aplikasi internal] -->|HTTPS + X-API-Key| API[NestJS API]
  OP[Operator SIAM] -->|HTTPS + cookie| PANEL[Panel web]
  PANEL --> API
  API --> DB[(MySQL platform)]
  API --> SIAM[(siam.users, baca saja)]
  DB --> WORKER[Worker serial]
  WORKER --> WA[whatsapp-web.js / Puppeteer]
  WA --> SESSION[(LocalAuth di disk persisten)]
```

NestJS menangani HTTP. `AppModule` mendaftarkan controller dan guard. `ApiController` menerima pekerjaan dari aplikasi; `PanelAuthController` menangani login; `PanelController` melayani operator. `PanelGuard` memeriksa sesi dan akses SIAM pada setiap request; `AppGuard` memeriksa kunci aplikasi. Helper `auth.js`, `jobs.js`, `worker.js`, dan `whatsapp.js` memegang aturan domain yang sudah ada sebelum migrasi ke NestJS. Tidak ada Redis atau ORM: MySQL yang sama menyimpan antrean, hasil, dan sesi panel.

## Alur satu batch

1. AISnet mengambil nomor dari databasenya, lalu mengirim satu `POST /api/batches` dengan `request_id`, template, data bersama, dan data penerima.
2. Guard mencari hash API key pada `applications`. `jobs.js` menormalkan nomor, mengisi placeholder, menolak duplikat, dan menghitung hash hasil render.
3. Transaksi MySQL membuat satu `jobs` dan seluruh `recipients`. Kombinasi `(application_id, request_id)` unik. Request ulang dengan hasil render sama mengembalikan job lama; isi berbeda mendapat `409`.
4. API menjawab sebelum WhatsApp selesai. Worker mengambil satu item `queued` pada satu waktu, memeriksa pendaftaran nomor, lalu mengirim lewat satu client WhatsApp.
5. AISnet melakukan polling status job. Panel menampilkan hal yang sama beserta kasus yang perlu pemeriksaan.

## Arti status

| Status item | Arti | Tindakan |
| --- | --- | --- |
| `queued` | Menunggu worker atau jadwal retry | Otomatis diproses saat WhatsApp siap |
| `sending` | Sedang diperiksa/dikirim | Setelah restart berubah menjadi `needs_review` karena hasil bisa tidak pasti |
| `sent` | `sendMessage` mengembalikan hasil dan ID dicatat | Bukan bukti pesan dibaca |
| `failed` | Nomor tidak terdaftar atau lookup gagal setelah batas retry | Aplikasi asal melihat kode alasan |
| `needs_review` | Hasil kirim tidak dapat dipastikan | Operator memeriksa sebelum mengirim ulang |

Jeda satu detik setelah pengiriman di `worker.js` menjaga proses serial; itu **bukan jaminan** terhindar dari pembatasan WhatsApp. Perubahan koneksi membuat antrean menunggu. Error dari `sendMessage` dianggap tidak pasti dan tidak diulang otomatis untuk menghindari pesan ganda. Hanya error lookup sebelum pengiriman yang dicoba ulang otomatis.

## Batas keamanan dan data

- Browser operator tidak menerima API key aplikasi; kunci baru hanya tampil sekali saat dibuat. Database menyimpan SHA-256 kunci acak, bukan nilai aslinya.
- Login panel memeriksa email dan hash bcrypt Laravel pada `siam.users`, lalu memeriksa `akses` sebagai array JSON. Kata sandi tidak disalin. Sesi panel disimpan sebagai hash token di MySQL, dikirim lewat cookie `HttpOnly`, `SameSite=Strict`, dan `Secure` bila origin HTTPS.
- SIAM memakai akun database dengan hak `SELECT` minimum. Database platform menyimpan isi pesan, nomor, dan status; batasi akses serta backup-nya.
- Backend sebaiknya hanya bind ke localhost. Reverse proxy memberi TLS dan domain publik. `LocalAuth` memerlukan disk persisten serta satu pemilik proses.
- `whatsapp-web.js` adalah integrasi tidak resmi; event koneksi tidak selalu membuktikan akun terkena suspend. Tampilkan alasan yang benar-benar diketahui.

## Batas skala

Desain ini sengaja untuk satu nomor dan satu worker. `GET_LOCK` mencegah dua worker aktif pada database yang sama. Jika kelak ada banyak nomor atau proses, pisahkan kepemilikan sesi dan strategi antrean terlebih dahulu. Mengganti adapter HTTP NestJS tidak mempercepat pengiriman WhatsApp yang berjalan serial.
