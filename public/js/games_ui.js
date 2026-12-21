import { renderAvatarSvg } from "./avatars.js";
import { CANVAS_H, CANVAS_W, renderActionsToCanvas } from "./canvas.js";

const openAccordions = new Set(["ink_packs", "odd_cats"]);

function formatDrawTime(sec) {
  const s = Number(sec || 0);
  if (s < 60) return `${s}sec`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}min ${rem}sec` : `${m}min`;
}

export function getActiveModifiersList(state) {
  const s = state.settings || {};
  const gid = state.gameId || "ink_rush";
  const mods = [];
  if (s.safe_mode) mods.push("👶 Family-Safe");
  if (gid === "ink_rush") {
    if (s.ink_mode === "knockoff") mods.push("⚡ Knock-Off");
    else if (s.ink_mode === "relay") mods.push("🔗 Relay Chain");
    if (s.ink_vanishing) mods.push("👻 Vanishing Ink");
    if (s.ink_panic) mods.push("⏱️ Panic 20s");
  } else if (gid === "hidden_mole") {
    const imp = Number(s.mole_imposters ?? 1);
    const wht = Number(s.mole_whites ?? 1);
    if (imp > 0) mods.push(`🕵️ ${imp} Imposter${imp > 1 ? "s" : ""}`);
    if (wht > 0) mods.push(`⬜ ${wht} White${wht > 1 ? "s" : ""}`);
    if (Number(s.mole_discussion_time || 0) > 0) mods.push(`🗣️ ${s.mole_discussion_time}s Debate`);
  } else if (gid === "signal_grid") {
    if (Number(s.grid_turn_time || 0) > 0) mods.push(`⏱️ ${s.grid_turn_time}s Turn`);
  }
  return mods;
}

function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null && text !== "") node.textContent = text;
  return node;
}

function makeAccordion(key, summaryText, contentNode, defaultOpen = false) {
  const det = document.createElement("details");
  det.className = "glass-accordion";
  if (openAccordions.has(key) || defaultOpen) {
    det.open = true;
    openAccordions.add(key);
  }
  det.addEventListener("toggle", () => {
    if (det.open) openAccordions.add(key);
    else openAccordions.delete(key);
  });
  const sum = document.createElement("summary");
  sum.textContent = summaryText;
  const body = el("div", "accordion-body");
  body.appendChild(contentNode);
  det.append(sum, body);
  return det;
}

/* ================= LOBBY SETTINGS RENDERERS ================= */
export function renderGameLobbySettings(container, state, isHost, sendWs, sendSettingsUpdate) {
  container.innerHTML = "";
  const gid = state.gameId || "ink_rush";
  const s = state.settings || {};

  if (gid === "ink_rush") {
    const audienceCount = (state.players || []).filter((p) => p.connected && p.isAudience).length;
    const modeOpts = audienceCount > 0 ? ["classic", "knockoff", "relay"] : ["classic", "relay"];
    const gridOpts = el("div", "settings-compact-grid");
    gridOpts.appendChild(
      makeSelectRow(
        "Ink Mode",
        modeOpts,
        audienceCount === 0 && s.ink_mode === "knockoff" ? "classic" : s.ink_mode || "classic",
        (v) => (v === "knockoff" ? "⚡ Speed Knock-Off" : v === "relay" ? "🔗 Relay Chain" : "🎨 Classic Guess"),
        isHost,
        (v) => sendSettingsUpdate({ ink_mode: v }),
        true
      )
    );
    gridOpts.appendChild(
      makeSelectRow("Rounds", [2, 3, 5, 7, 10], s.rounds, (v) => `${v} rounds`, isHost, (v) => sendSettingsUpdate({ rounds: v }))
    );
    gridOpts.appendChild(
      makeSelectRow("Draw Time", [30, 45, 60, 90, 120, 150, 180], s.draw_time ?? 90, formatDrawTime, isHost, (v) => sendSettingsUpdate({ draw_time: v }))
    );
    gridOpts.appendChild(
      makeSelectRow("Word Choices", [2, 3, 4, 5], s.word_choices, (v) => `${v} words`, isHost, (v) => sendSettingsUpdate({ word_choices: v }))
    );
    gridOpts.appendChild(
      makeSelectRow("Auto Hints", [0, 1, 2, 3], s.max_hints, (v) => (v === 0 ? "None" : `${v} letters`), isHost, (v) => sendSettingsUpdate({ max_hints: v }))
    );
    container.appendChild(gridOpts);

    // Party Modifiers (Collapsible)
    const modGrid = el("div", "packs-grid");
    modGrid.appendChild(
      makeToggleChip("👻 Vanishing Ink", Boolean(s.ink_vanishing), isHost, (val) => sendSettingsUpdate({ ink_vanishing: val }))
    );
    modGrid.appendChild(
      makeToggleChip("⚡ Panic Mode (20s on 1st guess)", Boolean(s.ink_panic), isHost, (val) => sendSettingsUpdate({ ink_panic: val }))
    );
    modGrid.appendChild(
      makeToggleChip("👶 Family-Safe Filter", Boolean(s.safe_mode), isHost, (val) => sendSettingsUpdate({ safe_mode: val }))
    );
    const modCount = [s.ink_vanishing, s.ink_panic, s.safe_mode].filter(Boolean).length;
    container.appendChild(
      makeAccordion("ink_mods", `✨ Party Modifiers${modCount ? ` (${modCount} active)` : ""}`, modGrid, modCount > 0)
    );

    // Word Packs (Collapsible)
    const active = new Set(s.packs || []);
    const grid = el("div", "packs-grid");
    (state.packCatalog || []).forEach((pack) => {
      const btn = el("button", `pack-chip${active.has(pack.id) ? " active" : ""}`, `${pack.emoji} ${pack.label}`);
      btn.type = "button";
      btn.disabled = !isHost;
      btn.addEventListener("click", () => {
        if (!isHost) return;
        const next = new Set(s.packs || []);
        if (next.has(pack.id)) {
          if (next.size > 1) next.delete(pack.id);
        } else {
          next.add(pack.id);
        }
        sendSettingsUpdate({ packs: Array.from(next) });
      });
      grid.appendChild(btn);
    });
    container.appendChild(
      makeAccordion("ink_packs", `🎨 Word Packs (${active.size} selected)`, grid, true)
    );
    return;
  }

  if (gid === "thats_odd") {
    const gridOpts = el("div", "settings-compact-grid");
    gridOpts.appendChild(
      makeSelectRow("Rounds", [3, 5, 7, 10], s.odd_rounds, (v) => `${v} rounds`, isHost, (v) => sendSettingsUpdate({ odd_rounds: v }))
    );
    gridOpts.appendChild(
      makeSelectRow("Answer Time", [25, 40, 60, 75], s.odd_answer_time, (v) => `${v} sec`, isHost, (v) => sendSettingsUpdate({ odd_answer_time: v }))
    );
    container.appendChild(gridOpts);

    const active = new Set(s.odd_categories || []);
    const grid = el("div", "packs-grid");
    (state.oddCategories || []).forEach((cat) => {
      const btn = el("button", `pack-chip${active.has(cat.id) ? " active" : ""}`, `${cat.emoji} ${cat.label}`);
      btn.type = "button";
      btn.disabled = !isHost;
      btn.addEventListener("click", () => {
        if (!isHost) return;
        const next = new Set(s.odd_categories || []);
        if (next.has(cat.id)) {
          if (next.size > 1) next.delete(cat.id);
        } else {
          next.add(cat.id);
        }
        sendSettingsUpdate({ odd_categories: Array.from(next) });
      });
      grid.appendChild(btn);
    });
    container.appendChild(
      makeAccordion("odd_cats", `📂 Question Categories (${active.size}/5 active)`, grid, true)
    );

    const oddMods = el("div", "packs-grid");
    oddMods.appendChild(
      makeToggleChip("👶 Family-Safe Filter", Boolean(s.safe_mode), isHost, (val) => sendSettingsUpdate({ safe_mode: val }))
    );
    container.appendChild(oddMods);

    container.appendChild(
      makeAccordion(
        "odd_rules",
        "📖 How That's Odd Works",
        makeRuleBox("", [
          "Every round asks a question from one of the 5 categories (or your custom prompts).",
          "Duplicate / similar obvious answers score low (+50 pts).",
          "Relevant, wildly creative answers voted Out-of-the-Box score big (+150 + 110/vote)!",
          "Off-topic gibberish gets flagged out for 0 pts.",
        ])
      )
    );
    return;
  }

  if (gid === "hidden_mole") {
    const activeCount = Math.max(
      3,
      (state.players || []).filter((p) => p.connected && !p.isAudience).length
    );
    const maxBad = Math.max(1, Math.floor((activeCount - 1) / 2));
    const autoImp = Math.floor((maxBad + 1) / 2);
    const autoWhite = maxBad - autoImp;
    const autoCiv = activeCount - maxBad;

    const autoBanner = el(
      "div",
      "rule-box-simple",
      `Auto Role Split (${activeCount} players): ${autoCiv} Civilians • ${autoImp} Imposter${autoImp > 1 ? "s" : ""} • ${autoWhite} White${autoWhite === 1 ? "" : "s"}`
    );
    container.appendChild(autoBanner);

    const gridOpts = el("div", "settings-compact-grid");
    gridOpts.appendChild(
      makeSelectRow("Rounds", [1, 3, 5], s.mole_rounds, (v) => `${v} rounds`, isHost, (v) => sendSettingsUpdate({ mole_rounds: v }))
    );
    gridOpts.appendChild(
      makeSelectRow("Clue Time", [20, 25, 40, 60], s.mole_clue_time, (v) => `${v} sec`, isHost, (v) => sendSettingsUpdate({ mole_clue_time: v }))
    );
    gridOpts.appendChild(
      makeSelectRow("Debate Timer", [0, 15, 25, 45], s.mole_discussion_time ?? 25, (v) => (v === 0 ? "Skip Debate" : `${v} sec`), isHost, (v) => sendSettingsUpdate({ mole_discussion_time: v }))
    );
    container.appendChild(gridOpts);

    const modGrid = el("div", "packs-grid");
    modGrid.appendChild(
      makeToggleChip("👶 Family-Safe Filter", Boolean(s.safe_mode), isHost, (val) => sendSettingsUpdate({ safe_mode: val }))
    );
    container.appendChild(modGrid);

    container.appendChild(
      makeAccordion(
        "mole_rules",
        "📖 How House of Decoy Works",
        makeRuleBox("", [
          "Classic Bank (1,000 Word Pairs): Civilians get the Secret Word, Imposters get a similar word, Whites get NO word.",
          "Imposters + Whites are always fewer than Civilians.",
          "Catch all Imposters & Whites -> Civilians split 10 pts (even eliminated ones!).",
          "Caught White can guess Civilians' word for +10 pts!",
        ])
      )
    );
    return;
  }

  if (gid === "blitz_quiz") {
    const gridOpts = el("div", "settings-compact-grid");
    gridOpts.appendChild(
      makeSelectRow("Questions", [3, 5, 8, 12], s.blitz_rounds || 5, (v) => `${v} questions`, isHost, (v) => sendSettingsUpdate({ blitz_rounds: v }))
    );
    gridOpts.appendChild(
      makeSelectRow("Answer Timer", [12, 18, 25, 30], s.blitz_time || 18, (v) => `${v} sec`, isHost, (v) => sendSettingsUpdate({ blitz_time: v }))
    );
    container.appendChild(gridOpts);

    const modGrid = el("div", "packs-grid");
    modGrid.appendChild(
      makeToggleChip("👶 Family-Safe Filter", Boolean(s.safe_mode), isHost, (val) => sendSettingsUpdate({ safe_mode: val }))
    );
    container.appendChild(modGrid);

    container.appendChild(
      makeAccordion(
        "blitz_rules",
        "📖 How Blitz Gambit Works",
        makeRuleBox("", [
          "Decode Emoji Riddles and True/False twists faster than your friends.",
          "Speed earns bonus points — consecutive correct answers stack 🔥 Streak Multipliers!",
          "See live vote distribution bars after every reveal.",
        ]),
        true
      )
    );
    return;
  }

  if (gid === "signal_grid") {
    const topBar = el("div", "settings-compact-grid");
    topBar.appendChild(
      makeSelectRow("Blitz Turn Timer", [0, 60, 90], s.grid_turn_time || 0, (v) => (v === 0 ? "Off (Relaxed)" : `${v} sec / turn`), isHost, (v) => sendSettingsUpdate({ grid_turn_time: v }))
    );
    container.appendChild(topBar);

    const sgMods = el("div", "packs-grid");
    sgMods.appendChild(
      makeToggleChip("👶 Family-Safe Filter", Boolean(s.safe_mode), isHost, (val) => sendSettingsUpdate({ safe_mode: val }))
    );
    if (isHost) {
      const swapBtn = el("button", "pack-chip swap-chip", "🔀 Swap Squads & Leads");
      swapBtn.type = "button";
      swapBtn.addEventListener("click", () => sendWs({ type: "swap_grid_teams" }));
      sgMods.appendChild(swapBtn);
    }
    container.appendChild(sgMods);

    const g = state.game || {};
    const teams = g.teams || {};
    const roles = g.roles || {};
    const connectedCount = state.players.filter((p) => p.connected).length;

    if (connectedCount < 4) {
      container.appendChild(
        makeRuleBox("Co-op Mode (2–3 Players)", [
          "With 2–3 friends, Blind Matrix plays in Co-op mode!",
          "With 4+ players, it switches to Red Team vs Blue Team (Yellow = Common Word, Black = Kill Word)!",
        ])
      );
    } else {
      const squadBox = el("div", "squad-setup-grid");
      ["red", "blue"].forEach((teamId) => {
        const card = el("div", `squad-card squad-${teamId}`);
        const title = teamId === "red" ? "🔴 Red Team" : "🔵 Blue Team";
        card.appendChild(el("h4", "", title));
        const list = el("div", "squad-members");
        state.players.filter((p) => (teams[p.id] || "red") === teamId).forEach((p) => {
          const isLead = roles[p.id] === "lead";
          const row = el("div", "squad-member-pill", `${p.name}${isLead ? " • 🕵️ Lead" : ""}`);
          list.appendChild(row);
        });
        card.appendChild(list);

        if (!state.isSpectator) {
          const actions = el("div", "squad-btn-row");
          const joinBtn = el("button", "btn btn-glass btn-xs", "Join Squad");
          joinBtn.type = "button";
          joinBtn.addEventListener("click", () => sendWs({ type: "grid_join_team", team: teamId, role: "operative" }));
          const leadBtn = el("button", "btn btn-accent btn-xs", "Be Signal Lead");
          leadBtn.type = "button";
          leadBtn.addEventListener("click", () => sendWs({ type: "grid_join_team", team: teamId, role: "lead" }));
          actions.append(joinBtn, leadBtn);
          card.appendChild(actions);
        }
        squadBox.appendChild(card);
      });
      container.appendChild(squadBox);
    }
  }
}

function makeToggleChip(label, active, isHost, onToggle) {
  const btn = el("button", `pack-chip${active ? " active" : ""}`, label);
  btn.type = "button";
  btn.disabled = !isHost;
  btn.addEventListener("click", () => {
    if (isHost) onToggle(!active);
  });
  return btn;
}

function makePackShareRow(kind, getData, applyData, isHost) {
  const row = el("div", "pack-share-row");
  const exportBtn = el("button", "btn btn-glass btn-xs", "📤 Copy Pack Code");
  exportBtn.type = "button";
  exportBtn.addEventListener("click", async () => {
    const code = makePackCode(kind, getData());
    try {
      await navigator.clipboard.writeText(code);
      exportBtn.textContent = "✅ Code Copied!";
    } catch (_) {
      window.prompt("Copy your custom pack code:", code);
    }
    setTimeout(() => {
      exportBtn.textContent = "📤 Copy Pack Code";
    }, 1800);
  });
  row.appendChild(exportBtn);

  if (isHost) {
    const importBtn = el("button", "btn btn-glass btn-xs", "📥 Import Code");
    importBtn.type = "button";
    importBtn.addEventListener("click", () => {
      const pasted = window.prompt("Paste a FRIGA:... custom pack code:");
      if (!pasted) return;
      try {
        const data = parsePackCode(pasted, kind);
        if (!data) throw new Error("Invalid code");
        applyData(data);
        importBtn.textContent = "✅ Imported!";
        setTimeout(() => {
          importBtn.textContent = "📥 Import Code";
        }, 1600);
      } catch (_) {
        window.alert("Could not read that FRIGA pack code. Check that the full code was pasted.");
      }
    });
    row.appendChild(importBtn);
  }
  return row;
}

function makeSelectRow(label, values, activeVal, fmt, isHost, onPick, asString = false) {
  const row = el("div", "select-setting-card");
  row.appendChild(el("label", "", label));
  const sel = document.createElement("select");
  sel.className = "glass-select";
  sel.disabled = !isHost;
  values.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = String(v);
    opt.textContent = fmt(v);
    if (String(activeVal) === String(v)) opt.selected = true;
    sel.appendChild(opt);
  });
  sel.addEventListener("change", () => {
    if (isHost) onPick(asString ? sel.value : Number(sel.value));
  });
  row.appendChild(sel);
  return row;
}

function makeRuleBox(title, bullets) {
  const box = el("div", "rule-box");
  if (title) box.appendChild(el("div", "rule-box-title", title));
  const ul = el("ul", "rule-list");
  bullets.forEach((b) => ul.appendChild(el("li", "", b)));
  box.appendChild(ul);
  return box;
}

/* ================= THAT'S ODD STAGE ================= */
export function renderThatsOddStage(container, state, sendWs) {
  container.innerHTML = "";
  const g = state.game;
  const cat = g.category || {};

  const promptCard = el("div", "glass-card odd-prompt-card");
  promptCard.appendChild(el("div", "category-pill", `${cat.emoji || "💡"} ${cat.label || "Prompt"}`));
  promptCard.appendChild(el("h2", "odd-prompt-text", g.prompt || ""));
  container.appendChild(promptCard);

  if (g.phase === "answering") {
    const box = el("div", "glass-card odd-answer-box");
    if (state.isSpectator || state.isAudience) {
      box.appendChild(el("div", "status-hero-icon", state.isAudience ? "🎟️" : "📺"));
      box.appendChild(el("h3", "", `${g.submittedCount}/${state.players.filter((p) => p.connected).length} answers locked in`));
      box.appendChild(el("p", "hint-sub", state.isAudience ? "Hang tight — you'll vote on their answers next!" : "Players are typing on their phones..."));
    } else if (g.yourAnswer) {
      box.appendChild(el("div", "status-hero-icon", "✅"));
      box.appendChild(el("h3", "", `Locked in: "${g.yourAnswer}"`));
      box.appendChild(
        el("p", "hint-sub", `Waiting for friends (${g.submittedCount}/${state.players.filter((p) => p.connected).length} submitted)...`)
      );
    } else {
      box.appendChild(el("p", "hint-sub", "Type a relevant answer — obvious ones earn less, clever & weird ones score big!"));
      const form = el("form", "odd-form");
      const inp = document.createElement("input");
      inp.type = "text";
      inp.maxLength = 64;
      inp.placeholder = "Your wildly relevant answer...";
      inp.autocomplete = "off";
      const btn = el("button", "btn btn-primary", "Lock Answer");
      btn.type = "submit";
      form.append(inp, btn);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const val = inp.value.trim();
        if (val) sendWs({ type: "odd_submit_answer", text: val });
      });
      box.appendChild(form);
    }
    container.appendChild(box);
    return;
  }

  if (g.phase === "voting" || g.phase === "reveal") {
    const banner = el(
      "div",
      "odd-phase-note",
      g.phase === "voting"
        ? "Pick the most Out-of-the-Box relevant answer 🔥 (or flag off-topic ❌)"
        : "Round Results — Common vs Out-of-the-Box!"
    );
    container.appendChild(banner);

    const grid = el("div", "odd-cards-grid");
    (g.cards || []).forEach((card) => {
      const cEl = el(
        "div",
        `glass-card odd-answer-card${card.votedByYou ? " voted" : ""}${card.tier === "out_of_box" ? " tier-gold" : ""}${card.tier === "offtopic" ? " tier-off" : ""}`
      );
      const top = el("div", "odd-card-top");
      top.appendChild(el("span", "odd-card-tag", card.authorName ? card.authorName : card.label));
      if (card.isCommon) {
        top.appendChild(el("span", "badge-common", "🐑 Common"));
      }
      cEl.appendChild(top);

      cEl.appendChild(el("div", "odd-card-answer", card.text));

      if (g.phase === "voting") {
        if (state.isSpectator) {
          cEl.appendChild(el("div", "hint-sub", "Voting on phones..."));
        } else if (card.isSelf) {
          cEl.appendChild(el("div", "hint-sub", "Your submission"));
        } else {
          const actions = el("div", "odd-card-actions");
          const voteBtn = el("button", `btn btn-sm ${card.votedByYou ? "btn-primary" : "btn-glass"}`, card.votedByYou ? "🔥 Voted!" : "🔥 Out-of-Box");
          voteBtn.type = "button";
          voteBtn.addEventListener("click", () => sendWs({ type: "odd_vote", targetId: card.id }));

          const flagBtn = el("button", `btn btn-sm ${card.flaggedByYou ? "btn-danger-soft" : "btn-ghost"}`, card.flaggedByYou ? "❌ Flagged" : "❌ Off-Topic");
          flagBtn.type = "button";
          flagBtn.addEventListener("click", () => sendWs({ type: "odd_flag_offtopic", targetId: card.id }));
          actions.append(voteBtn, flagBtn);
          cEl.appendChild(actions);
        }
      } else {
        const tierLabels = {
          out_of_box: "🤯 Out-of-the-Box!",
          unique: "✨ Creative & Unique",
          common: "🐑 Common Mind",
          offtopic: "❌ Off-Topic",
        };
        const foot = el("div", "odd-card-foot");
        const authorChip = el("div", "odd-author-chip");
        if (card.authorAvatar) {
          const avWrap = el("span", "mini-critter");
          avWrap.innerHTML = renderAvatarSvg(card.authorAvatar);
          authorChip.append(avWrap, el("span", "", `${tierLabels[card.tier] || ""}`));
        }
        foot.append(authorChip, el("strong", "odd-pts", `+${card.points}`));
        cEl.appendChild(foot);
      }

      grid.appendChild(cEl);
    });
    container.appendChild(grid);

    if (g.phase === "reveal" && (g.cards || []).length > 0) {
      const totalV = Math.max(1, Number(g.totalVotes || 0));
      const chart = el("div", "glass-card vote-chart-card");
      chart.appendChild(el("h4", "vote-chart-title", `📊 Crowd Vote Chart (${g.totalVotes || 0} votes)`));
      [...(g.cards || [])]
        .sort((a, b) => (b.votes || 0) - (a.votes || 0))
        .forEach((card) => {
          const pct = Math.round(((card.votes || 0) / totalV) * 100);
          const row = el("div", "vote-bar-row");
          const lbl = el("span", "vote-bar-label", `${card.authorName || card.label}: "${card.text}"`);
          const track = el("div", "vote-bar-track");
          const fill = el("div", `vote-bar-fill${card.tier === "out_of_box" ? " gold" : ""}`);
          fill.style.width = `${Math.max(4, pct)}%`;
          track.appendChild(fill);
          const countEl = el("span", "vote-bar-count", `${card.votes || 0} (${pct}%)`);
          row.append(lbl, track, countEl);
          chart.appendChild(row);
        });
      container.appendChild(chart);
    }

    if (g.phase === "voting" && !g.doneVoting && !state.isSpectator) {
      const doneBtn = el("button", "btn btn-glass", "Skip / Done Voting →");
      doneBtn.type = "button";
      doneBtn.addEventListener("click", () => sendWs({ type: "odd_done_voting" }));
      container.appendChild(doneBtn);
    }
  }
}

/* ================= HIDDEN MOLE STAGE ================= */
let molePrivacyHidden = false;

export function renderHiddenMoleStage(container, state, sendWs) {
  container.innerHTML = "";
  const g = state.game;

  const isWhiteRole = (g.yourRole || "civilian") === "white";
  const isImpRole = (g.yourRole || "civilian") === "imposter";
  const eliminatedSet = new Set(g.eliminatedIds || []);
  const alivePlayers = state.players.filter((p) => p.connected && !p.isAudience && !eliminatedSet.has(p.id));
  const isElim = Boolean(g.isEliminated);

  if (state.isSpectator || state.isAudience) {
    const tvCard = el("div", "glass-card mole-secret-bar");
    const info = el("div", "mole-secret-info");
    info.appendChild(el("span", "category-pill", `📂 Category: ${g.category || "—"}`));
    info.appendChild(
      el(
        "div",
        "mole-secret-main",
        g.phase === "round_end"
          ? `🔑 Civilian Word: ${g.secretWord}`
          : state.isAudience
            ? "🎟️ Audience Watch — Listen to clues!"
            : "📺 TV Display — Secret roles & words are on players' phones"
      )
    );
    tvCard.appendChild(info);
    container.appendChild(tvCard);
  } else {
    const roleCard = el("div", `glass-card mole-secret-bar${(isImpRole || isWhiteRole) && !molePrivacyHidden ? " is-mole" : ""}`);
    const roleLeft = el("div", "mole-secret-info");
    roleLeft.appendChild(el("span", "category-pill", `📂 ${g.category || "—"}${isElim ? " • 👻 Eliminated" : ""}`));

    if (molePrivacyHidden) {
      roleLeft.appendChild(el("div", "mole-secret-main", "🙈 Secret Hidden (Tap Eye to Peek)"));
    } else if (g.phase === "round_end") {
      roleLeft.appendChild(el("div", "mole-secret-main", `Civilian Word: ${g.secretWord}`));
    } else if (isWhiteRole) {
      roleLeft.appendChild(el("div", "mole-secret-main", "⬜ WHITE — You have NO word! Blend in."));
    } else if (isImpRole) {
      roleLeft.appendChild(el("div", "mole-secret-main", `🕵️ IMPOSTER — Similar Word: ${g.secretWord}`));
    } else {
      roleLeft.appendChild(el("div", "mole-secret-main", `🏡 CIVILIAN — Secret Word: ${g.secretWord}`));
    }

    const eyeBtn = el("button", "btn btn-glass btn-sm", molePrivacyHidden ? "👁️ Peek" : "🙈 Hide");
    eyeBtn.type = "button";
    eyeBtn.addEventListener("click", () => {
      molePrivacyHidden = !molePrivacyHidden;
      renderHiddenMoleStage(container, state, sendWs);
    });
    roleCard.append(roleLeft, eyeBtn);
    container.appendChild(roleCard);
  }

  if (g.phase === "role_reveal") {
    const box = el("div", "glass-card center-stage-box");
    box.appendChild(el("h2", "", "Memorize Your Role!"));
    box.appendChild(el("p", "hint-sub", "Hide your screen if friends are next to you. Tap Ready when set."));
    if (!state.isSpectator) {
      const readyBtn = el(
        "button",
        `btn btn-lg ${g.youReady ? "btn-glass" : "btn-primary"}`,
        g.youReady ? `✅ Ready (${g.readyCount}/${alivePlayers.length})` : "I'm Ready! 👍"
      );
      readyBtn.type = "button";
      readyBtn.disabled = Boolean(g.youReady);
      readyBtn.addEventListener("click", () => sendWs({ type: "mole_ready" }));
      box.appendChild(readyBtn);
    }
    container.appendChild(box);
    return;
  }

  if ((g.clues || []).length > 0 || g.phase === "clue_turn") {
    const clueBoard = el("div", "glass-card mole-clue-board");
    clueBoard.appendChild(el("h3", "", `Clue Trail (Cycle ${g.cycle || 1})`));
    const list = el("div", "mole-clue-list");
    (g.clues || []).forEach((c) => {
      const item = el("div", "mole-clue-pill");
      const av = el("span", "mini-critter");
      av.innerHTML = renderAvatarSvg(c.avatar);
      item.append(av, el("strong", "", `${c.name}:`), el("span", "", c.clue));
      list.appendChild(item);
    });
    if ((g.clues || []).length === 0) {
      list.appendChild(el("span", "hint-sub", "Waiting for first clue..."));
    }
    clueBoard.appendChild(list);
    container.appendChild(clueBoard);
  }

  if (g.phase === "clue_turn") {
    const speaker = state.players.find((p) => p.id === g.activeSpeakerId);
    const box = el("div", "glass-card center-stage-box");
    if (!state.isSpectator && !state.isAudience && !isElim && g.activeSpeakerId === state.youId) {
      box.appendChild(el("h3", "", "🎤 Your Turn! Give a subtle clue"));
      const form = el("form", "odd-form");
      const inp = document.createElement("input");
      inp.type = "text";
      inp.maxLength = 32;
      inp.placeholder = isImpRole || isWhiteRole ? "Bluff smoothly (1–2 words)..." : "Hint without spoiling...";
      const btn = el("button", "btn btn-primary", "Drop Clue");
      btn.type = "submit";
      form.append(inp, btn);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (inp.value.trim()) sendWs({ type: "mole_submit_clue", clue: inp.value.trim() });
      });
      box.appendChild(form);
    } else {
      box.appendChild(el("h3", "", `Waiting for ${speaker ? speaker.name : "player"}'s clue...`));
    }
    container.appendChild(box);
    return;
  }

  if (g.phase === "discussion") {
    const box = el("div", "glass-card center-stage-box mole-debate-card");
    box.appendChild(el("div", "status-hero-icon", "🗣️"));
    box.appendChild(el("h3", "", "Debate Time! Interrogate the Suspects"));
    box.appendChild(el("p", "hint-sub", "Discuss the Clue Trail face-to-face. Voting unlocks when the timer hits zero or players vote ready."));
    if (!state.isSpectator && !state.isAudience && !isElim) {
      const btn = el("button", "btn btn-primary", `Ready to Vote (${g.discussionReady || 0}) →`);
      btn.type = "button";
      btn.addEventListener("click", () => sendWs({ type: "mole_skip_discussion" }));
      box.appendChild(btn);
    }
    container.appendChild(box);
    return;
  }

  if (g.phase === "mole_vote") {
    const box = el("div", "glass-card center-stage-box");
    box.appendChild(el("h3", "", "🕵️ Vote Out a Suspect!"));
    box.appendChild(el("p", "hint-sub", `${g.voteCount}/${alivePlayers.length} voted`));
    if (!state.isSpectator && !isElim) {
      const grid = el("div", "mole-vote-grid");
      alivePlayers.filter((p) => p.id !== state.youId).forEach((p) => {
        const btn = el("button", `mole-vote-card${g.yourVote === p.id ? " selected" : ""}`);
        btn.type = "button";
        const av = el("div", "vote-critter");
        av.innerHTML = renderAvatarSvg(p.avatar);
        btn.append(av, el("strong", "", p.name));
        btn.addEventListener("click", () => sendWs({ type: "mole_cast_vote", targetId: p.id }));
        grid.appendChild(btn);
      });
      box.appendChild(grid);
    }
    container.appendChild(box);
    return;
  }

  if (g.phase === "mole_guess") {
    const caught = state.players.find((p) => p.id === g.caughtWhiteId);
    const box = el("div", "glass-card center-stage-box");
    if (!state.isSpectator && g.caughtWhiteId === state.youId) {
      box.appendChild(el("h3", "", "⬜ Caught! Guess Civilians' secret word for +10 pts!"));
      box.appendChild(el("p", "hint-sub", `Category: "${g.category}":`));
      const form = el("form", "odd-form");
      const inp = document.createElement("input");
      inp.type = "text";
      inp.placeholder = "Type Civilians' secret word...";
      const btn = el("button", "btn btn-primary", "Final Guess!");
      btn.type = "submit";
      form.append(inp, btn);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (inp.value.trim()) sendWs({ type: "mole_final_guess", guess: inp.value.trim() });
      });
      box.appendChild(form);
    } else {
      box.appendChild(el("h3", "", `⬜ ${caught ? caught.name : "White"} was caught!`));
      box.appendChild(el("p", "hint-sub", "Waiting to see if they can guess Civilians' secret word..."));
    }
    container.appendChild(box);
    return;
  }

  if (g.phase === "round_end") {
    const summaryText = g.roundSummary || "Round Complete";
    const dram = el("div", "glass-card mole-dramatic-banner caught");
    dram.appendChild(el("div", "dram-kicker", "HOUSE OF DECOY RESULTS"));
    dram.appendChild(el("h2", "", summaryText));
    dram.appendChild(
      el(
        "p",
        "",
        `Civilian Word: "${g.secretWord}"${g.decoyWord ? ` • Imposter Word: "${g.decoyWord}"` : ""}`
      )
    );
    container.appendChild(dram);
  }
}

