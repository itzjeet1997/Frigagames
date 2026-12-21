import React, { useEffect, useState } from "react";
import { generateQrSvg } from "../lib/qr";
import { sound } from "../lib/sound";
import { AppleSwitch, SegmentedControl } from "./GlassControls";

export function InviteModal({ open, onClose, roomCode, shareUrl, onToast }) {
  const [copied, setCopied] = useState(false);
  if (!open || !shareUrl) return null;

  const isRoomMode = Boolean(roomCode);
  const isLoopback = shareUrl.includes("127.0.0.1") || shareUrl.includes("localhost");

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onToast(isRoomMode ? "Share link copied!" : "Website link copied!");
      setTimeout(() => setCopied(false), 1600);
    } catch (_) {
      onToast("Copy failed — select link manually");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-md overflow-y-auto grid place-items-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-card w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 flex flex-col gap-3.5 bg-[var(--glass-bg-elevated)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold">{isRoomMode ? "Invite Friends" : "Share FrigaGames"}</h2>
          <button type="button" className="btn-glass w-8 h-8 rounded-full" onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          {isRoomMode
            ? "Friends on the same Wi-Fi (or cloud link) can scan this QR code with their phone camera:"
            : "Have friends scan this QR code with their phone camera to jump straight to FrigaGames:"}
        </p>
        <div
          className="self-center p-3 bg-white rounded-3xl shadow-md"
          dangerouslySetInnerHTML={{ __html: generateQrSvg(shareUrl, 200) }}
        />
        {isRoomMode && (
          <div className="text-center text-base">
            Room Code: <strong className="text-[var(--accent-text)] tracking-widest">{roomCode}</strong>
          </div>
        )}
        <input className="friga-input text-xs text-center" type="text" readOnly value={shareUrl} />
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          {isLoopback
            ? "⚠️ This link uses localhost/127.0.0.1. Run python3 server.py in Terminal for a Wi-Fi IP phones can reach."
            : "📶 Link ready — friends scan or open the link to jump straight in!"}
        </p>
        <div className="flex gap-2">
          <button type="button" className="btn-primary flex-1 py-2.5 text-sm" onClick={copyLink}>
            {copied ? "✅ Copied!" : "Copy Link"}
          </button>
          {typeof navigator !== "undefined" && navigator.share && (
            <button
              type="button"
              className="btn-glass px-4 py-2.5 text-sm"
              onClick={() =>
                navigator
                  .share({
                    title: isRoomMode ? "Join my FrigaGames room!" : "Play FrigaGames!",
                    text: isRoomMode ? `Jump into room ${roomCode} on FrigaGames:` : "Let's play FrigaGames together:",
                    url: shareUrl,
                  })
                  .catch(() => {})
              }
            >
              Share...
            </button>
          )}
        </div>
        {isRoomMode && (
          <button
            type="button"
            className="btn-glass py-2.5 text-xs w-full"
            onClick={() => window.open(`${shareUrl}&mode=tv`, "_blank", "noopener")}
          >
            📺 Open TV / Big-Screen Display
          </button>
        )}
      </div>
    </div>
  );
}

