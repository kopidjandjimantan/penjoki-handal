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
