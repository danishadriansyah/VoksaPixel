# Voksa Pixel — Local MCP Bridge Server

Standalone local bridge connecting **Voksa Pixel** (in your browser) to **Gemini Web Developer Mode** via Model Context Protocol (Streamable HTTP on port `8000`) and WebSocket (port `8765`).

---

## 1. In-App Gemini API Setup (Mode A — No Local Server Needed)

1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and sign in with your Google account.
2. Click **Create API key** — you do **not** need to link a billing account for the free tier.
3. Copy the generated key (`AIzaSy...`).
4. In Voksa Pixel, open **AI Settings > In-App Gemini API**, paste your key, and click **Test Connection**.

### Rate-Limit & Quality Tips
- Use **`16x16`** or **`32x32`** canvases for sharp pixel silhouettes and compact `DRAW_MATRIX` payloads.
- Disable **Auto-Attach Canvas Preview** when generating on a blank canvas so you don't send redundant PNG bytes on every prompt.
- Combine multiple edits (e.g., *"Create a shading layer, shade the character, and add a `walk` frame tag"*) into a single prompt to save quota and group everything into one `Ctrl+Z` Undo step.

---

## 2. MCP Bridge Setup for Gemini Web Developer Mode (Mode B)

### Prerequisites
- Node.js 18+ (v22 recommended)
- [Cloudflare Tunnel CLI (`cloudflared`)](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)

### Step-by-Step Instructions

1. **Install dependencies and start the MCP + WebSocket server:**
   ```bash
   cd mcp-server && npm install && npm run start
   ```
   This starts:
   - WebSocket bridge on `ws://localhost:8765`
   - Streamable HTTP MCP server on `http://localhost:8000/mcp` (health check at `http://localhost:8000/health`)

2. **Connect the browser editor:**
   - Open Voksa Pixel -> **AI Settings > MCP Bridge (Gemini Web)**.
   - Confirm the WebSocket URL is `ws://localhost:8765` and click **Connect** (status turns green: `Connected`).

3. **Expose port `8000` with Cloudflare Tunnel:**
   ```bash
   cloudflared tunnel --url http://localhost:8000
   ```
   Copy the generated HTTPS URL (e.g., `https://random-words-here.trycloudflare.com`).

4. **Append `/mcp` to the tunnel URL:**
   ```text
   https://random-words-here.trycloudflare.com/mcp
   ```

5. **Register in Gemini Web Developer Mode:**
   - Open Gemini Web Developer Mode -> **Choose an app > + Create new**.
   - Paste your `https://.../mcp` URL and save.

> **Important:** Quick `trycloudflare.com` URLs are ephemeral and change every time `cloudflared` restarts. Whenever you restart the tunnel, copy the new `/mcp` URL into Gemini Web.

---

## 3. Exposed MCP Tools

| Tool Name | Purpose |
| :--- | :--- |
| `get_canvas_state` | Fetches live `width`, `height`, `activeLayerId`, `activeFrameIndex`, `layers`, `frameTags`, `palette`, and PNG image(s) (supports optional `frameIndex` or `frameIndices` up to 8 frames). |
| `execute_canvas_commands` | Executes an array of up to 26 `CanvasCommand` objects (`DRAW_MATRIX`, `DRAW_RECT`, `DRAW_LINE`, `DRAW_ELLIPSE`, `DRAW_PIXELS`, `FILL_AREA`, `CLEAR_CEL`, `APPLY_OUTLINE`, `REPLACE_COLOR`, `TRANSFORM_CEL`, `COPY_CEL`, `CREATE_LAYER`, `ADD_FRAME`, `DUPLICATE_FRAME`, `CREATE_FRAME_TAG`, `SET_PALETTE`, `UPDATE_PROJECT_META`, `SET_ACTIVE_VIEW`, etc.) in a single undoable step. |

---

## 4. Animation Tags & Prompting Reference

Define tags in the Timeline using these exact names so the **Test Sandbox** auto-binds animations:

| Tag Name | Sandbox Mode | Behavior |
| :--- | :--- | :--- |
| `idle` | Platformer / Top-Down | Default stationary loop (also fallback when directional idle tags are missing) |
| `walk` | Platformer / Top-Down | Ground movement loop (auto-flips horizontally; fallback for Top-Down) |
| `jump` | Platformer | Plays while airborne; falls back to `idle` if not defined |
| `attack` | Both (Action Trigger) | Default one-shot action triggered by `J` or clicking the sandbox stage |
| `walk_up` | Top-Down (8-Dir) | Plays when moving up (`W` / `ArrowUp`); falls back to `walk` |
| `walk_down` | Top-Down (8-Dir) | Plays when moving down (`S` / `ArrowDown`); falls back to `walk` |
| `walk_side` | Top-Down (8-Dir) | Plays when moving left/right (auto-flips left); falls back to `walk` |
| `idle_up` / `idle_down` / `idle_side` | Top-Down (8-Dir) | Optional directional idle loops; falls back to generic `idle` |

### Prompting Tips
- Ask the AI to draw with `DRAW_MATRIX` using `.` for transparent pixels so existing outlines remain intact when adding shading.
- Mention exact tag names (`idle`, `walk`, `jump`, `attack`) in your prompt so generated frames are tagged and ready to test immediately in **Test Sandbox** or export via **Game Engine (.zip)**.
