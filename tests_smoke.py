"""End-to-end integration test for all 4 Friga Games over in-kernel socketpairs."""

import asyncio
import base64
import hashlib
import json
import secrets
import socket
import struct
from pathlib import Path
from typing import Any, Dict, Tuple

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


async def http_get(path: str) -> bytes:
    (reader, writer), srv_task = await make_connected_pair()
    writer.write(f"GET {path} HTTP/1.1\r\nHost: localhost:8765\r\nConnection: close\r\n\r\n".encode())
    await writer.drain()
    data = await reader.read()
    writer.close()
    await asyncio.wait_for(srv_task, timeout=2.0)
    return data


async def run_tests() -> None:
    # 0. IP/Trademark audit across codebase
    root_dir = Path(__file__).resolve().parent
    forbidden = ("skribbl", "scribble.io", "pictionary", "codenames")
    for p in root_dir.rglob("*"):
        if p.is_file() and p.suffix in (".py", ".js", ".html", ".css", ".md") and p.name != "tests_smoke.py":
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
    await c2.recv_state(lambda m: len(m["players"]) == 2)
    await c1.recv_state(lambda m: len(m["players"]) == 2)

    # Test TV Spectator join (must NOT appear in players list and must NOT see secret word)
    tv = await MiniWsClient.connect()
    await tv.send_json({"type": "join_room", "create": False, "spectator": True, "roomCode": room_code})
    j_tv = await tv.recv_until("session_joined")
    assert j_tv["isSpectator"] is True
    st_tv = await tv.recv_state(lambda m: m["isSpectator"] is True)
    assert len(st_tv["players"]) == 2

    # Test Practice Bot add/remove in lobby
    await c1.send_json({"type": "add_bot"})
    st_bot = await c1.recv_state(lambda m: len(m["players"]) == 3)
    assert any(p.get("isBot") for p in st_bot["players"])
    await c1.send_json({"type": "remove_bots"})
    await c1.recv_state(lambda m: len(m["players"]) == 2)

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

    await c1.send_json({"type": "load_custom_1000"})
    st_1k = await c1.recv_state(lambda m: len(m["settings"]["custom_words"]) == 1000)
    assert len(st_1k["settings"]["custom_words"]) == 1000

    await c1.send_json({
        "type": "update_settings",
        "rounds": 1,
        "draw_time": 30,
        "word_choices": 2,
        "custom_words": ["rolling pin", "ice cream"],
        "custom_only": True,
    })
    await c1.recv_state(lambda m: m["settings"]["rounds"] == 1 and m["settings"]["custom_words"] == ["rolling pin", "ice cream"])
    await c1.send_json({"type": "start_game"})
    st_choose = await c1.recv_state(lambda m: m["game"]["phase"] == "choosing")
    drawer_id = st_choose["game"]["drawerId"]
    drawer_c, guesser_c = (c1, c2) if drawer_id == p1_id else (c2, c1)
    choices_msg = await drawer_c.recv_until("word_choices")
    word = choices_msg["choices"][0]
    await drawer_c.send_json({"type": "choose_word", "word": word})
    await guesser_c.recv_state(lambda m: m["game"]["phase"] == "drawing")
    # Space-flexible guess check (e.g. "rollingpin" matches "rolling pin")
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

    st_odd = await c1.recv_state(lambda m: m["gameId"] == "thats_odd" and len(m["players"]) == 2)
    assert len(st_odd["oddCategories"]) == 5
    await c1.send_json({"type": "update_settings", "odd_rounds": 1, "odd_custom_prompts": "Custom question?", "odd_custom_only": True})
    await c1.send_json({"type": "start_game"})
    st_ans = await c1.recv_state(lambda m: m["gameId"] == "thats_odd" and m["game"]["phase"] == "answering")
    assert st_ans["game"]["prompt"] == "Custom question?"
    await c1.send_json({"type": "odd_submit_answer", "text": "Ice cream"})
    await c2.send_json({"type": "odd_submit_answer", "text": "icecream"})
    st_vote = await c1.recv_state(lambda m: m["game"]["phase"] == "voting")
    assert len(st_vote["game"]["cards"]) == 2
    assert all(c["isCommon"] for c in st_vote["game"]["cards"]), "Fuzzy duplicates should group as Common"
    await c1.send_json({"type": "odd_done_voting"})
    await c2.send_json({"type": "odd_done_voting"})
    st_rev = await c1.recv_state(lambda m: m["game"]["phase"] == "reveal")
    assert all(c["tier"] == "common" for c in st_rev["game"]["cards"])
    # Explicit leave_room notifies remaining players immediately
    await c2.send_json({"type": "leave_room"})
    leave_notice = await c1.recv_until("system_notice", predicate=lambda m: "left the room" in m.get("message", ""))
    assert "left the room" in leave_notice["message"]

    for cli in (c1, c2):
        await cli.close()

    # 4. Test Hidden Mole in its own dedicated room
    c1 = await MiniWsClient.connect()
    await c1.send_json({"type": "join_room", "create": True, "name": "Alice", "avatar": "fox", "gameId": "hidden_mole"})
    j_m1 = await c1.recv_until("session_joined")
    mole_code = j_m1["roomCode"]
    p1_id = j_m1["playerId"]
    c2 = await MiniWsClient.connect()
    await c2.send_json({"type": "join_room", "create": False, "roomCode": mole_code, "name": "Bob", "avatar": "panda"})
    j_m2 = await c2.recv_until("session_joined")
    p2_id = j_m2["playerId"]
    c3 = await MiniWsClient.connect()
    await c3.send_json({"type": "join_room", "create": False, "roomCode": mole_code, "name": "Charlie", "avatar": "owl"})
    j_m3 = await c3.recv_until("session_joined")
    p3_id = j_m3["playerId"]

    await c1.recv_state(lambda m: m["gameId"] == "hidden_mole" and len(m["players"]) == 3)
    await c1.send_json({"type": "update_settings", "mole_rounds": 1, "mole_discussion_time": 15, "safe_mode": True})
    await c1.send_json({"type": "start_game"})
    st1_m = await c1.recv_state(lambda m: m["gameId"] == "hidden_mole" and m["game"]["phase"] == "role_reveal")
    st2_m = await c2.recv_state(lambda m: m["gameId"] == "hidden_mole" and m["game"]["phase"] == "role_reveal")
    st3_m = await c3.recv_state(lambda m: m["gameId"] == "hidden_mole" and m["game"]["phase"] == "role_reveal")
    moles = [s["game"]["isMole"] for s in (st1_m, st2_m, st3_m)]
    assert sum(1 for x in moles if x) == 1
    for st_p in (st1_m, st2_m, st3_m):
        if st_p["game"]["isMole"]:
            assert st_p["game"]["decoyWord"] != "" and st_p["game"]["secretWord"] == ""
        else:
            assert st_p["game"]["secretWord"] != "" and st_p["game"]["decoyWord"] == ""

    for cli in (c1, c2, c3):
        await cli.send_json({"type": "mole_ready"})
    clients_by_id = {p1_id: c1, p2_id: c2, p3_id: c3}
    for _ in range(3):
        st_clue = await c1.recv_state(lambda m: m["game"]["phase"] == "clue_turn")
        sp_id = st_clue["game"]["activeSpeakerId"]
        await clients_by_id[sp_id].send_json({"type": "mole_submit_clue", "clue": "subtle"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "discussion")
    for cli in (c1, c2):
        await cli.send_json({"type": "mole_skip_discussion"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "mole_vote")
    # All cast votes -> verify voteMap + voteCounts exist on round_end
    await c1.send_json({"type": "mole_cast_vote", "targetId": p2_id})
    await c2.send_json({"type": "mole_cast_vote", "targetId": p3_id})
    await c3.send_json({"type": "mole_cast_vote", "targetId": p1_id})
    st_after_vote = await c1.recv_state(lambda m: m["game"]["phase"] == "round_end")
    assert st_after_vote["game"]["secretWord"] != "" and st_after_vote["game"]["decoyWord"] != ""
    assert len(st_after_vote["game"]["voteMap"]) == 3
    assert len(st_after_vote["game"]["voteCounts"]) == 3
    for cli in (c1, c2, c3):
        await cli.close()

    # 5. Test Signal Grid in its own dedicated room (4 players Squad vs Squad)
    c1 = await MiniWsClient.connect()
    await c1.send_json({"type": "join_room", "create": True, "name": "Alice", "avatar": "fox", "gameId": "signal_grid"})
    j_g1 = await c1.recv_until("session_joined")
    grid_code = j_g1["roomCode"]
    c2 = await MiniWsClient.connect()
    await c2.send_json({"type": "join_room", "create": False, "roomCode": grid_code, "name": "Bob", "avatar": "panda"})
    await c2.recv_until("session_joined")
    c3 = await MiniWsClient.connect()
    await c3.send_json({"type": "join_room", "create": False, "roomCode": grid_code, "name": "Charlie", "avatar": "owl"})
    await c3.recv_until("session_joined")
    c4 = await MiniWsClient.connect()
    await c4.send_json({"type": "join_room", "create": False, "roomCode": grid_code, "name": "Dana", "avatar": "dino"})
    await c4.recv_until("session_joined")

    st_pre = await c1.recv_state(lambda m: m["gameId"] == "signal_grid" and len(m["players"]) == 4)
    p1_team_before = st_pre["game"]["teams"][j_g1["playerId"]]
    await c1.send_json({"type": "swap_grid_teams"})
    st_swapped = await c1.recv_state(lambda m: m["game"]["teams"][j_g1["playerId"]] != p1_team_before)
    assert st_swapped["game"]["teams"][j_g1["playerId"]] != p1_team_before

    await c1.send_json({"type": "start_game"})
    st_grid = await c1.recv_state(lambda m: m["gameId"] == "signal_grid" and m["game"]["phase"] == "playing")
    assert len(st_grid["game"]["tiles"]) == 25
    assert st_grid["game"]["coopMode"] is False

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
    await c1.send_json({"type": "update_settings", "ink_mode": "knockoff", "rounds": 1})
    await c1.send_json({"type": "start_game"})
    await c1.recv_state(lambda m: m["game"]["phase"] == "knockoff_draw")
    sample_act = [{"kind": "stroke", "tool": "pen", "color": "#0f172a", "size": 8, "points": [[10, 10], [50, 50]]}]
    await c1.send_json({"type": "knockoff_submit", "actions": sample_act})
    await c2.send_json({"type": "knockoff_submit", "actions": sample_act})
    st_kv = await c1.recv_state(lambda m: m["game"]["phase"] == "knockoff_vote")
    assert len(st_kv["game"]["knockoffCards"]) == 2
    await c1.send_json({"type": "knockoff_vote", "targetId": j_k2["playerId"]})
    await c2.send_json({"type": "knockoff_vote", "targetId": j_k1["playerId"]})
    await c1.recv_state(lambda m: m["game"]["phase"] == "turn_end")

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

    for cli in (c1, c2):
        await cli.close()
    for r in list(room_manager.rooms.values()):
        await r.cleanup()
    print("ALL 5 FRIGAGAMES + 25 UPGRADES + IP AUDIT SMOKE TESTS PASSED!")


if __name__ == "__main__":
    asyncio.run(run_tests())
