import { AVATAR_IDS, AVATAR_META, pickRandomAvatar, renderAvatarSvg, renderFrigaLogo } from "./avatars.js";
import { animateActionsToCanvas, DrawingBoard, exportCanvasReel, PALETTE_COLORS, renderActionsToCanvas } from "./canvas.js";
import { launchConfetti } from "./confetti.js";
import {
  getActiveModifiersList,
  renderBlitzQuizStage,
  renderGameLobbySettings,
  renderHiddenMoleStage,
  renderInkSpecialStage,
  renderSignalGridStage,
  renderThatsOddStage,
} from "./games_ui.js";
import { generateQrSvg } from "./qr.js";
import { sound } from "./sound.js";
import { applyWatermark } from "./watermarks.js";

const GAME_META = {
  ink_rush: { name: "Sketch Roulette", badge: "🎨 Sketch Roulette", minPlayers: 2, setupTitle: "Sketch Roulette Lobby", chatHint: "Type your guess here..." },
  thats_odd: { name: "That's Odd", badge: "⚡ That's Odd", minPlayers: 2, setupTitle: "That's Odd Lobby", chatHint: "Table banter..." },
  hidden_mole: { name: "House of Decoy", badge: "🕵️ House of Decoy", minPlayers: 3, setupTitle: "House of Decoy Lobby", chatHint: "Table debate (word auto-hidden)..." },
  signal_grid: { name: "Blind Matrix", badge: "📡 Blind Matrix", minPlayers: 2, setupTitle: "Blind Matrix Lobby", chatHint: "Squad chat..." },
  blitz_quiz: { name: "Blitz Gambit", badge: "🧠 Blitz Gambit", minPlayers: 2, setupTitle: "Blitz Gambit Lobby", chatHint: "Quiz banter..." },
};

const QUICK_PHRASES = ["So close! 😱", "Genius! 🧠", "Haha 😂", "Plot twist! 🤯", "No way! 🙅", "Hurry! ⏰"];
const ALBUM_STORAGE_KEY = "friga_album";
const ALBUM_ROOM_KEY = "friga_album_room";
const HOSTED_ROOM_KEY = "friga_hosted_rooms";
let _hostPromptTick = null;
let _albumCleanupTimer = null;

function readHostedRooms() {
  try {
    const raw = JSON.parse(localStorage.getItem(HOSTED_ROOM_KEY) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch (_) {
    return {};
  }
}

function readHostedRoom(gameId) {
  if (!gameId) return null;
  const entry = readHostedRooms()[gameId];
  return entry && entry.roomCode && entry.token ? entry : null;
}

function saveHostedRoom(gameId, entry, matchRoomCode = "") {
  try {
    const map = readHostedRooms();
    if (entry && gameId) {
      map[gameId] = entry;
    } else {
      if (gameId && map[gameId] && (!matchRoomCode || map[gameId].roomCode === matchRoomCode)) {
        delete map[gameId];
      }
      if (matchRoomCode) {
        Object.keys(map).forEach((gid) => {
          if (map[gid]?.roomCode === matchRoomCode) delete map[gid];
        });
      }
    }
    localStorage.setItem(HOSTED_ROOM_KEY, JSON.stringify(map));
  } catch (_) {}
}

async function fetchRoomStatus(code, token) {
  try {
    const r = await fetch(`/api/room_status?code=${encodeURIComponent(code)}`, {
      headers: token ? { "X-Friga-Token": token } : {},
      cache: "no-store",
    });
    return r.ok ? await r.json() : null;
  } catch (_) {
    return null;
  }
}

function openHostPromptModal({ variant, roomCode, gameName, secondsLeft, onEnterOld, onSecondary }) {
  const modal = $("modal-host-prompt");
  if (!modal) return;
  clearInterval(_hostPromptTick);
  const isJoin = variant === "join_as_host";
  let secs = Math.max(0, Number(secondsLeft) || 0);
  const syncBody = () => {
    $("host-prompt-body").textContent = secs > 0
      ? `You left ${gameName} (Room ${roomCode}). It stays open for ${secs}s before closing automatically.`
      : `You left ${gameName} (Room ${roomCode}). Its return window is nearly up!`;
  };
  $("host-prompt-title").textContent = isJoin ? `Enter Hosted Room ${roomCode}?` : `Old ${gameName} Room Open`;
  syncBody();
  _hostPromptTick = setInterval(() => {
    secs = Math.max(0, secs - 1);
    syncBody();
    if (secs <= 0) clearInterval(_hostPromptTick);
  }, 1000);
  const enterBtn = $("btn-enter-old-game");
  enterBtn.textContent = `Enter Old Game (${roomCode})`;
  const secBtn = $("btn-host-prompt-secondary");
  secBtn.textContent = isJoin ? "Cancel" : "Create a New Game";
  const closeModal = () => {
    clearInterval(_hostPromptTick);
    modal.classList.add("hidden");
  };
  enterBtn.onclick = () => { closeModal(); onEnterOld(); };
  secBtn.onclick = () => { closeModal(); onSecondary(); };
  $("btn-close-host-prompt").onclick = closeModal;
  modal.classList.remove("hidden");
}

async function handleCreateRoomRequest() {
  const curGame = state.selectedHomeGame || "ink_rush";
  const hosted = readHostedRoom(curGame);
  if (hosted && hosted.roomCode && hosted.token) {
    const info = await fetchRoomStatus(hosted.roomCode, hosted.token);
    if (info && info.exists && info.isHostSeat && !info.hostConnected && info.secondsLeft > 0) {
      openHostPromptModal({
        variant: "host_same_game",
        roomCode: info.roomCode,
        gameName: info.gameName || "Your Game",
        secondsLeft: info.secondsLeft,
        onEnterOld: () => connectAndJoin({ create: false, reconnectRoom: info.roomCode }),
        onSecondary: () => {
          localStorage.removeItem(getTokenKey(info.roomCode));
          saveHostedRoom(curGame, null, info.roomCode);
          clearPreviousRoomState({ clearAlbum: true, clearedCode: info.roomCode });
          connectAndJoin({ create: true });
        },
      });
      return;
    }
    localStorage.removeItem(getTokenKey(hosted.roomCode));
    saveHostedRoom(curGame, null, hosted.roomCode);
  }
  connectAndJoin({ create: true });
}

async function handleJoinRoomRequest({ audience = false } = {}) {
  const code = $("input-room-code").value.trim().toUpperCase();
  if (!audience && code.length >= 3) {
    const tok = localStorage.getItem(getTokenKey(code)) || "";
    if (tok) {
      const info = await fetchRoomStatus(code, tok);
      if (info && info.exists && info.isHostSeat && !info.hostConnected && info.secondsLeft > 0) {
        openHostPromptModal({
          variant: "join_as_host",
          roomCode: info.roomCode,
          gameName: info.gameName || "Hosted Game",
          secondsLeft: info.secondsLeft,
          onEnterOld: () => connectAndJoin({ create: false, reconnectRoom: info.roomCode }),
          onSecondary: () => {},
        });
        return;
      }
    }
  }
  connectAndJoin({ create: false, audience });
}

const state = {
  ws: null,
  connected: false,
  roomCode: "",
  youId: "",
  playerToken: "",
  isSpectator: false,
  isAudience: false,
  paused: false,
  gameId: "ink_rush",
  selectedHomeGame: "ink_rush",
  players: [],
  settings: {},
  packCatalog: [],
  oddCategories: [],
  game: {},
  secretWord: "",
  lastInkTurnKey: "",
  lastMoleSpeakerId: "",
  lastSpokenKey: "",
  wakeLock: null,
  lanOrigin: window.location.origin,
  manualLeave: false,
  reconnectTimer: null,
  closeGuessTimer: null,
  selectedAvatar: AVATAR_IDS.includes(localStorage.getItem("friga_avatar"))
    ? localStorage.getItem("friga_avatar")
    : pickRandomAvatar(),
  theme: localStorage.getItem("friga_theme") || "light",
};

function haptic(pattern = 12) {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch (_) {}
  }
}

const $ = (id) => document.getElementById(id);

const views = {
  home: $("view-home"),
  lobby: $("view-lobby"),
  arena: $("view-arena"),
  podium: $("view-podium"),
};

let board = null;

function applyTheme(theme) {
  state.theme = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", state.theme);
  localStorage.setItem("friga_theme", state.theme);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", state.theme === "dark" ? "#040406" : "#f5f7ff");
  }
  $("btn-theme-home").textContent = state.theme === "dark" ? "☀️ Light" : "🌙 Dark";
  $("btn-theme-lobby").textContent = state.theme === "dark" ? "☀️" : "🌙";
  $("btn-theme-arena").textContent = state.theme === "dark" ? "☀️" : "🌙";
}

function showView(name) {
  Object.entries(views).forEach(([k, el]) => {
    el.classList.toggle("active", k === name);
  });
  const activeGame = name === "home" ? (state.selectedHomeGame || "hub") : (state.gameId || "hub");
  document.documentElement.setAttribute("data-game", activeGame);
  document.documentElement.setAttribute("data-tv", state.isSpectator && name !== "home" ? "true" : "false");
  applyWatermark(activeGame);
  if (name === "lobby" || name === "arena") {
    acquireWakeLock();
  } else {
    releaseWakeLock();
  }
}

async function acquireWakeLock() {
  try {
    if ("wakeLock" in navigator && !state.wakeLock) {
      state.wakeLock = await navigator.wakeLock.request("screen");
      state.wakeLock.addEventListener("release", () => {
        state.wakeLock = null;
      });
    }
  } catch (_) {}
}

function releaseWakeLock() {
  try {
    if (state.wakeLock) {
      state.wakeLock.release();
      state.wakeLock = null;
    }
  } catch (_) {}
}

