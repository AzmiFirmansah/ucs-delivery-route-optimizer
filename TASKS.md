# TASKS.md — Rencana Pengerjaan Bertahap

## Fase 1: Setup Proyek & Kerangka Layout

- [x] Inisialisasi proyek Vite + React + Tailwind CSS di folder saat ini.
- [x] Install dependensi: `leaflet`, `react-leaflet`, `lucide-react`.
- [x] Muat Google Fonts (`Plus Jakarta Sans` dan `JetBrains Mono`) di `index.html` dan konfigurasi di Tailwind.
- [x] Bangun kerangka layout split-screen (`Sidebar` kiri 360px + `MapCanvas` kanan + `AnalysisDrawer` collapsible di bawah) sesuai `DESIGN.md` dan skill `impeccable`.

## Fase 2: Peta Interaktif & Pembangun Graph

- [x] Integrasikan peta Leaflet dengan tile CartoDB Positron.
- [x] Buat state graph (`nodes`, `edges`) dan mode interaksi: Tambah Depot, Tambah Lokasi (+ input nama & jumlah paket), dan Hubungkan Edge antar-node.
- [x] Implementasikan kalkulasi otomatis jarak Haversine & estimasi waktu tempuh, beserta form edit manual bobot edge.
- [x] Buat file `src/data/presets.js` berisi Skenario Kecil (4 tujuan) dan Skenario Besar (7 tujuan) dengan jaringan jalan terhubung yang realistis.

## Fase 3: Implementasi Inti Algoritma UCS

- [x] Buat kelas `MinHeap` Priority Queue di `src/algorithms/minHeap.js`.
- [x] Implementasikan `runStateSpaceUCS()` di `src/algorithms/ucsAlgorithm.js` dengan state `(nodeId, visitedBitmask)` dan _Composite Cost Function_.
- [x] Kumpulkan metrik performa: `expandedNodes` (Closed List), `maxQueueSize` (Max Open List), `executionTimeMs`, dan `traceLogs` (20 langkah awal + langkah final).
- [x] Tambahkan pengaman batas maksimal 9 lokasi tujuan dengan pesan peringatan _State-Space Explosion_.

## Fase 4: Visualisasi Rute & Kontrol Bobot

- [x] Hubungkan slider bobot (`w1`, `w2`, `w3`) di sidebar dengan tampilan rumus cost real-time.
- [x] Render seluruh edge graph beserta label bobot (dengan toggle on/off di pojok peta).
- [x] Render hasil rute optimal UCS dengan garis tebal `#EA580C` dan marker nomor urutan kunjungan (`1`, `2`, `3`, ...).

## Fase 5: Dashboard Analisis & Audit Impeccable

- [x] Bangun Tab 1 (`Hasil & Metrik`): urutan rute, total jarak/waktu/paket/cost, dan highlight metrik kelemahan UCS.
- [x] Bangun Tab 2 (`Log Open/Closed`): tabel monospace untuk trace eksekusi.
- [x] Bangun Tab 3 (`Benchmark Skenario`): pencatatan otomatis tiap run + tombol hapus riwayat.
- [x] Audit akhir seluruh UI menggunakan standar skill `impeccable`, lalu uji kedua preset skenario untuk memastikan performa dan hasil akurat.

## Fase 6: Penyempurnaan Kesesuaian Soal

- [x] Tambahkan opsi Akhir Rute Kurir (`Berhenti di Tujuan` / `Kembali ke Depot`) pada goal test State-Space UCS.
- [x] Samakan label bobot edge di peta dengan cost aktual UCS (label `km · mnt` untuk semua edge, cost per segmen hanya pada rute optimal).
- [x] Tampilkan panel `Node yang Dikunjungi` (node pada rute, node unik, segmen) terpisah dari jumlah state Closed List.
- [x] Tampilkan tabel `Rincian Cost per Segmen` (jarak, waktu, sisa muatan, cost) yang totalnya sama dengan Total Cost.
- [x] Verifikasi hasil UCS terhadap pencarian exhaustive pada kedua preset, kedua mode akhir rute, dan tiga kombinasi bobot.
