"""Zero-dependency RFC 6455 WebSocket implementation on Python asyncio."""

import asyncio
import base64
import hashlib
import json
import struct
from typing import Any, Dict, Optional

WS_MAGIC_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_PAYLOAD_BYTES = 256 * 1024  # 256 KB cap per frame


def build_frame(opcode: int, payload: bytes = b"") -> bytes:
    """Encode an unmasked server->client RFC 6455 frame once for fast room fanout."""
    length = len(payload)
    header = bytearray()
    header.append(0x80 | (opcode & 0x0F))
    if length < 126:
        header.append(length)
    elif length <= 0xFFFF:
        header.append(126)
        header.extend(struct.pack("!H", length))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", length))
    return bytes(header) + payload


def build_text_frame(text: str) -> bytes:
    return build_frame(0x1, text.encode("utf-8"))


class WebSocketClosed(Exception):
    """Raised when the WebSocket connection closes cleanly or unexpectedly."""


class WebSocketConnection:
    """Represents a single upgraded RFC 6455 WebSocket connection."""

    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        self.reader = reader
        self.writer = writer
        self._write_lock = asyncio.Lock()
        self.closed = False

    @staticmethod
    def compute_accept_key(client_key: str) -> str:
        digest = hashlib.sha1((client_key.strip() + WS_MAGIC_GUID).encode("utf-8")).digest()
        return base64.b64encode(digest).decode("ascii")

    async def handshake(self, headers: Dict[str, str]) -> bool:
        key = headers.get("sec-websocket-key")
        if not key:
            return False
        accept_key = self.compute_accept_key(key)
        response = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept_key}\r\n"
            "\r\n"
        )
        async with self._write_lock:
            self.writer.write(response.encode("ascii"))
            await self.writer.drain()
        return True

    async def send_frame(self, opcode: int, payload: bytes = b"") -> None:
        if self.closed:
            return
        await self.send_raw(build_frame(opcode, payload))

    async def send_raw(self, raw_frame: bytes) -> None:
        if self.closed:
            return
        try:
            async with self._write_lock:
                if self.closed:
                    return
                self.writer.write(raw_frame)
                await self.writer.drain()
        except (ConnectionError, OSError, RuntimeError):
            self.closed = True

    async def send_text(self, text: str) -> None:
        await self.send_frame(0x1, text.encode("utf-8"))

    async def send_json(self, data: Dict[str, Any]) -> None:
        await self.send_text(json.dumps(data, separators=(",", ":")))

    async def send_ping(self) -> None:
        await self.send_frame(0x9, b"hb")

    async def close(self, code: int = 1000, reason: str = "") -> None:
        if self.closed:
            return
        payload = struct.pack("!H", code) + reason.encode("utf-8")[:120]
        try:
            await self.send_frame(0x8, payload)
        finally:
            self.closed = True
            try:
                self.writer.close()
                await self.writer.wait_closed()
            except Exception:
                pass

    async def recv_text(self) -> Optional[str]:
        """Read next complete text message, handling control and fragmented frames."""
        fragments = bytearray()
        collecting = False

        while not self.closed:
            try:
                b1, b2 = await self.reader.readexactly(2)
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                self.closed = True
                return None

            fin = bool(b1 & 0x80)
            opcode = b1 & 0x0F
            masked = bool(b2 & 0x80)
            length = b2 & 0x7F

            if length == 126:
                try:
                    (length,) = struct.unpack("!H", await self.reader.readexactly(2))
                except (asyncio.IncompleteReadError, ConnectionError, OSError):
                    self.closed = True
                    return None
            elif length == 127:
                try:
                    (length,) = struct.unpack("!Q", await self.reader.readexactly(8))
                except (asyncio.IncompleteReadError, ConnectionError, OSError):
                    self.closed = True
                    return None

            if length > MAX_PAYLOAD_BYTES:
                await self.close(1009, "Message too big")
                return None

            mask_key = b""
            if masked:
                try:
                    mask_key = await self.reader.readexactly(4)
                except (asyncio.IncompleteReadError, ConnectionError, OSError):
                    self.closed = True
                    return None

            try:
                payload = await self.reader.readexactly(length) if length > 0 else b""
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                self.closed = True
                return None

            if masked and payload:
                payload = bytes(b ^ mask_key[i & 3] for i, b in enumerate(payload))

            if opcode == 0x8:  # Close
                await self.close(1000)
                return None
            if opcode == 0x9:  # Ping
                await self.send_frame(0xA, payload)
                continue
            if opcode == 0xA:  # Pong
                continue
            if opcode == 0x1:  # Text
                if fin:
                    return payload.decode("utf-8", errors="replace")
                fragments = bytearray(payload)
                collecting = True
            elif opcode == 0x0 and collecting:  # Continuation
                if len(fragments) + len(payload) > MAX_PAYLOAD_BYTES:
                    await self.close(1009, "Message too big")
                    return None
                fragments.extend(payload)
                if fin:
                    return bytes(fragments).decode("utf-8", errors="replace")
            elif opcode == 0x2:
                # Ignore binary frames safely
                continue

        return None
