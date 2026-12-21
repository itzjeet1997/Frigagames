# Friga Games — Turn Any Room Into Game Night

**Friga Games** (*Friends Gathering*) is an open-source, mobile-first party game hub built for friends hanging out on local Wi-Fi or playing across cities via a cloud URL on iOS, Android, iPad/Tablet, and Desktop — with zero accounts, zero downloads, and zero external runtime dependencies.

## Five Playable Party Games Included
1. **Sketch Roulette** — Rapid-fire sketching & guessing with smooth Bezier ink, flood fill, eyedropper, undo, *Panic Mode*, *Speed Knock-Off*, and *Relay Chain* modes plus PNG & WebM Reel exports.
2. **That's Odd** — Five question categories scored by a **Free-Tier AI Judge** (Gemini / Groq with smart offline fallback). No voting required — AI catches semantic copycats (*Common*), spots off-topic stretches, and awards clever *Out-of-the-Box* answers with witty verdicts!
3. **House of Decoy** — Civilians get the secret word, Imposters get a similar decoy word, and Whites get no word. Drop subtle clues, debate, and expose the bluffers.
4. **Blind Matrix** — One 5×5 word board, clever one-word clues, 2-tap tile confirm protection, optional Blitz Turn Timer, 4+ player Squad vs. Squad, and 2–3 player Co-op Squad mode.
5. **Blitz Gambit** — Fast-tap Emoji Riddles & True/False sprints with speed bonuses, answer streak multipliers, and live vote breakdown charts.

## Enable Free-Tier AI Judging for *That's Odd* (Optional, $0 Cost)
Without any key, *That's Odd* automatically falls back to built-in smart duplicate & creativity scoring. To enable live LLM verdicts & copycat detection:
- **Option 1 — Google Gemini Free Tier:** Create a free key in Google AI Studio and set `GEMINI_API_KEY` in your Render **Environment Variables** (or local shell `export GEMINI_API_KEY=...`).
- **Option 2 — Groq Free Tier:** Create a free key at console.groq.com and set `GROQ_API_KEY`.

## Run Locally (Wi-Fi Party Mode — Free, Zero Internet Needed)
```bash
python3 server.py
```
1. Open `http://localhost:8765` on your laptop.
2. Click **Host New Gathering** -> **📲 Invite & QR**.
3. Friends on iOS/Android connected to the same Wi-Fi scan the QR code or open the shown `http://<your-lan-ip>:8765/?room=XXXX` link.

## Host on the Cloud (Play Anywhere Across Any Wi-Fi / Cellular Network)
Friga uses zero-dependency Python 3 + WebSockets (`wss://` automatic over HTTPS) with built-in 25s ping/pong heartbeats so cloud proxies never drop idle rooms.

- **Render.com (Free Tier):** Push to GitHub -> **New Blueprint** -> selects `render.yaml` automatically.
- **Fly.io:** Run `fly launch --no-deploy && fly deploy` (uses `fly.toml` + `Dockerfile`).
- **Railway:** Connect GitHub repo -> auto-detects `railway.json` + `Dockerfile`.
- **Any VPS / Docker Host:** `docker build -t friga . && docker run -p 8765:8765 friga` (includes `/healthz` check).
