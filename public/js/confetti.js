/**
 * Lightweight zero-dependency canvas confetti burst for Friga celebrations.
 */

const COLORS = ["#6366f1", "#ec4899", "#f59e0b", "#10b981", "#06b6d4", "#f43f5e"];

export function launchConfetti(count = 75) {
  const canvas = document.getElementById("confetti-canvas");
  if (!canvas || typeof requestAnimationFrame !== "function") return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.width = window.innerWidth || 800;
  canvas.height = window.innerHeight || 600;
  canvas.classList.remove("hidden");

  const particles = Array.from({ length: count }, () => ({
    x: canvas.width * (0.2 + Math.random() * 0.6),
    y: canvas.height * 0.32,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 13 - 4,
    size: 6 + Math.random() * 6,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.28,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    alpha: 1,
  }));

  let frames = 0;
  const step = () => {
    frames++;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = 0;
    for (const p of particles) {
      p.vy += 0.34;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      if (frames > 60) p.alpha = Math.max(0, p.alpha - 0.025);
      if (p.alpha > 0 && p.y < canvas.height + 40) {
        alive++;
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, (p.size * 2) / 3);
        ctx.restore();
      }
    }
    if (alive > 0 && frames < 160) {
      requestAnimationFrame(step);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.classList.add("hidden");
    }
  };
  requestAnimationFrame(step);
}
