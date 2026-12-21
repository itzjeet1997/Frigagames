import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArenaView } from "./components/ArenaView";
import { HomeView } from "./components/HomeView";
import { LobbyView } from "./components/LobbyView";
import { InviteModal, SoundModal, HostRoomPromptModal } from "./components/Modals";
import { PodiumView } from "./components/PodiumView";
import { AVATAR_IDS, pickRandomAvatar } from "./lib/avatars";
import { CANVAS_H, CANVAS_W, DrawingBoard, renderActionsToCanvas } from "./lib/canvas";
import { launchConfetti } from "./lib/confetti";
import { sound } from "./lib/sound";
import { getWatermarkSvg } from "./lib/watermarks";

const ALBUM_KEY = "friga_album";
const ALBUM_ROOM_KEY = "friga_album_room";
const HOSTED_ROOM_KEY = "friga_hosted_rooms";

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

function loadAlbum() {
  try {
    const raw = JSON.parse(localStorage.getItem(ALBUM_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch (_) {
    return [];
  }
}

export default function App() {
  const [name, setName] = useState(() => localStorage.getItem("friga_name") || "");
  const [avatarLocked, setAvatarLocked] = useState(() => {
    const saved = localStorage.getItem("friga_avatar");
    return localStorage.getItem("friga_avatar_locked") === "1" && AVATAR_IDS.includes(saved);
  });
  const [selectedAvatar, setSelectedAvatar] = useState(() => {
    const saved = localStorage.getItem("friga_avatar");
    if (localStorage.getItem("friga_avatar_locked") === "1" && AVATAR_IDS.includes(saved)) {
      return saved;
    }
    return pickRandomAvatar();
  });
  const handleSelectAvatar = (avId, lock = true) => {
    setSelectedAvatar(avId);
    setAvatarLocked(Boolean(lock));
    if (lock) {
      localStorage.setItem("friga_avatar", avId);
      localStorage.setItem("friga_avatar_locked", "1");
    } else {
      localStorage.removeItem("friga_avatar_locked");
    }
  };
  const [selectedHomeGame, setSelectedHomeGame] = useState("ink_rush");
  const [roomCodeInput, setRoomCodeInput] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    return (p.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  });
  const [theme, setTheme] = useState(() => localStorage.getItem("friga_theme") || "light");
  const [audioPrefs, setAudioPrefs] = useState({
    muted: sound.muted,
    volume: sound.volume,
    pack: sound.pack,
    uiClicks: sound.uiClicks,
    speechEnabled: sound.speechEnabled,
  });

  const [roomState, setRoomState] = useState(null);
  const [secretWord, setSecretWord] = useState("");
  const [chatLog, setChatLog] = useState([]);
  const [closeGuess, setCloseGuess] = useState("");
  const [wordChoices, setWordChoices] = useState([]);
  const [turnEndInfo, setTurnEndInfo] = useState(null);
  const [reactions, setReactions] = useState([]);
  const [podiumData, setPodiumData] = useState({ rankings: [], gallery: [], awards: [] });
  const [homeError, setHomeError] = useState("");
  const [loadingMessage, setLoadingMessage] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [soundOpen, setSoundOpen] = useState(false);
  const [hostPrompt, setHostPrompt] = useState(null);
  const [lanOrigin, setLanOrigin] = useState(() => window.location.origin);
  const [albumItems, setAlbumItems] = useState(loadAlbum);

  const wsRef = useRef(null);
  const manualLeaveRef = useRef(false);
  const reconnectTimerRef = useRef(null);
  const canvasRef = useRef(null);
  const boardRef = useRef(null);
  const wakeLockRef = useRef(null);
  const sessionRef = useRef({ roomCode: "", isSpectator: false, isAudience: false });
  const pendingReplayRef = useRef(null);
  const lastTurnKeyRef = useRef("");
  const lastMoleSpeakerRef = useRef("");
  const lastSpokenKeyRef = useRef("");
  const catalogsRef = useRef({ packCatalog: [], oddCategories: [] });

  const toast = useCallback((text) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, text }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 2600);
  }, []);

  const sendWs = useCallback((payload) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  // Theme & active game mood synchronization
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("friga_theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#060911" : "#f5f7ff");
  }, [theme]);

  useEffect(() => {
    const gid = roomState?.gameId || selectedHomeGame || "ink_rush";
    document.documentElement.setAttribute("data-game", gid);
  }, [roomState?.gameId, selectedHomeGame]);

  useEffect(() => {
    let baseVw = window.innerWidth || 1024;
    let baseVh = window.innerHeight || 768;
    let blurTimer = null;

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
      const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight || 768;
      if (vh) document.documentElement.style.setProperty("--app-vh", `${Math.round(vh)}px`);

      // Keep typography anchored to baseline screen dimensions so soft keyboards never shrink fonts
      if (Math.abs(vw - baseVw) > 60 || vh > baseVh) {
        baseVw = vw;
        baseVh = Math.max(vh, window.innerHeight || vh);
      }
      const minDim = Math.min(baseVw, baseVh);
      const ratio = baseVw / Math.max(1, baseVh);
      const basePx = Math.max(13.2, Math.min(17.5, 11.4 + minDim * 0.0042 + (ratio > 1.3 ? 0.6 : 0)));
      document.documentElement.style.setProperty("--fluid-font", `${basePx.toFixed(2)}px`);

      // Keep iOS visual viewport pinned to top inside locked arena shells
      if (document.documentElement.hasAttribute("data-kb") && document.querySelector(".arena-shell")) {
        window.scrollTo(0, 0);
      }
    };

    const onFocusIn = (e) => {
      const target = e.target;
      if (!isTextInput(target)) return;
      clearTimeout(blurTimer);
      const kbKind = target.id === "arena-chat-input"
        ? "chat"
        : target.closest?.(".arena-shell")
          ? "stage"
          : "form";
      document.documentElement.setAttribute("data-kb", kbKind);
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
    };

    const onFocusOut = () => {
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (!isTextInput(document.activeElement)) {
          document.documentElement.removeAttribute("data-kb");
          syncViewport();
        }
      }, 90);
    };

    syncViewport();
    window.addEventListener("resize", syncViewport);
    window.visualViewport?.addEventListener("resize", syncViewport);
    window.visualViewport?.addEventListener("scroll", syncViewport);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      clearTimeout(blurTimer);
      window.removeEventListener("resize", syncViewport);
      window.visualViewport?.removeEventListener("resize", syncViewport);
      window.visualViewport?.removeEventListener("scroll", syncViewport);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.documentElement.removeAttribute("data-kb");
    };
  }, []);

  // Fetch LAN IP info once
  useEffect(() => {
    fetch("/api/info")
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (info?.lanOrigin) setLanOrigin(info.lanOrigin);
      })
      .catch(() => {});
  }, []);

  // Global click sound
  useEffect(() => {
    const onDocClick = (e) => {
      const btn = e.target?.closest?.("button, summary");
      if (btn) sound.playClick();
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, []);

  // Initialize DrawingBoard whenever the Ink Rush canvas mounts
  const phase = roomState?.game?.phase || "lobby";
  const inArena = Boolean(roomState && phase !== "lobby" && phase !== "podium");

  // Clear onscreen-keyboard attribute if an active input unmounts across phase/view transitions
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const el = document.activeElement;
      const isEditable = el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "hidden"].includes((el.type || "text").toLowerCase())));
      if (!isEditable) document.documentElement.removeAttribute("data-kb");
    });
    return () => cancelAnimationFrame(raf);
  }, [phase, inArena]);
  // Clear stale full-screen loader automatically if a start/play_again message drops
  useEffect(() => {
    if (!loadingMessage) return undefined;
    const t = setTimeout(() => setLoadingMessage(""), 8000);
    return () => clearTimeout(t);
  }, [loadingMessage]);

  useEffect(() => {
    if (inArena && roomState?.gameId === "ink_rush" && canvasRef.current && !boardRef.current) {
      boardRef.current = new DrawingBoard(
        canvasRef.current,
        (evt) => {
          if (evt.type === "draw_fill") sound.playFill();
          sendWs(evt);
        },
        (hex) => toast(`Picked color ${hex}`)
      );
      if (pendingReplayRef.current) {
        boardRef.current.replay(pendingReplayRef.current);
        pendingReplayRef.current = null;
      }
    }
    if (!inArena || roomState?.gameId !== "ink_rush") {
      boardRef.current = null;
      pendingReplayRef.current = null;
    }
  }, [inArena, roomState?.gameId, sendWs, toast]);

  // Screen Wake Lock during active rooms
  useEffect(() => {
    if (!roomState) return;
    navigator.wakeLock?.request?.("screen").then((wl) => { wakeLockRef.current = wl; }).catch(() => {});
    return () => {
      wakeLockRef.current?.release?.().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [Boolean(roomState)]);

  const clearPreviousRoomState = useCallback(({ clearAlbum = false, clearedCode = "" } = {}) => {
    setSecretWord("");
    setChatLog([]);
    setCloseGuess("");
    setWordChoices([]);
    setTurnEndInfo(null);
    setReactions([]);
    setPodiumData({ rankings: [], gallery: [], awards: [] });
    lastTurnKeyRef.current = "";
    lastMoleSpeakerRef.current = "";
    lastSpokenKeyRef.current = "";
    boardRef.current?.clearLocal();
    if (clearAlbum) {
      try {
        localStorage.removeItem(ALBUM_KEY);
        localStorage.removeItem(ALBUM_ROOM_KEY);
      } catch (_) {}
      setAlbumItems([]);
    }
    if (clearedCode) {
      setRoomCodeInput((cur) => (cur.trim().toUpperCase() === clearedCode ? "" : cur));
    }
  }, []);

  const saveToAlbum = useCallback((gallery) => {
    if (!Array.isArray(gallery) || !gallery.length) return;
    try {
      const code = sessionRef.current.roomCode || "";
      const prevRoom = localStorage.getItem(ALBUM_ROOM_KEY) || "";
      const cur = code && prevRoom === code ? loadAlbum() : [];
      const cvs = document.createElement("canvas");
      cvs.width = CANVAS_W;
      cvs.height = CANVAS_H;
      gallery.slice(-4).forEach((it) => {
        if (!it?.actions?.length) return;
        renderActionsToCanvas(cvs, it.actions);
        cur.unshift({ word: it.word || "Sketch", drawerName: it.drawerName || "Player", dataUrl: cvs.toDataURL("image/png") });
      });
      const next = cur.slice(0, 12);
      localStorage.setItem(ALBUM_KEY, JSON.stringify(next));
      if (code) localStorage.setItem(ALBUM_ROOM_KEY, code);
      setAlbumItems(next);
    } catch (_) {}
  }, []);

  const connectAndJoin = useCallback(
    ({ create, spectator = false, audience = false, reconnectRoom = "" }) => {
      setHomeError("");
      const cleanName = name.trim();
      if (cleanName) {
        localStorage.setItem("friga_name", cleanName);
      } else {
        localStorage.removeItem("friga_name");
      }
      if (avatarLocked) {
        localStorage.setItem("friga_avatar", selectedAvatar);
      }

      const code = (reconnectRoom || roomCodeInput).trim().toUpperCase();
      if (!create && code.length < 3) {
        setHomeError("Enter the 4-character room code from your friend.");
        return;
      }

      if (wsRef.current) {
        manualLeaveRef.current = true;
        try { wsRef.current.close(); } catch (_) {}
      }
      manualLeaveRef.current = false;

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      setLoadingMessage(
        reconnectRoom
          ? `Reconnecting to room ${code}...`
          : create
            ? "Creating your game room..."
            : `Joining room ${code}...`
      );
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;
      let ka = null;

      ws.addEventListener("open", () => {
        if (wsRef.current !== ws) return;
        setReconnecting(false);
        setLoadingMessage("Loading game screen...");
        const tokenKey = audience ? `friga_aud_token_${code}` : `friga_token_${code}`;
        const token = !create && !spectator && code ? localStorage.getItem(tokenKey) || "" : "";
        sendWs({
          type: "join_room",
          create,
          spectator,
          audience,
          roomCode: code,
          name: cleanName,
          avatar: selectedAvatar,
          autoAvatar: !avatarLocked,
          token,
          gameId: selectedHomeGame || "ink_rush",
        });
        clearInterval(ka);
        ka = setInterval(() => sendWs({ type: "ping" }), 20000);
      });

      ws.addEventListener("message", (evt) => {
        if (wsRef.current !== ws) return;
        let msg;
        try { msg = JSON.parse(evt.data); } catch (_) { return; }

        switch (msg.type) {
          case "join_error": {
            setLoadingMessage("");
            const errMsg = msg.message || "Could not join room.";
            setHomeError(errMsg);
            manualLeaveRef.current = true;
            setRoomState(null);
            const missingRoom = errMsg.toLowerCase().includes("doesn't exist");
            if (missingRoom && code) {
              localStorage.removeItem(`friga_token_${code}`);
              localStorage.removeItem(`friga_aud_token_${code}`);
              saveHostedRoom(null, null, code);
            }
            clearPreviousRoomState({
              clearAlbum: missingRoom || Boolean(code && (localStorage.getItem(ALBUM_ROOM_KEY) || "") === code),
              clearedCode: missingRoom ? code : "",
            });
            break;
          }
          case "session_joined": {
            if (!msg.reconnected) {
              clearPreviousRoomState({ clearAlbum: true });
            }
            sessionRef.current = {
              roomCode: msg.roomCode,
              youId: msg.playerId,
              isSpectator: Boolean(msg.isSpectator),
              isAudience: Boolean(msg.isAudience),
            };
            if (Array.isArray(msg.packCatalog)) catalogsRef.current.packCatalog = msg.packCatalog;
            if (Array.isArray(msg.oddCategories)) catalogsRef.current.oddCategories = msg.oddCategories;
            if (!msg.isSpectator && msg.playerToken) {
              const tKey = msg.isAudience ? `friga_aud_token_${msg.roomCode}` : `friga_token_${msg.roomCode}`;
              localStorage.setItem(tKey, msg.playerToken);
            }
            const url = new URL(window.location.href);
            url.searchParams.set("room", msg.roomCode);
            if (msg.isSpectator) url.searchParams.set("mode", "tv");
            else if (msg.isAudience) url.searchParams.set("mode", "audience");
            else url.searchParams.delete("mode");
            window.history.replaceState({}, "", url.toString());
            if (!msg.reconnected) sound.playJoin();
            break;
          }
          case "room_state": {
            setLoadingMessage("");
            const enrichedState = {
              ...msg,
              packCatalog: msg.packCatalog || catalogsRef.current.packCatalog,
              oddCategories: msg.oddCategories || catalogsRef.current.oddCategories,
            };
            const selfPlayer = (msg.players || []).find((p) => p.id === msg.youId);
            if (selfPlayer?.isHost) {
              const tok = localStorage.getItem(`friga_token_${msg.roomCode}`) || "";
              if (tok) saveHostedRoom(msg.gameId, { roomCode: msg.roomCode, gameId: msg.gameId, token: tok });
            } else {
              saveHostedRoom(msg.gameId, null, msg.roomCode);
            }
            setRoomState(enrichedState);
            const g = msg.game || {};
            if (g.phase === "lobby") {
              setSecretWord("");
              setTurnEndInfo(null);
            } else if (g.phase === "choosing") {
              const tk = `${g.currentRound}:${g.drawerId}`;
              if (lastTurnKeyRef.current !== tk) {
                lastTurnKeyRef.current = tk;
                boardRef.current?.clearLocal();
              }
            } else if (g.phase === "knockoff_draw" || g.phase === "relay_draw") {
              const tk = `${g.phase}:${g.currentRound}:${g.relayActiveId || ""}`;
              if (lastTurnKeyRef.current !== tk) {
                lastTurnKeyRef.current = tk;
                boardRef.current?.clearLocal();
              }
            }
            if (msg.gameId === "hidden_mole") {
              if (g.phase === "clue_turn" && g.activeSpeakerId === msg.youId && lastMoleSpeakerRef.current !== msg.youId) {
                sound.playTurnAlert();
                navigator.vibrate?.(20);
              }
              lastMoleSpeakerRef.current = g.phase === "clue_turn" ? g.activeSpeakerId || "" : "";
              if (g.phase === "discussion") {
                const key = `mole_disc:${g.currentRound}`;
                if (lastSpokenKeyRef.current !== key) {
                  lastSpokenKeyRef.current = key;
                  sound.speakPrompt("Debate time! Who is the Decoy?");
                }
              }
            } else if (msg.gameId === "thats_odd" && g.phase === "answering" && g.prompt) {
              const key = `odd:${g.currentRound}:${g.prompt}`;
              if (lastSpokenKeyRef.current !== key) {
                lastSpokenKeyRef.current = key;
                sound.speakPrompt(g.prompt);
              }
            } else if (msg.gameId === "blitz_quiz" && g.phase === "question" && g.questionKind === "tf" && g.prompt) {
              const key = `blitz:${g.currentRound}:${g.prompt}`;
              if (lastSpokenKeyRef.current !== key) {
                lastSpokenKeyRef.current = key;
                sound.speakPrompt(g.prompt);
              }
            }
            break;
          }
          case "game_started":
            sound.playStart();
            setChatLog([]);
            setTurnEndInfo(null);
            boardRef.current?.clearLocal();
            break;
          case "word_choices":
            boardRef.current?.clearLocal();
            setWordChoices(msg.choices || []);
            break;
          case "secret_word":
            setSecretWord(msg.word || "");
            break;
          case "hint_update":
            setRoomState((prev) => (prev ? { ...prev, game: { ...prev.game, maskedWord: msg.maskedWord } } : prev));
            break;
          case "timer_tick":
            setRoomState((prev) => {
              if (!prev) return prev;
              const tickPhases = [
                "drawing", "knockoff_draw", "knockoff_vote", "relay_draw", "relay_guess",
                "answering", "voting", "clue_turn", "discussion", "mole_vote", "question", "playing",
              ];
              if (tickPhases.includes(prev.game?.phase) && !prev.paused && msg.timeLeft > 0 && msg.timeLeft <= 10) {
                sound.playTick(msg.timeLeft);
              }
              return { ...prev, game: { ...prev.game, timeLeft: msg.timeLeft } };
            });
            break;
          case "draw_stroke":
            boardRef.current?.applyRemoteStroke(msg);
            break;
          case "draw_fill":
            boardRef.current?.applyRemoteFill(msg);
            break;
          case "draw_clear":
            boardRef.current?.clearLocal();
            break;
          case "canvas_replay":
            if (boardRef.current) {
              boardRef.current.replay(msg.actions || []);
            } else {
              pendingReplayRef.current = msg.actions || [];
            }
            break;
          case "skip_vote_update":
            setRoomState((prev) =>
              prev ? { ...prev, game: { ...prev.game, skipVotes: msg.votes, skipNeeded: msg.needed } } : prev
            );
            break;
          case "chat_message":
            setChatLog((prev) => [...prev.slice(-80), msg]);
            break;
          case "player_guessed":
            sound.playGuessed(msg.playerId === sessionRef.current?.youId);
            if (msg.playerName) {
              setChatLog((prev) => [...prev.slice(-80), { isSystem: true, kind: "guessed", text: `✅ ${msg.playerName} guessed it! (+${msg.points})` }]);
            }
            launchConfetti(28);
            break;
          case "close_guess":
            sound.playClose();
            setCloseGuess(`⚡ "${msg.guess}" is super close!`);
            setTimeout(() => setCloseGuess(""), 2600);
            break;
          case "system_notice":
            setChatLog((prev) => [...prev.slice(-80), { isSystem: true, text: msg.message }]);
            if (["join", "leave", "warn", "info"].includes(msg.tone) && msg.message) {
              toast(msg.message);
            }
            break;
          case "reaction": {
            const rid = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            setReactions((prev) => [...prev, { id: rid, emoji: msg.emoji, left: 12 + Math.random() * 76 }]);
            setTimeout(() => setReactions((prev) => prev.filter((r) => r.id !== rid)), 980);
            break;
          }
          case "turn_ended":
            sound.playTurnEnd();
            setSecretWord(msg.word || "");
            setTurnEndInfo(msg);
            break;
          case "match_finished":
            sound.playVictory();
            navigator.vibrate?.([24, 40, 24]);
            launchConfetti(85);
            saveToAlbum(msg.gallery || []);
            setPodiumData({ rankings: msg.rankings || [], gallery: msg.gallery || [], awards: msg.awards || [] });
            break;
          case "kicked": {
            const endedCode = sessionRef.current.roomCode;
            if (endedCode) {
              saveHostedRoom(null, null, endedCode);
              localStorage.removeItem(`friga_token_${endedCode}`);
              localStorage.removeItem(`friga_aud_token_${endedCode}`);
            }
            manualLeaveRef.current = true;
            sessionRef.current.roomCode = "";
            setLoadingMessage("");
            setRoomState(null);
            clearPreviousRoomState({ clearAlbum: true, clearedCode: endedCode });
            const url = new URL(window.location.href);
            url.searchParams.delete("room");
            url.searchParams.delete("mode");
            window.history.replaceState({}, "", url.toString());
            setHomeError(msg.reason || "This game has ended.");
            toast(msg.reason || "This game has ended.");
            break;
          }
        }
      });

      ws.addEventListener("close", () => {
        clearInterval(ka);
        if (wsRef.current !== ws) return;
        if (manualLeaveRef.current) {
          setLoadingMessage("");
          return;
        }
        if (sessionRef.current.roomCode) {
          setReconnecting(true);
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = setTimeout(() => {
            connectAndJoin({
              create: false,
              spectator: sessionRef.current.isSpectator,
              audience: sessionRef.current.isAudience,
              reconnectRoom: sessionRef.current.roomCode,
            });
          }, 1500);
        } else {
          setLoadingMessage("");
        }
      });
    },
    [name, selectedAvatar, avatarLocked, roomCodeInput, selectedHomeGame, sendWs, saveToAlbum, toast]
  );

  // Auto-join TV or Audience if URL parameters exist on first load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const r = (params.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const m = params.get("mode") || "";
    if (r && m === "tv") connectAndJoin({ create: false, spectator: true, reconnectRoom: r });
    else if (r && m === "audience") connectAndJoin({ create: false, audience: true, reconnectRoom: r });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shareUrl = useMemo(() => {
    const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    const base = isLocal && lanOrigin ? lanOrigin : window.location.origin;
    if (!roomState?.roomCode) return base;
    return `${base}/?room=${encodeURIComponent(roomState.roomCode)}`;
  }, [roomState?.roomCode, lanOrigin]);

  const leaveRoom = useCallback(() => {
    const code = sessionRef.current.roomCode;
    const gid = roomState?.gameId || selectedHomeGame;
    const selfIsHost = Boolean(roomState?.players?.find((p) => p.id === roomState.youId)?.isHost);
    if (selfIsHost && code) {
      const tok = localStorage.getItem(`friga_token_${code}`) || "";
      if (tok) saveHostedRoom(gid, { roomCode: code, gameId: gid, token: tok });
    } else if (code) {
      localStorage.removeItem(`friga_token_${code}`);
      localStorage.removeItem(`friga_aud_token_${code}`);
      saveHostedRoom(gid, null, code);
    }
    manualLeaveRef.current = true;
    sessionRef.current = { roomCode: "", isSpectator: false, isAudience: false };
    setLoadingMessage("");
    sendWs({ type: "leave_room" });
    try { wsRef.current?.close(); } catch (_) {}
    setRoomState(null);
    clearPreviousRoomState({ clearAlbum: !selfIsHost, clearedCode: !selfIsHost ? code : "" });
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    url.searchParams.delete("mode");
    window.history.replaceState({}, "", url.toString());
  }, [sendWs, roomState, selectedHomeGame, clearPreviousRoomState]);

  const checkRoomStatus = useCallback(async (code, token) => {
    try {
      const resp = await fetch(
        `/api/room_status?code=${encodeURIComponent(code)}`,
        {
          headers: token ? { "X-Friga-Token": token } : {},
          cache: "no-store",
        }
      );
      if (!resp.ok) return null;
      return await resp.json();
    } catch (_) {
      return null;
    }
  }, []);

  // Automatically wipe saved album pictures & stale room tokens once the previous room closes on the server
  useEffect(() => {
    if (roomState) return undefined;
    let cancelled = false;
    let timer = null;
    const syncClosedRoomCleanup = async () => {
      const albumRoom = (localStorage.getItem(ALBUM_ROOM_KEY) || "").trim().toUpperCase();
      if (!albumRoom) return;
      const tok = localStorage.getItem(`friga_token_${albumRoom}`) || "";
      const info = await checkRoomStatus(albumRoom, tok);
      if (cancelled || !info) return;
      if (!info.exists) {
        clearPreviousRoomState({ clearAlbum: true, clearedCode: albumRoom });
        localStorage.removeItem(`friga_token_${albumRoom}`);
        saveHostedRoom(null, null, albumRoom);
        setHostPrompt((cur) => (cur && cur.roomCode === albumRoom ? null : cur));
      } else if (info.secondsLeft > 0) {
        timer = setTimeout(syncClosedRoomCleanup, (info.secondsLeft + 1) * 1000);
      }
    };
    syncClosedRoomCleanup();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [roomState, checkRoomStatus, clearPreviousRoomState]);

  const handleCreateRoomRequest = useCallback(async () => {
    const hosted = readHostedRoom(selectedHomeGame);
    if (hosted && hosted.roomCode && hosted.token) {
      const info = await checkRoomStatus(hosted.roomCode, hosted.token);
      if (info && info.exists && info.isHostSeat && !info.hostConnected && info.secondsLeft > 0) {
        setHostPrompt({
          variant: "host_same_game",
          roomCode: info.roomCode,
          gameId: info.gameId,
          gameName: info.gameName || "Your Game",
          secondsLeft: info.secondsLeft,
        });
        return;
      }
      saveHostedRoom(selectedHomeGame, null, hosted.roomCode);
      localStorage.removeItem(`friga_token_${hosted.roomCode}`);
    }
    connectAndJoin({ create: true });
  }, [selectedHomeGame, checkRoomStatus, connectAndJoin]);

  const handleJoinRoomRequest = useCallback(
    async ({ audience }) => {
      const code = roomCodeInput.trim().toUpperCase();
      if (!audience && code.length >= 3) {
        const tok = localStorage.getItem(`friga_token_${code}`) || "";
        if (tok) {
          const info = await checkRoomStatus(code, tok);
          if (info && info.exists && info.isHostSeat && !info.hostConnected && info.secondsLeft > 0) {
            setHostPrompt({
              variant: "join_as_host",
              roomCode: info.roomCode,
              gameId: info.gameId,
              gameName: info.gameName || "Hosted Game",
              secondsLeft: info.secondsLeft,
            });
            return;
          }
        }
      }
      connectAndJoin({ create: false, audience });
    },
    [roomCodeInput, checkRoomStatus, connectAndJoin]
  );

  // Guard accidental mobile Back swipe & tab close while inside an active room
  useEffect(() => {
    if (!roomState) return undefined;
    try {
      if (!window.history.state?.frigaRoom) {
        window.history.pushState({ frigaRoom: true }, "");
      }
    } catch (_) {}
    const onPopState = () => {
      if (inviteOpen) {
        setInviteOpen(false);
        try { window.history.pushState({ frigaRoom: true }, ""); } catch (_) {}
        return;
      }
      if (soundOpen) {
        setSoundOpen(false);
        try { window.history.pushState({ frigaRoom: true }, ""); } catch (_) {}
        return;
      }
      if (window.confirm("Leave this game room and return to FrigaGames Hub?")) {
        leaveRoom();
      } else {
        try { window.history.pushState({ frigaRoom: true }, ""); } catch (_) {}
      }
    };
    const onBeforeUnload = (e) => {
      if (phase !== "lobby" && phase !== "podium") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [Boolean(roomState), inviteOpen, soundOpen, phase, leaveRoom]);

  // Live host-disconnect countdown mirror
  const [hostGraceTick, setHostGraceTick] = useState(0);
  useEffect(() => {
    const initial = Number(roomState?.hostGraceLeft || 0);
    setHostGraceTick(initial);
    if (initial <= 0) return undefined;
    const iv = setInterval(() => setHostGraceTick((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(iv);
  }, [roomState?.hostGraceLeft]);

  const activeWmKey = roomState ? roomState.gameId : selectedHomeGame;
  const isHost = Boolean(roomState?.players?.find((p) => p.id === roomState.youId)?.isHost);

  return (
    <div className="relative min-h-[100dvh]">
      <div className="liquid-aurora" aria-hidden="true">
        <div className="liquid-orb liquid-orb-1" />
        <div className="liquid-orb liquid-orb-2" />
        <div className="liquid-orb liquid-orb-3" />
      </div>
      <div
        className="watermark-layer"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: getWatermarkSvg(activeWmKey) }}
      />
      <canvas id="confetti-canvas" className="fixed inset-0 pointer-events-none z-50 hidden" aria-hidden="true" />

      {loadingMessage && (
        <div className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-md grid place-items-center p-4" role="status" aria-live="polite">
          <div className="glass-card px-7 py-6 flex flex-col items-center gap-3.5 text-center max-w-xs w-full bg-[var(--glass-bg-elevated)]">
            <div className="relative w-14 h-14 flex items-center justify-center">
              <div className="friga-loader-ring" />
              <div className="absolute inset-1.5 rounded-full bg-[var(--glass-bg-elevated)] grid place-items-center text-lg">
                ✨
              </div>
            </div>
            <div className="font-bold text-sm">{loadingMessage}</div>
            <button
              type="button"
              className="btn-glass px-4 py-1.5 text-xs"
              onClick={() => {
                if (!roomState) {
                  manualLeaveRef.current = true;
                  try { wsRef.current?.close(); } catch (_) {}
                }
                setLoadingMessage("");
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {reconnecting && (
        <div className="fixed top-0 inset-x-0 z-50 text-center py-1.5 text-xs font-bold text-white bg-gradient-to-r from-amber-500 to-rose-500 shadow-lg">
          ⚡ Connection dropped — reconnecting to Room {sessionRef.current.roomCode || ""}...
        </div>
      )}

      {!reconnecting && hostGraceTick > 0 && (
        <div className="fixed top-0 inset-x-0 z-50 text-center py-1.5 text-xs font-bold text-white bg-gradient-to-r from-rose-600 to-amber-500 shadow-lg">
          👑 Host disconnected — room closes in {hostGraceTick}s unless they return
        </div>
      )}

      <div className="fixed top-3.5 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div key={t.id} className="glass-card px-4 py-2 rounded-full text-xs font-bold shadow-xl">
            {t.text}
          </div>
        ))}
      </div>

      {!roomState ? (
        <HomeView
          name={name}
          setName={setName}
          selectedAvatar={selectedAvatar}
          setSelectedAvatar={handleSelectAvatar}
          selectedGame={selectedHomeGame}
          onSelectGame={setSelectedHomeGame}
          roomCodeInput={roomCodeInput}
          setRoomCodeInput={setRoomCodeInput}
          homeError={homeError}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
          muted={audioPrefs.muted || audioPrefs.volume <= 0.01}
          onOpenSound={() => setSoundOpen(true)}
          onOpenSiteQr={() => {
            setInviteOpen(true);
            sound.playModal();
          }}
          onCreateRoom={handleCreateRoomRequest}
          onJoinRoom={handleJoinRoomRequest}
          albumItems={albumItems}
          onClearAlbum={() => {
            localStorage.removeItem(ALBUM_KEY);
            localStorage.removeItem(ALBUM_ROOM_KEY);
            setAlbumItems([]);
            toast("Saved album cleared");
          }}
        />
      ) : phase === "lobby" ? (
        <LobbyView
          roomState={roomState}
          chatLog={chatLog}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
          muted={audioPrefs.muted || audioPrefs.volume <= 0.01}
          onOpenSound={() => setSoundOpen(true)}
          onOpenInvite={() => {
            setInviteOpen(true);
            sound.playModal();
          }}
          onCopyShareLink={async () => {
            try {
              await navigator.clipboard.writeText(shareUrl);
              toast("Invite link copied!");
            } catch (_) {
              setInviteOpen(true);
            }
          }}
          onLeave={leaveRoom}
          onStartGame={() => {
            setLoadingMessage("Starting game...");
            sendWs({ type: "start_game" });
          }}
          sendWs={sendWs}
          onUpdateSettings={(patch) => sendWs({ type: "update_settings", ...roomState.settings, ...patch })}
        />
      ) : phase === "podium" ? (
        <PodiumView
          roomState={roomState}
          podiumData={podiumData}
          isHost={isHost}
          onPlayAgain={() => {
            setLoadingMessage("Returning to lobby...");
            sendWs({ type: "play_again" });
          }}
          onLeave={leaveRoom}
          onToast={toast}
        />
      ) : (
        <ArenaView
          roomState={roomState}
          secretWord={secretWord}
          chatLog={chatLog}
          closeGuess={closeGuess}
          shareUrl={shareUrl}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
          muted={audioPrefs.muted || audioPrefs.volume <= 0.01}
          onOpenSound={() => setSoundOpen(true)}
          onOpenInvite={() => {
            setInviteOpen(true);
            sound.playModal();
          }}
          canvasRef={canvasRef}
          boardRef={boardRef}
          wordChoices={wordChoices}
          turnEndInfo={turnEndInfo}
          reactions={reactions}
          onClearChoices={() => setWordChoices([])}
          onLeave={leaveRoom}
          onToast={toast}
          sendWs={sendWs}
        />
      )}

      <InviteModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        roomCode={roomState?.roomCode}
        shareUrl={shareUrl}
        onToast={toast}
      />
      <SoundModal
        open={soundOpen}
        onClose={() => setSoundOpen(false)}
        audioPrefs={audioPrefs}
        setAudioPrefs={setAudioPrefs}
      />
      <HostRoomPromptModal
        prompt={hostPrompt}
        onEnterOldGame={() => {
          const targetCode = hostPrompt?.roomCode;
          setHostPrompt(null);
          if (targetCode) connectAndJoin({ create: false, reconnectRoom: targetCode });
        }}
        onCreateNewGame={() => {
          const oldCode = hostPrompt?.roomCode;
          const oldGame = hostPrompt?.gameId || selectedHomeGame;
          if (oldCode) localStorage.removeItem(`friga_token_${oldCode}`);
          saveHostedRoom(oldGame, null, oldCode || "");
          clearPreviousRoomState({ clearAlbum: true, clearedCode: oldCode || "" });
          setHostPrompt(null);
          connectAndJoin({ create: true });
        }}
        onCancel={() => setHostPrompt(null)}
      />
    </div>
  );
}
