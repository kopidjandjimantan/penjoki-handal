# Si Joki Handal

## Database utama terpadu

Database bawaan disediakan sebagai satu file terkompresi: `data/questions-all.ndjson.gz`. File ini berisi **172.802 soal unik**. Dataset lama `questions.json` (99.750 soal) sudah tercakup secara semantik di dalam dataset gabungan; duplikasi berdasarkan kategori, pertanyaan, dan jawaban disatukan.

Aplikasi mengunduh satu file database, membuka kompresinya secara streaming, lalu menyimpan data bertahap ke IndexedDB. Dengan cara ini browser tidak perlu mengunduh dan memasang 53 file terpisah atau memuat seluruh JSON sekaligus ke memori. Setelah pemasangan pertama selesai, database lokal dipakai kembali pada kunjungan berikutnya selama data situs tidak dihapus.

## Pencarian dan performa

- Data disimpan di IndexedDB, bukan dimuat seluruhnya ke array JavaScript saat startup.
- Pencarian memakai indeks IndexedDB.
- Kunci pencarian disederhanakan untuk mengurangi jumlah entri indeks.
- Hasil ditampilkan bertahap.
- Penyimpanan lokal bergantung pada kapasitas browser/perangkat.

## Deploy

Unggah seluruh isi folder proyek ke GitHub, lalu deploy melalui Vercel. Folder `data/` wajib ikut terunggah karena berisi file database utama dan metadata.
