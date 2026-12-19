# Pixelforge Studio — Cloudflare Workers MCP Bridge (`cf-worker/`)

A free-tier (\$0, no credit card, 0-second cold start) cloud bridge powered by **Cloudflare Workers + Durable Objects (SQLite + WebSocket Hibernation)**. Connects a hosted **Pixelforge Studio** frontend (e.g. Netlify) directly to **Gemini Web Developer Mode** with no local terminal required.

## Security & Session Isolation
- **Fail-closed by default:** Requests to `/mcp` and `/ws` return `503` until `MCP_AUTH_TOKEN` is configured as a Cloudflare Secret, and `401` on invalid/missing tokens (validated with constant-time comparison).
- **Per-session isolation:** `?session=<id>` routes each session to its own Durable Object (`idFromName(sessionId)`).
- **Zero persistent artwork storage:** Pixel data is relayed in memory over WebSockets and never persisted to server logs.

---

## Deploy Instructions

### Option 1 — Cloudflare Dashboard (Git Auto-Deploy)
1. Push your fork/repo to GitHub.
2. Open **Cloudflare Dashboard → Workers & Pages → Create application → From Git repository**.
3. Select your repository and configure:
   - **Project name:** `pixelforge-mcp-bridge`
   - **Build command:** *(leave blank)*
   - **Deploy command:** `npx wrangler deploy`
   - **Advanced settings → Path:** `/cf-worker`
   - **Protect with Cloudflare Access:** `OFF`
4. Click **Deploy**.
5. Open your Worker → **Settings → Variables and Secrets → Add**:
   - **Key:** `MCP_AUTH_TOKEN`
   - **Value:** your own strong random secret string
   - Check **Secret** ✓ → click **Add variable and deploy**.

### Option 2 — Wrangler CLI
```bash
cd cf-worker
npm install
npx wrangler login
npm run deploy
npx wrangler secret put MCP_AUTH_TOKEN
```

---

## Endpoints
- `GET /health` — public health check (never leaks session/client data unless authenticated).
- `GET /ws?token=<TOKEN>&session=<ID>` — WebSocket connection from Pixelforge Studio in the browser (handles `"ping"`/`"pong"` via WebSocket Hibernation auto-response).
- `POST /mcp?token=<TOKEN>&session=<ID>` — Streamable HTTP MCP JSON-RPC 2.0 endpoint for Gemini Web Developer Mode (accepts either `?token=` or `Authorization: Bearer <TOKEN>`).
