/**
 * Friga Drawing Engine: Pointer Events, smooth quadratic strokes,
 * tolerance-aware scanline flood fill, batched network sync, and replay.
 */

export const CANVAS_W = 900;
export const CANVAS_H = 600;
const FLOOD_STACK = new Int32Array(CANVAS_W * CANVAS_H * 2);
const FLOOD_VISITED = new Uint8Array(CANVAS_W * CANVAS_H);

export const PALETTE_COLORS = [
  "#0f172a", "#475569", "#94a3b8", "#ffffff",
  "#ef4444", "#f97316", "#f59e0b", "#eab308",
  "#84cc16", "#22c55e", "#10b981", "#14b8a6",
  "#06b6d4", "#0ea5e9", "#3b82f6", "#6366f1",
  "#8b5cf6", "#a855f7", "#d946ef", "#ec4899",
  "#f43f5e", "#78350f", "#b45309", "#fed7aa",
];

function hexToRgba(hex) {
  let clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    clean = clean.split("").map((c) => c + c).join("");
  }
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [15, 23, 42, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255, 255];
}

export function drawStrokeSegment(ctx, stroke) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.tool === "eraser" ? "#ffffff" : stroke.color;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = stroke.size;

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], stroke.size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 2) {
    ctx.lineTo(pts[1][0], pts[1][1]);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i][0] + pts[i + 1][0]) / 2;
      const midY = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  }
  ctx.stroke();
  ctx.restore();
}

