"""Friga (Friends Gathering) — Zero-dependency HTTP + WebSocket Server."""

import asyncio
import gzip
import json
import mimetypes
import os
import re
import socket
import subprocess
import time
from pathlib import Path
from typing import Dict, Optional, Tuple
from urllib.parse import parse_qs, urlparse

from friga.room_manager import RoomManager
from friga.words import get_pack_catalog
from friga.ws import WebSocketConnection

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = (BASE_DIR / "public").resolve()
CLIENT_DIST_DIR = (BASE_DIR / "client" / "dist").resolve()

MAX_WS_SESSIONS = 400
MAX_HTTP_HEAD_BYTES = 16384
CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com data:; "
    "img-src 'self' data: blob:; "
    "connect-src 'self' ws: wss:; "
    "media-src 'self' blob:; "
    "frame-ancestors 'self'"
)

room_manager = RoomManager()
_STATIC_CACHE: Dict[Path, Tuple[int, bytes, bytes, str]] = {}
_ACTIVE_WS_SESSIONS = 0


def detect_lan_ip() -> str:
    """Best-effort detection of the machine's local Wi-Fi/LAN IPv4 address."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.settimeout(0.2)
        sock.connect(("10.255.255.255", 1))
        ip = sock.getsockname()[0]
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    finally:
        sock.close()
    try:
        out = subprocess.check_output(["ifconfig"], timeout=1.0, text=True, stderr=subprocess.DEVNULL)
        for match in re.findall(r"\binet\s+(\d+\.\d+\.\d+\.\d+)", out):
            if not match.startswith("127.") and not match.startswith("169.254."):
                return match
    except Exception:
        pass
    try:
        ip = socket.gethostbyname(socket.gethostname())
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    return "127.0.0.1"


def parse_http_head(raw: bytes) -> Tuple[str, str, Dict[str, str]]:
    text = raw.decode("latin-1", errors="replace")
    lines = text.split("\r\n")
    request_line = lines[0] if lines else ""
    parts = request_line.split(" ")
    method = parts[0].upper() if len(parts) > 0 else "GET"
    target = parts[1] if len(parts) > 1 else "/"
    headers: Dict[str, str] = {}
    for line in lines[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()
    return method, target, headers


async def send_http_response(
    writer: asyncio.StreamWriter,
    status: str,
    content_type: str,
    body: bytes,
    extra_headers: Optional[Dict[str, str]] = None,
) -> None:
    headers = {
        "Content-Type": content_type,
        "Content-Length": str(len(body)),
        "Connection": "close",
        "Cache-Control": "no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "SAMEORIGIN",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
        "Content-Security-Policy": CSP_POLICY,
    }
    if extra_headers:
        headers.update(extra_headers)
    head = f"HTTP/1.1 {status}\r\n" + "".join(f"{k}: {v}\r\n" for k, v in headers.items()) + "\r\n"
    writer.write(head.encode("ascii") + body)
    await writer.drain()
    writer.close()
    try:
        await writer.wait_closed()
    except Exception:
        pass


async def _ws_heartbeat(ws: WebSocketConnection, interval: float = 25.0) -> None:
    try:
        while not ws.closed:
            await asyncio.sleep(interval)
            if not ws.closed:
                await ws.send_ping()
    except asyncio.CancelledError:
        return


async def handle_ws_session(ws: WebSocketConnection) -> None:
    global _ACTIVE_WS_SESSIONS
    if _ACTIVE_WS_SESSIONS >= MAX_WS_SESSIONS:
        await ws.close(1013, "Server busy")
        return
    _ACTIVE_WS_SESSIONS += 1
    player = None
    room = None
    spec_id = None
    hb_task = asyncio.create_task(_ws_heartbeat(ws))
    rate_win_start = time.monotonic()
    rate_count = 0
    try:
        while not ws.closed:
            raw = await ws.recv_text()
            if raw is None:
                break
            now = time.monotonic()
            if now - rate_win_start >= 1.0:
                rate_win_start = now
                rate_count = 1
            else:
                rate_count += 1
                if rate_count > 75:
                    continue
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if not isinstance(msg, dict):
                continue

            msg_type = str(msg.get("type", ""))
            if msg_type == "ping":
                await ws.send_json({"type": "pong"})
                continue

            if msg_type == "join_room":
                if room is not None:
                    continue
                create = bool(msg.get("create", False))
                spectator = bool(msg.get("spectator", False))
                audience = bool(msg.get("audience", False))
                code = str(msg.get("roomCode", "")).strip().upper()
                name = str(msg.get("name", ""))
                avatar = str(msg.get("avatar", "fox"))
                token = str(msg.get("token", ""))
                game_id = str(msg.get("gameId", "ink_rush"))

                if create:
                    room = room_manager.create_room(game_id=game_id)
                    if not room:
                        await ws.send_json({
                            "type": "join_error",
                            "message": "Server room limit reached — please try again in a moment.",
                        })
                        continue
                else:
                    room = room_manager.get_room(code)
                    if not room:
                        await ws.send_json({
                            "type": "join_error",
                            "message": f"Game '{code}' doesn't exist — it may have ended or the room code is invalid.",
                        })
                        continue
                    if not spectator and len(room.players) >= 30 and not room.find_by_token(token):
                        await ws.send_json({
                            "type": "join_error",
                            "message": f"Room '{code}' is currently full (30 players max).",
                        })
                        continue

                if spectator:
                    spec_id = await room.join_spectator(ws)
                else:
                    player = await room.join_player(ws=ws, name=name, avatar=avatar, token=token, audience=audience)
                continue

            if room and player:
                await room.handle_room_message(player, msg_type, msg)
    finally:
        _ACTIVE_WS_SESSIONS = max(0, _ACTIVE_WS_SESSIONS - 1)
        hb_task.cancel()
        try:
            await hb_task
        except asyncio.CancelledError:
            pass
        if room and player:
            await room.disconnect_player(player, ws)
        if room and spec_id:
            await room.disconnect_spectator(spec_id)
        if not ws.closed:
            await ws.close()


def _load_static_entry(candidate: Path) -> Tuple[int, bytes, bytes, str]:
    mime, _ = mimetypes.guess_type(str(candidate))
    content_type = mime or "application/octet-stream"
    if content_type.startswith("text/") or content_type == "application/javascript":
        content_type += "; charset=utf-8"
    mtime_ns = candidate.stat().st_mtime_ns
    data = candidate.read_bytes()
    gz_data = b""
    if len(data) >= 512 and (
        content_type.startswith("text/")
        or "javascript" in content_type
        or "json" in content_type
        or "svg" in content_type
    ):
        compressed = gzip.compress(data, compresslevel=6)
        if len(compressed) < len(data):
            gz_data = compressed
    return (mtime_ns, data, gz_data, content_type)


def warm_static_cache() -> None:
    static_dir = CLIENT_DIST_DIR if (CLIENT_DIST_DIR / "index.html").is_file() else PUBLIC_DIR
    if not static_dir.is_dir():
        return
    for item in static_dir.rglob("*"):
        if item.is_file() and len(_STATIC_CACHE) < 256:
            try:
                _STATIC_CACHE[item.resolve()] = _load_static_entry(item.resolve())
            except OSError:
                pass


async def handle_connection(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
    port: int,
    lan_ip: str,
) -> None:
    sock = writer.get_extra_info("socket")
    if sock is not None:
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass
    try:
        raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10.0)
    except Exception:
        writer.close()
        return

    if len(raw_head) > MAX_HTTP_HEAD_BYTES:
        await send_http_response(writer, "431 Request Header Fields Too Large", "text/plain", b"Headers Too Large")
        return

    method, target, headers = parse_http_head(raw_head)
    parsed = urlparse(target)
    path = parsed.path

    if headers.get("upgrade", "").lower() == "websocket" and path == "/ws":
        ws = WebSocketConnection(reader, writer)
        ok = await ws.handshake(headers)
        if not ok:
            await send_http_response(writer, "400 Bad Request", "text/plain", b"Invalid WebSocket handshake")
            return
        await handle_ws_session(ws)
        return

    if method not in ("GET", "HEAD"):
        await send_http_response(writer, "405 Method Not Allowed", "text/plain", b"Method Not Allowed")
        return

    if path == "/healthz":
        await send_http_response(writer, "200 OK", "application/json", b'{"ok":true}')
        return

    if path == "/api/room_status":
        qs = parse_qs(parsed.query)
        code = (qs.get("code", [""])[0] or "").strip().upper()
        token = headers.get("x-friga-token", "").strip() or (qs.get("token", [""])[0] or "").strip()
        room = room_manager.get_room(code) if code else None
        if not room:
            await send_http_response(
                writer,
                "200 OK",
                "application/json; charset=utf-8",
                b'{"exists":false}',
                extra_headers={"Cache-Control": "no-store"},
            )
            return
        existing = room.find_by_token(token) if token else None
        is_host_seat = bool(existing and existing.is_host)
        host_left = room.get_host_grace_left()
        empty_left = room.get_empty_grace_left()
        seconds_left = min(host_left, empty_left) if empty_left is not None else host_left
        body = json.dumps({
            "exists": True,
            "roomCode": room.code,
            "gameId": room.game_id,
            "gameName": getattr(room.game, "display_name", "FrigaGames"),
            "playerCount": len(room.connected_players()),
            "isHostSeat": is_host_seat,
            "hostConnected": bool(existing and existing.connected) if is_host_seat else False,
            "secondsLeft": seconds_left,
        }).encode("utf-8")
        await send_http_response(
            writer,
            "200 OK",
            "application/json; charset=utf-8",
            body,
            extra_headers={"Cache-Control": "no-store"},
        )
        return

    if path == "/api/info":
        fwd_proto = headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
        fwd_host = headers.get("x-forwarded-host", "").split(",")[0].strip() or headers.get("host", "")
        public_origin = f"{fwd_proto or 'http'}://{fwd_host}" if fwd_host else f"http://{lan_ip}:{port}"
        info = {
            "app": "Friga Games",
            "subtitle": "Friends Gathering",
            "lanIp": lan_ip,
            "port": port,
            "lanOrigin": f"http://{lan_ip}:{port}",
            "publicOrigin": public_origin,
            "packs": get_pack_catalog(),
            "games": [
                {
                    "id": "ink_rush",
                    "name": "Sketch Roulette",
                    "tagline": "Draw fast, shout faster — rapid-fire sketching & guessing.",
                    "minPlayers": 2,
                    "status": "playable",
                },
                {
                    "id": "thats_odd",
                    "name": "That's Odd",
                    "tagline": "Five categories. Obvious loses, wildly relevant wins.",
                    "minPlayers": 2,
                    "status": "playable",
                },
                {
                    "id": "hidden_mole",
                    "name": "House of Decoy",
                    "tagline": "One friend is bluffing without the secret word. Expose the decoy!",
                    "minPlayers": 3,
                    "status": "playable",
                },
                {
                    "id": "signal_grid",
                    "name": "Blind Matrix",
                    "tagline": "Two squads, one 5x5 word board, clever one-word clues.",
                    "minPlayers": 2,
                    "status": "playable",
                },
                {
                    "id": "blitz_quiz",
                    "name": "Blitz Gambit",
                    "tagline": "Emoji riddles & fast True/False sprints with streak multipliers.",
                    "minPlayers": 1,
                    "status": "playable",
                },
            ],
        }
        await send_http_response(
            writer,
            "200 OK",
            "application/json; charset=utf-8",
            json.dumps(info).encode("utf-8"),
        )
        return

    static_dir = CLIENT_DIST_DIR if (CLIENT_DIST_DIR / "index.html").is_file() else PUBLIC_DIR
    rel_path = "index.html" if path in ("", "/") else path.lstrip("/")
    candidate = (static_dir / rel_path).resolve()
    try:
        candidate.relative_to(static_dir)
    except ValueError:
        await send_http_response(writer, "403 Forbidden", "text/plain", b"Forbidden")
        return

    if not candidate.is_file():
        # SPA fallback to index.html for clean URLs
        candidate = static_dir / "index.html"
        if not candidate.is_file():
            await send_http_response(writer, "404 Not Found", "text/plain", b"Not Found")
            return

    mtime_ns = candidate.stat().st_mtime_ns
    cached = _STATIC_CACHE.get(candidate)
    if cached and cached[0] == mtime_ns:
        _, data, gz_data, content_type = cached
    else:
        entry = await asyncio.to_thread(_load_static_entry, candidate)
        if len(_STATIC_CACHE) > 256:
            _STATIC_CACHE.clear()
        _STATIC_CACHE[candidate] = entry
        _, data, gz_data, content_type = entry

    is_immutable_asset = "/assets/" in f"/{rel_path}" and candidate.name != "index.html"
    extra_hdrs = {
        "Cache-Control": "public, max-age=86400, immutable"
        if is_immutable_asset
        else "no-cache, must-revalidate"
    }
    accept_enc = headers.get("accept-encoding", "").lower()
    body = data
    if gz_data and "gzip" in accept_enc:
        body = gz_data
        extra_hdrs["Content-Encoding"] = "gzip"
        extra_hdrs["Vary"] = "Accept-Encoding"
    await send_http_response(writer, "200 OK", content_type, b"" if method == "HEAD" else body, extra_headers=extra_hdrs)


async def main() -> None:
    port = int(os.environ.get("PORT", "8765"))
    host = os.environ.get("HOST", "0.0.0.0")
    lan_ip = detect_lan_ip()
    warm_static_cache()

    sweeper = asyncio.create_task(room_manager.sweep_loop())
    server = await asyncio.start_server(
        lambda r, w: handle_connection(r, w, port, lan_ip),
        host=host,
        port=port,
        backlog=256,
    )

    print("=" * 58)
    print("  FRIGA (Friends Gathering) Server Running!")
    print(f"  Local browser : http://localhost:{port}")
    print(f"  Wi-Fi friends : http://{lan_ip}:{port}")
    print("  Share the Wi-Fi link or QR code with iOS/Android devices!")
    print("=" * 58)

    try:
        async with server:
            await server.serve_forever()
    finally:
        sweeper.cancel()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nFriga server stopped.")