function initViewportSizing() {
  let baseVw = window.innerWidth || 1024;
  let baseVh = window.innerHeight || 768;
  let kbBlurTimer = null;

  const isTextInput = (el) => {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    if (tag === "TEXTAREA") return !el.readOnly && !el.disabled;
    if (tag === "INPUT") {
      const type = (el.type || "text").toLowerCase();
      return !["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "hidden"].includes(type) && !el.readOnly && !el.disabled;
    }
    return false;
  };

  const syncViewport = () => {
    const vw = window.innerWidth || 1024;
    const vh = window.visualViewport ? window.visualViewport.height : (window.innerHeight || 768);
    if (vh) document.documentElement.style.setProperty("--app-vh", `${Math.round(vh)}px`);

    if (Math.abs(vw - baseVw) > 60 || vh > baseVh) {
      baseVw = vw;
      baseVh = Math.max(vh, window.innerHeight || vh);
    }
    const minDim = Math.min(baseVw, baseVh);
    const ratio = baseVw / Math.max(1, baseVh);
    let device = "desktop";
    if (baseVh <= 540 && ratio > 1.25) device = "phone-land";
    else if (baseVw <= 390) device = "phone-sm";
    else if (baseVw <= 679) device = "phone";
    else if (baseVw <= 1024 && ratio <= 1.05) device = "tablet-port";
    else if (baseVw <= 1180) device = "tablet-land";
    document.documentElement.setAttribute("data-device", device);

    // Ratio & dimension adaptive root font size anchored to baseline viewport
    const basePx = Math.max(13.2, Math.min(17.5, 11.4 + (minDim * 0.0042) + (ratio > 1.3 ? 0.6 : 0)));
    document.documentElement.style.setProperty("--fluid-font", `${basePx.toFixed(2)}px`);

    if (document.documentElement.hasAttribute("data-kb") && views.arena?.classList.contains("active")) {
      window.scrollTo(0, 0);
    }

    const accAv = $("acc-avatars");
    if (accAv && !accAv.dataset.userToggled) {
      accAv.open = vw > 640;
    }
  };
  syncViewport();
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncViewport);
    window.visualViewport.addEventListener("scroll", syncViewport);
  }
  if (typeof window.addEventListener === "function") {
    window.addEventListener("resize", syncViewport);
  }
  if (typeof document.addEventListener === "function") {
    document.addEventListener("focusin", (e) => {
      const target = e.target;
      if (!isTextInput(target)) return;
      clearTimeout(kbBlurTimer);
      const inArena = Boolean(views.arena?.classList.contains("active"));
      const kbKind = target.id === "arena-chat-input" ? "chat" : inArena ? "stage" : "form";
      document.documentElement.setAttribute("data-kb", kbKind);
      if (document.body) document.body.classList.add("kb-open");
      syncViewport();
      [140, 320].forEach((ms) => {
        setTimeout(() => {
          if (document.activeElement !== target) return;
          if (kbKind !== "chat" && typeof target.scrollIntoView === "function") {
            target.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }
          if (kbKind === "chat" || kbKind === "stage") window.scrollTo(0, 0);
        }, ms);
      });
    });
    document.addEventListener("focusout", () => {
      clearTimeout(kbBlurTimer);
      kbBlurTimer = setTimeout(() => {
        if (!isTextInput(document.activeElement)) {
          document.documentElement.removeAttribute("data-kb");
          if (document.body) document.body.classList.remove("kb-open");
          syncViewport();
        }
      }, 90);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && state.roomCode) {
        acquireWakeLock();
      }
    });
  }
}

function toast(text) {
  const container = $("toast-container");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = text;
  container.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function getTokenKey(roomCode) {
  return `friga_token_${roomCode.toUpperCase()}`;
}

function getSiteUrl() {
  const isLocalHost =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  return isLocalHost && state.lanOrigin ? state.lanOrigin : window.location.origin;
}

function getShareUrl(roomCode) {
  const base = getSiteUrl();
  return `${base}/?room=${encodeURIComponent(roomCode)}`;
}

function setLoadingOverlay(text) {
  const ov = $("loading-overlay");
  const tx = $("loading-overlay-text");
  if (!ov || !tx) return;
  if (text) {
    tx.textContent = text;
    ov.classList.remove("hidden");
  } else {
    ov.classList.add("hidden");
  }
}

function updateMuteButtons() {
  const icon = sound.muted || sound.volume <= 0.01 ? "🔇" : "🔊";
  $("btn-sound-home").textContent = icon;
  $("btn-mute-lobby").textContent = icon;
  $("btn-mute-arena").textContent = icon;
  $("chk-sound-mute").checked = sound.muted;
  const pct = Math.round(sound.volume * 100);
  $("range-sound-vol").value = String(pct);
  $("sound-vol-val").textContent = `${pct}%`;
  $("select-sound-pack").value = sound.pack;
  $("chk-ui-clicks").checked = sound.uiClicks;
  const chkVoice = $("chk-voice-prompts");
  if (chkVoice) chkVoice.checked = sound.speechEnabled;
}

function renderHomeAlbum() {
  const acc = $("acc-album");
  const grid = $("home-album-grid");
  const cntEl = $("home-album-count");
  const clrBtn = $("btn-clear-album");
  if (!acc || !grid) return;

  let items = [];
  try {
    items = JSON.parse(localStorage.getItem(ALBUM_STORAGE_KEY) || "[]");
    if (!Array.isArray(items)) items = [];
  } catch (_) {
    items = [];
  }

  acc.classList.toggle("hidden", items.length === 0);
  if (cntEl) cntEl.textContent = String(items.length);
  if (clrBtn) clrBtn.classList.toggle("hidden", items.length === 0);
  grid.innerHTML = "";

  items.forEach((it) => {
    const card = document.createElement("div");
    card.className = "album-thumb";
    const img = document.createElement("img");
    img.src = it.dataUrl;
    img.alt = it.word || "Sketch";
    const cap = document.createElement("span");
    cap.textContent = `${(it.word || "Art").toUpperCase()} • ${it.drawerName || ""}`;
    card.append(img, cap);
    grid.appendChild(card);
  });
}

function clearPreviousRoomState({ clearAlbum = false, clearedCode = "" } = {}) {
  state.players = [];
  state.game = {};
  state.secretWord = "";
  state.lastInkTurnKey = "";
  state.lastMoleSpeakerId = "";
  state.lastSpokenKey = "";
  if ($("lobby-chat-log")) $("lobby-chat-log").innerHTML = "";
  if ($("arena-chat-log")) $("arena-chat-log").innerHTML = "";
  if ($("podium-cards")) $("podium-cards").innerHTML = "";
  if ($("podium-awards")) $("podium-awards").innerHTML = "";
  if ($("podium-full-list")) $("podium-full-list").innerHTML = "";
  if ($("gallery-grid")) $("gallery-grid").innerHTML = "";
  if ($("awards-section")) $("awards-section").classList.add("hidden");
  if ($("gallery-section")) $("gallery-section").classList.add("hidden");
  if (board) board.clearLocal();
  if (clearAlbum) {
    localStorage.removeItem(ALBUM_STORAGE_KEY);
    localStorage.removeItem(ALBUM_ROOM_KEY);
    renderHomeAlbum();
  }
  if (clearedCode && $("input-room-code")) {
    if ($("input-room-code").value.trim().toUpperCase() === clearedCode) {
      $("input-room-code").value = "";
    }
  }
}

async function scheduleClosedRoomAlbumCleanup() {
  clearTimeout(_albumCleanupTimer);
  if (state.roomCode) return;
  const albumRoom = (localStorage.getItem(ALBUM_ROOM_KEY) || "").trim().toUpperCase();
  if (!albumRoom) return;
  const tok = localStorage.getItem(getTokenKey(albumRoom)) || "";
  const info = await fetchRoomStatus(albumRoom, tok);
  if (!info || state.roomCode) return;
  if (!info.exists) {
    clearPreviousRoomState({ clearAlbum: true, clearedCode: albumRoom });
    localStorage.removeItem(getTokenKey(albumRoom));
    saveHostedRoom(null, null, albumRoom);
  } else if (info.secondsLeft > 0) {
    _albumCleanupTimer = setTimeout(scheduleClosedRoomAlbumCleanup, (info.secondsLeft + 1) * 1000);
  }
}

function saveToLocalAlbum(gallery) {
  if (!Array.isArray(gallery) || gallery.length === 0) return;
  try {
    const code = state.roomCode || "";
    const prevRoom = localStorage.getItem(ALBUM_ROOM_KEY) || "";
    let existing = code && prevRoom === code ? JSON.parse(localStorage.getItem(ALBUM_STORAGE_KEY) || "[]") : [];
    if (!Array.isArray(existing)) existing = [];
    const cvs = document.createElement("canvas");
    cvs.width = 900;
    cvs.height = 600;
    gallery.slice(-4).forEach((item) => {
      if (!item || !item.actions || item.actions.length === 0) return;
      renderActionsToCanvas(cvs, item.actions);
      existing.unshift({
        word: item.word || "Sketch",
        drawerName: item.drawerName || "Player",
        dataUrl: cvs.toDataURL("image/png"),
      });
    });
    localStorage.setItem(ALBUM_STORAGE_KEY, JSON.stringify(existing.slice(0, 12)));
    if (code) localStorage.setItem(ALBUM_ROOM_KEY, code);
    renderHomeAlbum();
  } catch (_) {}
}

function sendWs(payload) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(payload));
  }
}

async function fetchServerInfo() {
  try {
    const res = await fetch("/api/info");
    if (res.ok) {
      const info = await res.json();
      if (info.lanOrigin) state.lanOrigin = info.lanOrigin;
    }
  } catch (_) {}
}