export function applyFloodFill(ctx, startX, startY, hexColor) {
  const x0 = Math.max(0, Math.min(CANVAS_W - 1, Math.floor(startX)));
  const y0 = Math.max(0, Math.min(CANVAS_H - 1, Math.floor(startY)));

  const img = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
  const data = img.data;
  const [fillR, fillG, fillB, fillA] = hexToRgba(hexColor);

  const startIdx = (y0 * CANVAS_W + x0) * 4;
  const targetR = data[startIdx];
  const targetG = data[startIdx + 1];
  const targetB = data[startIdx + 2];
  const targetA = data[startIdx + 3];

  if (
    Math.abs(targetR - fillR) <= 4 &&
    Math.abs(targetG - fillG) <= 4 &&
    Math.abs(targetB - fillB) <= 4 &&
    Math.abs(targetA - fillA) <= 4
  ) {
    return false;
  }

  const tol = 36;
  const matches = (idx) =>
    Math.abs(data[idx] - targetR) <= tol &&
    Math.abs(data[idx + 1] - targetG) <= tol &&
    Math.abs(data[idx + 2] - targetB) <= tol;

  const visited = FLOOD_VISITED;
  visited.fill(0);
  const stack = FLOOD_STACK;
  let sp = 0;
  stack[sp++] = x0;
  stack[sp++] = y0;

  while (sp > 0) {
    const cy = stack[--sp];
    const cx = stack[--sp];
    let lx = cx;
    const rowBase = cy * CANVAS_W;
    while (lx >= 0 && !visited[rowBase + lx] && matches((rowBase + lx) * 4)) {
      lx--;
    }
    lx++;

    let spanAbove = false;
    let spanBelow = false;
    for (let x = lx; x < CANVAS_W; x++) {
      const pIdx = rowBase + x;
      if (visited[pIdx] || !matches(pIdx * 4)) break;

      visited[pIdx] = 1;
      const dIdx = pIdx * 4;
      data[dIdx] = fillR;
      data[dIdx + 1] = fillG;
      data[dIdx + 2] = fillB;
      data[dIdx + 3] = fillA;

      if (cy > 0) {
        const upIdx = (cy - 1) * CANVAS_W + x;
        const upMatch = !visited[upIdx] && matches(upIdx * 4);
        if (!spanAbove && upMatch) {
          stack[sp++] = x;
          stack[sp++] = cy - 1;
          spanAbove = true;
        } else if (spanAbove && !upMatch) {
          spanAbove = false;
        }
      }
      if (cy < CANVAS_H - 1) {
        const dnIdx = (cy + 1) * CANVAS_W + x;
        const dnMatch = !visited[dnIdx] && matches(dnIdx * 4);
        if (!spanBelow && dnMatch) {
          stack[sp++] = x;
          stack[sp++] = cy + 1;
          spanBelow = true;
        } else if (spanBelow && !dnMatch) {
          spanBelow = false;
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return true;
}

export function renderActionsToCanvas(canvas, actions) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  for (const act of actions || []) {
    if (act.kind === "fill") {
      applyFloodFill(ctx, act.x, act.y, act.color);
    } else if (act.kind === "stroke") {
      drawStrokeSegment(ctx, act);
    }
  }
}

export function animateActionsToCanvas(canvas, actions, onDone) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const list = actions || [];
  if (!list.length) {
    if (onDone) onDone();
    return () => {};
  }
  let idx = 0;
  const stepMs = Math.max(24, Math.min(180, Math.floor(2600 / list.length)));
  const timer = setInterval(() => {
    if (idx >= list.length) {
      clearInterval(timer);
      if (onDone) onDone();
      return;
    }
    const act = list[idx++];
    if (act.kind === "fill") applyFloodFill(ctx, act.x, act.y, act.color);
    else if (act.kind === "stroke") drawStrokeSegment(ctx, act);
  }, stepMs);
  return () => clearInterval(timer);
}

export function exportCanvasReel(actions, filename = "friga-reel", onStatus = null) {
  const list = actions || [];
  const off = document.createElement("canvas");
  off.width = CANVAS_W;
  off.height = CANVAS_H;

  const downloadBlob = (blob, ext) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const fallbackPng = () => {
    renderActionsToCanvas(off, list);
    off.toBlob((blob) => {
      if (blob) downloadBlob(blob, "png");
      if (onStatus) onStatus("png");
    }, "image/png");
  };

  const mimeCandidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const supportedMime =
    typeof MediaRecorder !== "undefined" && typeof off.captureStream === "function"
      ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m))
      : null;

  if (!supportedMime || !list.length) {
    fallbackPng();
    return;
  }

  try {
    const ctx = off.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const stream = off.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: supportedMime });
    const chunks = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (!chunks.length) {
        fallbackPng();
        return;
      }
      const blob = new Blob(chunks, { type: "video/webm" });
      downloadBlob(blob, "webm");
      if (onStatus) onStatus("webm");
    };
    recorder.start(100);

    let idx = 0;
    const stepMs = Math.max(24, Math.min(120, Math.floor(2400 / list.length)));
    const timer = setInterval(() => {
      if (idx >= list.length) {
        clearInterval(timer);
        setTimeout(() => {
          if (recorder.state !== "inactive") recorder.stop();
        }, 450);
        return;
      }
      const act = list[idx++];
      if (act.kind === "fill") applyFloodFill(ctx, act.x, act.y, act.color);
      else if (act.kind === "stroke") drawStrokeSegment(ctx, act);
    }, stepMs);
  } catch (_) {
    fallbackPng();
  }
}

export class DrawingBoard {
  constructor(canvas, onEmit, onColorPicked = null) {
    this.canvas = canvas;
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    this.ctx = canvas.getContext("2d", { willReadFrequently: true });
    this.onEmit = onEmit;
    this.onColorPicked = onColorPicked;

    this.canDraw = false;
    this.vanishingInk = false;
    this.tool = "pen"; // "pen" | "eraser" | "fill" | "eyedropper"
    this.color = "#0f172a";
    this.size = 4;

    this.activePointerId = null;
    this.currentStrokeId = null;
    this.pendingPoints = [];
    this.lastLivePoints = [];
    this.flushTimer = null;
    this.localActions = [];
    this.remoteStrokes = new Map();
    this.fadeTimers = [];
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.isPanning = false;
    this.panStart = null;

    this.canvas.style.transformOrigin = "center center";
    this.clearLocal();
    this._bindEvents();
  }

  _applyTransform() {
    this.canvas.style.transform =
      this.zoom > 1 ? `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})` : "";
  }

  setZoom(level) {
    this.zoom = level > 1 ? 2 : 1;
    if (this.zoom === 1) {
      this.panX = 0;
      this.panY = 0;
      if (this.tool === "pan") this.tool = "pen";
    }
    this._applyTransform();
    return this.zoom;
  }

