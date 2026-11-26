# Panduan NestJS pada NADI ITG

Dokumen ini ditujukan untuk pengembang yang baru belajar NestJS. Bacalah sambil membuka file yang disebut, lalu ikuti satu request dari controller sampai database.

## Mengapa NestJS di sini?

NestJS memberi struktur untuk route HTTP, guard, dan dependency injection. Proyek ini memakai NestJS 11 dengan adapter Express bawaan. Pilihan ini **tidak mengubah** cara `whatsapp-web.js` mengirim pesan: worker tetap berjalan serial untuk satu nomor. MySQL tetap menjadi penyimpanan pekerjaan; tidak ada Redis atau ORM. NestJS dipilih untuk menjaga batas API dan akses panel jelas ketika jumlah aplikasi internal bertambah.

## Peta konsep ke file

| Konsep NestJS | Peran | File |
| --- | --- | --- |
| Bootstrap | Membuat aplikasi, middleware keamanan, static panel, dan listener HTTP | `src/main.ts` |
| Module | Daftar controller dan provider yang dipakai aplikasi | `src/app.module.ts` |
| Controller | Memetakan URL dan metode HTTP ke fungsi | `src/nest/api.controller.ts`, `src/nest/panel.controller.ts` |
| Guard | Memutuskan apakah request boleh masuk ke handler | `src/nest/guards.ts` |
| Provider | Objek yang dapat dibuat dan diinjeksi Nest | `PanelGuard`, `AppGuard` di `AppModule` |
| Helper domain | Aturan batch, autentikasi, dan pengiriman yang tidak bergantung pada HTTP | `src/jobs.js`, `src/auth.js`, `src/worker.js` |

Controller memanggil helper yang sudah ada karena migrasi ini memindahkan lapisan HTTP tanpa menulis ulang logika pengiriman. `allowJs` pada `tsconfig.json` membuat helper tersebut ikut tersalin ke `dist/`. Ini adalah batas migrasi yang sengaja dijaga: setelah semua integrasi nyata teruji, helper dapat dikonversi ke TypeScript satu per satu tanpa mengubah API.

## Satu request batch, langkah demi langkah

1. `NestFactory.create(AppModule)` di `main.ts` menyiapkan container Nest. `AppModule` mendaftarkan `ApiController` dan `AppGuard`.
2. Request `POST /api/batches` masuk ke adapter Express. Middleware di `main.ts` memeriksa Origin untuk request browser dan memasang header keamanan.
3. `AppGuard.canActivate()` membaca header `X-API-Key`, mencari hash kunci aktif, dan menaruh identitas aplikasi di `req.application`. Bila tidak valid, guard melempar `UnauthorizedException` dan handler tidak berjalan.
4. Method `ApiController.batch()` menerima body lewat decorator `@Body()` dan request lewat `@Req()`. `@Post('batches')` menentukan route; `@HttpCode(202)` menetapkan respons pekerjaan baru.
5. `prepare()` dalam `jobs.js` memvalidasi payload dan merender pesan per penerima. `createJob()` memakai transaksi MySQL. Bila `request_id` sama, ia membandingkan hash isi untuk menentukan apakah ini pengulangan aman atau konflik.
6. Controller mengembalikan ID job. Worker terpisah mengambil item dari database. Request HTTP **tidak** menunggu 100 pesan terkirim.

`HttpException` dipakai untuk input yang salah (`400`), konflik `request_id` (`409`), dan rate limit (`429`). Guard menangani kegagalan autentikasi (`401`). Nest menangani serialisasi JSON dari nilai yang dikembalikan controller. `@Res({ passthrough: true })` hanya dipakai untuk menyesuaikan status `200` pada request idempoten; response body tetap diserialisasi Nest.

## Login panel

`PanelAuthController` terpisah karena route login belum memiliki cookie. Helper `auth.js` mencari email pada `siam.users`, memverifikasi bcrypt Laravel, lalu memeriksa `akses` sebagai array JSON yang berisi `ALL`. Token sesi acak disimpan sebagai hash pada MySQL dan dikirim lewat cookie. `PanelGuard` memeriksa ulang sesi dan akses SIAM pada setiap request panel; jika hak `ALL` dicabut di SIAM, akses panel ikut berhenti.

Route panel lain berada pada `PanelController` dengan `@UseGuards(PanelGuard)` di tingkat class. `@Req()` memberi user yang sudah diverifikasi. QR, daftar aplikasi, dan rincian pesan tidak tersedia tanpa guard.

## Siklus hidup proses

`main.ts` mengecek MySQL, memulai worker, membuat aplikasi Nest, memulai client WhatsApp, lalu membuka port HTTP. `startWorker()` mengambil MySQL advisory lock: hanya satu proses boleh menjalankan worker pada database yang sama. Saat server restart, item berstatus `sending` diubah menjadi `needs_review`, sebab tidak bisa diketahui pasti apakah WhatsApp menerima pesan tepat sebelum proses berhenti.

Worker **bukan** request handler Nest. Ia hidup selama proses Node berjalan dan membaca antrean MySQL. Pada skala satu nomor, ini lebih sederhana daripada menambah BullMQ/Redis. Jika suatu hari worker dipisah menjadi service tersendiri, pertahankan aturan satu sesi, satu pemilik lock, dan status ambigu.

## Mencoba perubahan kecil

Untuk menambah endpoint status baru: (1) tentukan apakah untuk aplikasi atau panel, (2) tambahkan method pada controller yang tepat, (3) pastikan guard tingkat class tetap berlaku, (4) taruh aturan domain di helper bila dipakai lebih dari satu route, (5) tambah tes yang memeriksa perilaku, dan (6) perbarui `docs/api.md`. Hindari menaruh logika pengiriman di controller.

Perintah penting:

```text
npm ci
npm run build
npm test
npm start
```

`npm run build` menjalankan `tsc` dan menghasilkan `dist/`, yang diabaikan Git. `npm start` menjalankan `dist/main.js`, sehingga build harus dilakukan setelah mengubah TypeScript. `npm test` membangun terlebih dahulu. Variabel `.env` dibaca oleh `src/config.js` ketika helper diimpor; tes lokal mengisi nilai tiruan tanpa menghubungi SIAM.
