# Desain Platform Notifikasi WhatsApp Internal

Nama resmi yang dipilih setelah desain awal: **NADI ITG — Notifikasi Aplikasi dan Informasi**.

Tanggal: 2026-11-26

## Tujuan dan batasan

Platform ini melayani notifikasi aktivitas penting dari aplikasi internal melalui satu nomor WhatsApp. Tim internal mengelolanya melalui panel web pada domain publik dengan HTTPS. AISnet memulai notifikasi gaji melalui tombol di aplikasinya; AISnet mengambil daftar penerima dari databasenya dan mengirim satu request batch berisi template serta data penerima. Tidak ada jadwal otomatis penggajian di platform ini.

Versi pertama mendukung pesan teks, satu sesi WhatsApp, satu antrean pengiriman, API pesan tunggal dan batch, status pengiriman, serta panel pengelolaan. Integrasi pengiriman tetap memakai `whatsapp-web.js`. Platform tidak menyediakan API daftar nomor penerima karena data itu dimiliki aplikasi asal.

Pengembangan dilakukan di repository ini. `server.js` yang sekarang menjadi acuan perilaku API awal; modul API, worker, akses data, dan frontend ditambahkan secara bertahap. Bila endpoint lama masih dipakai, endpoint tersebut tetap tersedia selama migrasi pemanggil dan baru dihentikan setelah alur baru terverifikasi.

Keputusan implementasi setelah spesifikasi awal: backend platform baru memakai NestJS 11 dan TypeScript dengan adapter Express. Alur HTTP berada pada controller dan guard NestJS; helper domain JavaScript yang sudah diuji dipertahankan sementara melalui `allowJs` agar migrasi framework tidak mengubah semantik pengiriman. Frontend tetap HTML/CSS/JavaScript biasa dan MySQL tetap menjadi antrean persisten.

## Komponen dan alur data

1. Aplikasi internal mengirim request HTTPS dengan kredensial API khusus aplikasi dan `request_id` unik. Kredensial aplikasi tidak dipakai di browser.
2. API memvalidasi kredensial, ukuran request, nomor, isi pesan, placeholder, dan `request_id`. Request yang sama dari aplikasi yang sama mengembalikan pekerjaan yang sudah ada. `request_id` yang sama dengan isi berbeda ditolak.
3. API menyimpan pekerjaan dan item penerima di MySQL, lalu segera mengembalikan ID pekerjaan dan status `queued`. Respons ini tidak berarti pesan sudah terkirim.
4. Satu worker mengirim item secara bertahap melalui satu client `whatsapp-web.js`, menyimpan hasil setiap percobaan, dan melanjutkan pekerjaan yang belum selesai setelah restart.
5. Aplikasi asal mengambil status pekerjaan serta hasil per penerima melalui API. Panel tim menampilkan data yang sama dan status sesi WhatsApp.

MySQL menyimpan akun aplikasi, hash kunci API, metadata pekerjaan, item penerima, status, dan riwayat percobaan. Berkas `LocalAuth` disimpan di disk persisten terpisah dari MySQL. Hanya satu proses worker boleh mengendalikan sesi dan antrean pada satu waktu.

## Kontrak API

- `POST /api/messages`: satu penerima dan satu pesan teks.
- `POST /api/batches`: satu template teks, data bersama, dan daftar penerima beserta data masing-masing. Batas awal 200 penerima per request; batas ini dapat dikonfigurasi. Setiap placeholder wajib terisi sebelum pekerjaan diterima.
- `GET /api/jobs/{id}`: status dan ringkasan jumlah `queued`, `sending`, `sent`, `failed`, serta `needs_review`.
- `GET /api/jobs/{id}/recipients`: status, alasan gagal, dan jumlah percobaan per penerima, dengan paginasi.

Contoh batch AISnet: `template` berisi `Selamat pagi, {{nama}}...`, `data` berisi periode dan tanggal transfer, sedangkan tiap entri `recipients` berisi `phone` dan `nama`. Template ditentukan aplikasi asal; platform hanya mengisi placeholder dan mengirim pesan yang dihasilkan. Sekitar 100 penerima muat dalam satu request API, tetapi tetap menjadi sekitar 100 pengiriman WhatsApp individual.

## Identitas dan akses

Panel memakai login SIAM: pengguna memasukkan email dan kata sandi, lalu backend mencari pengguna pada `siam.users` dan memverifikasi kata sandi terhadap hash bcrypt standar Laravel di kolom `password`. Implementasi harus memakai verifier bcrypt yang kompatibel dengan hash Laravel yang ada, termasuk prefiks hash yang digunakan di data SIAM, tanpa mengubah hash di SIAM. Hanya pengguna yang nilai kolom `akses`-nya memuat `ALL` yang boleh masuk. Nilai `akses` diperlakukan sebagai data terstruktur (contoh `["ALL"]`), bukan pencarian substring. Akses panel diperiksa ulang pada sesi aktif agar pencabutan akses di SIAM berlaku tanpa menunggu pengguna membuat akun baru.