export function SoundModal({ open, onClose, audioPrefs, setAudioPrefs }) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-md overflow-y-auto grid place-items-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-card w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 flex flex-col gap-3.5 bg-[var(--glass-bg-elevated)]">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Sound &amp; Voice</h2>
          <button type="button" className="btn-glass w-8 h-8 rounded-full" onClick={onClose}>
            ✕
          </button>
        </div>

        <AppleSwitch
          icon="🔇"
          label="Mute All Audio"
          checked={audioPrefs.muted}
          onChange={(val) => {
            sound.setMuted(val);
            setAudioPrefs((p) => ({ ...p, muted: val }));
          }}
        />

        <div className="rounded-2xl p-3 bg-[var(--surface-subtle)] border border-[var(--glass-border)] flex flex-col gap-1.5">
          <div className="flex justify-between text-xs font-bold text-[var(--text-muted)]">
            <span>MASTER VOLUME</span>
            <span className="text-indigo-500">{Math.round(audioPrefs.volume * 100)}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            className="w-full accent-indigo-500 cursor-pointer"
            value={Math.round(audioPrefs.volume * 100)}
            onChange={(e) => {
              const v = Number(e.target.value) / 100;
              sound.setVolume(v);
              if (audioPrefs.muted && v > 0) sound.setMuted(false);
              setAudioPrefs((p) => ({ ...p, volume: v, muted: v <= 0 ? p.muted : false }));
            }}
          />
        </div>

        <SegmentedControl
          label="Sound Style"
          value={audioPrefs.pack}
          options={[
            { value: "arcade", label: "🕹️ Arcade" },
            { value: "marimba", label: "🪵 Marimba" },
            { value: "minimal", label: "✨ Minimal" },
          ]}
          onChange={(pack) => {
            sound.setPack(pack);
            setAudioPrefs((p) => ({ ...p, pack }));
            sound.playPreview();
          }}
        />

        <AppleSwitch
          icon="⏱️"
          label="Button Clicks & Clock Ticks"
          checked={audioPrefs.uiClicks}
          onChange={(val) => {
            sound.setUiClicks(val);
            setAudioPrefs((p) => ({ ...p, uiClicks: val }));
            if (val) sound.playClick();
          }}
        />

        <AppleSwitch
          icon="🗣️"
          label="Speak Game Prompts Aloud"
          description="Reads prompts & debate calls out loud"
          checked={audioPrefs.speechEnabled}
          onChange={(val) => {
            sound.setSpeechEnabled(val);
            setAudioPrefs((p) => ({ ...p, speechEnabled: val }));
            if (val) sound.speakPrompt("Voice prompts enabled!");
          }}
        />

        <button
          type="button"
          className="btn-primary py-2.5 text-sm w-full"
          onClick={() => sound.playPreview()}
        >
          🎵 Preview Sound
        </button>
      </div>
    </div>
  );
}

export function HostRoomPromptModal({ prompt, onEnterOldGame, onCreateNewGame, onCancel }) {
  const [secs, setSecs] = useState(prompt?.secondsLeft || 0);

  useEffect(() => {
    setSecs(prompt?.secondsLeft || 0);
    if (!prompt) return undefined;
    const iv = setInterval(() => {
      setSecs((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(iv);
  }, [prompt]);

  if (!prompt) return null;
  const isJoinVariant = prompt.variant === "join_as_host";

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-md overflow-y-auto grid place-items-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-card w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 flex flex-col gap-3.5 bg-[var(--glass-bg-elevated)] phase-enter">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">
            {isJoinVariant ? `Enter Hosted Room ${prompt.roomCode}?` : `Old ${prompt.gameName} Room Open`}
          </h2>
          <button type="button" className="btn-glass w-8 h-8 rounded-full" onClick={onCancel} aria-label="Close">
            ✕
          </button>
        </div>

        <p className="text-sm text-[var(--text-muted)] leading-relaxed">
          You left <strong>{prompt.gameName}</strong> (Room{" "}
          <strong className="text-[var(--accent-text)] tracking-widest">{prompt.roomCode}</strong>).
          {secs > 0
            ? ` It stays open for ${secs}s before closing automatically.`
            : " Its return window is nearly up!"}
        </p>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button type="button" className="btn-primary flex-1 py-2.5 text-sm" onClick={onEnterOldGame}>
            Enter Old Game ({prompt.roomCode})
          </button>
          {isJoinVariant ? (
            <button type="button" className="btn-glass flex-1 py-2.5 text-sm" onClick={onCancel}>
              Cancel
            </button>
          ) : (
            <button type="button" className="btn-glass flex-1 py-2.5 text-sm" onClick={onCreateNewGame}>
              Create a New Game
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
