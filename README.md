# Si Joki Handal

## Database bawaan

Aplikasi ini sudah dilengkapi database bawaan dari database lama dan 7 materi Excel yang disediakan. Total gabungan yang dibundel: **529.501 soal**.

Materi Excel yang disertakan dalam database:
- ETRANS 2026
- ETRANS CREW
- Latihan Soal Penataan Barang
- Latihan Soal Administrasi
- Latihan Soal Daily Activity
- LATIHAN BEANSPOT 2026
- Latihan Soal Penyimpanan (ketiga pasangan kolom soal/jawab diproses)

File database dikompresi dalam `data/questions-*.json.gz`. Saat aplikasi pertama kali dibuka, aplikasi memasang data secara bertahap ke IndexedDB browser. Pembukaan berikutnya menggunakan database lokal sehingga tidak perlu mengunduh dan memasang ulang selama data browser tidak dihapus.

## Pencarian dan performa

- Data tidak dimuat seluruhnya ke array JavaScript saat aplikasi dibuka.
- Pencarian menggunakan indeks multi-entry IndexedDB, memilih kata jangkar dengan kandidat paling sedikit, dan tetap memeriksa seluruh kata termasuk angka satu karakter.
- Hasil pencarian lama otomatis diabaikan jika pengguna sudah mengetik kata baru, sehingga hasil tidak saling menimpa.
- Hasil pencarian ditampilkan bertahap; maksimum 3.000 kandidat disiapkan untuk satu pencarian.
- Impor XLSX diproses per 3.000 baris agar pembuatan matriks tidak menumpuk seluruh sheet di memori.
- IndexedDB menggunakan ruang penyimpanan browser/perangkat. Pastikan ruang penyimpanan cukup dan jangan menghapus data situs jika ingin mempertahankan database lokal.

## Deploy

Unggah seluruh isi folder proyek ke GitHub, lalu deploy folder tersebut melalui Vercel. Jangan hanya mengunggah `index.html`; folder `data/` wajib ikut terunggah karena berisi manifest dan potongan database.
