import React, { useState } from "react";
import { GAME_META, getActiveModifiersList } from "../lib/gameMeta";
import { CritterAvatar, FrigaLogo } from "./CritterAvatar";
import { LobbySettings } from "./LobbySettings";

export function LobbyView({
  roomState,
  chatLog,
  theme,
  onToggleTheme,
  muted,
  onOpenSound,
  onOpenInvite,
  onCopyShareLink,
  onLeave,
  onStartGame,
  sendWs,
  onUpdateSettings,
}) {
  const [chatText, setChatText] = useState("");
  const [armedAction, setArmedAction] = useState("");
  const players = roomState.players || [];
  const you = players.find((p) => p.id === roomState.youId) || null;
  const isHost = Boolean(you && you.isHost);
  const meta = GAME_META[roomState.gameId] || GAME_META.ink_rush;
  const activeCount = players.filter((p) => p.connected && !p.isAudience).length;
  const modifiers = getActiveModifiersList(roomState.gameId, roomState.settings);
  const nightRanked = [...players]
    .filter((p) => (p.nightWins || 0) > 0 || (p.nightScore || 0) > 0)
    .sort((a, b) => (b.nightWins || 0) - (a.nightWins || 0) || (b.nightScore || 0) - (a.nightScore || 0));

  return (
    <section className="relative z-10 max-w-6xl mx-auto px-3 sm:px-6 py-4 flex flex-col gap-4">
      <header className="glass-bar rounded-2xl px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <FrigaLogo compact onClick={onLeave} />
          <button
            type="button"
            className="btn-glass px-2.5 sm:px-3 py-1.5 text-xs shrink-0"
            onClick={onCopyShareLink}
            title="Tap to copy room link"
          >
            <span className="text-[10px] font-extrabold opacity-70">ROOM</span>
            <strong className="tracking-widest">{roomState.roomCode}</strong>
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={onOpenInvite}>
            📲 Invite &amp; QR
          </button>
          <button type="button" className="btn-glass w-9 h-9 text-sm" onClick={onToggleTheme}>
            {theme === "dark" ? "☀️" : "🌙"}
          </button>
          <button type="button" className="btn-glass w-9 h-9 text-sm" onClick={onOpenSound}>
            {muted ? "🔇" : "🔊"}
          </button>
          <button type="button" className="btn-glass px-3 py-1.5 text-xs" onClick={onLeave}>
            Leave
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4 items-start">
        <div className="flex flex-col gap-4">
          <section className="glass-card p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold flex items-center gap-2">
                Players <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">{players.length}</span>
              </h2>
              <span className="text-xs text-[var(--text-muted)]">{meta.minPlayers}+ to start</span>
            </div>

            <ul className="flex flex-col gap-2">
              {players.map((p) => (
                <li
                  key={p.id}
                  className={`flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--surface-subtle)] ${
                    p.connected ? "" : "opacity-55"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CritterAvatar avatar={p.avatar} className="w-9 h-9" />
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate">
                        {p.name}
                        {p.id === roomState.youId ? " (You)" : ""}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {p.isHost ? "👑 Host" : p.isAudience ? "🎟️ Crowd" : p.connected ? "Ready" : "Reconnecting..."}
                      </div>
                    </div>
                  </div>
                  {isHost && p.id !== roomState.youId && (
                    <div className="flex items-center gap-1 shrink-0">
                      {p.connected && !p.isAudience && (
                        <button
                          type="button"
                          className={`btn-glass px-2 py-1 text-[11px] ${armedAction === `host:${p.id}` ? "border-amber-500 bg-amber-500/20 text-amber-600" : ""}`}
                          onClick={() => {
                            const key = `host:${p.id}`;
                            if (armedAction === key) {
                              setArmedAction("");
                              sendWs({ type: "transfer_host", targetId: p.id });
                            } else {
                              setArmedAction(key);
                              setTimeout(() => setArmedAction((cur) => (cur === key ? "" : cur)), 3000);
                            }
                          }}
                        >
                          {armedAction === `host:${p.id}` ? "Tap Confirm" : "👑 Host"}
                        </button>
                      )}
                      <button
                        type="button"
                        className={`btn-glass px-2 py-1 text-[11px] ${armedAction === `kick:${p.id}` ? "border-rose-500 bg-rose-500/20 text-rose-500" : ""}`}
                        onClick={() => {
                          const key = `kick:${p.id}`;
                          if (armedAction === key) {
                            setArmedAction("");
                            sendWs({ type: "kick_player", targetId: p.id });
                          } else {
                            setArmedAction(key);
                            setTimeout(() => setArmedAction((cur) => (cur === key ? "" : cur)), 3000);
                          }
                        }}
                      >
                        {armedAction === `kick:${p.id}` ? "Sure?" : "Remove"}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="glass-card p-4 flex flex-col gap-2.5">
            <h3 className="font-bold text-sm">Chat</h3>
            <div className="max-h-40 overflow-y-auto flex flex-col gap-1.5 text-xs">
              {chatLog.map((m, idx) => (
                <div key={idx} className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-subtle)]">
                  {m.isSystem ? (
                    <span className="font-semibold text-[var(--accent-text)]">{m.text}</span>
                  ) : (
                    <>
                      <strong className="mr-1.5">{m.playerName}:</strong>
                      <span>{m.text}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
            {!roomState.isSpectator && (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatText.trim()) return;
                  sendWs({ type: "guess_chat", text: chatText.trim() });
                  setChatText("");
                }}
              >
                <input
                  className="friga-input py-1.5 text-xs"
                  maxLength={120}
                  placeholder="Say hi to the room..."
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <button type="submit" className="btn-glass px-3 text-xs">
                  Send
                </button>
              </form>
            )}
          </section>

          {nightRanked.length > 0 && (
            <section className="glass-card p-4 flex flex-col gap-2">
              <h3 className="font-bold text-sm">🌙 Game Night Tally</h3>
              <div className="flex flex-col gap-1.5 text-xs">
                {nightRanked.map((p) => (
                  <div key={p.id} className="flex justify-between px-2.5 py-1.5 rounded-lg bg-[var(--surface-subtle)]">
                    <span>{p.name}</span>
                    <strong>
                      🏆 {p.nightWins || 0} wins • {p.nightScore || 0} pts
                    </strong>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <section className="glass-card p-5 flex flex-col gap-4">
          <div>
            <span className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] mb-2">
              {meta.badge}
            </span>
            <h2 className="text-2xl font-bold">{meta.setupTitle}</h2>
            <p className="text-xs text-[var(--text-muted)]">
              {isHost
                ? `Dedicated ${meta.name} room — customize rules below`
                : `Dedicated ${meta.name} room — host controls the rules`}
            </p>
            {modifiers.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {modifiers.map((m) => (
                  <span key={m} className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--surface-subtle)] border border-[var(--glass-border)]">
                    {m}
                  </span>
                ))}
              </div>
            )}
          </div>

          <LobbySettings
            roomState={roomState}
            isHost={isHost}
            isSpectator={roomState.isSpectator}
            isAudience={roomState.isAudience}
            sendWs={sendWs}
            onUpdateSettings={onUpdateSettings}
          />

          <div className="flex flex-col gap-1.5 pt-2">
            {(() => {
              const s = roomState.settings || {};
              const g = roomState.game || {};
              const relayBlocked = roomState.gameId === "ink_rush" && s.ink_mode === "relay" && activeCount < 4;
              const activePlayers = players.filter((p) => p.connected && !p.isAudience);
              const redCnt = activePlayers.filter((p) => (g.teams || {})[p.id] === "red").length;
              const blueCnt = activePlayers.filter((p) => (g.teams || {})[p.id] === "blue").length;
              const squadBlocked = roomState.gameId === "signal_grid" && activeCount >= 4 && (redCnt < 2 || blueCnt < 2);
              const canStart = activeCount >= meta.minPlayers && !relayBlocked && !squadBlocked;
              const blockReason = activeCount < meta.minPlayers
                ? `Tap Invite & QR above so at least ${meta.minPlayers} players join!`
                : relayBlocked
                  ? "🔗 Relay Chain needs at least 4 connected players!"
                  : squadBlocked
                    ? "📡 Each Squad needs at least 2 players — tap Join Team or Swap Squads!"
                    : `${activeCount} friends ready — let's play ${meta.name}!`;
              return (
                <>
                  {isHost && (
                    <button
                      type="button"
                      disabled={!canStart}
                      className="btn-primary py-3.5 text-base w-full"
                      onClick={onStartGame}
                    >
                      Start {meta.name} →
                    </button>
                  )}
                  <p className="text-xs text-center text-[var(--text-muted)]">
                    {isHost ? blockReason : `Waiting for host to start ${meta.name}...`}
                  </p>
                </>
              );
            })()}
          </div>
        </section>
      </div>
    </section>
  );
}
