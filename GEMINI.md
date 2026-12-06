# GEMINI.md — Aturan Proyek Sistem Optimasi Rute UCS

## Konteks Proyek

Aplikasi web interaktif untuk tugas UTS: **"Pengembangan Sistem Pencarian dan Optimasi Rute Pengantaran Barang Berbasis Graph Menggunakan Algoritma Uniform Cost Search (UCS)"**.

## Tech Stack Wajib

- **Framework:** React (Vite) + JavaScript/TypeScript
- **Styling:** Tailwind CSS
- **Peta:** `leaflet` dan `react-leaflet` (tile CartoDB Positron / OpenStreetMap)
- **Ikon:** `lucide-react` (dilarang menggunakan emoji sebagai ikon UI)

## Aturan Keras (Hard Constraints)

1. **Algoritma Murni dari Nol:** Tulis implementasi **State-Space UCS** lengkap dengan struktur data **Min-Heap Priority Queue** secara manual di `src/algorithms/ucsAlgorithm.js` dan `src/algorithms/minHeap.js`. Dilarang menggunakan library routing atau graph solver eksternal.
2. **Bahasa UI:** Seluruh label, tombol, pesan error, dan penjelasan di antarmuka menggunakan **Bahasa Indonesia** yang natural dan profesional. Istilah teknis (_Node_, _Edge_, _Cost_, _Priority Queue_, _Open/Closed List_) tetap dipertahankan.
3. **Kepatuhan Desain & Anti-Slop:** Ikuti `DESIGN.md` untuk tata letak, warna, dan tipografi proyek, serta selalu gunakan dan patuhi skill `impeccable` (`.claude/skills/impeccable/SKILL.md`) untuk seluruh komponen UI.
4. **Modularitas:** Pisahkan logika algoritma, data preset skenario, dan komponen UI ke file terpisah.

## Alur Kerja

- Selalu baca `PRD.md`, `DESIGN.md`, dan `TASKS.md` sebelum menulis kode.
- Kerjakan tugas secara bertahap sesuai urutan fase di `TASKS.md`.
- Setelah satu fase selesai dan berjalan tanpa error, tandai `[x]` di `TASKS.md` sebelum lanjut ke fase berikutnya.
