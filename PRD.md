# PRD.md — Product Requirements Document

## 1. Tujuan Utama

Membangun sistem berbasis graph untuk menentukan urutan kunjungan pengantaran barang dari 1 titik **Depot** ke beberapa **Lokasi Pengantaran** dengan mempertimbangkan 3 parameter: **Jarak (km)**, **Waktu Tempuh (menit)**, dan **Jumlah Paket**, sekaligus menyediakan metrik empiris untuk mendemonstrasikan kelemahan algoritma UCS saat presentasi UTS.

## 2. Fitur Wajib

### A. Pembangun Graph & Peta Interaktif

- **Tambah Node:** Klik peta untuk menaruh 1 Depot (Start) dan beberapa Lokasi Pengantaran (input: Nama Lokasi, Jumlah Paket).
- **Tambah & Edit Edge (Jaringan Jalan):** Hubungkan antar-node untuk membuat jalur. Hitung otomatis estimasi jarak (rumus Haversine) dan waktu tempuh (asumsi kecepatan rata-rata 35 km/jam), namun pengguna dapat mengedit nilai jarak dan waktu secara manual.
- **2 Preset Skenario Demo (Koordinat area kota di Indonesia):**
  1. **Skenario Kecil (4 lokasi tujuan):** Menunjukkan UCS bekerja cepat dan optimal.
  2. **Skenario Besar (7 lokasi tujuan):** Membuktikan kelemahan UCS (_blind search_ & lonjakan drastis _state-space_ / memori).

### B. Composite Cost Function

- Menggabungkan 3 parameter menjadi satu bobot non-negatif per edge:
  `Cost(u, v) = (w1 * normJarak) + (w2 * normWaktu) + (w3 * faktorPaket)`
- Faktor Paket: merepresentasikan bobot/waktu bongkar muat atau prioritas muatan pada tujuan.
- Sediakan slider pengaturan bobot `w1`, `w2`, `w3` di sidebar dan tampilkan rumus aktif secara transparan.

### C. Engine State-Space UCS

- Representasi state: `(currentNode, visitedBitmask)`.
- Berhenti ketika semua bit lokasi pengantaran bernilai `1` (semua lokasi terkunjungi).
- **Batas Pengaman:** Batasi maksimal 9 lokasi tujuan. Jika pengguna mencoba menambah lebih dari 9, tampilkan peringatan informatif mengenai _State-Space Explosion_ ($O(N \cdot 2^N)$) yang membebani memori browser.

### D. Visualisasi Graph & Rute

- Bedakan tampilan marker **Depot** dan **Lokasi Tujuan**.
- Gambar seluruh edge graph beserta label bobot (jarak, waktu, cost) dengan tombol _toggle_ tampil/sembunyikan label.
- Setelah UCS selesai, sorot rute optimal terpilih dengan garis tebal kontras dan penanda nomor urutan kunjungan (`1`, `2`, `3`, dst.).

### E. Dashboard Hasil & Analisis Kelemahan UCS

1. **Ringkasan Rute:** Urutan kunjungan (`Depot → A → B → ...`), Total Cost, Total Jarak (km), Total Waktu (menit), Total Paket.
2. **Metrik Performa (Bukti Kelemahan):**
   - Jumlah State/Node yang Diekspansi (_Closed List_)
   - Ukuran Maksimum _Priority Queue_ (_Max Open List_ / indikator beban memori)
   - Waktu Eksekusi (`ms`)
3. **Log Eksekusi (Open/Closed Trace):** Tabel yang menampilkan 20 iterasi awal dan iterasi final (State, Cost Akumulatif, Status) sebagai bukti algoritma benar-benar berjalan.
4. **Tabel Benchmark Otomatis:** Menyimpan riwayat setiap eksekusi (Nama Skenario, Jumlah Lokasi, Node Diekspansi, Max Queue, Waktu Eksekusi) agar perbandingan Skenario Kecil vs Besar terlihat langsung di layar.

## 3. Out of Scope (Tidak Dibangun)

- Tidak menggunakan API routing jalan raya eksternal (OSRM/Google Directions) untuk pencarian rute.
- Tidak memerlukan backend, database, atau sistem login.