function leaveCurrentRoomToHome() {
  const curCode = state.roomCode;
  const you = getYou();
  const gid = state.gameId || state.selectedHomeGame;
  if (you && you.isHost && curCode) {
    const tok = localStorage.getItem(getTokenKey(curCode)) || "";
    if (tok) saveHostedRoom(gid, { roomCode: curCode, gameId: gid, token: tok });
  } else if (curCode) {
    localStorage.removeItem(getTokenKey(curCode));
    saveHostedRoom(gid, null, curCode);
  }
  state.manualLeave = true;
  state.isSpectator = false;
  state.isAudience = false;
  state.paused = false;
  if (state.roomCode) sendWs({ type: "leave_room" });
  state.roomCode = "";
  if (state.ws) try { state.ws.close(); } catch (_) {}
  const isHostLeave = Boolean(you && you.isHost);
  clearPreviousRoomState({ clearAlbum: !isHostLeave, clearedCode: !isHostLeave ? curCode : "" });
  const url = new URL(window.location.href);
  url.searchParams.delete("room");
  url.searchParams.delete("mode");
  window.history.replaceState({}, "", url.toString());
  showView("home");
  if (isHostLeave) scheduleClosedRoomAlbumCleanup();
}

function initLogosAndTheme() {
  const goHome = () => {
    if (state.roomCode) leaveCurrentRoomToHome();
    else showView("home");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  $("home-logo-slot").innerHTML = renderFrigaLogo(false);
  $("lobby-logo-slot").innerHTML = renderFrigaLogo(true);
  $("home-logo-slot").addEventListener("click", goHome);
  $("lobby-logo-slot").addEventListener("click", goHome);
  applyTheme(state.theme);

  const toggle = () => applyTheme(state.theme === "light" ? "dark" : "light");
  $("btn-theme-home").addEventListener("click", toggle);
  $("btn-theme-lobby").addEventListener("click", toggle);
  $("btn-theme-arena").addEventListener("click", toggle);
}

function initHome() {
  const nameInput = $("input-name");
  nameInput.value = localStorage.getItem("friga_name") || "";

  const updateHeroPreview = () => {
    const hero = $("home-avatar-preview");
    const meta = AVATAR_META[state.selectedAvatar] || { bg: "#eef2ff" };
    hero.style.background = meta.bg;
    hero.innerHTML = renderAvatarSvg(state.selectedAvatar, "is-active");
  };

  const avatarGrid = $("avatar-grid");
  avatarGrid.innerHTML = "";
  AVATAR_IDS.forEach((avId) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `avatar-chip${avId === state.selectedAvatar ? " selected" : ""}`;
    btn.title = AVATAR_META[avId]?.label || avId;
    btn.innerHTML = renderAvatarSvg(avId);
    btn.addEventListener("click", () => {
      state.selectedAvatar = avId;
      localStorage.setItem("friga_avatar", avId);
      updateHeroPreview();
      avatarGrid.querySelectorAll(".avatar-chip").forEach((c) => c.classList.remove("selected"));
      btn.classList.add("selected");
      sound.playSelect();
    });
    avatarGrid.appendChild(btn);
  });
  updateHeroPreview();

  const accAv = $("acc-avatars");
  if (accAv) {
    accAv.addEventListener("toggle", () => { accAv.dataset.userToggled = "1"; });
  }

  // Game picker cards
  document.querySelectorAll("#home-game-selector .game-option").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedHomeGame = card.dataset.game || "ink_rush";
      document.querySelectorAll("#home-game-selector .game-option").forEach((c) => {
        c.classList.toggle("selected", c === card);
      });
      document.documentElement.setAttribute("data-game", state.selectedHomeGame);
      applyWatermark(state.selectedHomeGame);
      sound.playSelect();
    });
  });

  const params = new URLSearchParams(window.location.search);
  const roomFromUrl = (params.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const modeFromUrl = params.get("mode") || "";
  if (roomFromUrl) {
    $("input-room-code").value = roomFromUrl;
    $("acc-join").open = true;
    if (modeFromUrl === "tv") {
      setTimeout(() => connectAndJoin({ create: false, spectator: true, reconnectRoom: roomFromUrl }), 50);
    } else if (modeFromUrl === "audience") {
      setTimeout(() => connectAndJoin({ create: false, audience: true, reconnectRoom: roomFromUrl }), 50);
    }
  }

  $("btn-create-room").addEventListener("click", handleCreateRoomRequest);
  $("btn-join-room").addEventListener("click", () => handleJoinRoomRequest({ audience: false }));
  const audBtn = $("btn-join-audience");
  if (audBtn) audBtn.addEventListener("click", () => handleJoinRoomRequest({ audience: true }));
  const clrAlbumBtn = $("btn-clear-album");
  if (clrAlbumBtn) {
    clrAlbumBtn.addEventListener("click", () => {
      localStorage.removeItem(ALBUM_STORAGE_KEY);
      localStorage.removeItem(ALBUM_ROOM_KEY);
      renderHomeAlbum();
      toast("Saved album cleared");
    });
  }
  renderHomeAlbum();
  scheduleClosedRoomAlbumCleanup();
  $("input-room-code").addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleJoinRoomRequest({ audience: false });
  });
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const joinOpen = $("acc-join")?.open;
      const hasCode = $("input-room-code").value.trim().length >= 3;
      if (joinOpen && hasCode) handleJoinRoomRequest({ audience: false });
      else handleCreateRoomRequest();
    }
  });
}

function connectAndJoin({ create, spectator = false, audience = false, reconnectRoom = "" }) {
  const errEl = $("home-error");
  errEl.classList.add("hidden");

  const name = $("input-name").value.trim();
  if (name) {
    localStorage.setItem("friga_name", name);
  } else {
    localStorage.removeItem("friga_name");
  }
  localStorage.setItem("friga_avatar", state.selectedAvatar);

  const code = (reconnectRoom || $("input-room-code").value).trim().toUpperCase();
  if (!create && code.length < 3) {
    errEl.textContent = "Enter the 4-character room code from your friend.";
    errEl.classList.remove("hidden");
    return;
  }

  if (state.ws) {
    state.manualLeave = true;
    try { state.ws.close(); } catch (_) {}
  }
  state.manualLeave = false;

  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  setLoadingOverlay(create ? "Creating game room..." : `Joining room ${code}...`);
  const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
  state.ws = ws;

  let keepaliveTimer = null;
  ws.addEventListener("open", () => {
    state.connected = true;
    const recBanner = $("reconnect-banner");
    if (recBanner) recBanner.classList.add("hidden");
    const savedToken = !create && !spectator && !audience && code ? localStorage.getItem(getTokenKey(code)) || "" : "";
    sendWs({
      type: "join_room",
      create,
      spectator,
      audience,
      roomCode: code,
      name,
      avatar: state.selectedAvatar,
      token: savedToken,
      gameId: state.selectedHomeGame || "ink_rush",
    });
    clearInterval(keepaliveTimer);
    keepaliveTimer = setInterval(() => sendWs({ type: "ping" }), 20000);
  });

  ws.addEventListener("message", (evt) => {
    let msg;
    try {
      msg = JSON.parse(evt.data);
    } catch (_) {
      return;
    }
    handleServerMessage(msg);
  });

  ws.addEventListener("close", () => {
    state.connected = false;
    clearInterval(keepaliveTimer);
    if (!state.manualLeave && state.roomCode) {
      const recBanner = $("reconnect-banner");
      if (recBanner) recBanner.classList.remove("hidden");
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = setTimeout(() => {
        connectAndJoin({ create: false, spectator: state.isSpectator, audience: state.isAudience, reconnectRoom: state.roomCode });
      }, 1500);
    }
  });
}

