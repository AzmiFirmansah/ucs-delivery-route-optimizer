---
version: 1
slug: "src-app-jsx"
primary_target: "src/App.jsx"
related_targets: ["src/components/MapCanvas.jsx","src/components/Sidebar.jsx","src/components/AnalysisDrawer.jsx"]
---

# Surface Brief — UCS Route Optimizer Workbench

## Scope & Mode

- **Surface:** `src/App.jsx` (plus `src/components/CommandHeader.jsx`, `src/components/MapCanvas.jsx`, `src/components/RightInspector.jsx`)
- **Mode:** `operate` (interactive UTS presentation & graph-algorithm workbench)
- **Audience & Scene:** Mahasiswa dan dosen penguji pada presentasi UTS di layar desktop/proyektor ruang kelas.

## Direction contract

- **THESIS:** Mengganti template dashboard SaaS generik (sidebar kiri putih + drawer bawah sempit + aksen oranye) dengan arsitektur Direktori & Papan Jadwal Stasiun bermahkota merah marun: pita komando merah di atas, kanvas peta penuh vertikal di kiri dengan dok alat langsung di atas peta, dan kolom inspektor kanan berstruktur untuk bobot, metrik ekspansi, log, serta benchmark.
- **OWN-WORLD:** Enamel merah marun (`#991B1B`) dan merah sinyal (`#DC2626`) di atas permukaan kertas kalibrasi hangat (`#FAF8F6` / `#F2ECEA`) dengan tinta arang hangat (`#181414` / `#574D4B`) dan pembatas presisi 1px (`#DFD5D1`); tipografi `Public Sans` + `JetBrains Mono` (`tabular-nums`); merah jenuh dikunci khusus untuk rute optimal, aksi utama, dan sorotan kelemahan state-space.
- **STORY:** Penguji dan audiens langsung melihat jaringan jalan di peta penuh, mengganti Skenario Kecil (4 tujuan) ke Skenario Besar (7 tujuan) dari pita merah atas, mengatur bobot `w1-w3`, menjalankan UCS, mengikuti langkah ekspansi Priority Queue di pita papan keberangkatan bawah peta, lalu membuktikan lonjakan Closed List dan Max Open List di inspektor kanan.
- **FIRST VIEWPORT:** Pita header komando `#991B1B` (tinggi 56px) berisi identitas, pemilih preset Skenario Kecil/Besar, Reset, dan tombol utama `#181414` "Jalankan Algoritma UCS"; area kerja bawah terbagi atas kanvas peta penuh di kiri (dok mode `Tambah Depot / Tambah Lokasi / Hubungkan Jalur` di kiri atas, kontrol tampilan di kanan atas, legenda & strip rute/playback gelap di bawah) dan inspektor kanan 430px (slider bobot `w1-w3` + rumus monospace di atas, panel tab `Hasil & Metrik`, `Log Open/Closed`, `Benchmark Skenario` dengan batang rasio ekspansi geometris di bawah).
- **FORM:** Direktori & Papan Jadwal Stasiun (kandidat #6 dari daftar grounded), `seed:6dbc005d6a0696d0`.
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
