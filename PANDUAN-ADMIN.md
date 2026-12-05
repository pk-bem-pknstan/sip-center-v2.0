# Panduan Admin: Halaman Info Event

Halaman **Info Event** (`info-lomba.html`) menampilkan empat tab:
**Lomba, Seminar, Sertifikasi, Lainnya**. Datanya berasal dari dua sumber:

| Tab | Sumber | Di mana diatur |
| --- | --- | --- |
| Lomba | Google Apps Script (JSON), tidak berubah | `CONFIG.competitionUrl` di `js/utils.js` |
| Seminar, Sertifikasi, Lainnya | Google Sheets **Database Info Kegiatan** | `CONFIG.eventUrl` di `js/utils.js` |

Tab **Lainnya** hanya muncul jika ada kegiatan yang masuk ke sana.

## 1. Menerbitkan Google Sheets

1. Buka sheet, pilih **File → Share → Publish to web**.
2. Pilih sheet yang dipakai dan format **CSV** (link berakhiran `pubhtml` juga bisa).
3. Tempel link ke `CONFIG.eventUrl`.

Perubahan di sheet tampil di website dalam **maksimal ±7 menit** (cache browser).
Untuk melihatnya langsung, buka tab baru atau tutup dan buka kembali browser.

## 2. Kolom sheet

Baris pertama adalah nama kolom. Huruf besar/kecil, spasi, dan garis bawah tidak
berpengaruh (`Tanggal Pelaksanaan` = `tanggal_pelaksanaan`). Hanya **judul** yang wajib.
Contoh lengkap ada di `data/info-kegiatan.csv`.

| Kolom | Isi | Nama lain yang dikenali |
| --- | --- | --- |
| `judul` | Nama kegiatan (**wajib**) | judul kegiatan, nama kegiatan, nama acara, nama event |
| `jenis` | Seminar, Webinar, Workshop, Sertifikasi, dll. Boleh lebih dari satu, pisahkan dengan koma | kategori, tipe |
| `tab` | *(opsional)* `seminar`, `sertifikasi`, atau `lainnya` untuk menentukan tab secara manual | halaman, tampilkan di |
| `penyelenggara` | Nama penyelenggara | organizer, pelaksana, panitia |
| `poster` | Link gambar atau file Google Drive | gambar, image |
| `tanggal_pelaksanaan` | Tanggal acara (lihat format di bawah) | tanggal acara, tanggal kegiatan, tanggal |
| `tanggal_selesai` | *(opsional)* untuk acara beberapa hari | tanggal akhir, sampai, hingga |
| `deadline` | Batas akhir pendaftaran | batas pendaftaran, penutupan pendaftaran |
| `lokasi` | Tempat atau platform (Zoom, Aula, Hybrid) | tempat, platform, format |
| `biaya` | Misalnya `Gratis` atau `Rp25.000`. Kosong dianggap Gratis | fee, harga, htm |
| `sertifikat` | Misalnya `E-sertifikat + 4 JP` | fasilitas, benefit |
| `deskripsi` | Penjelasan singkat | keterangan, detail, tema |
| `link_pendaftaran` | Link form pendaftaran (memunculkan tombol **Daftar Sekarang**) | link daftar, registrasi |
| `link_informasi` | Link tambahan atau teks berisi link | link info, guidebook |

## 3. Format tanggal

Yang paling aman: `2026-12-31`. Format lain yang juga terbaca:

- `31/12/2026`, `31 Desember 2026`, `31 Des 2026`
- Rentang di satu sel `tanggal_pelaksanaan`: `12-13 Desember 2026`,
  `30 Desember - 2 Januari 2027`, `12 Desember 2026 s/d 13 Desember 2026`
- Atau isi `tanggal_pelaksanaan` (hari pertama) dan `tanggal_selesai` (hari terakhir).

Aturan status kartu:

- **Segera Berakhir** (ditandai kuning): deadline 7 hari lagi atau kurang.
- **Sudah Lewat** (abu-abu, dipindah ke bagian bawah): deadline lewat, atau acara sudah
  melewati hari terakhirnya.
- Jika `deadline` kosong, tanggal pelaksanaan dipakai sebagai batas.
- Teks tanggal yang tidak terbaca tetap ditampilkan apa adanya, tetapi tidak ikut
  menghitung status.

## 4. Penentuan tab

1. Jika kolom `tab` terisi (`seminar`, `sertifikasi`, `lainnya`), nilai itu dipakai.
2. Jika tidak, otomatis dari kolom `jenis` dan `judul`:
   - mengandung *sertifikasi, sertifikat, brevet, lisensi* → **Sertifikasi**
   - *seminar, webinar, talk, kuliah umum, diskusi, konferensi, simposium*, atau `jenis` kosong → **Seminar**
   - selain itu (workshop, pelatihan, dll.) → **Lainnya**

## 5. Poster dan link

- Poster: link gambar langsung, atau link file Google Drive
  (`drive.google.com/file/d/.../view`) dengan akses **Anyone with the link**.
  Link **folder** Drive tidak didukung. Jika gambar gagal dimuat, poster default dipakai.
- Demi keamanan, hanya link HTTPS dari domain yang diizinkan yang aktif
  (daftar `ALLOWED_HOSTS` di `js/utils.js`): Google (Docs, Drive, Forms, `forms.gle`),
  Instagram, Zoom, `bit.ly`, `s.id`, `linktr.ee`, `pknstan.ac.id`, `bempknstan.com`,
  Unsplash. Link dari domain lain ditampilkan sebagai teks biasa dan tombol daftarnya
  tidak muncul. Untuk mengizinkan domain baru, tambahkan ke `ALLOWED_HOSTS`.

## 6. Jika data tidak muncul

Buka halaman, tekan **F12 → Console**. Website mencetak pemetaan kolom
(kolom mana yang dikenali, tidak ditemukan, atau diabaikan). Penyebab umum:

- Kolom judul tidak ada atau namanya tidak dikenali → tab menampilkan "format tidak dapat dibaca".
- Sheet belum di-**Publish to web**, atau link di `CONFIG.eventUrl` salah.
- Tab **Lainnya** tidak muncul karena memang belum ada kegiatan yang masuk ke sana.

## 7. Sumber data lain di `CONFIG` (tidak berubah)

`regulationUrl` (Peraturan), `ktiUrl` (KTI), `archiveUrl` (Kegiatan/arsip),
`calendarUrl` (kalender beranda), `instagramUrl` (feed Instagram).

## 8. Rilis

Tidak perlu menaikkan versi `?v=` di HTML/CSS: `_headers` (Netlify) dan `vercel.json`
sudah memakai `Cache-Control: no-cache` untuk HTML, CSS, dan JS.
