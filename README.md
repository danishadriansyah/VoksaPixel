# Voksa Pixel

A desktop-class 2D pixel art and sprite animation studio—part of the **Voksa** 2D, 2.5D & 3D game creation ecosystem. Built with React, TypeScript, Vite, Tailwind CSS, and Zustand, Voksa Pixel combines Aseprite-style animation tooling with Illustrator/CorelDRAW-inspired precision transforms, a live **Character Test Sandbox**, a **Game Engine Export Bridge** (`.zip`), and a **Dual-Mode AI Copilot** (26 automation commands via In-App Gemini API or Cloud MCP Bridge for Gemini Web Developer Mode).

> Last reviewed: December 19, 2026

![Voksa Pixel Workspace with Select & Transform Tools](docs/screenshots/editor-workspace.png)

---

## Table of Contents

- [Quick Start](#quick-start)
- [Canvas Sizes & Aspect Ratios](#canvas-sizes--aspect-ratios)
- [Tools, Precision Transforms & Shortcuts](#tools-precision-transforms--shortcuts)
- [Layers, Timeline & Animation Tags](#layers-timeline--animation-tags)
- [Color Palettes & Palette Manager](#color-palettes--palette-manager)
- [Character Test Sandbox](#character-test-sandbox)
- [Export (PNG, Spritesheet, GIF & Game Engine ZIP)](#export-png-spritesheet-gif--game-engine-zip)
- [AI Copilot & MCP Bridge Setup Guide](#ai-copilot--mcp-bridge-setup-guide)
- [Self-Hosting (Netlify + Cloudflare Workers — $0 Free Plan)](#self-hosting-netlify--cloudflare-workers--0-free-plan)
- [Privacy & Security](#privacy--security)
- [Project Architecture](#project-architecture)

---

## Quick Start

Generated directories and lockfiles (`node_modules/`, `package-lock.json`, `dist/`, `*.tsbuildinfo`, `.vite/`, `.wrangler/`, `.dev.vars`) are intentionally ignored in `.gitignore` to keep the repository lightweight. Run the commands below to generate everything from scratch.

### Prerequisites
- **Node.js 18+** (v22+ recommended)
- **npm**

### Run Locally
```bash
npm install
npm run dev
```
Open the local URL printed in your terminal (usually `http://localhost:5173`).

### Available Scripts

| Command | Description | Generated Output |
| :--- | :--- | :--- |
| `npm install` | Install frontend dependencies | `node_modules/`, `package-lock.json` |
| `npm run dev` | Start Vite local development server | `.vite/` cache |
| `npm run build` | Type-check (`tsc -b`) and build production bundle | `dist/`, `*.tsbuildinfo` |
| `npm run preview` | Preview the production build locally | — |
| `npm test` | Run all Vitest unit tests | — |

---

## Canvas Sizes & Aspect Ratios

Open **New** in the top header to start a project, or click **Resize** (or the bottom-left dimension badge) to resize an existing canvas with **Top-Left** or **Center** anchoring (fully undoable with `Ctrl+Z`):

- **Sprites & Icons (1:1):** `16×16`, `24×24`, `32×32`, `48×48`, `64×64`, `128×128`
- **Characters / Tall (1:2 & 2:3):** `16×32`, `24×32`, `32×48`, `32×64`
- **Tilesets & Retro Viewports:** `64×32`, `160×144` (Game Boy), `256×224` (SNES), `320×180` (16:9), `320×240` (4:3)
- **Custom Width × Height (`1–512 px`):** Independent width and height with an optional **Lock Aspect Ratio** toggle. All rendering, grids, transforms, and exports preserve crisp `1:1` square pixels.

---

## Tools, Precision Transforms & Shortcuts

Voksa Pixel pairs classic pixel drawing tools with **Illustrator / CorelDRAW-inspired precision controls**:

- **Select & Free-Transform (`M`):**
  - Drag to create a rectangular marquee selection, drag inside to move, or drag any of the **8 bounding-box handles** (4 corners + 4 edges) to scale in real time using crisp nearest-neighbor resampling (zero blur).
  - Hold **`Shift`** while dragging a corner handle to lock aspect ratio.
  - Use the **Transform & Align Inspector** in **Tool Properties** for exact numeric **`X` / `Y` / `W` / `H`** editing, **Flip Horizontal / Vertical**, **Rotate 90° CW / CCW**, and **Align to Canvas** (Left, Center H, Right, Top, Center V, Bottom, or press **`P`** to center on canvas like CorelDRAW).
  - Re-scaling multiple times before clicking **Apply** (`Enter`) preserves original source pixels cleanly, and commits as one undoable history step.
- **Shift-Constrained Primitives:** Hold **`Shift`** while dragging **Rectangle (`R`)** for a perfect square, **Ellipse (`C`)** for a perfect circle, or **Line (`L`)** for `45°` angle snapping.
- **Mirror Symmetry (`Mirror X` / `Mirror Y`):** Toggle horizontal and/or vertical symmetry axes in the left toolbar or Tool Properties to draw mirrored characters and icons with live dashed center guides.

### Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `M` | **Select & Transform** (8-handle scale, move, align, flip, rotate) |
| `B` | **Pencil** (1px Bresenham line; right-click draws secondary color) |
| `E` | **Eraser** (clears pixel alpha to transparent) |
| `G` | **Paint Bucket** (contiguous 4-way flood fill on active layer/frame) |
| `I` or `Alt + Click` | **Eyedropper** (samples visible composite color) |
| `L` | **Line** (hold `Shift` for 45° snap) |
| `R` | **Rectangle** (Outline / Filled; hold `Shift` for perfect square) |
| `C` | **Ellipse / Circle** (Outline / Filled; hold `Shift` for perfect circle) |
| `X` | Swap **Primary** and **Secondary** colors |
| `Ctrl+A` / `Ctrl+D` | Select all canvas / Deselect (commits floating transform) |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` / `Ctrl+J` | Copy / Cut / Paste / Duplicate selection |
| `Delete` / `Backspace` | Clear pixels inside active selection |
| `Arrow Keys` / `Shift + Arrow` | Nudge active selection by `1px` / `4px` (or step frames when nothing is selected) |
| `P` | Center active selection on canvas |
| `Enter` / `Esc` | Commit / Cancel floating transform (or Play/Pause when not transforming) |
| `Scroll Wheel` | Zoom in/out (`25%` – `6400%`) centered on cursor |
| `Space + Drag` / `Middle-Drag` | Pan viewport |
| `0` | Fit canvas to viewport |
| `#` or `'` | Toggle 1px pixel grid |
| `O` | Toggle **Onion Skinning** (previous frame red tint, next frame blue tint) |
| `,` / `.` | Previous / Next frame |
| `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) | Undo / Redo |
| `Ctrl+Shift+E` | **Quick Re-Export** Game Engine `.zip` |

---

## Layers, Timeline & Animation Tags

- **Layers Panel:** Add, delete, reorder, double-click to rename, adjust opacity (`0–100%`), toggle **Visibility (Eye)** (synced across canvas, preview, onion skinning, and exports), and toggle **Lock** to block accidental edits.
- **Timeline Matrix:** Click any `Layer × Frame` cel to switch layers and frames immediately. Control playback (`1–24 FPS`), add/duplicate/delete frames, or click the **Eye** icon on any frame header to **mute/skip** that frame during playback, Test Sandbox, and spritesheet/GIF exports without losing pixel data.
- **Animation Tags:** Drag or `Shift + Click` frame numbers, click **`+ Tag`**, name your loop (e.g. `idle`, `walk`, `jump`, `attack`), and pick a color. Click a tag bar to restrict playback looping to that tag, or double-click to edit/delete.

---

## Color Palettes & Palette Manager

- **9 Built-In Palettes:** `Endesga 32`, `Endesga 64`, `Resurrect 64`, `PICO-8 (16)`, `Sweetie 16`, `Apollo (44)`, `Zughy 32`, `Game Boy (4)`, and `NES (54)`.
- **Color Picker:** Left-click a swatch for Primary, right-click for Secondary, or adjust **HSL** sliders and **Hex** input directly.
- **Custom Palette Manager:** Click the sliders icon next to the palette dropdown to create custom palettes from scratch, clone any built-in preset, rename/delete palettes, edit/reorder individual swatches, and import/export standard **`.hex`** and **`.gpl`** (GIMP Palette) files. All custom palettes persist in browser `localStorage`.

---

## Character Test Sandbox

Click **Test Sandbox** in the top header to test your sprite animations live inside an isolated `requestAnimationFrame` physics loop:

- **Platformer Mode:** Move with `A`/`D` or `←`/`→` (auto-flips horizontally), jump with `W` or `Space` with gravity and solid floor + elevated platform collision. Auto-binds `idle`, `walk`, and `jump` tags.
- **Top-Down (8-Directional) Mode:** Move freely with `WASD` or Arrow Keys with normalized diagonal speed. Auto-binds `walk_up`, `walk_down`, `walk_side`, `idle_up`, `idle_down`, `idle_side` with graceful fallback to `walk` and `idle`.
- **One-Shot Action Trigger:** Press `J` or click the stage to play `attack` (or any custom tag such as `dash` or `hurt`) once, then return to movement.
- **Controls:** Adjust **Preview Scale** (`Fit`, `1x`, `2x`, `3x`, `4x` — safely handles wide canvases up to `512×512`), **Move Speed**, **Jump Force**, and **Gravity** live.

![Character Test Sandbox Platformer Mode](docs/screenshots/test-sandbox.png)

---

## Export (PNG, Spritesheet, GIF & Game Engine ZIP)

Click **Export** in the top-right header:

1. **Frame PNG:** Active frame at `1x`, `4x`, or `8x` nearest-neighbor scale.
2. **Spritesheet PNG:** Horizontal strip of all active (unmuted) frames (`1x`, `4x`, `8x`).
3. **Animated GIF:** Encoded in-browser with `gifenc` at your project FPS, supporting transparent or custom matte backgrounds.
4. **Game Engine (`.zip`):** Bundles `spritesheet.png` (custom grid columns + optional **1px transparent padding** to prevent texture bleeding) and a flat, Unity `JsonUtility` / Godot / Phaser-friendly `spritesheet.json` (`meta`, `frames[]`, `tags[]`). Press **`Ctrl+Shift+E`** anytime to re-export instantly.
5. **Project JSON:** Save and reload raw layered projects using **Save JSON** / **Load JSON** (`.pixelproj.json`).

---

## AI Copilot & MCP Bridge Setup Guide

Voksa Pixel supports **two completely separate AI workflows**. Open **AI Settings** in the top header to choose the one that fits you best:

![AI Copilot Settings — Cloud MCP Bridge Configuration](docs/screenshots/ai-settings.png)

| Feature | Mode A — In-App Gemini API | Mode B — MCP Bridge (Gemini Web) |
| :--- | :--- | :--- |
| **Where you type prompts** | Directly inside Voksa Pixel's right-hand **AI Copilot** sidebar | Inside **Gemini Web (`gemini.google.com`)** Developer Mode |
| **Quota used** | Google AI Studio API key (free tier or paid API) | Your **Gemini Web Pro / Neon** subscription quota |
| **Backend required?** | **None** (browser calls Google API directly) | Your own private **Cloudflare Worker** (`cf-worker/`, free tier) or local `mcp-server/` |
| **Best workflow** | Single-tab quick edits & prototyping | Split-screen: Voksa Pixel on the left, Gemini Web on the right |

### Mode A — In-App Gemini API (Fastest Setup, Zero Backend)

1. Go to [Google AI Studio](https://aistudio.google.com/apikey), sign in, and click **Create API key** (no billing account required for the free tier).
2. In Voksa Pixel, open **AI Settings → In-App Gemini API**.
3. Paste your API key, pick a model (`gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-4-neon`, `gemini-4-carbon`, or enter any **Custom Model ID**), choose a **Thinking Level** (`low`, `medium`, `high`), and click **Test Connection**.
4. Close settings and type prompts in the right-hand **AI Copilot** panel (`Ctrl+Enter` to send), or click a quick-action chip.
   - **Tips:** Start with `16×16` or `32×32` canvases for sharp silhouettes; toggle **Auto-Attach Canvas Preview** off on blank canvases to save rate limits; combine multiple edits (layers, frames, tags) into one prompt so everything commits as a single `Ctrl+Z` undo step.

### Mode B — Cloud MCP Bridge for Gemini Web Developer Mode (Zero Local Terminal)

If you want to draw using your **Gemini Web** quota without ever opening VS Code or a local terminal:

1. **Deploy your own private Cloudflare Worker** from `cf-worker/` (see [Self-Hosting](#self-hosting-netlify--cloudflare-workers--0-free-plan) below) and set your private `MCP_AUTH_TOKEN` secret on Cloudflare.
2. Open Voksa Pixel → **AI Settings → MCP Bridge (Gemini Web)**:
   - **Cloud Worker / WebSocket Bridge URL:** paste your Worker URL (e.g. `https://<your-worker>.<your-subdomain>.workers.dev` — automatically converted to `wss://.../ws`).
   - **Bridge Secret Token:** paste the exact `MCP_AUTH_TOKEN` value you configured on Cloudflare.
   - **Session ID:** keep `default` (or use a custom string to isolate multiple tabs).
   - Click **Connect** until the indicator turns green (**`Connected`**).
3. Click **Copy URL** next to **Gemini Web MCP Endpoint URL**.
4. Open **Gemini Web (`gemini.google.com`)**:
   - Make sure native **Images** mode is turned **OFF** so Gemini calls your MCP tool instead of generating a raster image.
   - Open **Choose an app → + Create new** (manage existing apps under **Settings → Personal Intelligence → Connectors → Custom apps**), paste the copied URL, give it a name (e.g. `Voksa Pixel MCP`), and save.
5. Prompt Gemini Web by explicitly mentioning your app and tools:
   ```text
   @Voksa Pixel MCP call get_canvas_state, then use execute_canvas_commands (CREATE_LAYER, DRAW_RECT, DRAW_MATRIX, APPLY_OUTLINE, DUPLICATE_FRAME, TRANSFORM_CEL, CREATE_FRAME_TAG) to create an animated 32x32 knight with idle and walk tags.
   ```

**Supported AI Automation Capabilities (26 Commands):**
- **Multi-Frame Inspection:** `get_canvas_state` accepts optional `frameIndex` or `frameIndices` (up to 8 frames) so the AI can visually review entire animation cycles.
- **Drawing & Shapes:** `DRAW_MATRIX`, `DRAW_RECT`, `DRAW_ELLIPSE`, `DRAW_LINE`, `DRAW_PIXELS`, `FILL_AREA`, `CLEAR_CEL`.
- **Automation & Transform:** `APPLY_OUTLINE` (1px sprite outline), `REPLACE_COLOR` (single-cel or cross-frame recolor), `TRANSFORM_CEL` (shift, flip, rotate, nearest-neighbor scale, align whole sprite or sub-region), `COPY_CEL` (copy or merge across layers/frames).
- **Structure & Metadata:** `CREATE_LAYER`, `UPDATE_LAYER`, `REORDER_LAYER`, `DELETE_LAYER`, `ADD_FRAME`, `DUPLICATE_FRAME`, `DELETE_FRAME`, `UPDATE_FRAME`, `CREATE_FRAME_TAG`, `UPDATE_FRAME_TAG`, `DELETE_FRAME_TAG`, `RESIZE_CANVAS`, `SET_PALETTE`, `UPDATE_PROJECT_META` (name/FPS), `SET_ACTIVE_VIEW`.

> **Optional Local Bridge (`mcp-server/`):** If you prefer running the Node.js Express + WebSocket bridge locally instead of Cloudflare Workers, see [mcp-server/README.md](mcp-server/README.md).

---

## Self-Hosting (Netlify + Cloudflare Workers — $0 Free Plan)

Both services offer free tiers with **no credit card required** and **zero cold starts**:

### 1. Deploy the Frontend to Netlify
1. Fork or push this repository to your GitHub account.
2. Open [app.netlify.com](https://app.netlify.com/) → **Add new project → Import an existing project → GitHub**.
3. Select your repository. Netlify automatically reads [netlify.toml](netlify.toml) (`Build command: npm run build`, `Publish directory: dist`).
4. Leave **Environment variables** empty and click **Deploy**.

### 2. Deploy Your Private MCP Bridge to Cloudflare Workers
1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com/).
2. Go to **Workers & Pages → Create application → From Git repository** and select the same repository.
3. Configure the build settings:
   - **Project name:** `voksa-pixel-mcp-bridge` (matches [cf-worker/wrangler.jsonc](cf-worker/wrangler.jsonc))
   - **Build command:** *(leave empty)*
   - **Deploy command:** `npx wrangler deploy`
   - **Advanced settings → Path:** `/cf-worker`
   - **Protect with Cloudflare Access:** `OFF` (so Gemini Web can reach `/mcp`)
4. Click **Deploy**.
5. **Set your private auth secret (required):** Open your deployed Worker → **Settings → Variables and Secrets → Add**:
   - **Key:** `MCP_AUTH_TOKEN`
   - **Value:** any strong random secret string (24–32 characters; save it in your personal password manager)
   - Check **Secret** ✓ → click **Add variable and deploy**.
6. Verify by visiting `https://<your-worker>.<your-subdomain>.workers.dev/health` — it should return `{"ok":true,"service":"voksa-pixel-mcp-worker","authConfigured":true}`.

> You can also deploy `cf-worker/` via CLI (`cd cf-worker && npm install && npx wrangler login && npm run deploy && npx wrangler secret put MCP_AUTH_TOKEN`). See [cf-worker/README.md](cf-worker/README.md) for details.

---

## Privacy & Security

Voksa Pixel is designed so **neither the repository author's data nor any visitor's data can leak**:

- **Zero hardcoded secrets or personal URLs:** The source code contains no API keys, no `MCP_AUTH_TOKEN`, no personal worker subdomains, and no `.env`/`.dev.vars` files (all secret files are blocked in [.gitignore](.gitignore)).
- **100% client-side storage:** Your canvas autosaves, custom palettes, Gemini API key, Worker URL, and Bridge Secret Token are stored strictly in **your own browser's `localStorage`**. Opening a hosted site on Netlify never shares your art or credentials with the site owner or other visitors.
- **Zero analytics or tracking:** The app makes no external network calls unless you explicitly trigger a Gemini API request or connect your own MCP Bridge URL.
- **Fail-closed Cloud Worker:** Every `/mcp` and `/ws` request to `cf-worker/` is rejected (`503`/`401`) unless `MCP_AUTH_TOKEN` is configured as a private Cloudflare Secret and matched using constant-time comparison. Each `?session=<id>` runs in its own isolated Durable Object, and no pixel artwork is written to persistent server logs.
- **Secret masking in UI:** Tokens in connection status messages and preview boxes are masked as `token=****`.

---

## Project Architecture

```text
voksa-pixel/
├── public/                 # App favicons (animated pixel sprite GIF + PNG fallback)
├── src/
│   ├── components/         # UI panels & modals (CanvasViewport, Toolbar, ToolPropertiesPanel, TimelinePanel, LayerPanel, PalettePanel, AICopilotPanel, CharacterSandboxModal, etc.)
│   ├── data/               # Categorized canvas presets & 9 palettes + .hex/.gpl parsers
│   ├── engine/             # Pure logic (commandDispatcher, renderer, pixelMath, exporters, sandboxController, geminiClient, mcpBridge, snapshot)
│   ├── store/              # Separate Zustand stores (useEditorStore & useAIStore)
│   └── types/              # Project, CanvasCommand, selection, and AI settings types
├── cf-worker/              # Cloud MCP Bridge (Cloudflare Workers + Durable Objects SQLite + WebSocket Hibernation)
├── mcp-server/             # Optional local Node.js MCP Bridge (Express HTTP /mcp + WebSocket :8765)
├── docs/screenshots/       # Documentation screenshots
├── netlify.toml            # Netlify build & SPA routing config
├── .gitignore
├── package.json
└── vite.config.ts
```

Every canvas mutation—whether triggered by mouse input, precision transforms, Gemini API, or an MCP tool call—passes through the centralized `executeCommands(commands: CanvasCommand[])` dispatcher so project state stays JSON-serializable and supports single-step Undo/Redo.