/* ================= BLITZ QUIZ STAGE ================= */
const BLITZ_SHAPES = ["▲", "◆", "●", "■"];
const BLITZ_CLASSES = ["opt-red", "opt-blue", "opt-gold", "opt-green"];

export function renderBlitzQuizStage(container, state, sendWs) {
  container.innerHTML = "";
  const g = state.game || {};
  const you = state.players.find((p) => p.id === state.youId);

  const qCard = el("div", "glass-card blitz-question-card");
  const topMeta = el("div", "blitz-meta-row");
  topMeta.appendChild(
    el("span", "category-pill", g.questionKind === "tf" ? "⚡ True or False" : "🧩 Emoji Riddle")
  );
  if (you && (you.streak || 0) >= 2) {
    topMeta.appendChild(el("span", "streak-pill", `🔥 ${you.streak}x Streak!`));
  }
  qCard.appendChild(topMeta);
  qCard.appendChild(el("h2", `blitz-prompt ${g.questionKind === "emoji" ? "is-emoji" : ""}`, g.prompt || ""));

  if (g.phase === "reveal" && g.hint) {
    qCard.appendChild(el("p", "blitz-hint-reveal", `💡 ${g.hint}`));
  } else if (g.phase === "question") {
    qCard.appendChild(
      el("p", "hint-sub", `${g.submittedCount || 0}/${g.totalPlayers || 0} locked in`)
    );
  }
  container.appendChild(qCard);

  const opts = g.options || [];
  const locked = state.isSpectator || state.isAudience || g.yourChoice !== -1 || g.phase !== "question";
  const grid = el("div", `blitz-options-grid ${opts.length <= 2 ? "cols-2" : ""}`);

  opts.forEach((optText, idx) => {
    const isSelected = g.yourChoice === idx;
    const isCorrect = g.phase === "reveal" && g.correctIndex === idx;
    const isWrongPick = g.phase === "reveal" && isSelected && g.correctIndex !== idx;
    const cls = [
      "blitz-opt-btn",
      BLITZ_CLASSES[idx % BLITZ_CLASSES.length],
      isSelected ? "picked" : "",
      isCorrect ? "correct" : "",
      isWrongPick ? "wrong" : "",
      g.phase === "reveal" && !isCorrect && !isSelected ? "dimmed" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const btn = el("button", cls);
    btn.type = "button";
    btn.disabled = locked;
    btn.append(
      el("span", "blitz-shape", BLITZ_SHAPES[idx % BLITZ_SHAPES.length]),
      el("span", "blitz-opt-text", optText)
    );
    if (g.phase === "question" && !locked) {
      btn.addEventListener("click", () => {
        if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(14);
        sendWs({ type: "blitz_answer", choice: idx });
      });
    }
    grid.appendChild(btn);
  });
  container.appendChild(grid);

  if (g.phase === "reveal") {
    const total = Math.max(1, (g.tally || []).reduce((a, b) => a + b, 0));
    const chart = el("div", "glass-card vote-chart-card");
    chart.appendChild(el("h4", "vote-chart-title", "📊 Room Answer Breakdown"));
    opts.forEach((optText, idx) => {
      const cnt = (g.tally || [])[idx] || 0;
      const pct = Math.round((cnt / total) * 100);
      const row = el("div", "vote-bar-row");
      const lbl = el("span", "vote-bar-label", `${g.correctIndex === idx ? "✅ " : ""}${optText}`);
      const track = el("div", "vote-bar-track");
      const fill = el("div", `vote-bar-fill ${g.correctIndex === idx ? "green" : BLITZ_CLASSES[idx % BLITZ_CLASSES.length]}`);
      fill.style.width = `${Math.max(4, pct)}%`;
      track.appendChild(fill);
      row.append(lbl, track, el("span", "vote-bar-count", `${cnt}`));
      chart.appendChild(row);
    });
    container.appendChild(chart);
  }
}

/* ================= INK RUSH EXTRA MODES (KNOCK-OFF & RELAY) ================= */
export function renderInkSpecialStage(container, state, sendWs) {
  container.innerHTML = "";
  const g = state.game || {};

  if (g.phase === "knockoff_vote") {
    const box = el("div", "glass-card center-stage-box");
    box.appendChild(el("h3", "", `⚡ Vote the Best Speed Sketch for "${g.maskedWord || ""}"`));
    box.appendChild(el("p", "hint-sub", "Tap your favorite — Crowd & Players pick the crown!"));
    const grid = el("div", "knockoff-grid");
    (g.knockoffCards || []).forEach((card) => {
      const item = el("div", `glass-card knockoff-card${card.votedByYou ? " voted" : ""}`);
      const cv = document.createElement("canvas");
      cv.width = CANVAS_W;
      cv.height = CANVAS_H;
      renderActionsToCanvas(cv, card.actions || []);
      const foot = el("div", "knockoff-foot");
      foot.appendChild(el("strong", "", card.isSelf ? "You" : "Anonymous Sketch"));
      if (!state.isSpectator && !card.isSelf) {
        const voteBtn = el(
          "button",
          `btn btn-xs ${card.votedByYou ? "btn-primary" : "btn-glass"}`,
          card.votedByYou ? "🏆 Picked" : "🏆 Vote"
        );
        voteBtn.type = "button";
        voteBtn.addEventListener("click", () => sendWs({ type: "knockoff_vote", targetId: card.id }));
        foot.appendChild(voteBtn);
      }
      item.append(cv, foot);
      grid.appendChild(item);
    });
    box.appendChild(grid);
    container.appendChild(box);
    return true;
  }

  if (g.phase === "relay_guess") {
    const box = el("div", "glass-card center-stage-box");
    const activePlayer = state.players.find((p) => p.id === g.relayActiveId);
    if (!state.isSpectator && !state.isAudience && g.relayActiveId === state.youId) {
      box.appendChild(el("h3", "", "🔗 Relay Caption — What did they draw?"));
      const form = el("form", "odd-form");
      const inp = document.createElement("input");
      inp.type = "text";
      inp.maxLength = 40;
      inp.placeholder = "Describe the sketch in 1–3 words...";
      const btn = el("button", "btn btn-primary", "Pass Next →");
      btn.type = "submit";
      form.append(inp, btn);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (inp.value.trim()) sendWs({ type: "relay_submit", text: inp.value.trim() });
      });
      box.appendChild(form);
    } else {
      box.appendChild(el("div", "status-hero-icon", "✍️"));
      box.appendChild(el("h3", "", `${activePlayer ? activePlayer.name : "Next player"} is captioning the sketch...`));
    }
    container.appendChild(box);
    return true;
  }

  if (g.phase === "relay_reveal") {
    const box = el("div", "glass-card center-stage-box");
    box.appendChild(el("h2", "", "🔗 Telephone Relay Album"));
    const chainEl = el("div", "relay-chain-grid");
    (g.relayChain || []).forEach((step, idx) => {
      const card = el("div", "glass-card relay-step-card");
      card.appendChild(el("span", "category-pill", `#${idx + 1} ${step.byName || step.authorName || "Chain"}`));
      if (step.kind === "draw") {
        const cv = document.createElement("canvas");
        cv.width = CANVAS_W;
        cv.height = CANVAS_H;
        renderActionsToCanvas(cv, step.actions || []);
        card.appendChild(cv);
      } else {
        card.appendChild(el("div", "relay-word-bubble", `"${step.text || ""}"`));
      }
      chainEl.appendChild(card);
    });
    box.appendChild(chainEl);
    container.appendChild(box);
    return true;
  }

  return false;
}

