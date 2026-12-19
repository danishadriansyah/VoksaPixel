# Pixelforge Studio

Editor pixel art dan animasi 2D bergaya desktop (terinspirasi dari Aseprite) berbasis React, TypeScript, Vite, Tailwind CSS, dan Zustand. Dilengkapi **Test Sandbox** karakter interaktif, **Game Engine Export Bridge** (`.zip`), serta **Dual-Mode AI Copilot** (Gemini API langsung atau MCP Bridge untuk Gemini Web Developer Mode).

> Last reviewed: 15 Desember 2026

![Tampilan Workspace Pixelforge Studio](docs/screenshots/editor-workspace.png)

---

## Daftar Isi

- [Menjalankan Aplikasi](#menjalankan-aplikasi)
- [Membuat & Mengubah Ukuran Kanvas](#membuat--mengubah-ukuran-kanvas)
- [Shortcut & Alat Menggambar](#shortcut--alat-menggambar)
- [Layer, Timeline & Animation Tags](#layer-timeline--animation-tags)
- [Palet Warna & Palette Manager](#palet-warna--palette-manager)
- [Character Test Sandbox](#character-test-sandbox)
- [Export (PNG, GIF, Spritesheet & Game Engine ZIP)](#export-png-gif-spritesheet--game-engine-zip)
- [AI Copilot & MCP Bridge](#ai-copilot--mcp-bridge)
- [Arsitektur Proyek](#arsitektur-proyek)

---

## Menjalankan Aplikasi

Folder dependensi (`node_modules/`), lockfile (`package-lock.json`), dan hasil kompilasi (`dist/`, `*.tsbuildinfo`, `.vite/`) sengaja diabaikan di `.gitignore` agar repositori tetap ringan. Ikuti langkah di bawah untuk men-generate semuanya dari nol.

### Prasyarat
- **Node.js 18+** (disarankan v22+)
- **npm**

### 1. Install Dependensi & Jalankan Editor Web

```bash
npm install
npm run dev
```

- `npm install` otomatis men-generate `node_modules/` dan `package-lock.json`.
- `npm run dev` menjalankan server Vite lokal (biasanya `http://localhost:5173`).

### 2. Build Produksi & Perintah Lain

| Perintah | Fungsi | Output yang Di-generate |
| :--- | :--- | :--- |
| `npm install` | Mengunduh seluruh dependensi frontend | `node_modules/`, `package-lock.json` |
| `npm run build` | Type-check TypeScript (`tsc -b`) dan compile bundle | `dist/`, `*.tsbuildinfo` |
| `npm run preview` | Menjalankan preview hasil build produksi dari `dist/` | — |
| `npm test` | Menjalankan seluruh unit test Vitest | — |

### 3. Install & Build MCP Server (Opsional)

Jika ingin memakai **Mode B — MCP Bridge**, generate dependensi dan hasil compile `mcp-server/` terlebih dahulu:

```bash
cd mcp-server
npm install
npm run build
npm run start
```

> `npm run start` otomatis menjalankan `prestart` (`npm run build`) lalu mengeksekusi `node dist/index.js`.

---

## Membuat & Mengubah Ukuran Kanvas

- Saat pertama kali dibuka (atau lewat tombol **New** di header), dialog **New Pixel Art Canvas** menyediakan:
  - **Sprites & Icons (1:1):** `16×16`, `24×24`, `32×32`, `48×48`, `64×64`, `128×128`
  - **Characters / Tall (1:2 & 2:3):** `16×32`, `24×32`, `32×48`, `32×64`
  - **Tilesets & Retro Viewports:** `64×32`, `160×144` (Game Boy), `256×224` (SNES), `320×180` (16:9), `320×240` (4:3)
  - **Custom Width & Height (`1–512 px`):** Bisa diisi bebas untuk kanvas persegi panjang, atau kunci rasio memakai tombol **Lock Aspect Ratio**.
- Untuk mengubah ukuran proyek yang sedang dikerjakan, klik tombol **Resize** di header atau klik badge dimensi (`32 × 32 px`) di status bar bawah. Perubahan ukuran mendukung anchor **Top-Left** atau **Center** dan bisa di-Undo (`Ctrl+Z`).

---

## Shortcut & Alat Menggambar

| Shortcut | Fungsi |
| :--- | :--- |
| `B` | **Pencil** (1px dengan interpolasi garis Bresenham; klik kanan menggambar warna sekunder) |
| `E` | **Eraser** (menghapus pixel jadi transparan) |
| `G` | **Paint Bucket** (flood fill area tertutup di layer & frame aktif) |
| `I` atau `Alt + Klik` | **Eyedropper** (mengambil warna komposit di kanvas) |
| `L` | **Line** (pratinjau garis saat drag, commit saat mouse dilepas) |
| `R` | **Rectangle** (opsi **Outline** / **Filled** tersedia di panel **Tool Properties**) |
| `X` | Tukar warna **Primary** dan **Secondary** |
| `Scroll Wheel` | Zoom in/out (`25%` – `6400%`) terpusat pada posisi kursor |
| `Space + Drag` / `Middle-Drag` | Geser (pan) area kanvas |
| `0` | Fit kanvas ke tengah viewport |
| `#` atau `'` | Toggle garis grid 1px |
| `O` | Toggle **Onion Skinning** (frame sebelumnya tint merah, frame sesudahnya tint biru) |
| `Enter` | Play / Pause animasi di Timeline |
| `,` / `.` atau `←` / `→` | Pindah ke frame sebelumnya / berikutnya |
| `Ctrl+Z` | Undo |
| `Ctrl+Y` / `Ctrl+Shift+Z` | Redo |
| `Ctrl+Shift+E` | **Quick Re-Export** bundle `.zip` untuk Game Engine |

---

## Layer, Timeline & Animation Tags

### Panel Layers (Kanan)
- **Tambah / Hapus / Urutkan:** Gunakan ikon `+`, panah atas/bawah, dan ikon tempat sampah.
- **Visibility (Eye):** Menyembunyikan atau menampilkan layer secara langsung di kanvas utama, jendela **Preview** melayang, onion skinning, serta hasil export.
- **Lock:** Mengunci layer agar tidak tergambar secara tidak sengaja.
- **Opacity & Rename:** Geser slider `0–100%` untuk transparansi layer; klik ganda nama layer untuk mengganti namanya.

### Panel Timeline (Bawah)
- **Matriks Layer × Frame:** Klik sel mana saja untuk langsung mengaktifkan layer dan frame tersebut.
- **Playback & FPS:** Atur kecepatan `1–24 FPS`, aktifkan **Onion**, atau kelola frame dengan tombol **Add**, **Dup**, dan **Del**.
- **Mute / Nonaktifkan Frame:** Klik ikon mata di header nomor frame untuk menonaktifkan sementara frame tertentu. Frame yang di-mute dicoret secara visual dan otomatis dilewati saat **Play**, di **Test Sandbox**, serta saat export **Spritesheet / GIF / Game Engine ZIP** tanpa menghapus pixel-nya.
- **Animation Tags:**
  1. Drag atau `Shift + Klik` nomor frame untuk memilih rentang frame.
  2. Klik **+ Tag**, beri nama (mis. `idle`, `walk`, `jump`, `attack`), pilih warna, lalu simpan.
  3. Klik bar tag di Timeline untuk membatasi loop playback hanya pada rentang tag tersebut; klik ganda untuk mengedit atau menghapus tag.

---

## Palet Warna & Palette Manager

- **9 Palet Bawaan:** `Endesga 32`, `Endesga 64`, `Resurrect 64`, `PICO-8 (16)`, `Sweetie 16`, `Apollo (44)`, `Zughy 32`, `Game Boy (4)`, dan `NES (54)`.
- **Picker:** Klik kiri swatch untuk warna **Primary**, klik kanan untuk **Secondary**, atau atur langsung lewat slider **HSL** dan input **Hex**.
- **Palette Manager** (ikon slider di sebelah dropdown palet):
  - Buat palet custom dari nol atau klik **Duplicate to Custom** pada preset bawaan mana pun.
  - Rename, hapus, tambah hex, ubah warna, hapus swatch, atau geser urutan swatch (`←` / `→`).
  - Import & export file palet standar **`.hex`** dan **`.gpl`** (GIMP Palette). Semua palet custom tersimpan di `localStorage`.

---

## Character Test Sandbox

Klik tombol **Test Sandbox** di header atas untuk menguji sprite animasi secara real-time di stage terpisah (`requestAnimationFrame` terisolasi dari store editor):

- **Mode Platformer:** Gerak `A/D` atau `←/→` (sprite otomatis flip kiri/kanan), lompat `W` atau `Space` dengan gravitasi dan tumbukan lantai + satu platform tinggi. Otomatis memanggil tag `idle`, `walk`, dan `jump`.
- **Mode Top-Down (8-Dir):** Gerak bebas 8 arah (`WASD` / `Arrow Keys`) dengan kecepatan diagonal ternormalisasi. Otomatis mengecek tag `walk_up`, `walk_down`, `walk_side` (flip kiri), `idle_up`, `idle_down`, `idle_side`, dan fallback ke `walk` / `idle` jika tag arah belum dibuat.
- **Action Trigger (One-Shot):** Tekan `J` atau klik langsung di area stage untuk memutar animasi sekali jalan (`attack` secara default, atau pilih tag custom seperti `dash` / `hurt` di dropdown).
- **Slider Fisika:** Atur **Move Speed**, **Jump Force**, **Gravity**, dan **Preview Scale** (`2x`–`4x`) secara langsung.

![Character Test Sandbox Mode Platformer](docs/screenshots/test-sandbox.png)

---

## Export (PNG, GIF, Spritesheet & Game Engine ZIP)

Klik tombol **Export** di pojok kanan atas untuk memilih format:

1. **Frame PNG:** Export frame aktif pada skala `1x`, `4x`, atau `8x`.
2. **Spritesheet PNG:** Menggabungkan seluruh frame aktif secara horizontal (`1x`, `4x`, `8x`).
3. **Animated GIF:** Meng-encode animasi memakai `gifenc` sesuai FPS proyek, dengan opsi background transparan atau warna matte.
4. **Game Engine (`.zip`):** Membundel `spritesheet.png` (mendukung jumlah kolom grid custom dan opsi **1px transparent padding** anti *texture bleeding*) bersama `spritesheet.json` berformat array datar agar mudah di-parse di Unity `JsonUtility`, Godot, atau Phaser:
   - `meta`: `image`, `tileWidth`, `tileHeight`, `columns`, `totalFrames`, `padding`
   - `frames[]`: `{ index, x, y, w, h, durationMs }`
   - `tags[]`: `{ name, from, to }` (otomatis disesuaikan jika ada frame yang di-mute)
- Tekan **`Ctrl+Shift+E`** kapan saja untuk mengunduh ulang file `.zip` Game Engine dengan konfigurasi terakhir.
- Proyek mentah juga bisa disimpan dan dibuka kembali via **Save JSON** / **Load JSON** (`.pixelproj.json`).

---

## AI Copilot & MCP Bridge

Buka **AI Settings** di header atas untuk memilih salah satu dari dua mode AI:

![Pengaturan AI Copilot dan Mode Koneksi](docs/screenshots/ai-settings.png)

### Mode A — In-App Gemini API
1. Buat API key gratis di [Google AI Studio](https://aistudio.google.com/apikey) (tanpa perlu menautkan billing untuk tier gratis).
2. Tempel API key ke tab **In-App Gemini API**, pilih model (`gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-4-neon`, `gemini-4-carbon`, atau isi **Custom Model ID**), pilih **Thinking Level** (`low`, `medium`, `high`), lalu klik **Test Connection**.
3. Gunakan panel kanan **AI Copilot** (`Ctrl+Enter` untuk kirim) atau tombol prompt cepat (*Generate 16x16 character*, *Add shading to active layer*, *Create next walk frame*).
   - **Tips:** Gunakan kanvas `16×16` atau `32×32`, matikan *Auto-Attach Canvas Preview* saat menggambar di kanvas kosong untuk menghemat kuota, dan gabungkan edit layer/frame/tag dalam satu prompt agar masuk sebagai satu langkah Undo.

### Mode B — MCP Bridge (Gemini Web Developer Mode)
1. Jika belum pernah install/build `mcp-server`, ikuti langkah pada bagian [Install & Build MCP Server](#3-install--build-mcp-server-opsional), atau langsung jalankan dalam satu perintah (otomatis install + compile ke `mcp-server/dist/` lalu menyalakan server):
   ```bash
   cd mcp-server && npm install && npm run start
   ```
2. Di aplikasi web, buka **AI Settings > MCP Bridge (Gemini Web)** dan hubungkan ke `ws://localhost:8765`.
3. Ekspos endpoint HTTP MCP lewat Cloudflare Tunnel:
   ```bash
   cloudflared tunnel --url http://localhost:8000
   ```
4. Salin URL HTTPS yang muncul lalu tambahkan `/mcp` di belakangnya (contoh: `https://nama-tunnel.trycloudflare.com/mcp`), lalu daftarkan di Gemini Web Developer Mode lewat **Choose an app > + Create new**.
   - Panduan detail endpoint dan troubleshooting tersedia di [mcp-server/README.md](mcp-server/README.md).

---

## Arsitektur Proyek

```text
PixelArtGenerator/
├── src/
│   ├── components/         # UI panel & modal (CanvasViewport, TimelinePanel, LayerPanel, PalettePanel, AICopilotPanel, dll.)
│   ├── data/               # Preset kanvas & 9 palet warna + parser .hex / .gpl
│   ├── engine/             # Logika murni (commandDispatcher, renderer, pixelMath, exporters, sandboxController, geminiClient, mcpBridge, snapshot)
│   ├── store/              # Zustand store terpisah (useEditorStore & useAIStore)
│   └── types/              # Definisi tipe Project, CanvasCommand, AI settings
├── docs/screenshots/       # Screenshot tampilan untuk dokumentasi README
├── mcp-server/             # Server standalone Node.js + TypeScript (Express HTTP /mcp + WebSocket :8765)
├── .gitignore
├── package.json
└── vite.config.ts
```

Setiap mutasi proyek (dari klik mouse, UI panel, Gemini API, maupun MCP server) melewati dispatcher terpusat `executeCommands(commands: CanvasCommand[])` sehingga seluruh perubahan konsisten, JSON-serializable, dan langsung mendukung Undo/Redo.