function handleServerMessage(msg) {
  switch (msg.type) {
    case "join_error": {
      setLoadingOverlay("");
      const errMsg = msg.message || "Could not join room.";
      const errEl = $("home-error");
      errEl.textContent = errMsg;
      errEl.classList.remove("hidden");
      const failedCode = ($("input-room-code")?.value || state.roomCode || "").trim().toUpperCase();
      const missingRoom = errMsg.toLowerCase().includes("doesn't exist");
      if (missingRoom && failedCode) {
        localStorage.removeItem(getTokenKey(failedCode));
        saveHostedRoom(null, null, failedCode);
      }
      clearPreviousRoomState({ clearAlbum: missingRoom, clearedCode: missingRoom ? failedCode : "" });
      state.roomCode = "";
      state.manualLeave = true;
      showView("home");
      break;
    }
    case "session_joined": {
      if (!msg.reconnected) clearPreviousRoomState({ clearAlbum: true });
      state.roomCode = msg.roomCode;
      state.youId = msg.playerId;
      state.playerToken = msg.playerToken;
      state.isSpectator = Boolean(msg.isSpectator);
      state.isAudience = Boolean(msg.isAudience);
      if (!state.isSpectator && msg.playerToken) {
        localStorage.setItem(getTokenKey(msg.roomCode), msg.playerToken);
      }
      if (Array.isArray(msg.packCatalog)) state.packCatalog = msg.packCatalog;
      if (Array.isArray(msg.oddCategories)) state.oddCategories = msg.oddCategories;
      const url = new URL(window.location.href);
      url.searchParams.set("room", msg.roomCode);
      if (state.isSpectator) url.searchParams.set("mode", "tv");
      else if (state.isAudience) url.searchParams.set("mode", "audience");
      window.history.replaceState({}, "", url.toString());
      if (!msg.reconnected) sound.playJoin();
      break;
    }
    case "room_state": {
      setLoadingOverlay("");
      state.roomCode = msg.roomCode;
      state.youId = msg.youId;
      state.isSpectator = Boolean(msg.isSpectator);
      state.isAudience = Boolean(msg.isAudience);
      state.paused = Boolean(msg.paused);
      state.gameId = msg.gameId || (msg.game && msg.game.gameId) || "ink_rush";
      state.players = msg.players || [];
      state.settings = msg.settings || {};
      if (Array.isArray(msg.packCatalog)) state.packCatalog = msg.packCatalog;
      if (Array.isArray(msg.oddCategories)) state.oddCategories = msg.oddCategories;
      state.game = msg.game || {};
      const selfPlayer = state.players.find((p) => p.id === state.youId);
      if (selfPlayer && selfPlayer.isHost) {
        const tok = localStorage.getItem(getTokenKey(state.roomCode)) || "";
        if (tok) saveHostedRoom(state.gameId, { roomCode: state.roomCode, gameId: state.gameId, token: tok });
      } else {
        saveHostedRoom(state.gameId, null, state.roomCode);
      }
      renderState();
      break;
    }
    case "game_started": {
      sound.playStart();
      $("arena-chat-log").innerHTML = "";
      board.clearLocal();
      break;
    }
    case "word_choices": {
      renderWordChoiceOverlay(msg.choices || [], msg.timeLeft || 12);
      break;
    }
    case "secret_word": {
      state.secretWord = msg.word || "";
      renderHudWord();
      break;
    }
    case "hint_update": {
      if (state.game) {
        state.game.maskedWord = msg.maskedWord;
        renderHudWord();
      }
      break;
    }
    case "timer_tick": {
      if (state.game) {
        state.game.timeLeft = msg.timeLeft;
        renderTimer();
        const activeTickPhase = [
          "drawing",
          "knockoff_draw",
          "knockoff_vote",
          "relay_draw",
          "relay_guess",
          "answering",
          "voting",
          "clue_turn",
          "discussion",
          "mole_vote",
          "question",
          "playing",
        ].includes(state.game.phase);
        if (activeTickPhase && !state.paused && msg.timeLeft > 0 && msg.timeLeft <= 10) {
          sound.playTick(msg.timeLeft);
        }
      }
      break;
    }
    case "draw_stroke": {
      board.applyRemoteStroke(msg);
      break;
    }
    case "draw_fill": {
      board.applyRemoteFill(msg);
      break;
    }
    case "draw_clear": {
      board.clearLocal();
      break;
    }
    case "canvas_replay": {
      board.replay(msg.actions || []);
      break;
    }
    case "chat_message": {
      appendChatMessage(msg);
      break;
    }
    case "player_guessed": {
      const isSelf = msg.playerId === state.youId;
      sound.playGuessed(isSelf);
      if (isSelf) {
        haptic(28);
        launchConfetti(32);
      }
      appendSystemChat(
        `✅ ${msg.playerName} guessed the word! (+${msg.points} pts)`,
        "guessed"
      );
      break;
    }
    case "close_guess": {
      sound.playClose();
      const banner = $("close-guess-banner");
      banner.textContent = `⚡ "${msg.guess}" is super close!`;
      banner.classList.remove("hidden");
      clearTimeout(state.closeGuessTimer);
      state.closeGuessTimer = setTimeout(() => banner.classList.add("hidden"), 2800);
      break;
    }
    case "system_notice": {
      appendSystemChat(msg.message, "system");
      break;
    }
    case "reaction": {
      spawnFloatingReaction(msg.emoji);
      break;
    }
    case "turn_ended": {
      sound.playTurnEnd();
      state.secretWord = msg.word || "";
      renderTurnEndOverlay(msg);
      break;
    }
    case "match_finished": {
      sound.playVictory();
      haptic([24, 40, 24]);
      launchConfetti(85);
      saveToLocalAlbum(msg.gallery || []);
      renderPodium(msg.rankings || [], msg.gallery || [], msg.awards || []);
      break;
    }
    case "kicked": {
      const ended = state.roomCode;
      if (ended) {
        saveHostedRoom(null, null, ended);
        localStorage.removeItem(getTokenKey(ended));
      }
      setLoadingOverlay("");
      state.manualLeave = true;
      state.roomCode = "";
      clearPreviousRoomState({ clearAlbum: true, clearedCode: ended });
      const url = new URL(window.location.href);
      url.searchParams.delete("room");
      url.searchParams.delete("mode");
      window.history.replaceState({}, "", url.toString());
      const errEl = $("home-error");
      if (errEl) {
        errEl.textContent = msg.reason || "This game has ended.";
        errEl.classList.remove("hidden");
      }
      toast(msg.reason || "This game has ended.");
      showView("home");
      break;
    }
  }
}

function getYou() {
  return state.players.find((p) => p.id === state.youId) || null;
}

function renderState() {
  const phase = state.game.phase || "lobby";
  applyWatermark(state.gameId);

  if (phase === "lobby") {
    state.secretWord = "";
    showView("lobby");
    renderLobby();
    return;
  }
  if (phase === "podium") {
    showView("podium");
    const you = getYou();
    $("btn-play-again").classList.toggle("hidden", !(you && you.isHost));
    if (state.game.winReason) {
      $("podium-subtitle").textContent = state.game.winReason;
    } else {
      $("podium-subtitle").textContent = "";
    }
    return;
  }
  showView("arena");
  renderArena();
}

function createCritterAvatarBox(player, animClass = "") {
  const av = document.createElement("div");
  av.className = "player-avatar";
  const meta = AVATAR_META[player.avatar];
  av.style.background = meta ? meta.bg : `${player.color}33`;
  av.innerHTML = renderAvatarSvg(player.avatar, animClass);
  return av;
}

/* ================= LOBBY RENDERING ================= */
function renderLobby() {
  const you = getYou();
  const isHost = Boolean(you && you.isHost);
  const meta = GAME_META[state.gameId] || GAME_META.ink_rush;

  $("lobby-room-code").textContent = state.roomCode;
  $("lobby-player-count").textContent = String(state.players.length);
  $("lobby-game-badge").textContent = meta.badge;
  $("lobby-game-title").textContent = meta.setupTitle;
  $("lobby-min-note").textContent = `${meta.minPlayers}+ to start`;

  const lobbyMods = $("lobby-modifiers-bar");
  if (lobbyMods) {
    const mods = getActiveModifiersList(state);
    lobbyMods.innerHTML = "";
    mods.forEach((m) => {
      const span = document.createElement("span");
      span.className = "mod-pill";
      span.textContent = m;
      lobbyMods.appendChild(span);
    });
    lobbyMods.classList.toggle("hidden", mods.length === 0);
  }

  const nightCard = $("lobby-night-card");
  const nightList = $("lobby-night-list");
  if (nightCard && nightList) {
    const nightRanked = [...state.players]
      .filter((p) => (p.nightWins || 0) > 0 || (p.nightScore || 0) > 0)
      .sort((a, b) => (b.nightWins || 0) - (a.nightWins || 0) || (b.nightScore || 0) - (a.nightScore || 0));
    nightList.innerHTML = "";
    nightRanked.forEach((p) => {
      const row = document.createElement("div");
      row.className = "night-row";
      const nameSpan = document.createElement("span");
      nameSpan.textContent = p.name;
      const tallyStrong = document.createElement("strong");
      tallyStrong.textContent = `🏆 ${p.nightWins || 0} wins • ${p.nightScore || 0} pts`;
      row.append(nameSpan, tallyStrong);
      nightList.appendChild(row);
    });
    nightCard.classList.toggle("hidden", nightRanked.length === 0);
  }

  const list = $("lobby-players-list");
  list.innerHTML = "";
  state.players.forEach((p) => {
    const li = document.createElement("li");
    li.className = `player-row${p.connected ? "" : " disconnected"}`;

    const main = document.createElement("div");
    main.className = "player-main";
    main.appendChild(createCritterAvatarBox(p));

    const metaCol = document.createElement("div");
    metaCol.className = "player-meta";
    const nm = document.createElement("div");
    nm.className = "player-name";
    nm.textContent = `${p.name}${p.id === state.youId ? " (You)" : ""}`;
    const sub = document.createElement("div");
    sub.className = "player-sub";
    sub.textContent = p.isHost
      ? "👑 Host"
      : p.isAudience
        ? "🎟️ Crowd"
        : p.connected
          ? "Ready"
          : "Reconnecting...";
    metaCol.append(nm, sub);
    main.appendChild(metaCol);
    li.appendChild(main);

    if (isHost && p.id !== state.youId) {
      const actions = document.createElement("div");
      actions.className = "player-row-actions";
      if (p.connected && !p.isAudience) {
        const makeHost = document.createElement("button");
        makeHost.className = "btn btn-glass btn-xs";
        makeHost.title = `Transfer host to ${p.name}`;
        makeHost.textContent = "👑 Make Host";
        makeHost.addEventListener("click", () => sendWs({ type: "transfer_host", targetId: p.id }));
        actions.appendChild(makeHost);
      }
      const kick = document.createElement("button");
      kick.className = "btn btn-ghost btn-xs";
      kick.textContent = "Remove";
      kick.addEventListener("click", () => sendWs({ type: "kick_player", targetId: p.id }));
      actions.appendChild(kick);
      li.appendChild(actions);
    }
    list.appendChild(li);
  });

  $("settings-role-note").textContent = isHost
    ? `Dedicated ${meta.name} room — customize rules below (exit to Hub to pick another game)`
    : `Dedicated ${meta.name} room — host controls the rules`;

  renderGameLobbySettings(
    $("dynamic-settings-container"),
    state,
    isHost,
    sendWs,
    sendSettingsUpdate
  );

  const startBtn = $("btn-start-game");
  const connectedCount = state.players.filter((p) => p.connected && !p.isAudience).length;
  startBtn.classList.toggle("hidden", !isHost);
  startBtn.textContent = `Start ${meta.name} →`;
  startBtn.disabled = connectedCount < meta.minPlayers;
  $("start-helper-text").textContent = isHost
    ? connectedCount < meta.minPlayers
      ? `Tap Invite & QR above so at least ${meta.minPlayers} players are in the room!`
      : `${connectedCount} friends ready — let's play ${meta.name}!`
    : `Waiting for host to start ${meta.name}...`;
}

