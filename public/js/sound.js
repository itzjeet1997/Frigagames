/**
 * Procedural Web Audio synthesizer for Friga Games.
 * Supports master volume, 3 sound profiles (arcade / marimba / minimal),
 * and separate UI click/tick toggle — zero external audio files required.
 */

const PACK_OSC = {
  arcade: { ui: "triangle", game: "triangle", chime: "sine", pitchMul: 1.0 },
  marimba: { ui: "sine", game: "sine", chime: "sine", pitchMul: 0.85 },
  minimal: { ui: "sine", game: "sine", chime: "sine", pitchMul: 1.12 },
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem("friga_muted") === "1";
    const savedVol = parseFloat(localStorage.getItem("friga_vol") || "0.75");
    this.volume = Number.isFinite(savedVol) ? Math.max(0, Math.min(1, savedVol)) : 0.75;
    this.uiClicks = localStorage.getItem("friga_ui_clicks") !== "0";
    this.speechEnabled = localStorage.getItem("friga_speech") === "1";
    const savedPack = localStorage.getItem("friga_sound_pack") || "arcade";
    this.pack = PACK_OSC[savedPack] ? savedPack : "arcade";
  }

  _ensureCtx() {
    if (this.muted || this.volume <= 0.01) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    localStorage.setItem("friga_muted", this.muted ? "1" : "0");
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol)));
    localStorage.setItem("friga_vol", String(this.volume));
  }

  setUiClicks(enabled) {
    this.uiClicks = Boolean(enabled);
    localStorage.setItem("friga_ui_clicks", this.uiClicks ? "1" : "0");
  }

  setPack(pack) {
    this.pack = PACK_OSC[pack] ? pack : "arcade";
    localStorage.setItem("friga_sound_pack", this.pack);
  }

  setSpeechEnabled(enabled) {
    this.speechEnabled = Boolean(enabled);
    localStorage.setItem("friga_speech", this.speechEnabled ? "1" : "0");
    if (!this.speechEnabled && typeof window !== "undefined" && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }
  }

  speakPrompt(text) {
    if (!this.speechEnabled || this.muted || !text) return;
    if (typeof window === "undefined" || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(String(text));
      utt.rate = 1.05;
      utt.volume = Math.max(0.15, Math.min(1, this.volume));
      window.speechSynthesis.speak(utt);
    } catch (_) {}
  }

  _tone(freq, duration, role = "game", baseGain = 0.08, delay = 0) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const prof = PACK_OSC[this.pack] || PACK_OSC.arcade;
    const oscType = prof[role] || "sine";
    const scaledFreq = freq * prof.pitchMul;
    const gainVal = Math.max(0.0002, baseGain * this.volume * (this.pack === "minimal" ? 0.65 : 1));

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = oscType;
    osc.frequency.setValueAtTime(scaledFreq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    if (!this.uiClicks) return;
    this._tone(680, 0.035, "ui", 0.035, 0);
  }

  playSelect() {
    if (!this.uiClicks) return;
    this._tone(587.33, 0.05, "ui", 0.04, 0);
    this._tone(783.99, 0.06, "ui", 0.035, 0.03);
  }

  playModal() {
    if (!this.uiClicks) return;
    this._tone(523.25, 0.08, "chime", 0.04, 0);
    this._tone(783.99, 0.1, "chime", 0.04, 0.05);
  }

  playFill() {
    if (!this.uiClicks) return;
    this._tone(349.23, 0.06, "ui", 0.045, 0);
    this._tone(523.25, 0.09, "chime", 0.045, 0.04);
  }

  playUndo() {
    if (!this.uiClicks) return;
    this._tone(493.88, 0.05, "ui", 0.04, 0);
    this._tone(392.0, 0.07, "ui", 0.035, 0.04);
  }

  playReaction() {
    if (!this.uiClicks) return;
    this._tone(880, 0.05, "chime", 0.03, 0);
    this._tone(1174.66, 0.07, "chime", 0.025, 0.03);
  }

  playTick(secondsOrUrgent = false) {
    if (!this.uiClicks) return;
    if (typeof secondsOrUrgent === "number") {
      const s = Math.max(1, Math.min(10, secondsOrUrgent));
      // Escalate frequency & urgency from 10s down to 1s
      const ratio = (10 - s) / 9;
      const freq = 660 + ratio * 620;
      const gain = 0.025 + ratio * 0.04;
      this._tone(freq, 0.045, "ui", gain, 0);
      if (s <= 3) {
        this._tone(freq * 1.18, 0.04, "ui", gain * 0.85, 0.09);
      }
      return;
    }
    const urgent = Boolean(secondsOrUrgent);
    this._tone(urgent ? 987.77 : 740, 0.045, "ui", urgent ? 0.05 : 0.028, 0);
  }

  playStreak(streak = 2) {
    const base = 587.33 * Math.min(1.5, 1 + (streak - 1) * 0.08);
    this._tone(base, 0.09, "chime", 0.07, 0);
    this._tone(base * 1.25, 0.14, "chime", 0.07, 0.07);
  }

  playWrong() {
    this._tone(240, 0.12, "game", 0.055, 0);
    this._tone(190, 0.16, "game", 0.05, 0.08);
  }

  playPreview() {
    this._tone(523.25, 0.1, "chime", 0.065, 0);
    this._tone(659.25, 0.12, "chime", 0.065, 0.07);
    this._tone(783.99, 0.16, "chime", 0.065, 0.14);
  }

  playJoin() {
    this._tone(523.25, 0.12, "game", 0.06, 0);
    this._tone(659.25, 0.15, "game", 0.06, 0.08);
  }

  playStart() {
    this._tone(440, 0.12, "game", 0.07, 0);
    this._tone(554.37, 0.12, "game", 0.07, 0.09);
    this._tone(659.25, 0.22, "game", 0.08, 0.18);
  }

  playGuessed(isSelf = false) {
    if (isSelf) {
      this._tone(587.33, 0.12, "chime", 0.09, 0);
      this._tone(783.99, 0.14, "chime", 0.09, 0.08);
      this._tone(1046.5, 0.24, "chime", 0.09, 0.16);
    } else {
      this._tone(698.46, 0.12, "chime", 0.05, 0);
      this._tone(880, 0.15, "chime", 0.05, 0.07);
    }
  }

  playClose() {
    this._tone(493.88, 0.1, "game", 0.06, 0);
    this._tone(554.37, 0.12, "game", 0.05, 0.08);
  }

  playTurnEnd() {
    this._tone(440, 0.14, "game", 0.06, 0);
    this._tone(349.23, 0.22, "game", 0.06, 0.1);
  }

  playTurnAlert() {
    this._tone(659.25, 0.1, "chime", 0.07, 0);
    this._tone(880, 0.16, "chime", 0.07, 0.09);
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => this._tone(n, 0.26, "chime", 0.08, idx * 0.1));
  }
}

export const sound = new SoundEngine();
