# 3D Chess (Three.js + Vanilla JS)

Modern, premium dark-theme 3D Chess with complete rules (castling, en passant, promotion, check/mate) and AI (Minimax + alpha-beta).

## Run locally

Because ES modules + CDN imports are best served over HTTP, run a local server:

```bash
python -m http.server 5173
```

Then open:

`http://localhost:5173/`

## If Three.js CDN is blocked

This project can load Three.js from local `vendor/` if present:

- `vendor/three.module.js`
- `vendor/OrbitControls.js`

If your network blocks `unpkg`/`jsdelivr`, download those two files from the matching Three.js version and place them in `vendor/`, then reload.

## Files

- `index.html` – UI layout
- `style.css` – premium dark theme
- `main.js` – app wiring
- `src/chess-engine.js` – full chess rules + legality
- `src/ai.js` – minimax/alpha-beta AI (easy/medium/hard)
- `src/renderer.js` – Three.js board/pieces, hover/move animations
- `src/ui.js` – HUD, history, controls, promotion modal
- `src/sfx.js` – procedural WebAudio SFX (move/capture/check)
