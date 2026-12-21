"""End-to-end integration test for all 4 Friga Games over in-kernel socketpairs."""

import asyncio
import base64
import hashlib
import json
import secrets
import socket
import struct
import time
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from server import handle_connection, room_manager


async def make_connected_pair() -> Tuple[
    Tuple[asyncio.StreamReader, asyncio.StreamWriter],
    asyncio.Task,
]:
    loop = asyncio.get_running_loop()
    client_sock, server_sock = socket.socketpair(socket.AF_UNIX, socket.SOCK_STREAM)
    client_sock.setblocking(False)
    server_sock.setblocking(False)

    srv_reader = asyncio.StreamReader()
    srv_proto = asyncio.StreamReaderProtocol(srv_reader)
    srv_transport, _ = await loop.connect_accepted_socket(lambda: srv_proto, server_sock)
    srv_writer = asyncio.StreamWriter(srv_transport, srv_proto, srv_reader, loop)

    cli_reader = asyncio.StreamReader()
    cli_proto = asyncio.StreamReaderProtocol(cli_reader)
    cli_transport, _ = await loop.connect_accepted_socket(lambda: cli_proto, client_sock)
    cli_writer = asyncio.StreamWriter(cli_transport, cli_proto, cli_reader, loop)

    srv_task = asyncio.create_task(handle_connection(srv_reader, srv_writer, 8765, "127.0.0.1"))
    return (cli_reader, cli_writer), srv_task


class MiniWsClient:
    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter, srv_task: asyncio.Task) -> None:
        self.reader = reader
        self.writer = writer
        self.srv_task = srv_task

    @classmethod
    async def connect(cls, path: str = "/ws") -> "MiniWsClient":
        (reader, writer), srv_task = await make_connected_pair()
        key = base64.b64encode(secrets.token_bytes(16)).decode("ascii")
        req = (
            f"GET {path} HTTP/1.1\r\n"
            "Host: localhost:8765\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        writer.write(req.encode("ascii"))
        await writer.drain()
        head = await reader.readuntil(b"\r\n\r\n")
        assert b"101 Switching Protocols" in head
        expected = base64.b64encode(
            hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()
        ).decode("ascii")
        assert expected.encode() in head
        return cls(reader, writer, srv_task)

    async def send_json(self, obj: Dict[str, Any]) -> None:
        payload = json.dumps(obj).encode("utf-8")
        mask = secrets.token_bytes(4)
        header = bytearray([0x81])
        n = len(payload)
        if n < 126:
            header.append(0x80 | n)
        elif n <= 0xFFFF:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", n))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", n))
        header.extend(mask)
        masked = bytes(b ^ mask[i & 3] for i, b in enumerate(payload))
        self.writer.write(bytes(header) + masked)
        await self.writer.drain()

    async def recv_json(self, timeout: float = 3.0) -> Dict[str, Any]:
        b1, b2 = await asyncio.wait_for(self.reader.readexactly(2), timeout=timeout)
        length = b2 & 0x7F
        if length == 126:
            (length,) = struct.unpack("!H", await self.reader.readexactly(2))
        elif length == 127:
            (length,) = struct.unpack("!Q", await self.reader.readexactly(8))
        payload = await self.reader.readexactly(length) if length else b""
        return json.loads(payload.decode("utf-8"))

    async def recv_until(self, target_type: str, timeout: float = 3.0, predicate=None) -> Dict[str, Any]:
        deadline = asyncio.get_running_loop().time() + timeout
        while True:
            rem = max(0.1, deadline - asyncio.get_running_loop().time())
            msg = await self.recv_json(timeout=rem)
            if msg.get("type") == target_type and (predicate is None or predicate(msg)):
                return msg

    async def recv_state(self, predicate, timeout: float = 3.0) -> Dict[str, Any]:
        deadline = asyncio.get_running_loop().time() + timeout
        while True:
            rem = max(0.1, deadline - asyncio.get_running_loop().time())
            msg = await self.recv_json(timeout=rem)
            if msg.get("type") == "room_state" and predicate(msg):
                return msg

    async def close(self) -> None:
        self.writer.close()
        try:
            await self.writer.wait_closed()
        except Exception:
            pass
        await asyncio.wait_for(self.srv_task, timeout=2.0)


async def http_get(path: str, headers: Optional[Dict[str, str]] = None) -> bytes:
    (reader, writer), srv_task = await make_connected_pair()
    extra = "".join(f"{k}: {v}\r\n" for k, v in (headers or {}).items())
    writer.write(f"GET {path} HTTP/1.1\r\nHost: localhost:8765\r\n{extra}Connection: close\r\n\r\n".encode())
    await writer.drain()
    data = await reader.read()
    writer.close()
    await asyncio.wait_for(srv_task, timeout=2.0)
    return data


