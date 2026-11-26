# Referensi API NADI ITG

Semua endpoint pada dokumen ini berada di origin HTTPS platform. Tambahkan header `X-API-Key: <kunci aplikasi>` untuk setiap request. Kunci dibuat oleh operator panel dan hanya tampil sekali. Setiap aplikasi hanya dapat membaca job miliknya. Kunci API dipakai **di server aplikasi asal**, bukan pada browser AISnet.

## Membuat batch

`POST /api/batches`, `Content-Type: application/json`. Maksimal 200 penerima dan body 256 KiB. `request_id` wajib unik per aplikasi dan berisi 1–120 karakter huruf, angka, `.`, `_`, `:`, atau `-`. Nomor menerima format lokal `08…` atau internasional `62…`, lalu dinormalisasi ke angka internasional. Nomor duplikat dalam satu batch ditolak.

```json
{
  "request_id": "aisnet-gaji-2026-10",
  "template": "Selamat pagi, {{nama}}. Gaji periode {{periode}} telah dikirim pada {{tanggal_transfer}}. Slip gaji tersedia di AISnet.",
  "data": {
    "periode": "2026-09-26 s.d 2026-10-25",
    "tanggal_transfer": "31 Oktober 2026"
  },
  "recipients": [
    { "phone": "081234567890", "nama": "Ilham Muhammad Yusuf, S.Kom" },
    { "phone": "628123456791", "nama": "Pegawai Lain" }
  ]
}
```

`{{nama}}` diisi dari tiap penerima; `{{periode}}` dan `{{tanggal_transfer}}` dari `data`. Nilai penerima dengan nama kunci sama mengalahkan nilai bersama. Semua placeholder harus terisi. Template dikirim satu kali dalam request; WhatsApp tetap mengirim pesan satu per satu kepada penerima.

Pekerjaan baru menghasilkan `202 Accepted`:

```json
{ "id": "a60bb51f-556e-4560-a073-97430698b112", "status": "queued", "total": 2, "existing": false }
```

Mengulang `request_id` dengan pesan hasil render yang sama menghasilkan `200 OK` dengan ID lama dan `existing: true`. ID sama dengan isi berbeda menghasilkan `409 Conflict`. AISnet sebaiknya membuat `request_id` stabil untuk satu aksi tombol, lalu menyimpan ID job responsnya. Jangan membuat ID baru hanya karena respons HTTP awal terlambat.

## Pesan tunggal

`POST /api/messages` menggunakan body:

```json
{ "request_id": "aisnet-aktivitas-12345", "phone": "081234567890", "message": "Aktivitas penting telah selesai." }
```

Respons dan aturan idempotensi sama dengan batch.

## Memantau pekerjaan

`GET /api/jobs/{id}` mengembalikan ringkasan:

```json
{
  "job": {
    "id": "a60bb51f-556e-4560-a073-97430698b112",
    "request_id": "aisnet-gaji-2026-10",
    "application": "AISnet",
    "total": 2,
    "queued": 0,
    "sending": 0,
    "sent": 1,
    "failed": 1,
    "needs_review": 0,
    "created_at": "2026-10-31T08:00:00.000Z"
  }
}
```

`GET /api/jobs/{id}/recipients?page=1` mengembalikan maksimal 100 penerima per halaman beserta `phone`, `status`, `reason_code`, `reason_detail`, `attempts`, dan `updated_at`. Job milik aplikasi lain tampil sebagai `404`.

Status `sent` berarti panggilan `sendMessage` berhasil dan dicatat, bukan bukti pesan dibaca. `failed` berisi alasan seperti `not_registered` atau `lookup_error`. `needs_review` berarti hasil tidak dapat dipastikan; operator panel memutuskan apakah perlu kirim ulang. Saat koneksi WhatsApp putus, item tetap `queued` sampai sesi siap. AISnet tidak perlu menekan tombol lagi.

## Kesalahan umum

| HTTP | Arti |
| --- | --- |
| `400` | Body, nomor, template, placeholder, atau `request_id` tidak valid |
| `401` | Kunci API tidak ada, salah, atau dicabut |
| `404` | Job tidak ada atau bukan milik aplikasi ini |
| `409` | `request_id` sudah dipakai untuk isi berbeda |
| `413` | Body melewati 256 KiB |
| `429` | Lebih dari 120 request aplikasi dalam satu menit |
| `500` | Kesalahan platform; catat waktu, endpoint, dan ID job bila ada, lalu hubungi operator |

API awal `server.js` di akar repo memakai kontrak lama `/send-message` dan `/send-broadcast`. Kontrak itu terpisah dari API NestJS dan tidak boleh dijadikan acuan integrasi AISnet baru.
