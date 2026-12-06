# DESIGN.md — Panduan UI/UX Proyek

> **Catatan Anti-Slop:** Seluruh standar kualitas UI dan larangan pola _AI slop_ mengacu penuh pada skill `impeccable` (`.agent/skills/impeccable/SKILL.md`).

## Arah Estetika

**Direktori & Papan Jadwal Stasiun (Enamel Merah Marun).** Pita komando merah marun di atas menambatkan kontrol skenario dan eksekusi utama; kanvas peta penuh vertikal di kiri menampilkan jaringan jalan beserta dok alat langsung di atas peta dan strip papan keberangkatan gelap di bagian bawah; kolom inspektor kanan menyajikan bobot fungsi biaya, metrik ekspansi state-space, log iterasi, dan benchmark dalam tata letak tabel presisi tanpa kartu bertingkat.

## Palet Warna

- **Pita Komando (Enamel Merah Marun):** `#991B1B` (gelap `#7F1D1D`, teks sekunder `#F5D0D0`)
- **Aksen Rute Optimal & Sorotan Kritis (Merah Sinyal):** `#DC2626` (hover `#B91C1C`)
- **Permukaan Kertas Kalibrasi Utama:** `#FAF8F6`
- **Permukaan Kertas Sekunder:** `#F2ECEA` (header tabel, kotak rumus, tab pasif)
- **Tinta Utama (Arang Hangat):** `#181414` (juga latar strip papan keberangkatan bawah peta & tombol aksi utama)
- **Tinta Sekunder:** `#574D4B`
- **Garis Pembatas Presisi (`1px`):** `#DFD5D1`
- **Sorotan Lembut / Peringatan:** latar `#F9EAEA`, border `#E8B4B4`, teks `#991B1B` / `#7F1D1D`
- **Marker Depot:** `#181414` (kotak bersudut `5px`, huruf `D`)
- **Marker Lokasi Tujuan:** `#3F3735` (idle) / `#991B1B` (rute terpilih), lencana urutan `#DC2626`
- **Edge Graph Non-Aktif:** `#1B4D7A` (biru baja putus-putus dengan casing kertas `#FAF8F6` agar kontras terhadap peta monokrom)

## Tipografi

- **UI & Heading:** `Public Sans`
- **Data, Rumus, & Log:** `JetBrains Mono` (`tabular-nums` untuk seluruh angka, koordinat, biaya, dan kolom tabel)

## Arsitektur Tata Letak

- **Viewport Penuh:** `h-screen w-screen overflow-hidden flex flex-col` (desktop-first untuk presentasi proyektor).
- **Pita Komando Atas (`CommandHeader`, tinggi `56px`, `#991B1B`):**
  - Identitas ringkas (`Papan Rute UCS`) + penghitung `{N}N · {E}E`.
  - Pemilih preset tersegmen (`Skenario Kecil · 4`, `Skenario Besar · 7`) + tombol `Reset`.
  - Tombol aksi utama `#181414`: **"Jalankan Algoritma UCS"** + tombol tampil/sembunyikan inspektor.
- **Area Kerja Split (`flex-1 flex min-h-0`):**
  - **Kanvas Peta Kiri (`MapCanvas`, `flex-1`):**
    - Dok alat mode peta (`Tambah Depot`, `Tambah Lokasi`, `Hubungkan Jalur`) mengambang di kiri atas.
    - Kontrol tampilan (`Ikuti Jalan`, `Label Bobot`) di kanan atas.
    - Strip papan keberangkatan gelap (`#181414`, tinggi `44px`) di bagian bawah peta: menampilkan legenda + status saat idle, dan berubah menjadi kontrol playback iterasi + detail Min-Heap saat UCS selesai dijalankan.
  - **Inspektor Kanan (`RightInspector`, `w-[430px] shrink-0 border-l border-[#DFD5D1]`):**
    - Bagian atas: slider bobot `w1`, `w2`, `w3` + kotak rumus `Cost(u, v)` monospace.
    - Bagian bawah: panel bertab (`Hasil & Metrik` dengan batang rasio ekspansi `O(N · 2^N)`, `Log Open/Closed`, `Benchmark`).
