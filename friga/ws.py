"""Zero-dependency RFC 6455 WebSocket implementation on Python asyncio."""

import asyncio
import base64
import hashlib
import json
import struct
import time
from typing import Any, Dict, Optional

WS_MAGIC_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_PAYLOAD_BYTES = 128 * 1024  # 128 KB cap per frame
MAX_CONTROL_BYTES = 125         # RFC 6455 control frame max
READ_IDLE_TIMEOUT = 90.0
WRITE_DRAIN_TIMEOUT = 2.5
ALLOWED_OPCODES = {0x0, 0x1, 0x2, 0x8, 0x9, 0xA}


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
        self.last_rx_ts = time.monotonic()

    @staticmethod
    def compute_accept_key(client_key: str) -> str:
        digest = hashlib.sha1((client_key.strip() + WS_MAGIC_GUID).encode("utf-8")).digest()
        return base64.b64encode(digest).decode("ascii")

    async def handshake(self, headers: Dict[str, str]) -> bool:
        if headers.get("upgrade", "").lower() != "websocket":
            return False
        if "upgrade" not in headers.get("connection", "").lower():
            return False
        key = headers.get("sec-websocket-key", "").strip()
        if len(key) < 16 or len(key) > 64:
            return False
        accept_key = self.compute_accept_key(key)
        response = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept_key}\r\n"
            "\r\n"
        )
        try:
            async with self._write_lock:
                self.writer.write(response.encode("ascii"))
                await asyncio.wait_for(self.writer.drain(), timeout=4.0)
            return True
        except (ConnectionError, OSError, RuntimeError, asyncio.TimeoutError):
            self.closed = True
            return False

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
                await asyncio.wait_for(self.writer.drain(), timeout=WRITE_DRAIN_TIMEOUT)
        except (ConnectionError, OSError, RuntimeError, asyncio.TimeoutError):
            self.closed = True
            try:
                self.writer.close()
            except Exception:
                pass

    async def send_text(self, text: str) -> None:
        await self.send_frame(0x1, text.encode("utf-8"))

    async def send_json(self, data: Dict[str, Any]) -> None:
        await self.send_text(json.dumps(data, separators=(",", ":")))

    async def send_ping(self) -> None:
        await self.send_frame(0x9, b"hb")

    async def close(self, code: int = 1000, reason: str = "") -> None:
        if self.closed:
            return
        self.closed = True
        payload = struct.pack("!H", code) + reason.encode("utf-8", errors="ignore")[:120]
        raw_close = build_frame(0x8, payload)
        try:
            await asyncio.wait_for(self._write_lock.acquire(), timeout=0.5)
        except asyncio.TimeoutError:
            try:
                self.writer.close()
            except Exception:
                pass
            return
        try:
            self.writer.write(raw_close)
            await asyncio.wait_for(self.writer.drain(), timeout=0.5)
        except Exception:
            pass
        finally:
            self._write_lock.release()
            try:
                self.writer.close()
            except Exception:
                pass

    async def _read_exact(self, n: int) -> Optional[bytes]:
        if n == 0:
            return b""
        try:
            return await asyncio.wait_for(self.reader.readexactly(n), timeout=READ_IDLE_TIMEOUT)
        except (asyncio.IncompleteReadError, ConnectionError, OSError, asyncio.TimeoutError):
            self.closed = True
            return None

    async def recv_text(self) -> Optional[str]:
        """Read next complete text message, handling control and fragmented frames."""
        fragments = bytearray()
        collecting = False

        while not self.closed:
            head = await self._read_exact(2)
            if head is None:
                return None
            b1, b2 = head

            fin = bool(b1 & 0x80)
            opcode = b1 & 0x0F
            masked = bool(b2 & 0x80)
            length = b2 & 0x7F

            if opcode not in ALLOWED_OPCODES:
                await self.close(1002, "Unsupported opcode")
                return None
            if not masked:
                await self.close(1002, "Unmasked frame")
                return None

            if length == 126:
                ext = await self._read_exact(2)
                if ext is None:
                    return None
                (length,) = struct.unpack("!H", ext)
            elif length == 127:
                ext = await self._read_exact(8)
                if ext is None:
                    return None
                (length,) = struct.unpack("!Q", ext)

            if opcode & 0x08:
                if not fin or length > MAX_CONTROL_BYTES:
                    await self.close(1002, "Invalid control frame")
                    return None
            elif length > MAX_PAYLOAD_BYTES:
                await self.close(1009, "Message too big")
                return None

            mask_key = await self._read_exact(4)
            if mask_key is None:
                return None

            payload = await self._read_exact(length) if length > 0 else b""
            if payload is None:
                return None

            self.last_rx_ts = time.monotonic()

            if payload:
                n = len(payload)
                full_mask = (mask_key * ((n >> 2) + 1))[:n]
                payload = (int.from_bytes(payload, "big") ^ int.from_bytes(full_mask, "big")).to_bytes(n, "big")

            if opcode == 0x8:  # Close
                await self.close(1000)
                return None
            if opcode == 0x9:  # Ping
                await self.send_frame(0xA, payload)
                continue
            if opcode == 0xA:  # Pong
                continue
            if opcode == 0x1:  # Text
                if collecting:
                    await self.close(1002, "Unexpected text frame during continuation")
                    return None
                if fin:
                    try:
                        return payload.decode("utf-8", errors="strict")
                    except UnicodeDecodeError:
                        await self.close(1007, "Invalid UTF-8")
                        return None
                fragments = bytearray(payload)
                collecting = True
            elif opcode == 0x0:  # Continuation
                if not collecting:
                    await self.close(1002, "Unexpected continuation")
                    return None
                if len(fragments) + len(payload) > MAX_PAYLOAD_BYTES:
                    await self.close(1009, "Message too big")
                    return None
                fragments.extend(payload)
                if fin:
                    try:
                        return bytes(fragments).decode("utf-8", errors="strict")
                    except UnicodeDecodeError:
                        await self.close(1007, "Invalid UTF-8")
                        return None
            elif opcode == 0x2:
                # Ignore binary frames safely unless interleaved
                continue

        return None