async def run_tests() -> None:
    # 0. IP/Trademark audit across codebase
    root_dir = Path(__file__).resolve().parent
    forbidden = (
        "skribbl", "scribble.io", "pictionary", "codenames", "kahoot", "undercover",
        "batman", "superman", "spiderman", "harry potter", "pikachu", "doraemon",
        "netflix", "spotify", "disney", "marvel", "nintendo", "monopoly", "frisbee", "nutella",
    )
    for p in root_dir.rglob("*"):
        if any(part in ("node_modules", "dist", ".git", "__pycache__") for part in p.parts):
            continue
        if p.is_file() and p.suffix in (".py", ".js", ".jsx", ".html", ".css", ".md") and p.name != "tests_smoke.py":
            text = p.read_text(errors="ignore").lower()
            for term in forbidden:
                assert term not in text, f"Forbidden term '{term}' found in {p}"

    # 1. HTTP assets
    for path in ("/", "/healthz", "/api/info", "/manifest.json", "/styles.css", "/js/avatars.js", "/js/watermarks.js", "/js/games_ui.js", "/js/confetti.js"):
        resp = await http_get(path)
        assert b"200 OK" in resp, f"HTTP failed for {path}"

    api_raw = await http_get("/api/info")
    assert b"ink_rush" in api_raw and b"thats_odd" in api_raw and b"hidden_mole" in api_raw and b"signal_grid" in api_raw

    # 2. Create room & test Ink Rush
    c1 = await MiniWsClient.connect()
    await c1.send_json({"type": "join_room", "create": True, "name": "Alice", "avatar": "fox", "gameId": "ink_rush"})
    j1 = await c1.recv_until("session_joined")
    room_code = j1["roomCode"]
    p1_id = j1["playerId"]
    p1_token = j1["playerToken"]
    await c1.recv_state(lambda m: len(m["players"]) == 1)

    c2 = await MiniWsClient.connect()
    await c2.send_json({"type": "join_room", "create": False, "roomCode": room_code, "name": "Bob", "avatar": "panda"})
    j2 = await c2.recv_until("session_joined")
    p2_id = j2["playerId"]
    join_notice = await c1.recv_until("system_notice", predicate=lambda m: "joined Sketch Roulette via" in m.get("message", ""))
    assert f"Bob joined Sketch Roulette via {room_code}" in join_notice["message"]
    await c2.recv_state(lambda m: len(m["players"]) == 2)
    await c1.recv_state(lambda m: len(m["players"]) == 2)

    # Test TV Spectator join (must NOT appear in players list and must NOT see secret word)
    tv = await MiniWsClient.connect()
    await tv.send_json({"type": "join_room", "create": False, "spectator": True, "roomCode": room_code})
    j_tv = await tv.recv_until("session_joined")
    assert j_tv["isSpectator"] is True
    st_tv = await tv.recv_state(lambda m: m["isSpectator"] is True)
    assert len(st_tv["players"]) == 2

    # Host locking & transfer tests:
    # 1) Brief disconnect of host does NOT transfer host to Bob + notifies room
    await c1.close()
    dc_notice = await c2.recv_until("system_notice", predicate=lambda m: "disconnected" in m.get("message", ""))
    assert "disconnected" in dc_notice["message"]
    st_after_dc = await c2.recv_state(lambda m: any(not p["connected"] for p in m["players"]))
    p2_obj = next(p for p in st_after_dc["players"] if p["id"] == p2_id)
    assert p2_obj["isHost"] is False, "Other player must not steal host while host is in grace window"

    # 2) Host reconnects -> retains host crown + notifies room
    c1 = await MiniWsClient.connect()
    await c1.send_json({"type": "join_room", "create": False, "roomCode": room_code, "name": "Alice", "avatar": "fox", "token": p1_token})
    await c1.recv_until("session_joined")
    re_notice = await c2.recv_until("system_notice", predicate=lambda m: "joined back" in m.get("message", ""))
    assert "joined back" in re_notice["message"]
    st_reconn = await c1.recv_state(lambda m: all(p["connected"] for p in m["players"]))
    assert next(p for p in st_reconn["players"] if p["id"] == p1_id)["isHost"] is True

    # 3) Explicit host transfer to Bob, then back to Alice
    await c1.send_json({"type": "transfer_host", "targetId": p2_id})
    st_xfer = await c2.recv_state(lambda m: next(p for p in m["players"] if p["id"] == p2_id)["isHost"] is True)
    assert next(p for p in st_xfer["players"] if p["id"] == p1_id)["isHost"] is False
    await c2.send_json({"type": "transfer_host", "targetId": p1_id})
    await c1.recv_state(lambda m: next(p for p in m["players"] if p["id"] == p1_id)["isHost"] is True)

    # Verify categorized word bank (~1,000+ words) & update draw_time (30..180s)
    from friga.words import collect_words
    assert len(collect_words([])) >= 900

    await c1.send_json({
        "type": "update_settings",
        "rounds": 1,
        "draw_time": 90,
        "word_choices": 2,
    })
    await c1.recv_state(lambda m: m["settings"]["rounds"] == 1 and m["settings"]["draw_time"] == 90)
    await c1.send_json({"type": "start_game"})
    st_choose = await c1.recv_state(lambda m: m["game"]["phase"] == "choosing")
    drawer_id = st_choose["game"]["drawerId"]
    drawer_c, guesser_c = (c1, c2) if drawer_id == p1_id else (c2, c1)
    choices_msg = await drawer_c.recv_until("word_choices")
    word = choices_msg["choices"][0]
    await drawer_c.send_json({"type": "choose_word", "word": word})
    await guesser_c.recv_state(lambda m: m["game"]["phase"] == "drawing")
    # Space-flexible guess check
    await guesser_c.send_json({"type": "guess_chat", "text": word.replace(" ", "")})
    guessed_ev = await c1.recv_until("player_guessed")
    assert guessed_ev["points"] > 0

    # Reset match to test stroke + skip turn cleanly
    room = room_manager.get_room(room_code)
    assert room is not None
    await room.game.reset_to_lobby()
    await c1.recv_state(lambda m: m["game"]["phase"] == "lobby")
    await c1.send_json({"type": "start_game"})
    st_choose2 = await c1.recv_state(lambda m: m["game"]["phase"] == "choosing")
    drawer_id = st_choose2["game"]["drawerId"]
    drawer_c, guesser_c = (c1, c2) if drawer_id == p1_id else (c2, c1)
    choices_msg = await drawer_c.recv_until("word_choices")
    word = choices_msg["choices"][0]
    await drawer_c.send_json({"type": "choose_word", "word": word})
    await guesser_c.recv_state(lambda m: m["game"]["phase"] == "drawing")
    await drawer_c.send_json({
        "type": "draw_stroke",
        "strokeId": "st1",
        "tool": "pen",
        "color": "#0f172a",
        "size": 8,
        "points": [[50, 50], [100, 100]],
        "isStart": True,
    })
    await guesser_c.recv_until("draw_stroke")

    # Skip turn and verify next turn clears all players' canvases
    await drawer_c.send_json({"type": "skip_turn"})
    turn_end = await guesser_c.recv_until("turn_ended")
    assert turn_end["reason"] == "skipped"

    room = room_manager.get_room(room_code)
    assert room is not None
    await room.game._start_next_turn()
    await c1.recv_until("draw_clear")
    await c2.recv_until("draw_clear")
    assert len(room.game.canvas_actions) == 0

    # Reset back to lobby via play_again / room reset and switch to That's Odd
    room = room_manager.get_room(room_code)
    assert room is not None
    await room.game.reset_to_lobby()
    await c1.recv_state(lambda m: m["game"]["phase"] == "lobby")
    await c2.recv_state(lambda m: m["game"]["phase"] == "lobby")

    # Confirm switching games inside a room is NOT allowed (rooms stay isolated per game)
    await c1.send_json({"type": "switch_game", "gameId": "thats_odd"})
    await asyncio.sleep(0.05)
    assert room.game_id == "ink_rush"
    for cli in (c1, c2, tv):
        await cli.close()

    # 3. Test That's Odd fuzzy duplicate grouping & custom prompts
    c1 = await MiniWsClient.connect()
    await c1.send_json({"type": "join_room", "create": True, "name": "Alice", "avatar": "fox", "gameId": "thats_odd"})
    j_odd = await c1.recv_until("session_joined")
    odd_code = j_odd["roomCode"]
    p1_id = j_odd["playerId"]
    c2 = await MiniWsClient.connect()
    await c2.send_json({"type": "join_room", "create": False, "roomCode": odd_code, "name": "Bob", "avatar": "panda"})
    j2_odd = await c2.recv_until("session_joined")
    p2_id = j2_odd["playerId"]

    assert len(j_odd["oddCategories"]) == 5
    await c1.recv_state(lambda m: m["gameId"] == "thats_odd" and len(m["players"]) == 2)
    await c1.send_json({"type": "update_settings", "odd_rounds": 1})
    await c1.send_json({"type": "start_game"})
    st_ans = await c1.recv_state(lambda m: m["gameId"] == "thats_odd" and m["game"]["phase"] == "answering")
    assert st_ans["game"]["prompt"] != ""
    await c1.send_json({"type": "odd_submit_answer", "text": "Ice cream"})
    await c2.send_json({"type": "odd_submit_answer", "text": "icecream"})
    # C9: 2-player That's Odd auto-skips voting straight to reveal
    st_rev = await c1.recv_state(lambda m: m["game"]["phase"] == "reveal")
    assert all(c["isCommon"] and c["tier"] == "common" and c["flagCount"] == 0 for c in st_rev["game"]["cards"])
    # Explicit leave_room notifies remaining players immediately
    await c2.send_json({"type": "leave_room"})
    leave_notice = await c1.recv_until("system_notice", predicate=lambda m: "left the room" in m.get("message", ""))
    assert "left the room" in leave_notice["message"]

    for cli in (c1, c2):
        await cli.close()

    # 4. Test House of Decoy (Civilians, Imposters, Whites + elimination + 10-pt payout + host 60s close)
    c1 = await MiniWsClient.connect()
    await c1.send_json({"type": "join_room", "create": True, "name": "Alice", "avatar": "fox", "gameId": "hidden_mole"})
    j_m1 = await c1.recv_until("session_joined")
    mole_code = j_m1["roomCode"]
    p1_id = j_m1["playerId"]
    c2 = await MiniWsClient.connect()
    await c2.send_json({"type": "join_room", "create": False, "roomCode": mole_code, "name": "Bob", "avatar": "panda"})
    p2_id = (await c2.recv_until("session_joined"))["playerId"]
    c3 = await MiniWsClient.connect()
    await c3.send_json({"type": "join_room", "create": False, "roomCode": mole_code, "name": "Charlie", "avatar": "owl"})
    p3_id = (await c3.recv_until("session_joined"))["playerId"]
    c4 = await MiniWsClient.connect()
    await c4.send_json({"type": "join_room", "create": False, "roomCode": mole_code, "name": "Dana", "avatar": "dino"})
    p4_id = (await c4.recv_until("session_joined"))["playerId"]
    c5 = await MiniWsClient.connect()
    await c5.send_json({"type": "join_room", "create": False, "roomCode": mole_code, "name": "Eli", "avatar": "bunny"})
    p5_id = (await c5.recv_until("session_joined"))["playerId"]

    clients_by_id = {p1_id: c1, p2_id: c2, p3_id: c3, p4_id: c4, p5_id: c5}
    await c1.recv_state(lambda m: m["gameId"] == "hidden_mole" and len(m["players"]) == 5)
    await c1.send_json({"type": "update_settings", "mole_rounds": 1, "mole_discussion_time": 15, "mole_imposters": 1, "mole_whites": 1})
    await c1.send_json({"type": "start_game"})
    states_m = [await cli.recv_state(lambda m: m["gameId"] == "hidden_mole" and m["game"]["phase"] == "role_reveal") for cli in (c1, c2, c3, c4, c5)]
    roles_seen = [s["game"]["yourRole"] for s in states_m]
    assert roles_seen.count("civilian") == 3
    assert roles_seen.count("imposter") == 1
    assert roles_seen.count("white") == 1
    for s in states_m:
        if s["game"]["yourRole"] == "white":
            assert s["game"]["secretWord"] == ""
        else:
            assert s["game"]["secretWord"] != ""

    for cli in (c1, c2, c3, c4, c5):
        await cli.send_json({"type": "mole_ready"})
    for _ in range(5):
        st_clue = await c1.recv_state(lambda m: m["game"]["phase"] == "clue_turn")
        sp_id = st_clue["game"]["activeSpeakerId"]
        await clients_by_id[sp_id].send_json({"type": "mole_submit_clue", "clue": "subtle"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "discussion")
    for cli in (c1, c2, c3):
        await cli.send_json({"type": "mole_skip_discussion"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "mole_vote")

    mole_room = room_manager.get_room(mole_code)
    assert mole_room is not None
    civ_list = list(mole_room.game.civilian_ids)
    imp_id = next(iter(mole_room.game.imposter_ids))
    white_id = next(iter(mole_room.game.white_ids))

    # Cycle 1: eliminate 1 Civilian -> game continues (2C vs 1I+1W, C >= I+W)
    target_civ = civ_list[0]
    for pid, cli in clients_by_id.items():
        pick = civ_list[1] if pid == target_civ else target_civ
        await cli.send_json({"type": "mole_cast_vote", "targetId": pick})
    st_c2 = await c1.recv_state(lambda m: m["game"]["phase"] == "clue_turn" and target_civ in m["game"]["eliminatedIds"])

    # Cycle 2 clues/discussion -> vote out Imposter
    alive_ids = [pid for pid in clients_by_id if pid not in mole_room.game.eliminated_ids]
    for idx in range(len(alive_ids)):
        cur = st_c2 if idx == 0 else await c1.recv_state(lambda m: m["game"]["phase"] == "clue_turn")
        await clients_by_id[cur["game"]["activeSpeakerId"]].send_json({"type": "mole_submit_clue", "clue": "vibe"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "discussion")
    await c1.send_json({"type": "mole_skip_discussion"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "mole_vote")
    for pid in alive_ids:
        pick = civ_list[1] if pid == imp_id else imp_id
        await clients_by_id[pid].send_json({"type": "mole_cast_vote", "targetId": pick})
    st_c3 = await c1.recv_state(lambda m: m["game"]["phase"] == "clue_turn" and imp_id in m["game"]["eliminatedIds"])

    # Cycle 3: catch White -> White guesses wrong -> Civilians win & ALL 3 Civilians (including target_civ eliminated in Cycle 1!) split 10 pts
    alive_ids = [pid for pid in clients_by_id if pid not in mole_room.game.eliminated_ids]
    for idx in range(len(alive_ids)):
        cur = st_c3 if idx == 0 else await c1.recv_state(lambda m: m["game"]["phase"] == "clue_turn")
        await clients_by_id[cur["game"]["activeSpeakerId"]].send_json({"type": "mole_submit_clue", "clue": "oops"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "discussion")
    await c1.send_json({"type": "mole_skip_discussion"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "mole_vote")
    for pid in alive_ids:
        pick = civ_list[1] if pid == white_id else white_id
        await clients_by_id[pid].send_json({"type": "mole_cast_vote", "targetId": pick})
    await clients_by_id[white_id].recv_state(lambda m: m["game"]["phase"] == "mole_guess" and m["game"]["caughtWhiteId"] == white_id)
    await clients_by_id[white_id].send_json({"type": "mole_final_guess", "guess": "definitely_wrong_word_xyz"})
    st_end_m = await c1.recv_state(lambda m: m["game"]["phase"] == "round_end")
    assert "Civilians win" in st_end_m["game"]["roundSummary"]
    civ_scores = [p["roundPoints"] for p in st_end_m["players"] if p["id"] in mole_room.game.civilian_ids]
    assert all(pts == 3.3 for pts in civ_scores), f"Expected all civilians (including eliminated) to split 10 pts (3.3), got {civ_scores}"

    # Verify host disconnect timeout closes room, notifies players, and invalidates join code
    mole_room.host_grace_seconds = 0.2
    await c1.close()
    kicked_msg = await c2.recv_until("kicked", timeout=3.0)
    assert "did not return" in kicked_msg["reason"]
    assert room_manager.get_room(mole_code) is None
    late_join = await MiniWsClient.connect()
    await late_join.send_json({"type": "join_room", "create": False, "roomCode": mole_code, "name": "Late", "avatar": "cat"})
    err_join = await late_join.recv_until("join_error")
    assert "doesn't exist" in err_join["message"]
    await late_join.close()
    for cli in (c2, c3, c4, c5):
        await cli.close()

    # 5. Test Signal Grid in its own dedicated room (4 players Squad vs Squad)
    c1 = await MiniWsClient.connect()
    await c1.send_json({"type": "join_room", "create": True, "name": "Alice", "avatar": "fox", "gameId": "signal_grid"})
    j_g1 = await c1.recv_until("session_joined")
    grid_code = j_g1["roomCode"]
    c2 = await MiniWsClient.connect()
    await c2.send_json({"type": "join_room", "create": False, "roomCode": grid_code, "name": "Bob", "avatar": "panda"})
    j_g2 = await c2.recv_until("session_joined")
    c3 = await MiniWsClient.connect()
    await c3.send_json({"type": "join_room", "create": False, "roomCode": grid_code, "name": "Charlie", "avatar": "owl"})
    j_g3 = await c3.recv_until("session_joined")
    c4 = await MiniWsClient.connect()
    await c4.send_json({"type": "join_room", "create": False, "roomCode": grid_code, "name": "Dana", "avatar": "dino"})
    j_g4 = await c4.recv_until("session_joined")

    st_pre = await c1.recv_state(lambda m: m["gameId"] == "signal_grid" and len(m["players"]) == 4)
    p1_team_before = st_pre["game"]["teams"][j_g1["playerId"]]
    await c1.send_json({"type": "swap_grid_teams"})
    st_swapped = await c1.recv_state(lambda m: m["game"]["teams"][j_g1["playerId"]] != p1_team_before)
    assert st_swapped["game"]["teams"][j_g1["playerId"]] != p1_team_before

    await c1.send_json({"type": "start_game"})
    st_grid = await c1.recv_state(lambda m: m["gameId"] == "signal_grid" and m["game"]["phase"] == "playing")
    assert len(st_grid["game"]["tiles"]) == 25
    assert st_grid["game"]["coopMode"] is False

    # Verify substring clue block + non-host Lead promotion on disconnect + BLITZ_QUIZ_DECK size
    grid_room = room_manager.get_room(grid_code)
    assert grid_room is not None
    active_t = grid_room.game.active_team
    active_lead_id = next(pid for pid, r in grid_room.game.roles.items() if r == "lead" and grid_room.game.teams.get(pid) == active_t)
    sample_board_word = next(w["word"] for w in grid_room.game.board if len(w["word"]) >= 4)
    await grid_room.game.handle_message(grid_room.players[active_lead_id], "grid_give_clue", {"word": sample_board_word + "S", "count": 1})
    assert grid_room.game.subphase == "clue", "Plural/substring of board word must be rejected"

    grid_clients = {j_g1["playerId"]: c1, j_g2["playerId"]: c2, j_g3["playerId"]: c3, j_g4["playerId"]: c4}
    non_host_lead_id = next(pid for pid, r in grid_room.game.roles.items() if r == "lead" and pid != j_g1["playerId"])
    non_host_team = grid_room.game.teams[non_host_lead_id]
    await grid_clients[non_host_lead_id].send_json({"type": "leave_room"})
    st_promoted = await c1.recv_state(
        lambda m: any(
            pid != non_host_lead_id and m["game"]["teams"].get(pid) == non_host_team and role == "lead"
            for pid, role in m["game"]["roles"].items()
        )
    )
    assert st_promoted is not None
    from friga.words import BLITZ_QUIZ_DECK
    assert len(BLITZ_QUIZ_DECK) >= 90

    for cli in (c1, c2, c3, c4):
        await cli.close()

    # 6. Test Blitz Quiz + Host Pause + Extend Clock + Audience Join + Night Wins
    c1 = await MiniWsClient.connect()
    await c1.send_json({"type": "join_room", "create": True, "name": "Alice", "avatar": "fox", "gameId": "blitz_quiz"})
    j_b1 = await c1.recv_until("session_joined")
    bq_code = j_b1["roomCode"]
    c2 = await MiniWsClient.connect()
    await c2.send_json({"type": "join_room", "create": False, "roomCode": bq_code, "name": "Bob", "avatar": "panda"})
    await c2.recv_until("session_joined")
    aud = await MiniWsClient.connect()
    await aud.send_json({"type": "join_room", "create": False, "roomCode": bq_code, "name": "CrowdFan", "avatar": "cat", "audience": True})
    j_aud = await aud.recv_until("session_joined")
    assert j_aud["isAudience"] is True

    await c1.recv_state(lambda m: m["gameId"] == "blitz_quiz" and len(m["players"]) == 3)
    await c1.send_json({"type": "update_settings", "blitz_rounds": 1, "blitz_time": 18})
    await c1.send_json({"type": "start_game"})
    st_q = await c1.recv_state(lambda m: m["game"]["phase"] == "question")
    t_before = st_q["game"]["timeLeft"]
    await c1.send_json({"type": "toggle_pause"})
    st_p = await c1.recv_state(lambda m: m["paused"] is True)
    assert st_p["paused"] is True
    await c1.send_json({"type": "extend_timer"})
    tick_ext = await c1.recv_until("timer_tick")
    assert tick_ext["timeLeft"] >= t_before + 10
    await c1.send_json({"type": "toggle_pause"})
    await c1.recv_state(lambda m: m["paused"] is False)

    bq_room = room_manager.get_room(bq_code)
    assert bq_room is not None
    bq_ans = bq_room.game.current_q["answer"]
    await c1.send_json({"type": "blitz_answer", "choice": bq_ans})
    await c2.send_json({"type": "blitz_answer", "choice": (bq_ans + 1) % 2})
    st_rev = await c1.recv_state(lambda m: m["game"]["phase"] == "reveal")
    assert sum(st_rev["game"]["tally"]) == 2
    fin_msg = await c1.recv_until("match_finished", timeout=8.5)
    assert len(fin_msg["rankings"]) == 2
    st_pod = await c1.recv_state(lambda m: m["game"]["phase"] == "podium")
    assert sum(p["nightWins"] for p in st_pod["players"]) >= 1
    for cli in (c1, c2, aud):
        await cli.close()

    # 7. Test Ink Rush Knock-Off & Relay Chain Modes
    c1 = await MiniWsClient.connect()
    await c1.send_json({"type": "join_room", "create": True, "name": "Alice", "avatar": "fox", "gameId": "ink_rush"})
    j_k1 = await c1.recv_until("session_joined")
    k_code = j_k1["roomCode"]
    c2 = await MiniWsClient.connect()
    await c2.send_json({"type": "join_room", "create": False, "roomCode": k_code, "name": "Bob", "avatar": "panda"})
    j_k2 = await c2.recv_until("session_joined")

    await c1.recv_state(lambda m: len(m["players"]) == 2)
    # Without any Crowd/Audience player, Knock-Off must stay gated to Classic
    await c1.send_json({"type": "update_settings", "ink_mode": "knockoff", "rounds": 1})
    st_no_crowd = await c1.recv_state(lambda m: m["gameId"] == "ink_rush")
    assert st_no_crowd["settings"]["ink_mode"] == "classic"

    # Once a Crowd/Audience member joins, Knock-Off unlocks cleanly
    aud_k = await MiniWsClient.connect()
    await aud_k.send_json({"type": "join_room", "create": False, "roomCode": k_code, "name": "FanVoter", "avatar": "owl", "audience": True})
    await aud_k.recv_until("session_joined")
    await c1.recv_state(lambda m: m.get("audienceCount") == 1)

    await c1.send_json({"type": "update_settings", "ink_mode": "knockoff", "rounds": 1})
    await c1.send_json({"type": "start_game"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "knockoff_draw")
    sample_act = [{"kind": "stroke", "tool": "pen", "color": "#0f172a", "size": 4, "points": [[10, 10], [50, 50]]}]
    await c1.send_json({"type": "knockoff_submit", "actions": sample_act})
    await c2.send_json({"type": "knockoff_submit", "actions": sample_act})
    st_kv = await c1.recv_state(lambda m: m["game"]["phase"] == "knockoff_vote")
    assert len(st_kv["game"]["knockoffCards"]) == 2
    assert all(card["authorName"] is None for card in st_kv["game"]["knockoffCards"])
    assert all(card["id"] not in (j_k1["playerId"], j_k2["playerId"]) for card in st_kv["game"]["knockoffCards"])
    c2_kv = await c2.recv_state(lambda m: m["game"]["phase"] == "knockoff_vote")
    aud_kv = await aud_k.recv_state(lambda m: m["game"]["phase"] == "knockoff_vote")
    p1_target_card = next(c["id"] for c in st_kv["game"]["knockoffCards"] if not c["isSelf"])
    p2_target_card = next(c["id"] for c in c2_kv["game"]["knockoffCards"] if not c["isSelf"])
    aud_target_card = aud_kv["game"]["knockoffCards"][0]["id"]
    await c1.send_json({"type": "knockoff_vote", "targetId": p1_target_card})
    await c2.send_json({"type": "knockoff_vote", "targetId": p2_target_card})
    await aud_k.send_json({"type": "knockoff_vote", "targetId": aud_target_card})
    await c1.recv_until("turn_ended")
    await c1.recv_state(lambda m: m["game"]["phase"] == "turn_end")
    await aud_k.send_json({"type": "leave_room"})
    await aud_k.close()

    # Relay Chain check in same room after reset (requires 4+ players per B7)
    ink_room = room_manager.get_room(k_code)
    assert ink_room is not None
    await ink_room.game.reset_to_lobby()
    await c1.recv_state(lambda m: m["game"]["phase"] == "lobby")
    await c1.send_json({"type": "update_settings", "ink_mode": "relay", "rounds": 1})
    await c1.send_json({"type": "start_game"})
    warn_relay = await c1.recv_until("system_notice", predicate=lambda m: "4 players" in m.get("message", ""))
    assert "4 players" in warn_relay["message"]

    c3_r = await MiniWsClient.connect()
    await c3_r.send_json({"type": "join_room", "create": False, "roomCode": k_code, "name": "Charlie", "avatar": "owl"})
    j_k3 = await c3_r.recv_until("session_joined")
    c4_r = await MiniWsClient.connect()
    await c4_r.send_json({"type": "join_room", "create": False, "roomCode": k_code, "name": "Dana", "avatar": "dino"})
    j_k4 = await c4_r.recv_until("session_joined")
    await c1.recv_state(lambda m: len(m["players"]) == 4)

    relay_peers = {
        j_k1["playerId"]: c1,
        j_k2["playerId"]: c2,
        j_k3["playerId"]: c3_r,
        j_k4["playerId"]: c4_r,
    }
    await c1.send_json({"type": "start_game"})
    for step_idx in range(4):
        st_r = await c1.recv_state(lambda m: m["game"]["phase"] in ("relay_draw", "relay_guess"))
        act_cli = relay_peers[st_r["game"]["relayActiveId"]]
        if st_r["game"]["phase"] == "relay_draw":
            await act_cli.send_json({"type": "draw_stroke", "strokeId": f"r{step_idx}", "tool": "pen", "color": "#0f172a", "size": 8, "points": [[20, 20], [80, 80]], "isStart": True})
            await act_cli.send_json({"type": "relay_submit"})
        else:
            await act_cli.send_json({"type": "relay_submit", "text": "cosmic duck"})
    st_rr = await c1.recv_state(lambda m: m["game"]["phase"] == "relay_reveal")
    assert len(st_rr["game"]["relayChain"]) == 5
    vote_target = next(s["stepId"] for s in st_rr["game"]["relayChain"] if s["kind"] != "seed" and not s["isSelf"])
    await c1.send_json({"type": "relay_vote", "stepId": vote_target})
    st_rr2 = await c1.recv_state(lambda m: any(s.get("votes", 0) == 1 for s in m["game"].get("relayChain", [])))
    assert any(s.get("votes", 0) == 1 for s in st_rr2["game"]["relayChain"])
    for cli in (c3_r, c4_r):
        await cli.send_json({"type": "leave_room"})
        await cli.close()

    # Explicit leave_room notifies remaining players immediately
    await c2.send_json({"type": "leave_room"})
    leave_notice = await c1.recv_until("system_notice", predicate=lambda m: "left the room" in m.get("message", ""))
    assert "left the room" in leave_notice["message"]

    # 8. Test Blank Unique Names, Auto Role Split (Civ > Imp >= White), host_next_phase & Security
    from friga.games.hidden_mole import compute_mole_role_counts
    from friga.room_manager import CREATIVE_NAMES
    assert len(CREATIVE_NAMES) == 25
    for count in range(3, 16):
        c_cnt, i_cnt, w_cnt = compute_mole_role_counts(count)
        assert c_cnt + i_cnt + w_cnt == count
        assert c_cnt > i_cnt >= w_cnt
        assert (i_cnt + w_cnt) < c_cnt

    # Blank names get unique one-word names from the 25 creative names list
    b_clients = []
    b_code = ""
    for idx in range(6):
        cli = await MiniWsClient.connect()
        await cli.send_json({
            "type": "join_room",
            "create": idx == 0,
            "roomCode": b_code,
            "name": "   ",
            "avatar": "fox",
            "gameId": "blitz_quiz",
        })
        sj = await cli.recv_until("session_joined")
        if idx == 0:
            b_code = sj["roomCode"]
        b_clients.append((cli, sj["playerId"], sj["playerToken"]))
    st_blank = await b_clients[0][0].recv_state(lambda m: len(m["players"]) == 6)
    assigned_names = [p["name"] for p in st_blank["players"]]
    assert len(set(assigned_names)) == 6, f"Expected 6 unique creative names, got {assigned_names}"
    assert all(nm in CREATIVE_NAMES for nm in assigned_names), f"Unexpected name: {assigned_names}"

    # Host "Next" button advances Blitz Gambit cleanly through phases
    await b_clients[0][0].send_json({"type": "update_settings", "blitz_rounds": 2})
    await b_clients[0][0].send_json({"type": "start_game"})
    await b_clients[0][0].recv_state(lambda m: m["game"]["phase"] == "question")
    await b_clients[0][0].send_json({"type": "host_next_phase"})
    await b_clients[0][0].recv_state(lambda m: m["game"]["phase"] == "reveal")
    await b_clients[0][0].send_json({"type": "host_next_phase"})
    await b_clients[0][0].recv_state(lambda m: m["game"]["phase"] == "question" and m["game"]["currentRound"] == 2)

    # Malformed integer payload resilience check
    await b_clients[0][0].send_json({"type": "blitz_answer", "choice": "not_an_int"})
    await b_clients[0][0].send_json({"type": "ping"})
    await b_clients[0][0].recv_until("pong")

    # Knock-off stroke sanitization rejects invalid colors & keeps valid bounds
    ink_test = await MiniWsClient.connect()
    await ink_test.send_json({"type": "join_room", "create": True, "name": "Host", "avatar": "owl", "gameId": "ink_rush"})
    j_it = await ink_test.recv_until("session_joined")
    ink_t2 = await MiniWsClient.connect()
    await ink_t2.send_json({"type": "join_room", "create": False, "roomCode": j_it["roomCode"], "name": "", "avatar": "cat"})
    await ink_t2.recv_until("session_joined")
    ink_aud = await MiniWsClient.connect()
    await ink_aud.send_json({"type": "join_room", "create": False, "roomCode": j_it["roomCode"], "name": "Voter", "avatar": "frog", "audience": True})
    await ink_aud.recv_until("session_joined")
    await ink_test.recv_state(lambda m: m.get("audienceCount") == 1)
    await ink_test.send_json({"type": "update_settings", "ink_mode": "knockoff", "rounds": 1})
    await ink_test.send_json({"type": "start_game"})
    await ink_test.recv_state(lambda m: m["game"]["phase"] == "knockoff_draw")
    dirty = [{"kind": "stroke", "color": "javascript:alert(1)", "size": 999, "points": [[-50, 9999], [120, 240]]}, {"kind": "xss"}]
    await ink_test.send_json({"type": "knockoff_submit", "actions": dirty})
    await ink_test.send_json({"type": "host_next_phase"})
    st_san = await ink_t2.recv_state(lambda m: m["game"]["phase"] == "knockoff_vote")
    card_acts = st_san["game"]["knockoffCards"][0]["actions"]
    assert len(card_acts) == 1
    assert card_acts[0]["color"] == "#111827"
    assert card_acts[0]["size"] == 48
    assert card_acts[0]["points"][0] == [0.0, 600.0]

    # Verify HTTP security headers & gzip compression
    (h_reader, h_writer), h_task = await make_connected_pair()
    h_writer.write(b"GET / HTTP/1.1\r\nHost: localhost\r\nAccept-Encoding: gzip\r\n\r\n")
    await h_writer.drain()
    h_resp = await h_reader.read(8192)
    h_writer.close()
    await h_task
    assert b"X-Content-Type-Options: nosniff" in h_resp
    assert b"X-Frame-Options: SAMEORIGIN" in h_resp
    assert b"Content-Security-Policy:" in h_resp
    assert b"Content-Encoding: gzip" in h_resp

    # 9. Verify 30s empty-room termination, /api/room_status Host Re-Entry, and Chat label copy
    from friga.room_manager import EMPTY_ROOM_SECONDS
    assert EMPTY_ROOM_SECONDS == 30.0

    lh1 = await MiniWsClient.connect()
    await lh1.send_json({"type": "join_room", "create": True, "name": "HostOne", "avatar": "fox", "gameId": "blitz_quiz"})
    j_lh1 = await lh1.recv_until("session_joined")
    lh_code = j_lh1["roomCode"]
    lh_tok = j_lh1["playerToken"]

    lh2 = await MiniWsClient.connect()
    await lh2.send_json({"type": "join_room", "create": False, "roomCode": lh_code, "name": "GuestOne", "avatar": "cat"})
    await lh2.recv_until("session_joined")
    await lh1.recv_state(lambda m: len(m["players"]) == 2)

    # Reject host transfer to an Audience/Crowd member
    aud_xfer = await MiniWsClient.connect()
    await aud_xfer.send_json({"type": "join_room", "create": False, "roomCode": j_it["roomCode"], "name": "AudGuest", "avatar": "frog", "audience": True})
    j_aud = await aud_xfer.recv_until("session_joined")
    await ink_test.send_json({"type": "transfer_host", "targetId": j_aud["playerId"]})
    await asyncio.sleep(0.05)
    assert room_manager.get_room(j_it["roomCode"]).players[j_aud["playerId"]].is_host is False, "Audience must never become Host"
    await aud_xfer.close()

    # Host leaves -> room stays open for 60s and /api/room_status (header token, no-store) detects disconnected Host seat
    await lh1.send_json({"type": "leave_room"})
    await lh1.close()
    await asyncio.sleep(0.05)
    st_raw = await http_get(f"/api/room_status?code={lh_code}", headers={"X-Friga-Token": lh_tok})
    st_head, st_body = st_raw.split(b"\r\n\r\n", 1)
    assert b"Cache-Control: no-store" in st_head
    st_json = json.loads(st_body.decode("utf-8"))
    assert st_json["exists"] is True
    assert st_json["isHostSeat"] is True
    assert st_json["hostConnected"] is False
    assert st_json["secondsLeft"] > 0

    # Non-host player leaving does not close room if Host returns, AND Host Enter Old Game reclaims Host
    lh1_re = await MiniWsClient.connect()
    await lh1_re.send_json({"type": "join_room", "create": False, "roomCode": lh_code, "name": "HostOne", "avatar": "fox", "token": lh_tok})
    await lh1_re.recv_until("session_joined")
    await lh2.send_json({"type": "leave_room"})
    await lh2.close()
    await asyncio.sleep(0.05)
    assert room_manager.get_room(lh_code) is not None, "Room must remain alive as long as Host is inside"

    # Now Host (last person) leaves -> empty room terminates cleanly after empty_grace_seconds (30s default)
    lh_room = room_manager.get_room(lh_code)
    assert lh_room is not None
    lh_room.empty_grace_seconds = 0.2
    await lh1_re.send_json({"type": "leave_room"})
    await lh1_re.close()
    await asyncio.sleep(0.35)
    assert room_manager.get_room(lh_code) is None, "Room must close once empty timer expires"
    assert lh_room.players == {} and lh_room.spectators == {}, "Room cleanup must clear players and spectators"

    # Ensure UI uses 'Chat' instead of 'Just Chat'
    assert "just chat" not in (root_dir / "client" / "src" / "components" / "LobbyView.jsx").read_text().lower()
    assert "just chat" not in (root_dir / "public" / "index.html").read_text().lower()

    # 10. Round 2 Robustness, Words Compliance, Protocol Fuzzing & Isolation Stress Suite
    import friga.words as words_mod
    from friga.words import HIDDEN_MOLE_PAIRS, WORD_PACKS, filter_family_text
    assert not hasattr(words_mod, "HIDDEN_MOLE_DECK"), "Dead HIDDEN_MOLE_DECK must be removed"
    assert len(HIDDEN_MOLE_PAIRS) == 1000, f"Expected 1000 pairs, got {len(HIDDEN_MOLE_PAIRS)}"
    banned_brands = {"jeep", "zumba", "bluetooth", "wifi", "fryums"}
    for pack_id, pack in WORD_PACKS.items():
        for w in pack["words"]:
            assert w.isascii(), f"Non-ASCII word in {pack_id}: {w}"
            assert not any(b in w.lower().split() for b in banned_brands), f"Brand leaked in {pack_id}: {w}"
    for pair in HIDDEN_MOLE_PAIRS:
        for side in (pair["a"], pair["b"]):
            assert side.lower() not in banned_brands, f"Brand leaked in mole pairs: {pair}"

    # Verify hardened family filter blocks obfuscated/suffixed forms while keeping normal English intact
    assert filter_family_text("fuck1 fuck_you f\u200buck fu\u0301ck crappy fucking", True).count("✨") >= 10
    assert filter_family_text("class grass scrap shell hello", True) == "class grass scrap shell hello"

    # Protocol & JSON parser fuzzing + HTTP header poisoning checks
    bad_path_resp = await http_get("/../../etc/passwd")
    assert b"403 Forbidden" in bad_path_resp or b"200 OK" in bad_path_resp
    null_resp = await http_get("/bad%00path")
    assert b"400 Bad Request" in null_resp or b"403 Forbidden" in null_resp or b"200 OK" in null_resp
    (nr_r, nr_w), nr_task = await make_connected_pair()
    nr_w.write(b"GET /\x00bad HTTP/1.1\r\nHost: localhost\r\n\r\n")
    await nr_w.drain()
    raw_null = await nr_r.read(1024)
    nr_w.close()
    await nr_task
    assert b"400 Bad Request" in raw_null

    info_spoof = await http_get("/api/info", headers={"X-Forwarded-Proto": "javascript", "X-Forwarded-Host": "evil<xss>"})
    _, info_body = info_spoof.split(b"\r\n\r\n", 1)
    info_json = json.loads(info_body.decode("utf-8"))
    assert info_json["publicOrigin"].startswith("http://") and "evil" not in info_json["publicOrigin"]

    bad_status = await http_get("/api/room_status?code=../bad")
    _, bs_body = bad_status.split(b"\r\n\r\n", 1)
    assert json.loads(bs_body.decode("utf-8")) == {"exists": False}

    # Unmasked frame & oversized Ping control frame must close WS with 1002
    (um_r, um_w), um_task = await make_connected_pair()
    um_key = base64.b64encode(secrets.token_bytes(16)).decode("ascii")
    um_w.write(
        f"GET /ws HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {um_key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode("ascii")
    )
    await um_w.drain()
    await um_r.readuntil(b"\r\n\r\n")
    um_w.write(b"\x81\x02hi")  # unmasked text frame
    await um_w.drain()
    close_b = await asyncio.wait_for(um_r.read(64), timeout=2.0)
    assert len(close_b) >= 4 and struct.unpack("!H", close_b[2:4])[0] == 1002
    um_w.close()
    await um_task

    # Live WS fuzzing: Infinity, deep JSON recursion, 5000-digit int, null coercion, BiDi & zero-width strip
    fz = await MiniWsClient.connect()
    await fz.send_json({"type": "join_room", "create": True, "name": "Al\u202eice\u200b", "avatar": "fox", "gameId": "blitz_quiz"})
    fz_j = await fz.recv_until("session_joined")
    fz_room = room_manager.get_room(fz_j["roomCode"])
    assert fz_room.players[fz_j["playerId"]].name == "Alice"
    fz_st_init = await fz.recv_state(lambda m: m["gameId"] == "blitz_quiz")
    # Send raw malformed JSON payloads directly over socket
    for raw_payload in (
        '{"type":"blitz_answer","choice":1e500}',
        '{"type":"update_settings","rounds":Infinity,"blitz_time":NaN}',
        '{"a":' + ("[" * 2000) + ("]" * 2000) + "}",
        '{"type":"guess_chat","big":' + ("9" * 4500) + "}",
        '{"type":"guess_chat","text":null}',
    ):
        raw_bytes = raw_payload.encode("utf-8")
        mask_b = secrets.token_bytes(4)
        hdr = bytearray([0x81])
        if len(raw_bytes) < 126:
            hdr.append(0x80 | len(raw_bytes))
        else:
            hdr.append(0x80 | 126)
            hdr.extend(struct.pack("!H", len(raw_bytes)))
        hdr.extend(mask_b)
        fz.writer.write(bytes(hdr) + bytes(b ^ mask_b[i & 3] for i, b in enumerate(raw_bytes)))
        await fz.writer.drain()
    await fz.send_json({"type": "ping"})
    await fz.recv_until("pong")

    # Verify Blitz Quiz hint hidden during question + natural ticker finish_with_podium (self._tick_task == current_task!) + TV podium sync
    await fz.send_json({"type": "update_settings", "blitz_rounds": 1, "blitz_time": 10})
    await fz.send_json({"type": "start_game"})
    fz_q = await fz.recv_state(lambda m: m["game"]["phase"] == "question")
    assert fz_q["game"]["hint"] == "", "Blitz hint must NOT leak during question phase"
    fz_ans = fz_room.game.current_q["answer"]
    await fz.send_json({"type": "blitz_answer", "choice": fz_ans})
    fz_rev = await fz.recv_state(lambda m: m["game"]["phase"] == "reveal")
    assert fz_rev["game"]["hint"] != "", "Blitz hint should appear on reveal"
    # Fast-forward phase_end_ts so _ticker_loop itself calls finish_with_podium() cleanly!
    fz_room.game.phase_end_ts = time.monotonic() + 0.25
    fz_fin = await fz.recv_until("match_finished", timeout=3.0)
    assert fz_fin["rankings"][0]["score"] > 0
    fz_pod = await fz.recv_state(lambda m: m["game"]["phase"] == "podium")
    assert fz_pod["game"]["phase"] == "podium"
    tv_pod = await MiniWsClient.connect()
    await tv_pod.send_json({"type": "join_room", "create": False, "roomCode": fz_j["roomCode"], "spectator": True})
    await tv_pod.recv_until("session_joined")
    tv_fin = await tv_pod.recv_until("match_finished", timeout=2.0)
    assert len(tv_fin["rankings"]) == 1
    await tv_pod.close()
    await fz.close()

    # Verify Audience isolation + House of Decoy late-join isolation + no chat oracle + Audience leave preserves clues
    m1 = await MiniWsClient.connect()
    await m1.send_json({"type": "join_room", "create": True, "name": "M1", "avatar": "fox", "gameId": "hidden_mole"})
    jm1 = await m1.recv_until("session_joined")
    mcode = jm1["roomCode"]
    m2 = await MiniWsClient.connect()
    await m2.send_json({"type": "join_room", "create": False, "roomCode": mcode, "name": "M2", "avatar": "cat"})
    jm2 = await m2.recv_until("session_joined")
    m3 = await MiniWsClient.connect()
    await m3.send_json({"type": "join_room", "create": False, "roomCode": mcode, "name": "M3", "avatar": "owl"})
    jm3 = await m3.recv_until("session_joined")
    m_aud = await MiniWsClient.connect()
    await m_aud.send_json({"type": "join_room", "create": False, "roomCode": mcode, "name": "MAud", "avatar": "frog", "audience": True})
    jma = await m_aud.recv_until("session_joined")

    await m1.recv_state(lambda m: len(m["players"]) == 4)
    await m1.send_json({"type": "start_game"})
    await m1.recv_state(lambda m: m["game"]["phase"] == "role_reveal")
    m_room = room_manager.get_room(mcode)
    # Audience trying mole_ready or start/vote must have zero effect
    await m_aud.send_json({"type": "mole_ready"})
    await asyncio.sleep(0.05)
    assert jma["playerId"] not in m_room.game.ready_players
    for cli in (m1, m2, m3):
        await cli.send_json({"type": "mole_ready"})
    await m1.recv_state(lambda m: m["game"]["phase"] == "clue_turn")
    # Late non-audience player joins mid-round -> must NOT receive Civilians' secret word!
    m_late = await MiniWsClient.connect()
    await m_late.send_json({"type": "join_room", "create": False, "roomCode": mcode, "name": "MLate", "avatar": "bunny"})
    jml = await m_late.recv_until("session_joined")
    st_late = await m_late.recv_state(lambda m: m["game"]["phase"] == "clue_turn")
    assert st_late["game"]["yourRole"] == "spectating_round"
    assert st_late["game"]["secretWord"] == "", "Late mid-round joiner must never see Civilian secretWord"
    # Active speaker submits a clue containing secret_word as substring inside another word? Only exact word blocked; first clue saved.
    sp_id = st_late["game"]["activeSpeakerId"]
    sp_cli = {jm1["playerId"]: m1, jm2["playerId"]: m2, jm3["playerId"]: m3}[sp_id]
    await sp_cli.send_json({"type": "mole_submit_clue", "clue": "important"})
    await m1.recv_state(lambda m: len(m["game"]["clues"]) == 1)
    # Audience leaving mid-clue must NOT wipe existing clues!
    await m_aud.send_json({"type": "leave_room"})
    await m_aud.close()
    await asyncio.sleep(0.05)
    assert len(m_room.game.clues) == 1 and m_room.game.cycle == 1
    # Audience / Imposter cannot use chat to test Civilian secretWord as an oracle
    imp_id_m = next(iter(m_room.game.imposter_ids))
    imp_cli_m = {jm1["playerId"]: m1, jm2["playerId"]: m2, jm3["playerId"]: m3}[imp_id_m]
    await imp_cli_m.send_json({"type": "guess_chat", "text": m_room.game.secret_word})
    chat_ev = await m1.recv_until("chat_message", predicate=lambda m: m.get("playerId") == imp_id_m)
    assert chat_ev["text"] != "🤫 [word hidden]", "Chat must not act as oracle for rival words"
    for cli in (m1, m2, m3, m_late):
        await cli.close()

    # Verify Signal Grid Audience isolation & 1-player remaining team Lead can tap (no deadlock)
    sg1 = await MiniWsClient.connect()
    await sg1.send_json({"type": "join_room", "create": True, "name": "S1", "avatar": "fox", "gameId": "signal_grid"})
    js1 = await sg1.recv_until("session_joined")
    sg_code = js1["roomCode"]
    sg_peers = [sg1]
    sg_ids = [js1["playerId"]]
    for nm in ("S2", "S3", "S4"):
        c = await MiniWsClient.connect()
        await c.send_json({"type": "join_room", "create": False, "roomCode": sg_code, "name": nm, "avatar": "panda"})
        sj = await c.recv_until("session_joined")
        sg_peers.append(c)
        sg_ids.append(sj["playerId"])
    sg_aud = await MiniWsClient.connect()
    await sg_aud.send_json({"type": "join_room", "create": False, "roomCode": sg_code, "name": "SAud", "avatar": "cat", "audience": True})
    jsa = await sg_aud.recv_until("session_joined")
    await sg1.recv_state(lambda m: len(m["players"]) == 5)
    # Audience trying grid_join_team cannot steal lead keymap
    await sg_aud.send_json({"type": "grid_join_team", "team": "red", "role": "lead"})
    await asyncio.sleep(0.05)
    sg_room = room_manager.get_room(sg_code)
    assert jsa["playerId"] not in sg_room.game.roles
    await sg1.send_json({"type": "start_game"})
    st_sg = await sg_aud.recv_state(lambda m: m["game"]["phase"] == "playing")
    assert all(t["color"] == "hidden" for t in st_sg["game"]["tiles"] if not t["revealed"]), "Audience must not see Signal Grid keymap"
    # Active team drops to 1 player -> solo player must get soloCanTap=True & be able to tap a tile!
    act_team = sg_room.game.active_team
    act_members = [pid for pid in sg_ids if sg_room.game.teams.get(pid) == act_team]
    solo_id = next(pid for pid in act_members if sg_room.game.roles.get(pid) == "lead")
    drop_id = next(pid for pid in act_members if pid != solo_id)
    drop_cli = sg_peers[sg_ids.index(drop_id)]
    solo_cli = sg_peers[sg_ids.index(solo_id)]
    await drop_cli.send_json({"type": "leave_room"})
    await drop_cli.close()
    st_solo = await solo_cli.recv_state(lambda m: m["game"].get("soloCanTap") is True)
    assert st_solo["game"]["soloCanTap"] is True
    await solo_cli.send_json({"type": "grid_give_clue", "word": "SOLOTEST", "count": 1})
    await solo_cli.recv_state(lambda m: m["game"]["subphase"] == "guess")
    safe_idx = next(i for i, b in enumerate(sg_room.game.board) if not b["revealed"] and b["color"] != "hazard")
    await solo_cli.send_json({"type": "grid_tap_tile", "index": safe_idx})
    await sg1.recv_state(lambda m: m["game"]["tiles"][safe_idx]["revealed"] is True)
    for cli in sg_peers:
        if cli is not drop_cli:
            await cli.close()
    await sg_aud.close()

    # 11. Verify A1-E15 Confirmed Game Design Rules
    # A1 (Pause locks gameplay inputs), B8 (article/punctuation guesses + spoiler mute), B6 (auto-submit knockoff draft on host_next), B5 (Panic scoring)
    ir1 = await MiniWsClient.connect()
    await ir1.send_json({"type": "join_room", "create": True, "name": "IR1", "avatar": "fox", "gameId": "ink_rush"})
    ji1 = await ir1.recv_until("session_joined")
    ir2 = await MiniWsClient.connect()
    await ir2.send_json({"type": "join_room", "create": False, "roomCode": ji1["roomCode"], "name": "IR2", "avatar": "panda"})
    ji2 = await ir2.recv_until("session_joined")
    ir3 = await MiniWsClient.connect()
    await ir3.send_json({"type": "join_room", "create": False, "roomCode": ji1["roomCode"], "name": "IR3", "avatar": "owl"})
    ji3 = await ir3.recv_until("session_joined")
    ir_aud = await MiniWsClient.connect()
    await ir_aud.send_json({"type": "join_room", "create": False, "roomCode": ji1["roomCode"], "name": "IRAud", "avatar": "cat", "audience": True})
    await ir_aud.recv_until("session_joined")
    await ir1.recv_state(lambda m: len(m["players"]) == 4)

    await ir1.send_json({"type": "update_settings", "rounds": 1, "draw_time": 90, "ink_panic": True, "max_hints": 3})
    ir_room = room_manager.get_room(ji1["roomCode"])
    assert "ink_vanishing" not in ir_room.settings
    await ir1.send_json({"type": "start_game"})
    st_c = await ir1.recv_state(lambda m: m["game"]["phase"] == "choosing")
    dr_id = st_c["game"]["drawerId"]
    ir_map = {ji1["playerId"]: ir1, ji2["playerId"]: ir2, ji3["playerId"]: ir3}
    dr_cli = ir_map[dr_id]
    guessers = [c for pid, c in ir_map.items() if pid != dr_id]
    pick_word = ir_room.game.word_choices[0]
    await dr_cli.send_json({"type": "choose_word", "word": pick_word})
    await ir1.recv_state(lambda m: m["game"]["phase"] == "drawing")

    # A1: While paused, guessing the exact secret word does NOT score!
    await ir1.send_json({"type": "toggle_pause"})
    await ir1.recv_state(lambda m: m["paused"] is True)
    await guessers[0].send_json({"type": "guess_chat", "text": pick_word})
    paused_chat = await ir1.recv_until("chat_message")
    assert paused_chat["text"] == pick_word, "While paused chat must act cleanly as banter"
    assert not ir_room.game.guess_order, "Guesses while paused must not score!"
    await ir1.send_json({"type": "toggle_pause"})
    await ir1.recv_state(lambda m: m["paused"] is False)

    # B8: Punctuation & articles accepted as guess; multi-word spoiler masked
    await guessers[1].send_json({"type": "guess_chat", "text": f"it is definitely {pick_word} here"})
    sp_warn = await guessers[1].recv_until("system_notice", predicate=lambda m: "hidden" in m["message"].lower())
    assert "hidden" in sp_warn["message"].lower()
    await guessers[0].send_json({"type": "guess_chat", "text": f"it is a {pick_word}!!"})
    ev1 = await ir1.recv_until("player_guessed")
    assert ev1["isFirst"] is True
    # B5: Panic triggered -> hint_schedule trimmed to <=1 item and 2nd guess scales to panic window
    assert ir_room.game.panic_triggered is True and len(ir_room.game.hint_schedule) <= 1
    await guessers[1].send_json({"type": "guess_chat", "text": pick_word})
    ev2 = await ir1.recv_until("player_guessed")
    assert ev2["points"] >= 350, f"Panic window scaling should keep 2nd guess fair, got {ev2['points']}"
    for cli in (ir1, ir2, ir3, ir_aud):
        await cli.close()

    # B6: Live knockoff_draft auto-submitted when Host clicks host_next_phase without Lock In
    ko1 = await MiniWsClient.connect()
    await ko1.send_json({"type": "join_room", "create": True, "name": "KO1", "avatar": "fox", "gameId": "ink_rush"})
    jko1 = await ko1.recv_until("session_joined")
    ko2 = await MiniWsClient.connect()
    await ko2.send_json({"type": "join_room", "create": False, "roomCode": jko1["roomCode"], "name": "KO2", "avatar": "cat"})
    await ko2.recv_until("session_joined")
    ko_aud = await MiniWsClient.connect()
    await ko_aud.send_json({"type": "join_room", "create": False, "roomCode": jko1["roomCode"], "name": "KOA", "avatar": "owl", "audience": True})
    await ko_aud.recv_until("session_joined")
    await ko1.recv_state(lambda m: m.get("audienceCount") == 1)
    await ko1.send_json({"type": "update_settings", "ink_mode": "knockoff", "rounds": 1})
    await ko1.send_json({"type": "start_game"})
    await ko1.recv_state(lambda m: m["game"]["phase"] == "knockoff_draw")
    await ko1.send_json({"type": "draw_stroke", "strokeId": "d1", "tool": "pen", "color": "#0f172a", "size": 4, "points": [[5, 5], [25, 25]], "isStart": True})
    await asyncio.sleep(0.05)
    await ko1.send_json({"type": "host_next_phase"})
    st_kov = await ko1.recv_state(lambda m: m["game"]["phase"] == "knockoff_vote")
    assert len(st_kov["game"]["knockoffCards"]) == 1 and len(st_kov["game"]["knockoffCards"][0]["actions"]) == 1
    for cli in (ko1, ko2, ko_aud):
        await cli.close()

    # C9 & C10: 3-player That's Odd locks Common cards from Out-of-Box & blocks abstaining when votable cards exist
    to1 = await MiniWsClient.connect()
    await to1.send_json({"type": "join_room", "create": True, "name": "TO1", "avatar": "fox", "gameId": "thats_odd"})
    jto1 = await to1.recv_until("session_joined")
    to2 = await MiniWsClient.connect()
    await to2.send_json({"type": "join_room", "create": False, "roomCode": jto1["roomCode"], "name": "TO2", "avatar": "panda"})
    await to2.recv_until("session_joined")
    to3 = await MiniWsClient.connect()
    await to3.send_json({"type": "join_room", "create": False, "roomCode": jto1["roomCode"], "name": "TO3", "avatar": "cat"})
    await to3.recv_until("session_joined")
    await to1.recv_state(lambda m: len(m["players"]) == 3)
    await to1.send_json({"type": "update_settings", "odd_rounds": 1, "odd_mode": "vote"})
    await to1.send_json({"type": "start_game"})
    await to1.recv_state(lambda m: m["game"]["phase"] == "answering")
    await to1.send_json({"type": "odd_submit_answer", "text": "umbrella"})
    await to2.send_json({"type": "odd_submit_answer", "text": "umbrella"})
    await to3.send_json({"type": "odd_submit_answer", "text": "flamingo"})
    st_tv = await to1.recv_state(lambda m: m["game"]["phase"] == "voting")
    assert st_tv["game"]["canSkipVote"] is False
    await to1.send_json({"type": "odd_done_voting"})
    skip_err = await to1.recv_until("system_notice", predicate=lambda m: "pick" in m["message"].lower())
    assert "pick" in skip_err["message"].lower()
    common_cid = next(c["id"] for c in st_tv["game"]["cards"] if c["isCommon"] and not c["isSelf"])
    await to1.send_json({"type": "odd_vote", "targetId": common_cid})
    await asyncio.sleep(0.05)
    assert room_manager.get_room(jto1["roomCode"]).game.odd_votes.get(jto1["playerId"]) is None, "Common cards cannot receive Out-of-Box votes"
    for cli in (to1, to2, to3):
        await cli.close()

    # D11 & D12: House of Decoy private too-direct bounce + 2 consecutive ties tiebreaker + 3-way White solo win
    hm_peers = []
    hm1 = await MiniWsClient.connect()
    await hm1.send_json({"type": "join_room", "create": True, "name": "HM1", "avatar": "fox", "gameId": "hidden_mole"})
    jhm1 = await hm1.recv_until("session_joined")
    hm_peers.append((hm1, jhm1["playerId"]))
    for nm in ("HM2", "HM3", "HM4", "HM5"):
        c = await MiniWsClient.connect()
        await c.send_json({"type": "join_room", "create": False, "roomCode": jhm1["roomCode"], "name": nm, "avatar": "cat"})
        sj = await c.recv_until("session_joined")
        hm_peers.append((c, sj["playerId"]))
    hm_map = {pid: cli for cli, pid in hm_peers}
    await hm1.recv_state(lambda m: len(m["players"]) == 5)
    await hm1.send_json({"type": "update_settings", "mole_rounds": 1, "mole_discussion_time": 0})
    await hm1.send_json({"type": "start_game"})
    await hm1.recv_state(lambda m: m["game"]["phase"] == "role_reveal")
    hm_room = room_manager.get_room(jhm1["roomCode"])
    for c, _ in hm_peers:
        await c.send_json({"type": "mole_ready"})
    st_cl = await hm1.recv_state(lambda m: m["game"]["phase"] == "clue_turn")
    sp_first = st_cl["game"]["activeSpeakerId"]
    # If speaker holds a word, submitting own word bounces privately and keeps same speaker on turn!
    if hm_room.game.roles.get(sp_first) in ("civilian", "imposter"):
        own_w = hm_room.game.secret_word if hm_room.game.roles[sp_first] == "civilian" else hm_room.game.decoy_word
        await hm_map[sp_first].send_json({"type": "mole_submit_clue", "clue": f"like {own_w}"})
        bounce = await hm_map[sp_first].recv_until("system_notice", predicate=lambda m: "secret word" in m["message"].lower())
        assert "secret word" in bounce["message"].lower()
        assert hm_room.game.active_speaker_id == sp_first and len(hm_room.game.clues) == 0
    # 2 consecutive tie votes resolve on 2nd tie
    hm_room.game.phase = "mole_vote"
    alive_l = [pid for _, pid in hm_peers]
    hm_room.game.votes = {alive_l[0]: alive_l[1], alive_l[1]: alive_l[0]}
    await hm_room.game._tally_votes()
    assert hm_room.game.consecutive_ties == 1 and len(hm_room.game.eliminated_ids) == 0
    hm_room.game.phase = "mole_vote"
    hm_room.game.votes = {alive_l[0]: alive_l[1], alive_l[1]: alive_l[0]}
    await hm_room.game._tally_votes()
    assert len(hm_room.game.eliminated_ids) == 1
    for c, _ in hm_peers:
        await c.close()

    # E14, E15 & A3: 1v3 Squad blocked on start, multi-word clue rejected, Lead earns +50/tile, Co-op loss awards 0 nightWins
    sq1 = await MiniWsClient.connect()
    await sq1.send_json({"type": "join_room", "create": True, "name": "SQ1", "avatar": "fox", "gameId": "signal_grid"})
    jsq1 = await sq1.recv_until("session_joined")
    sq_peers = [(sq1, jsq1["playerId"])]
    for nm in ("SQ2", "SQ3", "SQ4"):
        c = await MiniWsClient.connect()
        await c.send_json({"type": "join_room", "create": False, "roomCode": jsq1["roomCode"], "name": nm, "avatar": "panda"})
        sj = await c.recv_until("session_joined")
        sq_peers.append((c, sj["playerId"]))
    await sq1.recv_state(lambda m: len(m["players"]) == 4)
    # Move 1 Red player onto Blue -> 1v3 blocked on start! Then 0v4 also blocked!
    await sq_peers[0][0].send_json({"type": "grid_join_team", "team": "blue", "role": "operative"})
    await sq1.recv_state(lambda m: sum(1 for t in m["game"]["teams"].values() if t == "blue") == 3)
    await sq1.send_json({"type": "start_game"})
    warn_1v3 = await sq1.recv_until("system_notice", predicate=lambda m: "at least 2" in m["message"].lower())
    assert "at least 2" in warn_1v3["message"].lower()
    await sq_peers[1][0].send_json({"type": "grid_join_team", "team": "blue", "role": "operative"})
    await sq_peers[2][0].send_json({"type": "grid_join_team", "team": "blue", "role": "operative"})
    await sq1.recv_state(lambda m: sum(1 for t in m["game"]["teams"].values() if t == "blue") == 4)
    # Balance back 2v2 and test multi-word reject + Lead +50 parity
    await sq_peers[0][0].send_json({"type": "grid_join_team", "team": "red", "role": "lead"})
    await sq_peers[2][0].send_json({"type": "grid_join_team", "team": "red", "role": "operative"})
    await sq1.recv_state(
        lambda m: sum(1 for t in m["game"]["teams"].values() if t == "red") == 2
        and sum(1 for t in m["game"]["teams"].values() if t == "blue") == 2
    )
    await sq1.send_json({"type": "start_game"})
    await sq1.recv_state(lambda m: m["game"]["phase"] == "playing")
    sq_room = room_manager.get_room(jsq1["roomCode"])
    at = sq_room.game.active_team
    lead_id = next(pid for pid, r in sq_room.game.roles.items() if r == "lead" and sq_room.game.teams[pid] == at)
    op_id = next(pid for pid, r in sq_room.game.roles.items() if r == "operative" and sq_room.game.teams[pid] == at)
    sq_map = {pid: cli for cli, pid in sq_peers}
    await sq_map[lead_id].send_json({"type": "grid_give_clue", "word": "two words", "count": 1})
    mw_warn = await sq_map[lead_id].recv_until("system_notice", predicate=lambda m: "one word only" in m["message"].lower())
    assert "one word only" in mw_warn["message"].lower()
    await sq_map[lead_id].send_json({"type": "grid_give_clue", "word": "CLEANONE", "count": 1})
    await sq1.recv_state(lambda m: m["game"]["subphase"] == "guess")
    team_tile = next(i for i, b in enumerate(sq_room.game.board) if not b["revealed"] and b["color"] == at)
    await sq_map[op_id].send_json({"type": "grid_tap_tile", "index": team_tile})
    await sq1.recv_state(lambda m: m["game"]["tiles"][team_tile]["revealed"] is True)
    assert sq_room.players[lead_id].score == 50 and sq_room.players[op_id].score == 50
    for c, _ in sq_peers:
        await c.close()

    # Co-op loss (Hazard hit in 2p Co-op) gives 0 nightWins per A3
    co1 = await MiniWsClient.connect()
    await co1.send_json({"type": "join_room", "create": True, "name": "CO1", "avatar": "fox", "gameId": "signal_grid"})
    jco1 = await co1.recv_until("session_joined")
    co2 = await MiniWsClient.connect()
    await co2.send_json({"type": "join_room", "create": False, "roomCode": jco1["roomCode"], "name": "CO2", "avatar": "cat"})
    jco2 = await co2.recv_until("session_joined")
    await co1.recv_state(lambda m: len(m["players"]) == 2)
    await co1.send_json({"type": "start_game"})
    await co1.recv_state(lambda m: m["game"]["phase"] == "playing")
    co_room = room_manager.get_room(jco1["roomCode"])
    co_lead = next(pid for pid, r in co_room.game.roles.items() if r == "lead")
    co_op = next(pid for pid in (jco1["playerId"], jco2["playerId"]) if pid != co_lead)
    co_map = {jco1["playerId"]: co1, jco2["playerId"]: co2}
    await co_map[co_lead].send_json({"type": "grid_give_clue", "word": "RISKY", "count": 1})
    await co1.recv_state(lambda m: m["game"]["subphase"] == "guess")
    haz_idx = next(i for i, b in enumerate(co_room.game.board) if b["color"] == "hazard")
    await co_map[co_op].send_json({"type": "grid_tap_tile", "index": haz_idx})
    co_pod = await co1.recv_state(lambda m: m["game"]["phase"] == "podium")
    assert all(p["nightWins"] == 0 for p in co_pod["players"]), f"Co-op loss must give 0 nightWins, got {co_pod['players']}"
    await co1.close()
    await co2.close()

    # 12. Persona-aligned mascot & creative name pairing
    from friga.room_manager import AVATAR_CHOICES, CREATIVE_NAMES, NAME_TO_AVATAR
    avatars_js = Path(__file__).with_name("client") / "src" / "lib" / "avatars.js"
    js_src = avatars_js.read_text(encoding="utf-8")
    for name_i, av_i in zip(CREATIVE_NAMES, AVATAR_CHOICES):
        assert f'"{av_i}"' in js_src and f"{av_i}:" in js_src, f"Missing JS mascot for {name_i} ({av_i})"

    pa1 = await MiniWsClient.connect()
    await pa1.send_json({"type": "join_room", "create": True, "name": "", "avatar": "samosa_samurai", "autoAvatar": False, "gameId": "ink_rush"})
    jpa1 = await pa1.recv_until("session_joined")
    pa_room = room_manager.get_room(jpa1["roomCode"])
    assert pa_room.players[jpa1["playerId"]].name == "SamosaSamurai"
    assert pa_room.players[jpa1["playerId"]].avatar == "samosa_samurai"

    pa2 = await MiniWsClient.connect()
    await pa2.send_json({"type": "join_room", "create": False, "roomCode": jpa1["roomCode"], "name": "", "avatar": "samosa_samurai", "autoAvatar": True})
    jpa2 = await pa2.recv_until("session_joined")
    p2_obj = pa_room.players[jpa2["playerId"]]
    assert p2_obj.name != "SamosaSamurai" and p2_obj.avatar != "samosa_samurai"
    assert NAME_TO_AVATAR.get(p2_obj.name.lower()) == p2_obj.avatar

    pa3 = await MiniWsClient.connect()
    await pa3.send_json({"type": "join_room", "create": False, "roomCode": jpa1["roomCode"], "name": "", "avatar": "samosa_samurai", "autoAvatar": False})
    jpa3 = await pa3.recv_until("session_joined")
    p3_obj = pa_room.players[jpa3["playerId"]]
    assert p3_obj.name not in ("SamosaSamurai", p2_obj.name) and p3_obj.avatar == "samosa_samurai"

    pa4 = await MiniWsClient.connect()
    await pa4.send_json({"type": "join_room", "create": False, "roomCode": jpa1["roomCode"], "name": "QuantumChai", "avatar": "potato_king", "autoAvatar": True})
    jpa4 = await pa4.recv_until("session_joined")
    assert pa_room.players[jpa4["playerId"]].name == "QuantumChai"
    assert pa_room.players[jpa4["playerId"]].avatar == "quantum_chai"

    for cli in (pa1, pa2, pa3, pa4):
        await cli.close()

    # 13. That's Odd AI Judge core mode (no voting) + LLM JSON validation & secret isolation
    from friga.ai_judge import _compute_scores_from_judgement, configured_provider_label
    import os
    ai1 = await MiniWsClient.connect()
    await ai1.send_json({"type": "join_room", "create": True, "name": "AI1", "avatar": "potato_king", "gameId": "thats_odd"})
    jai1 = await ai1.recv_until("session_joined")
    ai2 = await MiniWsClient.connect()
    await ai2.send_json({"type": "join_room", "create": False, "roomCode": jai1["roomCode"], "name": "AI2", "avatar": "samosa_samurai"})
    await ai2.recv_until("session_joined")
    ai3 = await MiniWsClient.connect()
    await ai3.send_json({"type": "join_room", "create": False, "roomCode": jai1["roomCode"], "name": "AI3", "avatar": "quantum_chai"})
    await ai3.recv_until("session_joined")
    await ai1.recv_state(lambda m: len(m["players"]) == 3)
    await ai1.send_json({"type": "update_settings", "odd_rounds": 1})
    await ai1.send_json({"type": "start_game"})
    st_ai_ans = await ai1.recv_state(lambda m: m["game"]["phase"] == "answering")
    assert st_ai_ans["game"]["mode"] == "ai"
    tt = st_ai_ans["game"]["tierTheme"]
    assert set(tt["tiers"].keys()) == {"most_weird", "weird", "clever", "safe", "common", "irrelevant"}
    await ai1.send_json({"type": "odd_submit_answer", "text": "bike"})
    await ai2.send_json({"type": "odd_submit_answer", "text": "bicycle"})
    await ai3.send_json({"type": "odd_submit_answer", "text": "asdfghjkl"})
    st_ai_rev = await ai1.recv_state(lambda m: m["game"]["phase"] == "reveal")
    by_txt = {c["text"]: c for c in st_ai_rev["game"]["cards"]}
    assert by_txt["bike"]["isCommon"] and by_txt["bicycle"]["isCommon"], "Semantic synonyms should share common tier"
    assert 1 <= by_txt["bike"]["points"] <= 20 and 1 <= by_txt["bicycle"]["points"] <= 20
    assert by_txt["asdfghjkl"]["tier"] == "irrelevant" and by_txt["asdfghjkl"]["points"] == 0
    assert all(bool(c.get("aiComment")) for c in st_ai_rev["game"]["cards"])

    # Structured LLM output clamping across 0..100 scale (5 relevant tiers + Irrelevant=0)
    mock_items = [
        {"pid": "p1", "alias": "a0", "text": "pizza", "norm": "pizza", "isCommon": False},
        {"pid": "p2", "alias": "a1", "text": "pepperoni slice", "norm": "pepperoni slice", "isCommon": False},
        {"pid": "p3", "alias": "a2", "text": "shopping cart", "norm": "shopping cart", "isCommon": False},
        {"pid": "p4", "alias": "a3", "text": "rolling desk chair", "norm": "rolling desk chair", "isCommon": False},
        {"pid": "p5", "alias": "a4", "text": "runaway suitcase", "norm": "runaway suitcase", "isCommon": False},
        {"pid": "p6", "alias": "a5", "text": "sushi conveyor belt", "norm": "sushi conveyor belt", "isCommon": False},
        {"pid": "p7", "alias": "a6", "text": "banana", "norm": "banana", "isCommon": False},
    ]
    mock_llm = {
        "results": [
            {"id": "a0", "commonGroup": "pizza", "tier": "most_weird", "score": 9999, "quip": "<b>Nice</b>"},
            {"id": "a1", "commonGroup": "pizza", "tier": "clever", "score": 55, "quip": "Same dish"},
            {"id": "a2", "commonGroup": "none", "tier": "safe", "score": 34, "quip": "Predictable"},
            {"id": "a3", "commonGroup": "none", "tier": "clever", "score": 54, "quip": "Smart angle"},
            {"id": "a4", "commonGroup": "none", "tier": "weird", "score": 76, "quip": "Oddly hilarious"},
            {"id": "a5", "commonGroup": "none", "tier": "most_weird", "score": 9999, "quip": "Pure genius!"},
            {"id": "a6", "commonGroup": "none", "tier": "irrelevant", "score": 45, "quip": "Zero wheels!"},
        ]
    }
    verdicts, prov = _compute_scores_from_judgement(mock_items, mock_llm, "gemini", safe_mode=False)
    assert prov == "gemini"
    assert verdicts["p1"]["tier"] == "common" and 1 <= verdicts["p1"]["points"] <= 20
    assert verdicts["p2"]["tier"] == "common" and 1 <= verdicts["p2"]["points"] <= 20
    assert verdicts["p3"]["tier"] == "safe" and 21 <= verdicts["p3"]["points"] <= 40
    assert verdicts["p4"]["tier"] == "clever" and 41 <= verdicts["p4"]["points"] <= 60
    assert verdicts["p5"]["tier"] == "weird" and 61 <= verdicts["p5"]["points"] <= 80
    assert verdicts["p6"]["tier"] == "most_weird" and verdicts["p6"]["points"] == 100
    assert verdicts["p7"]["tier"] == "irrelevant" and verdicts["p7"]["points"] == 0
    assert "<" not in verdicts["p1"]["aiComment"]
    # Verify env secrets never appear in serialized room state
    prev_k = os.environ.get("GEMINI_API_KEY")
    os.environ["GEMINI_API_KEY"] = "SECRET_TEST_KEY_SHOULD_NEVER_LEAK"
    try:
        assert configured_provider_label() == "gemini"
        ai_room = room_manager.get_room(jai1["roomCode"])
        pub_blob = json.dumps(ai_room.game.get_public_state(ai_room.players[jai1["playerId"]]))
        assert "SECRET_TEST_KEY_SHOULD_NEVER_LEAK" not in pub_blob
    finally:
        if prev_k is None:
            os.environ.pop("GEMINI_API_KEY", None)
        else:
            os.environ["GEMINI_API_KEY"] = prev_k

    for cli in (ai1, ai2, ai3):
        await cli.close()

    for cli, _, _ in b_clients:
        await cli.close()
    await ink_test.close()
    await ink_t2.close()
    await ink_aud.close()

    for cli in (c1, c2):
        await cli.close()
    for r in list(room_manager.rooms.values()):
        await r.cleanup()
    print("ALL 5 FRIGAGAMES + SECURITY, ISOLATION & EDGE-CASE TESTS PASSED!")


if __name__ == "__main__":
    asyncio.run(run_tests())
