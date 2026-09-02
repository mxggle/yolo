import { CloudRain } from "lucide-react";
import type { AmbientScene, AmbientSceneDef, ScenePalette, Size } from "./registry";
import { resolveColors } from "./registry";
import { seeded } from "./paint";

interface Drop {
  x: number;
  y: number;
  length: number;
  speed: number;
  alpha: number;
  width: number;
  depth: number;
}

const DROPS_PER_MEGAPIXEL = 235;

function createRain(palette: ScenePalette): AmbientScene {
  let drops: Drop[] = [];
  let sized = { width: 0, height: 0 };
  let last = 0;

  function spawn(size: Size, anywhere = false): Drop {
    const depth = Math.random();
    return {
      x: Math.random() * (size.width + 34) - 17,
      y: anywhere ? Math.random() * (size.height + 30) - 15 : -28,
      length: 7 + depth * 25,
      speed: 180 + depth * 390,
      alpha: 0.06 + depth * 0.37,
      width: 0.55 + depth * 0.8,
      depth
    };
  }

  function reseed(size: Size) {
    const target = Math.round((size.width * size.height * DROPS_PER_MEGAPIXEL) / 1_000_000);
    drops = Array.from({ length: Math.max(28, target) }, () => spawn(size, true));
    sized = { width: size.width, height: size.height };
  }

  function atmosphere(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const wash = ctx.createLinearGradient(0, 0, 0, size.height);
    wash.addColorStop(0, withAlpha(p.base, isDark ? 0.48 : 0.24));
    wash.addColorStop(0.54, withAlpha(p.mid, isDark ? 0.23 : 0.16));
    wash.addColorStop(1, withAlpha(p.base, isDark ? 0.34 : 0.21));
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, size.width, size.height);

    // Two cloud banks drift independently; this creates actual depth before
    // any rain is drawn, rather than a uniform blue rectangle.
    for (let i = 0; i < 2; i += 1) {
      const x = size.width * (0.34 + i * 0.33) + Math.sin(t / (5200 + i * 900) + i) * size.width * 0.12;
      const y = size.height * (0.19 + i * 0.18);
      const cloud = ctx.createRadialGradient(x, y, 0, x, y, Math.max(size.width, size.height) * 0.5);
      cloud.addColorStop(0, withAlpha(p.glow, isDark ? 0.1 : 0.07));
      cloud.addColorStop(0.58, withAlpha(p.base, isDark ? 0.18 : 0.1));
      cloud.addColorStop(1, withAlpha(p.base, 0));
      ctx.fillStyle = cloud;
      ctx.fillRect(0, 0, size.width, size.height);
    }

    // A low mist sweeps across the stage in a very slow counter-motion.
    const mistY = size.height * 0.77 + Math.sin(t / 4600) * 12;
    const mist = ctx.createLinearGradient(0, mistY - 46, 0, mistY + 46);
    mist.addColorStop(0, withAlpha(p.glow, 0));
    mist.addColorStop(0.5, withAlpha(p.glow, isDark ? 0.075 : 0.1));
    mist.addColorStop(1, withAlpha(p.glow, 0));
    ctx.fillStyle = mist;
    ctx.fillRect(0, mistY - 60, size.width, 120);
  }

  function puddleRings(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>) {
    ctx.save();
    ctx.lineWidth = 0.75;
    for (let i = 0; i < 7; i += 1) {
      const phase = ((t / 1900 + i * 0.197) % 1 + 1) % 1;
      const x = ((i * 83.7 + 37) % 100) / 100 * size.width;
      const y = size.height * (0.72 + ((i * 31) % 22) / 100);
      ctx.strokeStyle = withAlpha(p.glow, (1 - phase) * 0.13);
      ctx.beginPath();
      ctx.ellipse(x, y, 3 + phase * 17, 1 + phase * 4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function rainyStreet(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    isDark: boolean
  ) {
    const horizon = size.height * 0.64;
    // A softened skyline and reflective street give the falling lines a real
    // surface to land on. Varied rooflines prevent the old equal-box pattern.
    let x = -12;
    for (let i = 0; x < size.width + 12; i += 1) {
      const width = size.width * (0.048 + seeded(i, 2) * 0.045);
      const height = size.height * (0.065 + seeded(i, 5) * 0.13);
      const top = horizon - height;
      ctx.fillStyle = withAlpha(p.base, isDark ? 0.42 : 0.16);
      ctx.beginPath();
      ctx.moveTo(x, horizon);
      ctx.lineTo(x, top + (i % 3 === 0 ? 7 : 0));
      if (i % 3 === 0) {
        ctx.lineTo(x + width * 0.5, top);
        ctx.lineTo(x + width, top + 7);
      } else {
        ctx.lineTo(x + width, top);
      }
      ctx.lineTo(x + width, horizon);
      ctx.closePath();
      ctx.fill();

      // Only a handful of dim windows: enough scale and life, never a bright grid.
      if (i % 2 === 0) {
        const rows = Math.max(1, Math.floor(height / 25));
        for (let row = 0; row < rows; row += 1) {
          const lit = seeded(i * 11 + row, 8) > 0.43;
          ctx.fillStyle = lit
            ? `rgba(246, 194, 113, ${isDark ? 0.1 : 0.055})`
            : withAlpha(p.glow, isDark ? 0.025 : 0.035);
          ctx.fillRect(x + width * 0.22, top + 14 + row * 19, Math.max(1.5, width * 0.08), 3);
          ctx.fillRect(x + width * 0.62, top + 14 + row * 19, Math.max(1.5, width * 0.08), 3);
        }
      }
      x += width + size.width * (0.006 + seeded(i, 13) * 0.008);
    }

    const street = ctx.createLinearGradient(0, horizon, 0, size.height);
    street.addColorStop(0, withAlpha(p.mid, isDark ? 0.08 : 0.06));
    street.addColorStop(1, withAlpha(p.base, isDark ? 0.25 : 0.1));
    ctx.fillStyle = street;
    ctx.fillRect(0, horizon, size.width, size.height - horizon);

    // A curb and two pools of sodium light ground the scene as a wet street.
    ctx.strokeStyle = withAlpha(p.glow, isDark ? 0.075 : 0.09);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, horizon + 5);
    ctx.lineTo(size.width, horizon + 5);
    ctx.stroke();
    for (const lampX of [size.width * 0.17, size.width * 0.82]) {
      ctx.strokeStyle = withAlpha(p.base, isDark ? 0.38 : 0.16);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lampX, horizon + 2);
      ctx.lineTo(lampX, horizon - size.height * 0.12);
      ctx.quadraticCurveTo(lampX, horizon - size.height * 0.14, lampX + 8, horizon - size.height * 0.14);
      ctx.stroke();
      ctx.fillStyle = `rgba(248, 196, 112, ${isDark ? 0.17 : 0.1})`;
      ctx.beginPath();
      ctx.arc(lampX + 8, horizon - size.height * 0.14, 2.2, 0, Math.PI * 2);
      ctx.fill();
      const pool = ctx.createRadialGradient(lampX + 8, horizon + 8, 0, lampX + 8, horizon + 8, size.width * 0.13);
      pool.addColorStop(0, `rgba(248, 196, 112, ${isDark ? 0.075 : 0.045})`);
      pool.addColorStop(1, "rgba(248, 196, 112, 0)");
      ctx.fillStyle = pool;
      ctx.fillRect(lampX - size.width * 0.13, horizon, size.width * 0.26, size.height - horizon);
    }

    // Headlights pass very slowly in the distance; the stretched reflection is
    // the moving cue, while the actual light remains barely visible.
    const carTravel = ((t / 18_000) % 1 + 1) % 1;
    const carX = size.width * (-0.08 + carTravel * 1.16);
    ctx.fillStyle = `rgba(255, 226, 171, ${isDark ? 0.13 : 0.065})`;
    ctx.fillRect(carX, horizon - 1, 5, 1.4);
    const reflection = ctx.createLinearGradient(carX, horizon, carX, horizon + size.height * 0.16);
    reflection.addColorStop(0, `rgba(255, 226, 171, ${isDark ? 0.09 : 0.05})`);
    reflection.addColorStop(1, "rgba(255, 226, 171, 0)");
    ctx.fillStyle = reflection;
    ctx.beginPath();
    ctx.moveTo(carX - 1, horizon);
    ctx.lineTo(carX + 6, horizon);
    ctx.lineTo(carX + 13, horizon + size.height * 0.16);
    ctx.lineTo(carX - 8, horizon + size.height * 0.16);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 10; i += 1) {
      const x = ((i * 19.7 + 7) % 100) / 100 * size.width;
      const y = horizon + size.height * (0.06 + (i % 5) * 0.055);
      const length = 7 + (i % 4) * 5;
      ctx.strokeStyle = withAlpha(p.glow, isDark ? 0.06 : 0.08);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + length, y + 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function windowBeads(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    // Slow, close raindrops on a pane move independently from the distant
    // shower. That parallax is a small but important physical cue.
    const seconds = t / 1000 * motion;
    ctx.save();
    ctx.shadowColor = withAlpha(p.glow, 0.22);
    ctx.shadowBlur = 2;
    for (let i = 0; i < 15; i += 1) {
      const travel = ((seconds * (0.035 + (i % 4) * 0.009) + i * 0.137) % 1 + 1) % 1;
      const x = ((i * 47.3 + 16) % 100) / 100 * size.width;
      const y = (travel * (size.height + 32)) - 16;
      const radius = 0.9 + (i % 4) * 0.42;
      ctx.fillStyle = withAlpha(p.glow, 0.035 + (i % 3) * 0.017);
      ctx.beginPath();
      ctx.ellipse(x, y, radius * 0.72, radius * 1.45, 0, 0, Math.PI * 2);
      ctx.fill();
      if (i % 3 === 0) {
        ctx.strokeStyle = withAlpha(p.glow, 0.028);
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        ctx.moveTo(x, y - radius * 1.2);
        ctx.lineTo(x, y - radius * 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function frame(ctx: CanvasRenderingContext2D, t: number, size: Size, motion: boolean) {
    const p = resolveColors(palette);
    const isDark = document.documentElement.classList.contains("dark");
    ctx.clearRect(0, 0, size.width, size.height);
    atmosphere(ctx, t, size, p, isDark);
    rainyStreet(ctx, t, size, p, isDark);

    if (!motion) {
      ctx.lineCap = "round";
      for (let i = 0; i < 35; i += 1) {
        const x = ((i * 47) % 100) / 100 * size.width;
        const y = ((i * 71) % 100) / 100 * size.height;
        ctx.strokeStyle = withAlpha(p.particle, 0.18);
        ctx.lineWidth = i % 5 === 0 ? 1.15 : 0.7;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 3, y - 16);
        ctx.stroke();
      }
      puddleRings(ctx, 0, size, p);
      windowBeads(ctx, 0, size, p, 0);
      return;
    }

    const dt = last ? Math.min((t - last) / 1000, 0.05) : 0.016;
    const wind = -0.13 + Math.sin(t / 7000) * 0.055;
    ctx.save();
    ctx.lineCap = "round";
    ctx.shadowColor = withAlpha(p.glow, isDark ? 0.35 : 0.25);
    ctx.shadowBlur = 2.5;
    for (const drop of drops) {
      drop.y += drop.speed * dt;
      drop.x += drop.speed * wind * dt;
      if (drop.y - drop.length > size.height || drop.x < -40) Object.assign(drop, spawn(size));
      ctx.strokeStyle = withAlpha(p.particle, drop.alpha);
      ctx.lineWidth = drop.width;
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - drop.length * wind, drop.y - drop.length);
      ctx.stroke();
    }
    ctx.restore();
    puddleRings(ctx, t, size, p);
    windowBeads(ctx, t, size, p, 1);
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

function withAlpha(rgb: string, alpha: number): string {
  return `rgba(${rgb}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export const rainScene: AmbientSceneDef = {
  id: "rain",
  label: "Rain",
  icon: CloudRain,
  accent: "213 80% 56%",
  palette: {
    dark: { base: "40, 56, 78", mid: "24, 34, 52", particle: "155, 185, 220", glow: "195, 215, 240" },
    light: { base: "140, 170, 200", mid: "110, 150, 185", particle: "60, 110, 165", glow: "200, 225, 242" }
  },
  create: createRain
};
