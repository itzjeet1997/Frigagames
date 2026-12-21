# Contributing to Friga Games

Welcome! **Friga Games** is a zero-dependency Python + vanilla ES module party platform built for local Wi-Fi and browser gatherings.

## Architecture Overview
- `server.py` — Single-port HTTP + RFC 6455 WebSocket server (zero third-party runtime dependencies).
- `friga/room_manager.py` — Room lifecycle, invite codes, TV spectators, practice bots, reconnect tokens, and host locking/transfer.
- `friga/games/base.py` — `GamePlugin` contract that every game implements.
- `friga/games/*.py` — Independent game engines (`ink_rush.py`, `thats_odd.py`, `hidden_mole.py`, `signal_grid.py`).
- `public/` — Light/Dark glassmorphic SPA (`index.html`, `styles.css`, `manifest.json`, `js/*`).

## Adding a 5th Party Game
1. **Backend Engine:** Subclass `GamePlugin` in `friga/games/my_game.py` implementing `start()`, `handle_message()`, `on_player_join()`, `on_player_leave()`, `get_public_state()`, and `cleanup()`.
2. **Register It:** Add `"my_game": MyGame` to `GAME_REGISTRY` in `friga/games/__init__.py` and list its metadata in `/api/info` in `server.py`.
3. **Frontend Stage & Watermark:**
   - Add a subtle SVG pattern in `public/js/watermarks.js` and an isolated `[data-game="my_game"]` palette in `public/styles.css`.
   - Add lobby settings & stage renderer in `public/js/games_ui.js`, and wire it in `public/js/main.js` and `public/index.html`.
4. **Test:** Add an end-to-end WebSocket flow test in `tests_smoke.py` and run `python3 tests_smoke.py`.

## Guidelines
- Keep all names, artwork, and word lists 100% original (no trademarked game names or external copyrighted assets).
- Keep the server zero-dependency Python 3.9+ so anyone can run `python3 server.py` locally with zero setup.