function sendSettingsUpdate(patch) {
  sendWs({
    type: "update_settings",
    ...state.settings,
    ...patch,
  });
}

/* ================= ARENA RENDERING ================= */
function renderArena() {
  const g = state.game;
  const you = getYou();
  const gid = state.gameId || "ink_rush";
  const meta = GAME_META[gid] || GAME_META.ink_rush;
  $("arena-game-pill").textContent = meta.badge;

  if (gid === "signal_grid") {
    $("hud-round").textContent = g.coopMode ? "CO-OP" : "5×5";
  } else {
    $("hud-round").textContent = `R${g.currentRound || 1}/${g.totalRounds || 1}`;
  }
  $("hud-player-count").textContent = String(state.players.length);

  const tvPin = $("tv-pin-banner");
  if (tvPin) {
    tvPin.classList.toggle("hidden", !state.isSpectator);
    if (state.isSpectator && state.roomCode) {
      tvPin.textContent = `📺 JOIN ON YOUR PHONE: ${getShareUrl(state.roomCode)}  •  ROOM CODE: ${state.roomCode}`;
    }
  }

  const arenaMods = $("arena-modifiers-bar");
  if (arenaMods) {
    const mods = getActiveModifiersList(state);
    arenaMods.innerHTML = "";
    mods.forEach((m) => {
      const span = document.createElement("span");
      span.className = "mod-pill";
      span.textContent = m;
      arenaMods.appendChild(span);
    });
    arenaMods.classList.toggle("hidden", mods.length === 0);
  }

  const pauseBtn = $("btn-pause-toggle");
  const extendBtn = $("btn-extend-clock");
  const nextPhaseBtn = $("btn-next-phase");
  const showHostClock = Boolean(you && you.isHost && g.phase !== "lobby" && g.phase !== "podium");
  if (pauseBtn) {
    pauseBtn.classList.toggle("hidden", !showHostClock);
    pauseBtn.textContent = state.paused ? "▶️" : "⏸️";
  }
  if (extendBtn) {
    extendBtn.classList.toggle("hidden", !showHostClock);
  }
  if (nextPhaseBtn) {
    nextPhaseBtn.classList.toggle("hidden", !showHostClock);
  }

  renderTimer();
  renderHudWord();

  // Players Leaderboard
  const list = $("arena-players-list");
  list.innerHTML = "";
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  sorted.forEach((p, idx) => {
    const li = document.createElement("li");
    const isInkDrawer = gid === "ink_rush" && p.id === g.drawerId;
    const isMoleSpeaker = gid === "hidden_mole" && p.id === g.activeSpeakerId;
    const isActiveActor = isInkDrawer || isMoleSpeaker;
    const celebrating = Boolean(p.guessed);

    li.className = `player-row${p.guessed ? " is-guessed" : ""}${isActiveActor ? " is-drawer" : ""}${p.connected ? "" : " disconnected"}`;

    const main = document.createElement("div");
    main.className = "player-main";
    main.appendChild(
      createCritterAvatarBox(p, celebrating ? "is-celebrating" : isActiveActor ? "is-active" : "")
    );

    const meta = document.createElement("div");
    meta.className = "player-meta";
    const nm = document.createElement("div");
    nm.className = "player-name";
    nm.textContent = `#${idx + 1} ${p.isHost ? "👑 " : ""}${p.name}${p.id === state.youId ? " (You)" : ""}`;

    const sub = document.createElement("div");
    sub.className = "player-sub";
    if (!p.connected) {
      sub.textContent = "Reconnecting...";
    } else if (p.isAudience) {
      sub.textContent = "🎟️ Crowd";
    } else if (gid === "ink_rush") {
      sub.textContent = isInkDrawer ? "✏️ Drawing" : p.guessed ? "✅ Guessed" : "Guessing";
    } else if (gid === "thats_odd") {
      sub.textContent = p.guessed ? "✅ Answered" : "Thinking...";
    } else if (gid === "hidden_mole") {
      sub.textContent = isMoleSpeaker ? "🎤 Dropping Clue" : p.guessed ? "✅ Voted" : "Listening";
    } else if (gid === "signal_grid") {
      const team = (g.teams || {})[p.id] === "blue" ? "🔵" : "🔴";
      const role = (g.roles || {})[p.id] === "lead" ? "Lead" : "Operative";
      sub.textContent = `${team} ${role}`;
    } else if (gid === "blitz_quiz") {
      sub.textContent = p.guessed ? "✅ Locked" : "Thinking...";
    }
    if ((p.streak || 0) >= 2 && !p.isAudience) {
      sub.textContent += ` • 🔥${p.streak}x`;
    }
    meta.append(nm, sub);
    main.appendChild(meta);

    const scoreCol = document.createElement("div");
    scoreCol.className = "player-score-col";
    const sc = document.createElement("div");
    sc.className = "player-score";
    sc.textContent = `${p.score}`;
    scoreCol.appendChild(sc);
    if (p.roundPoints > 0) {
      const delta = document.createElement("div");
      delta.className = "player-delta";
      delta.textContent = `+${p.roundPoints}`;
      scoreCol.appendChild(delta);
    }
    if (you && you.isHost && p.id !== state.youId && p.connected && !p.isAudience) {
      const hostBtn = document.createElement("button");
      hostBtn.className = "btn btn-ghost btn-xs";
      hostBtn.title = `Transfer host to ${p.name}`;
      hostBtn.textContent = "👑 Host";
      hostBtn.addEventListener("click", () => sendWs({ type: "transfer_host", targetId: p.id }));
      scoreCol.appendChild(hostBtn);
    }

    li.append(main, scoreCol);
    list.appendChild(li);
  });

  // Switch active stage container
  const isInk = gid === "ink_rush";
  $("ink-rush-stage").classList.toggle("hidden", !isInk);
  $("multi-game-stage").classList.toggle("hidden", isInk);
  $("btn-skip-turn").classList.toggle("hidden", !isInk);

  if (isInk) {
    const isKnockDraw = g.phase === "knockoff_draw";
    const isKnockVote = g.phase === "knockoff_vote";
    const isRelayDraw = g.phase === "relay_draw";
    const isRelayGuess = g.phase === "relay_guess";
    const isRelayReveal = g.phase === "relay_reveal";

    const isDrawer =
      !state.isSpectator &&
      !state.isAudience &&
      ((g.phase === "drawing" && g.drawerId === state.youId) ||
        (isKnockDraw && !g.knockoffSubmitted) ||
        (isRelayDraw && g.relayActiveId === state.youId));
    const canDrawNow = isDrawer && (g.phase === "drawing" || isKnockDraw || isRelayDraw);

    const canvasFrame = $("ink-canvas-frame");
    const specialStage = $("ink-special-stage");
    const knockBar = $("ink-knockoff-bar");
    const hideCanvasForSpecial =
      isKnockVote ||
      isRelayReveal ||
      (isRelayGuess && g.relayActiveId !== state.youId);

    if (canvasFrame) canvasFrame.classList.toggle("hidden", hideCanvasForSpecial);

    if (specialStage) {
      const rendered = renderInkSpecialStage(specialStage, state, sendWs);
      specialStage.classList.toggle("hidden", !rendered);
    }

    if (knockBar) {
      knockBar.innerHTML = "";
      if (isKnockDraw && !state.isSpectator && !state.isAudience) {
        knockBar.classList.remove("hidden");
        const msg = document.createElement("strong");
        msg.textContent = g.knockoffSubmitted
          ? "✅ Speed sketch locked! Waiting for friends..."
          : `⚡ Draw "${g.maskedWord || ""}" fast!`;
        knockBar.appendChild(msg);
        if (!g.knockoffSubmitted) {
          const submitBtn = document.createElement("button");
          submitBtn.type = "button";
          submitBtn.className = "btn btn-primary btn-sm";
          submitBtn.textContent = "🔒 Lock In Sketch";
          submitBtn.addEventListener("click", () => {
            haptic(18);
            sendWs({ type: "knockoff_submit", actions: board.localActions });
          });
          knockBar.appendChild(submitBtn);
        }
      } else if (isRelayDraw) {
        knockBar.classList.remove("hidden");
        if (!state.isSpectator && !state.isAudience && g.relayActiveId === state.youId) {
          const msg = document.createElement("strong");
          msg.textContent = `🔗 Draw "${g.relayWord || ""}" for the next player!`;
          const passBtn = document.createElement("button");
          passBtn.type = "button";
          passBtn.className = "btn btn-primary btn-sm";
          passBtn.textContent = "Pass Next →";
          passBtn.addEventListener("click", () => {
            haptic(18);
            sendWs({ type: "relay_submit" });
          });
          knockBar.append(msg, passBtn);
        } else {
          const actP = state.players.find((p) => p.id === g.relayActiveId);
          knockBar.textContent = `🔗 ${actP ? actP.name : "A player"} is secretly sketching the next Relay step...`;
        }
      } else {
        knockBar.classList.add("hidden");
      }
    }

    board.setVanishing(Boolean(g.vanishingInk));
    board.setCanDraw(canDrawNow);
    const quickDock = $("ink-quick-dock");
    if (quickDock) quickDock.classList.toggle("hidden", !canDrawNow);
    if (!canDrawNow) {
      const pop = $("drawer-popover");
      if (pop) pop.classList.add("hidden");
    }
    $("reaction-bar").classList.toggle("hidden", canDrawNow || state.isSpectator || isKnockVote || isRelayReveal);
    $("btn-skip-turn").classList.toggle("hidden", g.phase !== "drawing" && g.phase !== "choosing");

    const panBtn = $("btn-tool-pan");
    const zoomBtn = $("btn-zoom-canvas");
    if (panBtn) panBtn.classList.toggle("hidden", board.zoom <= 1);
    if (zoomBtn) zoomBtn.classList.toggle("zoom-active", board.zoom > 1);

    $("btn-skip-turn").textContent =
      you && (you.isHost || g.drawerId === state.youId)
        ? "⏭️ Skip"
        : `⏭️ Skip (${g.skipVotes || 0}/${g.skipNeeded || 2})`;

    const chatInput = $("arena-chat-input");
    if (state.isAudience) {
      chatInput.placeholder = "Crowd banter...";
    } else if (isDrawer && g.phase === "drawing") {
      chatInput.placeholder = "Chat (secret word auto-hidden)...";
    } else if (you && you.guessed) {
      chatInput.placeholder = "You guessed it! Chat with friends...";
    } else {
      chatInput.placeholder = "Type your guess here...";
    }

    const overlay = $("stage-overlay");
    if (g.phase === "choosing") {
      const turnKey = `${g.currentRound}:${g.drawerId}`;
      if (state.lastInkTurnKey !== turnKey) {
        state.lastInkTurnKey = turnKey;
        board.clearLocal();
      }
      if (g.drawerId !== state.youId || state.isSpectator || state.isAudience) {
        const drawer = state.players.find((p) => p.id === g.drawerId);
        const content = $("overlay-content");
        content.innerHTML = "";
        const av = document.createElement("div");
        av.style.width = "64px";
        av.style.height = "64px";
        av.style.margin = "0 auto";
        av.innerHTML = renderAvatarSvg(drawer ? drawer.avatar : "fox", "is-active");
        const h = document.createElement("h2");
        h.textContent = `${drawer ? drawer.name : "Drawer"} is picking a word...`;
        const p = document.createElement("p");
        p.className = "hint-sub";
        p.textContent = "Get ready to shout your guess fast!";
        content.append(av, h, p);
        overlay.classList.remove("hidden");
      }
    } else {
      if (isKnockDraw || isRelayDraw) {
        const turnKey = `${g.phase}:${g.currentRound}:${g.relayActiveId || ""}`;
        if (state.lastInkTurnKey !== turnKey) {
          state.lastInkTurnKey = turnKey;
          board.clearLocal();
        }
      }
      if (g.phase !== "turn_end") {
        overlay.classList.add("hidden");
      }
    }
  } else {
    board.setCanDraw(false);
    $("arena-chat-input").placeholder = meta.chatHint || "Room chat...";
    if (gid === "thats_odd") {
      if (g.phase === "answering" && g.prompt) {
        const key = `odd:${g.currentRound}:${g.prompt}`;
        if (state.lastSpokenKey !== key) {
          state.lastSpokenKey = key;
          sound.speakPrompt(g.prompt);
        }
      }
      renderThatsOddStage($("multi-game-stage"), state, sendWs);
    } else if (gid === "hidden_mole") {
      if (g.phase === "clue_turn" && g.activeSpeakerId === state.youId && state.lastMoleSpeakerId !== state.youId) {
        sound.playTurnAlert();
        haptic(20);
      }
      if (g.phase === "discussion") {
        const key = `mole_disc:${g.currentRound}`;
        if (state.lastSpokenKey !== key) {
          state.lastSpokenKey = key;
          sound.speakPrompt("Debate time! Who is the Decoy?");
        }
      }
      state.lastMoleSpeakerId = g.phase === "clue_turn" ? (g.activeSpeakerId || "") : "";
      renderHiddenMoleStage($("multi-game-stage"), state, sendWs);
    } else if (gid === "signal_grid") {
      renderSignalGridStage($("multi-game-stage"), state, sendWs);
    } else if (gid === "blitz_quiz") {
      if (g.phase === "question" && g.prompt && g.questionKind === "tf") {
        const key = `blitz:${g.currentRound}:${g.prompt}`;
        if (state.lastSpokenKey !== key) {
          state.lastSpokenKey = key;
          sound.speakPrompt(g.prompt);
        }
      }
      renderBlitzQuizStage($("multi-game-stage"), state, sendWs);
    }
  }
}

