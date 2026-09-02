import { Flame } from "lucide-react";
import type { AmbientScene, AmbientSceneDef, ScenePalette, Size } from "./registry";
import { resolveColors } from "./registry";
import { seeded } from "./paint";

interface Ember {
  x: number;
  y: number;
  drift: number;
  rise: number;
  size: number;
  life: number;
  ttl: number;
}

// The scene stays intentionally sparse. The dimensionality comes from the
// layered flame shapes and hearth light rather than a noisy cloud of particles.
const EMBERS_PER_MEGAPIXEL = 58;

function createFire(palette: ScenePalette): AmbientScene {
  let embers: Ember[] = [];
  let sized = { width: 0, height: 0 };
  let last = 0;

  function spawn(size: Size, anywhere = false): Ember {
    const ttl = 2.5 + Math.random() * 3.8;
    return {
      x: size.width * (0.5 + (Math.random() - 0.5) * 0.52),
      y: anywhere ? size.height * (0.28 + Math.random() * 0.6) : size.height * (0.75 + Math.random() * 0.13),
      drift: (Math.random() - 0.5) * 13,
      rise: 18 + Math.random() * 38,
      size: 0.8 + Math.random() * 2.1,
      life: anywhere ? Math.random() * ttl : 0,
      ttl
    };
  }

  function reseed(size: Size) {
    const target = Math.round((size.width * size.height * EMBERS_PER_MEGAPIXEL) / 1_000_000);
    embers = Array.from({ length: Math.max(9, target) }, () => spawn(size, true));
    sized = { width: size.width, height: size.height };
  }

  function hearth(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    isDark: boolean
  ) {
    const flicker = 0.94 + Math.sin(t / 180) * 0.045 + Math.sin(t / 71) * 0.026;
    const cx = size.width * (0.5 + Math.sin(t / 3100) * 0.015);
    const cy = size.height * 0.88;
    const radius = Math.min(size.width, size.height) * 0.66 * flicker;
    const outer = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    outer.addColorStop(0, withAlpha(p.glow, isDark ? 0.46 : 0.36));
    outer.addColorStop(0.26, withAlpha(p.mid, isDark ? 0.25 : 0.2));
    outer.addColorStop(0.68, withAlpha(p.base, isDark ? 0.15 : 0.1));
    outer.addColorStop(1, withAlpha(p.base, 0));
    ctx.fillStyle = outer;
    ctx.fillRect(0, 0, size.width, size.height);

    // A smaller, wandering core breaks up the perfectly centered radial and
    // gives the light the tiny uneven shifts of a real fireplace.
    const innerX = cx + Math.sin(t / 550) * size.width * 0.055;
    const inner = ctx.createRadialGradient(innerX, size.height * 0.8, 0, innerX, size.height * 0.8, radius * 0.38);
    inner.addColorStop(0, withAlpha(p.particle, isDark ? 0.3 : 0.24));
    inner.addColorStop(1, withAlpha(p.mid, 0));
    ctx.fillStyle = inner;
    ctx.fillRect(0, 0, size.width, size.height);
  }

  function flame(
    ctx: CanvasRenderingContext2D,
    t: number,
    cx: number,
    baseY: number,
    width: number,
    height: number,
    phase: number,
    color: string,
    alpha: number
  ) {
    const sway = Math.sin(t / 620 + phase) * width * 0.18 + Math.sin(t / 210 + phase * 2) * width * 0.07;
    const tipX = cx + sway;
    const tipY = baseY - height * (0.88 + Math.sin(t / 390 + phase) * 0.08);
    const gradient = ctx.createLinearGradient(cx, baseY, tipX, tipY);
    gradient.addColorStop(0, withAlpha(color, alpha));
    gradient.addColorStop(0.58, withAlpha(color, alpha * 0.72));
    gradient.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(cx - width * 0.56, baseY);
    ctx.bezierCurveTo(
      cx - width * 0.72,
      baseY - height * 0.34,
      tipX - width * 0.54,
      baseY - height * 0.63,
      tipX,
      tipY
    );
    ctx.bezierCurveTo(
      tipX + width * 0.48,
      baseY - height * 0.62,
      cx + width * 0.62,
      baseY - height * 0.26,
      cx + width * 0.56,
      baseY
    );
    ctx.closePath();
    ctx.fill();
  }

  function logs(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const y = size.height * 0.87;
    const w = Math.min(size.width * 0.66, 360);
    for (const [angle, offset] of [[-0.11, -5], [0.13, 4]]) {
      ctx.save();
      ctx.translate(size.width / 2, y + offset);
      ctx.rotate(angle);
      const log = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      log.addColorStop(0, withAlpha(p.base, isDark ? 0.88 : 0.4));
      log.addColorStop(0.46, withAlpha(p.mid, isDark ? 0.28 : 0.21));
      log.addColorStop(1, withAlpha(p.base, isDark ? 0.88 : 0.4));
      ctx.fillStyle = log;
      roundedRect(ctx, -w / 2, -6, w, 12, 7);
      ctx.fill();
      ctx.strokeStyle = withAlpha(p.glow, isDark ? 0.17 : 0.12);
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.ellipse(w / 2 - 3, 0, 4.2, 5.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Sparse bark grain keeps the logs from reading as two rounded bars.
      ctx.strokeStyle = withAlpha(p.glow, isDark ? 0.055 : 0.05);
      ctx.lineWidth = 0.6;
      for (let mark = 0; mark < 9; mark += 1) {
        const markX = -w * 0.42 + mark * (w * 0.105);
        const half = 1.2 + seeded(mark, angle) * 2.4;
        ctx.beginPath();
        ctx.moveTo(markX, -half);
        ctx.quadraticCurveTo(markX + 4, 0, markX + 9, half * 0.4);
        ctx.stroke();
      }
      ctx.restore();
    }

    // A few hot coals at the base sell the hearth even when the flames are
    // between flickers, without raising the visual noise of the scene.
    ctx.save();
    ctx.shadowColor = withAlpha(p.glow, 0.5);
    ctx.shadowBlur = 5;
    for (let i = 0; i < 7; i += 1) {
      const x = size.width * (0.38 + i * 0.04);
      ctx.fillStyle = withAlpha(p.particle, isDark ? 0.18 : 0.13);
      ctx.beginPath();
      ctx.ellipse(x, y + 8 + (i % 2) * 2, 3.2, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function smoke(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: boolean) {
    if (!motion) return;
    const seconds = t / 1000;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 4; i += 1) {
      const age = ((seconds * (0.055 + i * 0.006) + i * 0.23) % 1 + 1) % 1;
      const startX = size.width * (0.46 + (i % 3) * 0.04);
      const startY = size.height * 0.7;
      const y = startY - age * size.height * 0.42;
      const drift = Math.sin(seconds * 0.24 + i * 2.1 + age * 4) * size.width * 0.035;
      ctx.strokeStyle = withAlpha(p.glow, Math.sin(age * Math.PI) * 0.022);
      ctx.lineWidth = 3 + age * 8;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(
        startX - drift * 0.2,
        startY - size.height * 0.13,
        startX + drift,
        y + size.height * 0.08,
        startX + drift * 1.25,
        y
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  function frame(ctx: CanvasRenderingContext2D, t: number, size: Size, motion: boolean) {
    const p = resolveColors(palette);
    const isDark = document.documentElement.classList.contains("dark");
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.fillStyle = withAlpha(p.base, isDark ? 0.35 : 0.16);
    ctx.fillRect(0, 0, size.width, size.height);
    hearth(ctx, t, size, p, isDark);
    logs(ctx, size, p, isDark);

    smoke(ctx, t, size, p, motion);
    const baseY = size.height * 0.89;
    const scale = Math.min(size.width, size.height) / 610;
    ctx.save();
    ctx.globalCompositeOperation = isDark ? "lighter" : "source-over";
    // A broad low-opacity envelope carries the heat, while narrower tongues
    // overlap at different speeds like a real fire instead of three triangles.
    flame(ctx, t, size.width * 0.42, baseY, 112 * scale, 190 * scale, 0.3, p.mid, isDark ? 0.18 : 0.14);
    flame(ctx, t, size.width * 0.57, baseY, 118 * scale, 210 * scale, 3.4, p.mid, isDark ? 0.2 : 0.15);
    flame(ctx, t * 1.08, size.width * 0.37, baseY + 1, 53 * scale, 118 * scale, 2.2, p.particle, isDark ? 0.4 : 0.32);
    flame(ctx, t * 1.13, size.width * 0.47, baseY + 2, 61 * scale, 178 * scale, 4.7, p.particle, isDark ? 0.47 : 0.37);
    flame(ctx, t * 1.05, size.width * 0.57, baseY + 2, 57 * scale, 145 * scale, 1.6, p.particle, isDark ? 0.45 : 0.35);
    flame(ctx, t * 1.18, size.width * 0.64, baseY + 2, 45 * scale, 102 * scale, 5.8, p.particle, isDark ? 0.36 : 0.29);
    flame(ctx, t * 1.26, size.width * 0.44, baseY + 3, 28 * scale, 84 * scale, 0.9, p.glow, isDark ? 0.58 : 0.5);
    flame(ctx, t * 1.21, size.width * 0.54, baseY + 3, 31 * scale, 106 * scale, 3.1, p.glow, isDark ? 0.6 : 0.52);
    ctx.restore();

    if (!motion) return;
    ctx.save();
    ctx.globalCompositeOperation = isDark ? "lighter" : "source-over";
    ctx.shadowColor = withAlpha(p.glow, 0.7);
    ctx.shadowBlur = 5;
    for (const ember of embers) {
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0.016;
      ember.life += dt;
      ember.x += (ember.drift + Math.sin(t / 360 + ember.y * 0.016) * 8) * dt;
      ember.y -= ember.rise * dt;
      if (ember.life >= ember.ttl || ember.y < size.height * 0.14) Object.assign(ember, spawn(size));
      const peak = Math.sin((ember.life / ember.ttl) * Math.PI);
      ctx.fillStyle = withAlpha(p.particle, peak * (isDark ? 0.62 : 0.72));
      ctx.beginPath();
      ctx.arc(ember.x, ember.y, ember.size * (0.65 + peak * 0.38), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  return {
    draw(ctx, t, _dpr, size) {
      if (size.width !== sized.width || size.height !== sized.height) reseed(size);
      frame(ctx, t, size, true);
      last = t;
    },
    reducedFrame(ctx, _dpr, size) {
      frame(ctx, 0, size, false);
    }
  };
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function withAlpha(rgb: string, alpha: number): string {
  return `rgba(${rgb}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export const fireScene: AmbientSceneDef = {
  id: "fire",
  label: "Fire",
  icon: Flame,
  accent: "22 90% 50%",
  palette: {
    dark: { base: "28, 16, 12", mid: "235, 130, 48", particle: "255, 172, 85", glow: "255, 148, 55" },
    light: { base: "255, 248, 240", mid: "240, 158, 55", particle: "210, 98, 22", glow: "255, 178, 70" }
  },
  create: createFire
};