  toggleZoom() {
    return this.setZoom(this.zoom > 1 ? 1 : 2);
  }

  resetZoom() {
    return this.setZoom(1);
  }

  setVanishing(enabled) {
    this.vanishingInk = Boolean(enabled);
  }

  setCanDraw(enabled) {
    this.canDraw = Boolean(enabled);
    this.canvas.style.cursor = this.canDraw
      ? this.tool === "pan"
        ? "grab"
        : "crosshair"
      : "default";
    if (!this.canDraw) {
      this.resetZoom();
      this._finishPointer();
    }
  }

  setTool(tool) {
    this.tool = tool;
    if (this.canDraw) {
      this.canvas.style.cursor = tool === "pan" ? "grab" : "crosshair";
    }
  }

  setColor(color) {
    this.color = color;
    if (this.tool === "eraser") {
      this.tool = "pen";
    }
  }

  setSize(size) {
    this.size = size;
  }

  clearLocal() {
    this.fadeTimers.forEach((t) => clearTimeout(t));
    this.fadeTimers = [];
    this.localActions = [];
    this.remoteStrokes.clear();
    this.ctx.fillStyle = "#ffffff";
    this.ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }

  _scheduleVanish(strokeId) {
    if (!this.vanishingInk || !strokeId) return;
    const t = setTimeout(() => {
      const idx = this.localActions.findIndex((a) => a.strokeId === strokeId);
      if (idx !== -1) {
        this.localActions.splice(idx, 1);
        renderActionsToCanvas(this.canvas, this.localActions);
      }
    }, 3500);
    this.fadeTimers.push(t);
  }

  replay(actions) {
    this.localActions = Array.isArray(actions) ? actions.map((a) => ({ ...a })) : [];
    this.remoteStrokes.clear();
    renderActionsToCanvas(this.canvas, this.localActions);
  }

  applyRemoteStroke(msg) {
    const sid = msg.strokeId;
    let stroke = sid ? this.remoteStrokes.get(sid) : null;
    if (!stroke || msg.isStart) {
      stroke = {
        kind: "stroke",
        strokeId: sid,
        tool: msg.tool,
        color: msg.color,
        size: msg.size,
        points: [...msg.points],
      };
      if (sid) this.remoteStrokes.set(sid, stroke);
      this.localActions.push(stroke);
      drawStrokeSegment(this.ctx, stroke);
      this._scheduleVanish(sid);
    } else {
      const tail = stroke.points.slice(-2);
      stroke.points.push(...msg.points);
      drawStrokeSegment(this.ctx, { ...stroke, points: [...tail, ...msg.points] });
    }
  }

  applyRemoteFill(msg) {
    this.localActions.push({
      kind: "fill",
      strokeId: msg.strokeId,
      x: msg.x,
      y: msg.y,
      color: msg.color,
    });
    applyFloodFill(this.ctx, msg.x, msg.y, msg.color);
  }

  undoLocal() {
    if (!this.canDraw || this.localActions.length === 0) return;
    this.localActions.pop();
    renderActionsToCanvas(this.canvas, this.localActions);
    this.onEmit({ type: "draw_undo" });
  }

  clearAndEmit() {
    if (!this.canDraw) return;
    this.clearLocal();
    this.onEmit({ type: "draw_clear" });
  }

