SI JOKI HANDAL — AI TERPUSAT

PENTING: Agar semua akun dan perangkat menggunakan API Key AI yang sama, API Key disimpan di server Vercel, bukan di localStorage/browser.

LANGKAH SETUP VERCEL
1. Buka https://vercel.com/dashboard lalu pilih project website Si Joki Handal.
2. Buka Settings > Environment Variables.
3. Tambahkan variable:
   Name: GEMINI_API_KEY
   Value: tempel API Key dari Google AI Studio.
4. Pilih environment Production (tambahkan Preview/Development jika diperlukan), lalu Save.
5. Buka Deployments dan lakukan Redeploy deployment terbaru (atau push ZIP/revisi ini ke GitHub agar deploy otomatis).
6. Buka website dan uji tombol AI.

File api/gemini.js adalah endpoint serverless Vercel. Endpoint ini membaca GEMINI_API_KEY dari environment server dan tidak mengirimkan nilai API Key ke browser.

CATATAN KEAMANAN
- Jangan menaruh API Key di index.html, GitHub, atau membagikannya kepada pengguna.
- Semua pengguna website akan memakai kuota/billing dari satu API Key. Atur batas penggunaan dan pantau pemakaian di Google AI Studio/Google Cloud.
- Endpoint ini memerlukan hosting Vercel dengan fungsi serverless aktif; membuka index.html langsung sebagai file lokal tidak akan menjalankan endpoint AI.


## Revisi pencarian dan AI (29 November 2026)

- Pencarian lokal menggunakan indeks awalan kata untuk mempersempit kandidat dari database besar; hasil tetap diranking dan ditampilkan bertahap.
- Pencarian kategori dan database tertanam/hasil impor membangun ulang indeks saat dataset diganti.
- Endpoint `/api/gemini` membatasi waktu per model; jika Gemini 3.8 Flash timeout atau terkena 429/5xx, sistem mencoba Gemini 3.5 Flash-Lite.
- `/api/gemini-v2` dipertahankan sebagai alias kompatibilitas untuk halaman lama yang masih tersimpan di cache.
- Nama environment variable tetap `GEMINI_API_KEY`.


## Perbaikan aplikasi terinstal (29 November 2026)

- Database 99.750 soal dipindahkan dari JavaScript inline 20 MB ke `questions.json`.
- Halaman kini dapat dirender lebih dahulu; database dimuat asinkron setelah DOM siap.
- Service worker menggunakan cache versi baru dan menyimpan `questions.json` setelah unduhan pertama agar pembukaan berikutnya lebih cepat.
- Setelah deploy, tutup aplikasi terinstal sepenuhnya lalu buka kembali. Jika masih memakai versi lama, hapus aplikasi dari layar utama dan pasang ulang dari Chrome.
