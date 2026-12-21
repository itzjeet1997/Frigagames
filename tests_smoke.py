"""End-to-end integration test for all 4 Friga Games over in-kernel socketpairs."""

import asyncio
import base64
import hashlib
import json
import secrets
import socket
import struct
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
    st_vote = await c1.recv_state(lambda m: m["game"]["phase"] == "voting")
    assert len(st_vote["game"]["cards"]) == 2
    assert all(c["isCommon"] for c in st_vote["game"]["cards"]), "Fuzzy duplicates should group as Common"
    # Verify 2p off-topic spite flag is blocked cleanly
    await c2.send_json({"type": "odd_flag_offtopic", "targetId": p1_id})
    await c1.send_json({"type": "odd_done_voting"})
    await c2.send_json({"type": "odd_done_voting"})
    st_rev = await c1.recv_state(lambda m: m["game"]["phase"] == "reveal")
    assert all(c["tier"] == "common" and c["flagCount"] == 0 for c in st_rev["game"]["cards"])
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
    await c1.send_json({"type": "knockoff_vote", "targetId": j_k2["playerId"]})
    await c2.send_json({"type": "knockoff_vote", "targetId": j_k1["playerId"]})
    await c1.recv_state(lambda m: m["game"]["phase"] == "turn_end")
    await aud_k.send_json({"type": "leave_room"})
    await aud_k.close()

    # Relay Chain check in same room after reset
    ink_room = room_manager.get_room(k_code)
    assert ink_room is not None
    await ink_room.game.reset_to_lobby()
    await c1.recv_state(lambda m: m["game"]["phase"] == "lobby")
    await c1.send_json({"type": "update_settings", "ink_mode": "relay", "rounds": 1})
    await c1.send_json({"type": "start_game"})
    st_rd = await c1.recv_state(lambda m: m["game"]["phase"] == "relay_draw")
    first_id = st_rd["game"]["relayActiveId"]
    first_cli = c1 if first_id == j_k1["playerId"] else c2
    second_cli = c2 if first_cli is c1 else c1
    await first_cli.send_json({"type": "draw_stroke", "strokeId": "r1", "tool": "pen", "color": "#0f172a", "size": 8, "points": [[20, 20], [80, 80]], "isStart": True})
    await first_cli.send_json({"type": "relay_submit"})
    await second_cli.recv_state(lambda m: m["game"]["phase"] == "relay_guess")
    await second_cli.send_json({"type": "relay_submit", "text": "cosmic duck"})
    st_rr = await c1.recv_state(lambda m: m["game"]["phase"] == "relay_reveal")
    assert len(st_rr["game"]["relayChain"]) == 3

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

    # 9. Verify 10s empty-room termination, /api/room_status Host Re-Entry, and Chat label copy
    from friga.room_manager import EMPTY_ROOM_SECONDS
    assert EMPTY_ROOM_SECONDS == 10.0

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

    # Now Host (last person) leaves -> empty room terminates cleanly after empty_grace_seconds (10s default)
    lh_room = room_manager.get_room(lh_code)
    assert lh_room is not None
    lh_room.empty_grace_seconds = 0.2
    await lh1_re.send_json({"type": "leave_room"})
    await lh1_re.close()
    await asyncio.sleep(0.35)
    assert room_manager.get_room(lh_code) is None, "Room must close once empty timer expires"

    # Ensure UI uses 'Chat' instead of 'Just Chat'
    assert "just chat" not in (root_dir / "client" / "src" / "components" / "LobbyView.jsx").read_text().lower()
    assert "just chat" not in (root_dir / "public" / "index.html").read_text().lower()

    for cli, _, _ in b_clients:
        await cli.close()
    await ink_test.close()
    await ink_t2.close()
    await ink_aud.close()

    for cli in (c1, c2):
        await cli.close()
    for r in list(room_manager.rooms.values()):
        await r.cleanup()
    print("ALL 5 FRIGAGAMES + 25 UPGRADES + SECURITY & ROLE AUDIT SMOKE TESTS PASSED!")


if __name__ == "__main__":
    asyncio.run(run_tests())
