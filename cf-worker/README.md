# Pixelforge Studio — Cloudflare Workers MCP Bridge (`cf-worker/`)

Backend cloud gratis (\$0, tanpa kartu kredit, 0 detik cold start) menggunakan **Cloudflare Workers + Durable Objects (SQLite + WebSocket Hibernation)** agar kamu bisa memakai **Pixelforge Studio di Netlify + Gemini Web Developer Mode** tanpa perlu membuka VS Code atau terminal lokal lagi.

## Keamanan & Isolasi Multi-User
- **Tidak ada token atau URL pribadi yang disimpan di Git.**
- Worker ini **fail-closed**: semua request ke `/mcp` dan `/ws` ditolak (`503` / `401`) sampai kamu memasang secret `MCP_AUTH_TOKEN` milikmu sendiri di akun Cloudflare-mu.
- Parameter `?session=<nama>` mengisolasi setiap sesi ke Durable Object tersendiri.

---

## Cara Deploy Gratis (Sekali Setup)

### Cara 1 — Lewat Terminal (Paling Cepat, ~1 Menit)
1. Buat akun gratis di [dash.cloudflare.com](https://dash.cloudflare.com/) (tanpa kartu kredit).
2. Di folder `cf-worker/`, install `wrangler` lalu login Cloudflare:
   ```bash
   cd cf-worker
   npm install
   npx wrangler login
   ```
3. Deploy Worker + Durable Object SQLite:
   ```bash
   npm run deploy
   ```
   Catat URL yang muncul, misalnya:
   ```text
   https://pixelforge-mcp-bridge.<subdomain-kamu>.workers.dev
   ```
4. Buat password rahasia buatanmu sendiri (mis. string acak 32 karakter) dan simpan sebagai Cloudflare Secret:
   ```bash
   npx wrangler secret put MCP_AUTH_TOKEN
   ```

### Cara 2 — Otomatis dari GitHub (Cloudflare Dashboard)
1. Push repo ke GitHub.
2. Buka **Cloudflare Dashboard → Workers & Pages → Create → Workers → Connect to Git**.
3. Pilih repo ini, lalu atur:
   - **Root directory:** `cf-worker`
   - **Build command:** *(kosongkan atau `npm run typecheck`)*
   - **Deploy command:** `npx wrangler deploy`
4. Setelah ter-deploy, buka Worker kamu → **Settings → Variables and Secrets → Add** → pilih tipe **Secret**, nama **`MCP_AUTH_TOKEN`**, isi password rahasia buatanmu, lalu **Deploy**.

---

## Menghubungkan ke Netlify & Gemini Web

1. **Di aplikasi Pixelforge Studio (Netlify):**
   - Buka **AI Settings → MCP Bridge (Gemini Web)**.
   - Isi **WebSocket Bridge URL**: `wss://pixelforge-mcp-bridge.<subdomain-kamu>.workers.dev/ws` *(atau cukup tempel `https://...workers.dev` — aplikasi otomatis mengonversinya ke `wss://.../ws`)*.
   - Isi **Bridge Secret Token**: token `MCP_AUTH_TOKEN` yang tadi kamu simpan di Cloudflare.
   - Biarkan **Session ID** `default` (atau ubah jika ingin memisahkan 2 tab).
   - Klik **Connect** sampai status hijau (`Connected`). Data ini tersimpan hanya di `localStorage` browsermu.
2. **Di Gemini Web Developer Mode:**
   - Salin **Gemini Web MCP URL** dari tombol copy di **AI Settings → MCP Bridge** (formatnya `https://pixelforge-mcp-bridge.<subdomain-kamu>.workers.dev/mcp?token=<TOKEN>&session=default`).
   - Buka Gemini Web → **Choose an app → + Create new**, tempel URL tersebut, lalu simpan.

## Endpoints
- `GET /health` — cek status Worker (tanpa membocorkan info sesi jika tanpa token).
- `GET /ws?token=<TOKEN>&session=<ID>` — koneksi WebSocket dari browser Pixelforge Studio.
- `POST /mcp?token=<TOKEN>&session=<ID>` — endpoint Streamable HTTP MCP JSON-RPC untuk Gemini Web (mendukung `Authorization: Bearer <TOKEN>` maupun `?token=`).