  _toCanvasCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    return [
      Math.round(Math.max(0, Math.min(CANVAS_W, x)) * 10) / 10,
      Math.round(Math.max(0, Math.min(CANVAS_H, y)) * 10) / 10,
    ];
  }

  _flushPoints(isStart = false) {
    if (!this.pendingPoints.length || !this.currentStrokeId) return;
    const batch = this.pendingPoints.splice(0, this.pendingPoints.length);
    this.onEmit({
      type: "draw_stroke",
      strokeId: this.currentStrokeId,
      tool: this.tool === "eraser" ? "eraser" : "pen",
      color: this.tool === "eraser" ? "#ffffff" : this.color,
      size: this.size,
      points: batch,
      isStart,
    });
  }

  _finishPointer() {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this._flushPoints(false);
    this.activePointerId = null;
    this.currentStrokeId = null;
    this.lastLivePoints = [];
  }

  _bindEvents() {
    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.canDraw) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();

      if (this.tool === "pan" && this.zoom > 1) {
        this.isPanning = true;
        this.activePointerId = e.pointerId;
        this.panStart = { x: e.clientX - this.panX, y: e.clientY - this.panY };
        this.canvas.style.cursor = "grabbing";
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
        return;
      }

      const pt = this._toCanvasCoords(e);
      if (this.tool === "eyedropper") {
        const px = Math.max(0, Math.min(CANVAS_W - 1, Math.floor(pt[0])));
        const py = Math.max(0, Math.min(CANVAS_H - 1, Math.floor(pt[1])));
        const pix = this.ctx.getImageData(px, py, 1, 1).data;
        const hex = `#${[pix[0], pix[1], pix[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
        this.color = hex;
        this.tool = "pen";
        if (this.onColorPicked) this.onColorPicked(hex);
        return;
      }
      if (this.tool === "fill") {
        const strokeId = `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const changed = applyFloodFill(this.ctx, pt[0], pt[1], this.color);
        if (changed) {
          this.localActions.push({
            kind: "fill",
            strokeId,
            x: Math.floor(pt[0]),
            y: Math.floor(pt[1]),
            color: this.color,
          });
          this.onEmit({
            type: "draw_fill",
            strokeId,
            x: Math.floor(pt[0]),
            y: Math.floor(pt[1]),
            color: this.color,
          });
        }
        return;
      }

      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (_) {}

      this.activePointerId = e.pointerId;
      this.currentStrokeId = `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const strokeObj = {
        kind: "stroke",
        strokeId: this.currentStrokeId,
        tool: this.tool === "eraser" ? "eraser" : "pen",
        color: this.tool === "eraser" ? "#ffffff" : this.color,
        size: this.size,
        points: [pt],
      };
      this.localActions.push(strokeObj);
      this.lastLivePoints = [pt];
      this.pendingPoints = [pt];
      drawStrokeSegment(this.ctx, strokeObj);

      this._flushPoints(true);
      if (this.flushTimer) clearInterval(this.flushTimer);
      this.flushTimer = setInterval(() => this._flushPoints(false), 18);
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.canDraw || e.pointerId !== this.activePointerId) return;
      e.preventDefault();
      if (this.isPanning && this.panStart) {
        const limit = 220;
        this.panX = Math.max(-limit, Math.min(limit, e.clientX - this.panStart.x));
        this.panY = Math.max(-limit, Math.min(limit, e.clientY - this.panStart.y));
        this._applyTransform();
        return;
      }
      const pt = this._toCanvasCoords(e);
      const prev = this.lastLivePoints[this.lastLivePoints.length - 1];
      if (prev && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 1.5) return;

      const currentAction = this.localActions[this.localActions.length - 1];
      if (currentAction && currentAction.strokeId === this.currentStrokeId) {
        currentAction.points.push(pt);
      }
      const segmentTail = this.lastLivePoints.slice(-2);
      drawStrokeSegment(this.ctx, {
        tool: this.tool === "eraser" ? "eraser" : "pen",
        color: this.tool === "eraser" ? "#ffffff" : this.color,
        size: this.size,
        points: [...segmentTail, pt],
      });
      this.lastLivePoints.push(pt);
      if (this.lastLivePoints.length > 4) {
        this.lastLivePoints = this.lastLivePoints.slice(-4);
      }
      this.pendingPoints.push(pt);
    });

    const endHandler = (e) => {
      if (e.pointerId !== this.activePointerId) return;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch (_) {}
      if (this.isPanning) {
        this.isPanning = false;
        this.panStart = null;
        this.activePointerId = null;
        this.canvas.style.cursor = this.tool === "pan" ? "grab" : "crosshair";
        return;
      }
      const sid = this.currentStrokeId;
      this._finishPointer();
      this._scheduleVanish(sid);
    };
    this.canvas.addEventListener("pointerup", endHandler);
    this.canvas.addEventListener("pointercancel", endHandler);
  }
}