function renderTimer() {
  const pill = $("hud-timer");
  if (state.paused) {
    pill.textContent = "⏸ PAUSED";
    pill.classList.remove("urgent");
    pill.classList.add("paused");
    return;
  }
  pill.classList.remove("paused");
  if (state.gameId === "signal_grid") {
    const teamTag = state.game.activeTeam === "blue" ? "🔵" : "🔴";
    const blitz = state.game.blitzEnabled ? ` ${state.game.timeLeft ?? 0}s` : " TURN";
    pill.textContent = `${teamTag}${blitz}`;
    pill.classList.toggle("urgent", Boolean(state.game.blitzEnabled && (state.game.timeLeft ?? 99) <= 10));
    return;
  }
  const left = state.game.timeLeft ?? 0;
  pill.textContent = `${left}s`;
  pill.classList.toggle("urgent", left <= 10 && left > 0);
}

function renderHudWord() {
  const g = state.game;
  const you = getYou();
  const label = $("hud-word-label");
  const tiles = $("hud-word-tiles");
  tiles.innerHTML = "";

  if (state.gameId !== "ink_rush") {
    const meta = GAME_META[state.gameId] || { name: "FRIGA" };
    label.textContent = meta.name.toUpperCase();
    tiles.classList.remove("revealed");
    const sub = document.createElement("span");
    sub.style.fontSize = "0.86rem";
    if (state.gameId === "thats_odd") sub.textContent = g.phase === "voting" ? "VOTE TIME" : g.phase === "reveal" ? "REVEAL" : "THINK SIDEWAYS";
    else if (state.gameId === "hidden_mole") sub.textContent = `CATEGORY: ${(g.category || "").toUpperCase()}`;
    else if (state.gameId === "signal_grid") sub.textContent = g.subphase === "clue" ? "WAITING FOR SIGNAL" : "TAP MATCHING TILES";
    else if (state.gameId === "blitz_quiz") sub.textContent = g.phase === "reveal" ? "ANSWER REVEAL" : "FASTEST FINGER WINS";
    tiles.appendChild(sub);
    return;
  }

  if (g.phase === "knockoff_draw" || g.phase === "knockoff_vote") {
    label.textContent = g.phase === "knockoff_draw" ? "SPEED KNOCK-OFF" : "CROWN THE BEST";
    tiles.classList.add("revealed");
    const sub = document.createElement("span");
    sub.textContent = (g.maskedWord || "").toUpperCase();
    tiles.appendChild(sub);
    return;
  }
  if (g.phase === "relay_draw" || g.phase === "relay_guess" || g.phase === "relay_reveal") {
    label.textContent = "RELAY CHAIN";
    tiles.classList.remove("revealed");
    const sub = document.createElement("span");
    sub.textContent =
      g.phase === "relay_reveal"
        ? "CHAIN REVEAL"
        : g.relayActiveId === state.youId
          ? (g.relayWord ? `DRAW: ${g.relayWord.toUpperCase()}` : "CAPTION THIS SKETCH")
          : "TELEPHONE IN PROGRESS";
    tiles.appendChild(sub);
    return;
  }

  const isDrawer = g.drawerId === state.youId;
  if (g.phase === "choosing") {
    label.textContent = isDrawer ? "PICK YOUR WORD" : "NEXT UP";
    tiles.classList.remove("revealed");
    return;
  }

  const revealed = isDrawer || (you && you.guessed) || g.phase === "turn_end";
  const display =
    revealed && state.secretWord
      ? state.secretWord.toUpperCase()
      : g.maskedWord || "";

  label.textContent = isDrawer
    ? "DRAW THIS WORD"
    : you && you.guessed
    ? "YOU GUESSED IT!"
    : `GUESS (${g.wordLength || 0} LETTERS)`;
  tiles.classList.toggle("revealed", revealed);

  for (const ch of display) {
    const span = document.createElement("span");
    if (ch === " ") {
      span.className = "word-space";
    } else {
      span.className = "word-char";
      span.textContent = ch;
    }
    tiles.appendChild(span);
  }
}

function renderWordChoiceOverlay(choices, timeLeft) {
  board.clearLocal();
  const overlay = $("stage-overlay");
  const content = $("overlay-content");
  content.innerHTML = "";

  const h = document.createElement("h2");
  h.textContent = "Choose a Word to Draw!";
  const sub = document.createElement("p");
  sub.className = "hint-sub";
  sub.textContent = `Pick one within ${timeLeft}s`;

  const grid = document.createElement("div");
  grid.className = "word-choice-grid";
  choices.forEach((word) => {
    const btn = document.createElement("button");
    btn.className = "word-choice-btn";
    btn.textContent = word.toUpperCase();
    btn.addEventListener("click", () => {
      sendWs({ type: "choose_word", word });
      overlay.classList.add("hidden");
    });
    grid.appendChild(btn);
  });

  content.append(h, sub, grid);
  overlay.classList.remove("hidden");
}

function renderTurnEndOverlay(msg) {
  const overlay = $("stage-overlay");
  const content = $("overlay-content");
  content.innerHTML = "";

  const reasonTitles = {
    all_guessed: "🎉 Everyone guessed it!",
    time_up: "⏰ Time's up!",
    skipped: "⏭️ Turn skipped",
    vote_skipped: "⏭️ Turn vote-skipped",
    drawer_left: "📡 Drawer disconnected",
  };

  const title = document.createElement("h3");
  title.textContent = reasonTitles[msg.reason] || "Turn Over";

  const wordBanner = document.createElement("div");
  wordBanner.style.fontSize = "1.35rem";
  wordBanner.style.fontWeight = "800";
  wordBanner.style.color = "var(--accent-1)";
  wordBanner.textContent = `Word: ${(msg.word || "").toUpperCase()}`;

  const list = document.createElement("div");
  list.style.display = "flex";
  list.style.flexDirection = "column";
  list.style.gap = "6px";
  (msg.scores || []).slice(0, 5).forEach((s) => {
    const row = document.createElement("div");
    row.style.display = "flex";
    row.style.justifyContent = "space-between";
    row.style.fontSize = "0.88rem";
    const left = document.createElement("span");
    left.textContent = s.name;
    const right = document.createElement("span");
    right.style.color = s.roundPoints > 0 ? "#059669" : "var(--text-muted)";
    right.style.fontWeight = "700";
    right.textContent = s.roundPoints > 0 ? `+${s.roundPoints}` : "+0";
    row.append(left, right);
    list.appendChild(row);
  });

  content.append(title, wordBanner, list);
  overlay.classList.remove("hidden");
}