/* ================= SIGNAL GRID STAGE ================= */
let gridLeadShield = false;
let selectedSignalCount = 2;
let pendingTileIndex = null;

export function renderSignalGridStage(container, state, sendWs) {
  container.innerHTML = "";
  const g = state.game;
  const blockedViewer = state.isSpectator || state.isAudience;
  const isLead = g.yourRole === "lead" && !blockedViewer;
  const isYourTurn = g.yourTeam === g.activeTeam && !blockedViewer;

  if (g.subphase !== "guess" || !isYourTurn) {
    pendingTileIndex = null;
  }

  const top = el("div", "glass-card grid-status-bar");
  const scorePills = el("div", "grid-score-pills");
  scorePills.appendChild(el("span", "squad-pill red", `🔴 Red: ${g.redRemaining} left`));
  if (!g.coopMode) {
    scorePills.appendChild(el("span", "squad-pill blue", `🔵 Blue: ${g.blueRemaining} left`));
  } else {
    scorePills.appendChild(el("span", "squad-pill neutral", `⏳ Co-op Turns: ${g.coopTurnsLeft}`));
  }

  const roleRight = el("div", "grid-role-right");
  if (blockedViewer) {
    roleRight.appendChild(el("span", "squad-pill neutral", state.isAudience ? "🎟️ Crowd Seat" : "📺 TV Display"));
  } else {
    roleRight.appendChild(
      el("span", `squad-pill ${g.yourTeam}`, `${g.yourTeam === "red" ? "🔴" : "🔵"} ${isLead ? "Signal Lead" : "Operative"}`)
    );
  }
  if (isLead) {
    const shieldBtn = el("button", "btn btn-glass btn-xs", gridLeadShield ? "👁️ Show Map" : "🙈 Hide Map");
    shieldBtn.type = "button";
    shieldBtn.addEventListener("click", () => {
      gridLeadShield = !gridLeadShield;
      renderSignalGridStage(container, state, sendWs);
    });
    roleRight.appendChild(shieldBtn);
  }
  top.append(scorePills, roleRight);
  container.appendChild(top);

  const clueBar = el("div", "glass-card grid-clue-bar");
  if (g.subphase === "clue") {
    if (isLead && isYourTurn) {
      const form = el("form", "grid-clue-form");
      const inp = document.createElement("input");
      inp.type = "text";
      inp.maxLength = 20;
      inp.placeholder = "One-word clue (e.g. OCEAN)...";

      const countSel = document.createElement("select");
      countSel.className = "glass-select compact";
      countSel.setAttribute("aria-label", "Clue count");
      [1, 2, 3, 4, 5, 6, 0].forEach((n) => {
        const opt = document.createElement("option");
        opt.value = String(n);
        opt.textContent = n === 0 ? "∞" : `${n} tiles`;
        if (selectedSignalCount === n) opt.selected = true;
        countSel.appendChild(opt);
      });
      countSel.addEventListener("change", () => {
        selectedSignalCount = Number(countSel.value);
      });

      const sendBtn = el("button", "btn btn-primary btn-sm", "Send Signal");
      sendBtn.type = "submit";
      form.append(inp, countSel, sendBtn);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (inp.value.trim()) {
          sendWs({ type: "grid_give_clue", word: inp.value.trim(), count: selectedSignalCount });
        }
      });
      clueBar.appendChild(form);
    } else {
      clueBar.appendChild(
        el("div", "grid-waiting-msg", `${g.activeTeam === "red" ? "🔴 Red" : "🔵 Blue"} Signal Lead is thinking of a clue...`)
      );
    }
  } else if (g.currentClue) {
    const clueText = `${g.currentClue.team === "red" ? "🔴" : "🔵"} Signal: "${g.currentClue.word}" × ${g.currentClue.count === 0 ? "∞" : g.currentClue.count}`;
    clueBar.appendChild(el("div", "grid-active-clue", clueText));
    const right = el("div", "grid-clue-actions");
    right.appendChild(el("span", "hint-sub", `Guesses left: ${g.guessesLeft > 20 ? "∞" : g.guessesLeft}`));
    if (!isLead && isYourTurn) {
      const endBtn = el("button", "btn btn-glass btn-xs", "End Turn");
      endBtn.type = "button";
      endBtn.addEventListener("click", () => sendWs({ type: "grid_end_turn" }));
      right.appendChild(endBtn);
    }
    clueBar.appendChild(right);
  }
  container.appendChild(clueBar);

  if (pendingTileIndex !== null) {
    const pendingTile = (g.tiles || [])[pendingTileIndex];
    if (pendingTile) {
      const confirmBanner = el(
        "div",
        "grid-confirm-banner",
        `Tap "${pendingTile.word}" one more time to confirm reveal (protects against thumb slips)`
      );
      container.appendChild(confirmBanner);
    }
  }

  const board = el("div", "signal-board");
  (g.tiles || []).forEach((tile) => {
    const showHintColor = !tile.revealed && isLead && !gridLeadShield;
    const isPending = pendingTileIndex === tile.index && !tile.revealed;
    const cls = [
      "signal-tile",
      tile.revealed ? `revealed color-${tile.color}` : showHintColor ? `keymap-${tile.color}` : "",
      !tile.revealed && g.subphase === "guess" && !isLead && isYourTurn ? "tappable" : "",
      isPending ? "pending-confirm" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const btn = el("button", cls, isPending ? `CONFIRM\n${tile.word}` : tile.word);
    btn.type = "button";
    btn.disabled = tile.revealed || g.subphase !== "guess" || isLead || !isYourTurn;
    btn.addEventListener("click", () => {
      if (pendingTileIndex === tile.index) {
        pendingTileIndex = null;
        sendWs({ type: "grid_tap_tile", index: tile.index });
      } else {
        pendingTileIndex = tile.index;
        renderSignalGridStage(container, state, sendWs);
      }
    });
    board.appendChild(btn);
  });
  container.appendChild(board);
}