Platform tidak menyimpan salinan kata sandi SIAM. Koneksi ke SIAM menggunakan kredensial database dengan hak baca minimum yang diperlukan. Sesi panel memakai cookie `HttpOnly`, `Secure`, dan `SameSite`, serta pembatasan percobaan login. QR dan rincian pekerjaan hanya tersedia setelah login. Setiap aplikasi internal memiliki kunci API sendiri, disimpan sebagai hash pada platform, dan dapat dicabut tanpa memengaruhi aplikasi lain. Kunci dikirim dalam header, bukan query URL.

Frontend dan API dilayani dari satu origin HTTPS. Reverse proxy menangani TLS; backend tidak dibuka langsung ke internet. Endpoint API memvalidasi ukuran payload dan menerapkan batas request per aplikasi.

## Status dan penanganan kegagalan

Status item mencakup `queued`, `sending`, `sent`, `failed`, dan `needs_review`. `sent` berarti pemanggilan pengiriman berhasil dan identitas pesan tercatat; bila tersedia, acknowledgment WhatsApp dapat dicatat terpisah agar status terkirim ke perangkat tidak disamakan dengan sekadar diterima oleh API.

- Nomor dengan format salah ditolak saat validasi. Nomor yang dinyatakan tidak terdaftar gagal permanen dan tidak dicoba ulang.
- Jika koneksi WhatsApp terputus atau sesi memerlukan QR baru, seluruh antrean dijeda. Worker melanjutkan setelah sesi siap; jeda tidak menghabiskan jatah retry item.
- Kesalahan sementara yang jelas terjadi sebelum pesan diterima oleh WhatsApp dicoba ulang dengan jeda bertahap, misalnya setelah 1, 5, lalu 15 menit. Setelah batas percobaan tercapai, item menjadi `failed`.
- Bila hasil tidak dapat dipastikan, misalnya proses mati ketika `sendMessage` berlangsung, item menjadi `needs_review` dan tidak otomatis dikirim ulang untuk menghindari duplikasi.
- Panel dan API menyimpan kode alasan, waktu, jumlah percobaan, serta detail teknis yang aman untuk operator. Status `suspended` tidak dinyatakan pasti hanya dari event terputus atau gagal autentikasi; tampilkan dugaan masalah akun yang perlu diperiksa.

Operator dapat memeriksa item `needs_review` dan memutuskan tindakan lanjutan. Pengiriman ulang manual harus tercatat dan dibatasi hak aksesnya. AISnet tidak perlu menekan tombol lagi untuk retry otomatis atau pemulihan koneksi biasa.

## Panel dan operasi

Panel responsif menampilkan login, ringkasan koneksi, QR untuk menyambungkan sesi, daftar aplikasi internal dan pengelolaan kunci, daftar pekerjaan, rincian per penerima, dan item yang perlu pemeriksaan. Pengguna tidak dapat melihat kembali nilai penuh kunci API setelah pembuatannya.

Deployment membutuhkan domain publik dengan HTTPS, proses Node yang otomatis hidup kembali, MySQL yang dicadangkan, dan disk persisten untuk `LocalAuth`. Perubahan `whatsapp-web.js` atau WhatsApp Web dapat memengaruhi pengiriman karena integrasi ini tidak resmi; pemantauan status sesi dan pemberitahuan ke operator menjadi bagian dari operasi rutin.

## Verifikasi penerimaan

- Pengguna SIAM dengan `akses` memuat `ALL` dapat login; pengguna lain ditolak. Kata sandi tidak disimpan ulang.
- Kunci API aplikasi hanya dapat mengakses pekerjaan aplikasinya sendiri. Kunci yang dicabut ditolak.
- Batch AISnet dengan sekitar 100 penerima dan satu template menghasilkan pesan personal yang benar tanpa menunggu seluruh pengiriman dalam respons API.
- `request_id` mencegah batch ganda saat request diulang; isi berbeda dengan ID sama ditolak.
- Gangguan koneksi menjeda dan melanjutkan antrean; restart tidak menghilangkan progres yang sudah tersimpan.
- Nomor tidak valid, kegagalan sementara, dan hasil yang tidak pasti menghasilkan penanganan serta alasan yang berbeda.
- Pengujian dengan nomor internal dilakukan sebelum AISnet memakai endpoint produksi.