/* ================= PODIUM & GALLERY ================= */
function renderPodium(rankings, gallery, awards = []) {
  showView("podium");
  const meta = GAME_META[state.gameId] || { name: "Friga" };
  $("podium-title").textContent = `${meta.name} — Final Standings`;

  const medals = ["🥇", "🥈", "🥉"];
  const cards = $("podium-cards");
  cards.innerHTML = "";
  rankings.slice(0, 3).forEach((p, idx) => {
    const card = document.createElement("div");
    card.className = `glass-card podium-card rank-${idx + 1}`;
    const medal = document.createElement("div");
    medal.className = "podium-medal";
    medal.textContent = medals[idx];
    const av = document.createElement("div");
    av.className = "podium-avatar";
    av.innerHTML = renderAvatarSvg(p.avatar, idx === 0 ? "is-celebrating" : "");
    const nm = document.createElement("div");
    nm.className = "podium-name";
    nm.textContent = p.name;
    const sc = document.createElement("div");
    sc.className = "podium-score";
    sc.textContent = `${p.score} pts`;
    card.append(medal, av, nm, sc);
    cards.appendChild(card);
  });

  const awardsSec = $("awards-section");
  const awardsGrid = $("podium-awards");
  awardsGrid.innerHTML = "";
  if (awards && awards.length > 0) {
    awardsSec.classList.remove("hidden");
    awards.forEach((a) => {
      const pill = document.createElement("div");
      pill.className = "award-pill";
      const badge = document.createElement("strong");
      badge.textContent = `${a.badge} — ${a.winner}`;
      const detail = document.createElement("span");
      detail.textContent = a.detail || "";
      pill.append(badge, detail);
      awardsGrid.appendChild(pill);
    });
  } else {
    awardsSec.classList.add("hidden");
  }

  const full = $("podium-full-list");
  full.innerHTML = "";
  rankings.forEach((p, idx) => {
    const li = document.createElement("li");
    li.className = "player-row";
    const left = document.createElement("div");
    left.className = "player-main";
    left.appendChild(createCritterAvatarBox(p));
    const nm = document.createElement("span");
    nm.textContent = `#${idx + 1} ${p.name}`;
    left.appendChild(nm);
    const right = document.createElement("strong");
    right.textContent = `${p.score} pts`;
    li.append(left, right);
    full.appendChild(li);
  });

  const galSection = $("gallery-section");
  const galGrid = $("gallery-grid");
  galGrid.innerHTML = "";
  if (gallery && gallery.length > 0) {
    galSection.classList.remove("hidden");
    gallery.forEach((item) => {
      const card = document.createElement("div");
      card.className = "gallery-item";
      const cvs = document.createElement("canvas");
      cvs.width = 900;
      cvs.height = 600;
      renderActionsToCanvas(cvs, item.actions);

      const metaDiv = document.createElement("div");
      metaDiv.className = "gallery-meta";
      const info = document.createElement("div");
      const strong = document.createElement("strong");
      strong.textContent = item.word.toUpperCase();
      const by = document.createElement("div");
      by.className = "hint-sub";
      by.textContent = `by ${item.drawerName}`;
      info.append(strong, by);

      const galActions = document.createElement("div");
      galActions.className = "gallery-actions";

      const replayBtn = document.createElement("button");
      replayBtn.className = "btn btn-glass btn-xs";
      replayBtn.textContent = "▶ Replay";
      let stopReplay = null;
      replayBtn.addEventListener("click", () => {
        if (stopReplay) stopReplay();
        replayBtn.disabled = true;
        stopReplay = animateActionsToCanvas(cvs, item.actions, () => {
          replayBtn.disabled = false;
        });
      });

      const saveBtn = document.createElement("button");
      saveBtn.className = "btn btn-glass btn-xs";
      saveBtn.textContent = "Save PNG";
      saveBtn.addEventListener("click", () => {
        const a = document.createElement("a");
        a.href = cvs.toDataURL("image/png");
        a.download = `friga-${item.word.replace(/\s+/g, "-")}.png`;
        a.click();
      });

      const reelBtn = document.createElement("button");
      reelBtn.className = "btn btn-glass btn-xs";
      reelBtn.textContent = "🎞️ Reel";
      reelBtn.addEventListener("click", () => {
        reelBtn.disabled = true;
        reelBtn.textContent = "⏳...";
        exportCanvasReel(item.actions, `frigagames-${item.word.replace(/\s+/g, "-")}`, (mode) => {
          reelBtn.disabled = false;
          reelBtn.textContent = "🎞️ Reel";
          toast(mode === "webm" ? "🎞️ Animated WebM Reel saved!" : "📸 PNG fallback saved!");
        });
      });

      galActions.append(replayBtn, saveBtn, reelBtn);
      metaDiv.append(info, galActions);
      card.append(cvs, metaDiv);
      galGrid.appendChild(card);
    });
  } else {
    galSection.classList.add("hidden");
  }

  const you = getYou();
  $("btn-play-again").classList.toggle("hidden", !(you && you.isHost));
}

/* ================= CHAT & REACTIONS ================= */
function appendChatMessage(msg) {
  const inLobby = (state.game.phase || "lobby") === "lobby";
  const log = inLobby ? $("lobby-chat-log") : $("arena-chat-log");
  const div = document.createElement("div");
  div.className = `chat-msg${msg.kind === "guessed_chat" ? " guessed-chat" : ""}`;
  const author = document.createElement("span");
  author.className = "chat-author";
  author.textContent = `${msg.playerName}:`;
  const txt = document.createElement("span");
  txt.textContent = msg.text;
  div.append(author, txt);
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

function appendSystemChat(text, cls = "system") {
  const inLobby = (state.game.phase || "lobby") === "lobby";
  const log = inLobby ? $("lobby-chat-log") : $("arena-chat-log");
  const div = document.createElement("div");
  div.className = `chat-msg ${cls}`;
  div.textContent = text;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

function spawnFloatingReaction(emoji) {
  const layer = $("reaction-layer");
  const el = document.createElement("div");
  el.className = "floating-reaction";
  el.textContent = emoji;
  el.style.left = `${12 + Math.random() * 76}%`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1850);
}

/* ================= INVITE & TOOLBAR SETUP ================= */
function openInviteModal() {
  const isRoom = Boolean(state.roomCode);
  const shareUrl = isRoom ? getShareUrl(state.roomCode) : getSiteUrl();
  $("invite-modal-title").textContent = isRoom ? "Invite Friends" : "Share FrigaGames";
  $("invite-modal-subtitle").textContent = isRoom
    ? "Friends on the same Wi-Fi (or cloud link) can scan this QR code with their phone camera:"
    : "Have friends scan this QR code to open FrigaGames on their phone:";
  $("invite-code-row").classList.toggle("hidden", !isRoom);
  $("btn-open-tv").classList.toggle("hidden", !isRoom);
  $("modal-room-code").textContent = state.roomCode || "----";
  $("invite-url-input").value = shareUrl;
  $("qr-container").innerHTML = generateQrSvg(shareUrl, 210);
  const isLoopback = shareUrl.includes("127.0.0.1") || shareUrl.includes("localhost");
  $("invite-lan-note").textContent = isLoopback
    ? "⚠️ This link uses localhost/127.0.0.1, which only works on this Mac. Run python3 server.py in Terminal for a Wi-Fi IP that phones can reach."
    : "📶 Link ready — friends can scan or open the link straight from their phone!";
  $("btn-native-share").classList.toggle("hidden", !navigator.share);
  $("modal-invite").classList.remove("hidden");
  sound.playModal();
}

function syncBrushIndicators() {
  if (!board) return;
  const toolMeta = {
    pen: { icon: "✏️", label: "Pen" },
    fill: { icon: "🪣", label: "Fill" },
    eyedropper: { icon: "🧪", label: "Pick" },
    eraser: { icon: "🧽", label: "Eraser" },
    pan: { icon: "✋", label: "Pan" },
  };
  const sizeNames = { 4: "Small", 8: "Medium", 16: "Large", 28: "XL" };
  const tm = toolMeta[board.tool] || toolMeta.pen;
  const activeColor = board.tool === "eraser" ? "#ffffff" : board.color;

  const qSwatch = $("quick-brush-swatch");
  const qIcon = $("quick-brush-icon");
  const qLabel = $("quick-brush-label");
  const sDot = $("studio-preview-dot");
  const sText = $("studio-preview-text");
  if (qSwatch) qSwatch.style.background = activeColor;
  if (qIcon) qIcon.textContent = tm.icon;
  if (qLabel) qLabel.textContent = `${tm.label} • ${sizeNames[board.size] || `${board.size}px`}`;
  if (sDot) sDot.style.background = activeColor;
  if (sText) sText.textContent = `${tm.label} • ${sizeNames[board.size] || `${board.size}px`}`;
}

function initControls() {
  board = new DrawingBoard($("draw-canvas"), (evt) => {
    if (evt.type === "draw_fill") sound.playFill();
    sendWs(evt);
  }, (pickedHex) => {
    document.querySelectorAll(".tool-btn[data-tool]").forEach((t) => {
      t.classList.toggle("active", t.dataset.tool === "pen");
    });
    syncBrushIndicators();
    toast(`Picked color ${pickedHex}`);
  });

  const popover = $("drawer-popover");
  const openTrayBtn = $("btn-toggle-brush-tray");
  const closeTrayBtn = $("btn-close-brush-tray");
  const setTrayOpen = (open) => {
    if (!popover) return;
    popover.classList.toggle("hidden", !open);
    if (open) {
      syncBrushIndicators();
      sound.playModal();
    }
  };
  if (openTrayBtn && popover) {
    openTrayBtn.addEventListener("click", () => setTrayOpen(popover.classList.contains("hidden")));
  }
  if (closeTrayBtn) {
    closeTrayBtn.addEventListener("click", () => setTrayOpen(false));
  }
  if (popover) {
    popover.addEventListener("click", (e) => {
      if (e.target === popover) setTrayOpen(false);
    });
  }

  const palette = $("palette-bar");
  PALETTE_COLORS.forEach((hex, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `swatch-btn${idx === 0 ? " active" : ""}`;
    btn.style.background = hex;
    btn.title = hex;
    btn.addEventListener("click", () => {
      board.setColor(hex);
      palette.querySelectorAll(".swatch-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.querySelectorAll(".tool-btn[data-tool]").forEach((t) => {
        t.classList.toggle("active", t.dataset.tool === board.tool);
      });
      syncBrushIndicators();
      sound.playSelect();
    });
    palette.appendChild(btn);
  });

  document.querySelectorAll(".tool-btn[data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => {
      board.setTool(btn.dataset.tool);
      document.querySelectorAll(".tool-btn[data-tool]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      syncBrushIndicators();
      sound.playSelect();
    });
  });

  document.querySelectorAll(".size-btn[data-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      board.setSize(Number(btn.dataset.size));
      document.querySelectorAll(".size-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      syncBrushIndicators();
      sound.playSelect();
    });
  });
  syncBrushIndicators();

  $("btn-undo").addEventListener("click", () => {
    sound.playUndo();
    board.undoLocal();
  });
  const zoomBtn = $("btn-zoom-canvas");
  const panBtn = $("btn-tool-pan");
  if (zoomBtn) {
    zoomBtn.addEventListener("click", () => {
      const z = board.toggleZoom();
      zoomBtn.classList.toggle("zoom-active", z > 1);
      if (panBtn) panBtn.classList.toggle("hidden", z <= 1);
      if (z === 1) {
        document.querySelectorAll(".tool-btn[data-tool]").forEach((t) => {
          t.classList.toggle("active", t.dataset.tool === board.tool);
        });
      }
      sound.playSelect();
      toast(z > 1 ? "🔍 2x Zoom ON — tap ✋ to pan" : "🔍 Reset to 1x view");
    });
  }
  let clearConfirmTimer = null;
  let clearArm = false;
  $("btn-clear").addEventListener("click", () => {
    if (!clearArm) {
      clearArm = true;
      toast("Tap 🗑️ again to clear canvas");
      clearTimeout(clearConfirmTimer);
      clearConfirmTimer = setTimeout(() => { clearArm = false; }, 2500);
      return;
    }
    clearArm = false;
    clearTimeout(clearConfirmTimer);
    board.clearAndEmit();
  });

  $("btn-open-tv").addEventListener("click", () => {
    if (!state.roomCode) return;
    window.open(`${getShareUrl(state.roomCode)}&mode=tv`, "_blank", "noopener");
  });

  document.querySelectorAll(".react-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      sound.playReaction();
      haptic(8);
      sendWs({ type: "reaction", emoji: btn.dataset.emoji });
    });
  });

  const qBar = $("quick-chat-bar");
  if (qBar) {
    qBar.innerHTML = "";
    QUICK_PHRASES.forEach((phrase) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "quick-chip";
      chip.textContent = phrase;
      chip.addEventListener("click", () => {
        sound.playClick();
        sendWs({ type: "guess_chat", text: phrase });
      });
      qBar.appendChild(chip);
    });
  }

  const pauseBtn = $("btn-pause-toggle");
  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => sendWs({ type: "toggle_pause" }));
  }
  const extendBtn = $("btn-extend-clock");
  if (extendBtn) {
    extendBtn.addEventListener("click", () => sendWs({ type: "extend_timer" }));
  }
  const nextPhaseBtn = $("btn-next-phase");
  if (nextPhaseBtn) {
    nextPhaseBtn.addEventListener("click", () => sendWs({ type: "host_next_phase" }));
  }

  $("btn-start-game").addEventListener("click", () => {
    setLoadingOverlay("Starting game...");
    sendWs({ type: "start_game" });
  });

  const leaveRoom = leaveCurrentRoomToHome;

  $("btn-leave-lobby").addEventListener("click", leaveRoom);
  $("btn-podium-leave").addEventListener("click", leaveRoom);
  $("btn-play-again").addEventListener("click", () => sendWs({ type: "play_again" }));

  $("btn-lobby-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getShareUrl(state.roomCode));
      toast("Invite link copied!");
    } catch (_) {
      openInviteModal();
    }
  });

  const qrHome = $("btn-qr-home");
  if (qrHome) qrHome.addEventListener("click", openInviteModal);
  $("btn-lobby-invite").addEventListener("click", openInviteModal);
  $("btn-arena-invite").addEventListener("click", openInviteModal);
  $("btn-close-invite").addEventListener("click", () => $("modal-invite").classList.add("hidden"));
  $("modal-invite").addEventListener("click", (e) => {
    if (e.target === $("modal-invite")) $("modal-invite").classList.add("hidden");
  });

  $("btn-copy-link").addEventListener("click", async () => {
    const val = $("invite-url-input").value;
    try {
      await navigator.clipboard.writeText(val);
      toast("Share link copied!");
    } catch (_) {
      $("invite-url-input").select();
      document.execCommand("copy");
      toast("Link copied!");
    }
  });

  $("btn-native-share").addEventListener("click", async () => {
    try {
      await navigator.share({
        title: "Join my Friga Games room!",
        text: `Jump into room ${state.roomCode} on Friga Games:`,
        url: $("invite-url-input").value,
      });
    } catch (_) {}
  });

  $("lobby-chat-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("lobby-chat-input");
    const text = inp.value.trim();
    if (!text) return;
    sendWs({ type: "guess_chat", text });
    inp.value = "";
  });

  const arenaInput = $("arena-chat-input");
  if (arenaInput) {
    arenaInput.addEventListener("focus", () => {
      if (document.body) document.body.classList.add("kb-open");
      setTimeout(() => {
        if (typeof arenaInput.scrollIntoView === "function") {
          arenaInput.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      }, 150);
    });
    arenaInput.addEventListener("blur", () => {
      if (document.body) document.body.classList.remove("kb-open");
    });
  }

  $("arena-chat-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("arena-chat-input");
    const text = inp.value.trim();
    if (!text) return;
    sendWs({ type: "guess_chat", text });
    inp.value = "";
  });

  $("btn-skip-turn").addEventListener("click", () => sendWs({ type: "skip_turn" }));

  $("btn-mobile-players").addEventListener("click", () => {
    $("arena-players-panel").classList.toggle("open");
  });
  $("btn-close-players").addEventListener("click", () => {
    $("arena-players-panel").classList.remove("open");
  });

  const openSoundModal = () => {
    updateMuteButtons();
    $("modal-sound").classList.remove("hidden");
    sound.playModal();
  };
  $("btn-sound-home").addEventListener("click", openSoundModal);
  $("btn-mute-lobby").addEventListener("click", openSoundModal);
  $("btn-mute-arena").addEventListener("click", openSoundModal);
  $("btn-close-sound").addEventListener("click", () => $("modal-sound").classList.add("hidden"));
  $("modal-sound").addEventListener("click", (e) => {
    if (e.target === $("modal-sound")) $("modal-sound").classList.add("hidden");
  });
  $("chk-sound-mute").addEventListener("change", (e) => {
    sound.setMuted(e.target.checked);
    updateMuteButtons();
  });
  $("range-sound-vol").addEventListener("input", (e) => {
    sound.setVolume(Number(e.target.value) / 100);
    if (sound.muted && Number(e.target.value) > 0) sound.setMuted(false);
    updateMuteButtons();
  });
  $("select-sound-pack").addEventListener("change", (e) => {
    sound.setPack(e.target.value);
    updateMuteButtons();
    sound.playPreview();
  });
  $("chk-ui-clicks").addEventListener("change", (e) => {
    sound.setUiClicks(e.target.checked);
    updateMuteButtons();
    if (e.target.checked) sound.playClick();
  });
  const chkVoice = $("chk-voice-prompts");
  if (chkVoice) {
    chkVoice.addEventListener("change", (e) => {
      sound.setSpeechEnabled(e.target.checked);
      updateMuteButtons();
      if (e.target.checked) sound.speakPrompt("Voice prompts enabled!");
    });
  }
  $("btn-test-sound").addEventListener("click", () => sound.playPreview());

  if (typeof document.addEventListener === "function") {
    document.addEventListener("click", (e) => {
      const target = e.target && e.target.closest ? e.target.closest("button, summary") : null;
      if (!target) return;
      if (
        target.id === "btn-test-sound" ||
        target.classList.contains("swatch-btn") ||
        target.classList.contains("react-btn") ||
        target.classList.contains("tool-btn") ||
        target.classList.contains("size-btn") ||
        target.classList.contains("avatar-chip") ||
        target.classList.contains("game-option")
      ) {
        return;
      }
      sound.playClick();
    });
  }
  updateMuteButtons();
}

initLogosAndTheme();
initViewportSizing();
fetchServerInfo();
initHome();
initControls();
applyWatermark("ink_rush");
