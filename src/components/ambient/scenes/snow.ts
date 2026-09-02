import { Snowflake } from "lucide-react";
import type { AmbientScene, AmbientSceneDef, ScenePalette, Size } from "./registry";
import { resolveColors } from "./registry";
import { seeded, traceRidge } from "./paint";

interface Flake {
  x: number;
  y: number;
  radius: number;
  speed: number;
  drift: number;
  phase: number;
  alpha: number;
  depth: number;
}

function createSnow(palette: ScenePalette): AmbientScene {
  let flakes: Flake[] = [];
  let sized = { width: 0, height: 0 };
  let last = 0;

  function spawn(size: Size, anywhere = false): Flake {
    const depth = Math.random();
    return {
      x: Math.random() * (size.width + 24) - 12,
      y: anywhere ? Math.random() * (size.height + 24) - 12 : -18,
      radius: 0.55 + depth * 2.8,
      speed: 11 + depth * 40,
      drift: 7 + depth * 23,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.08 + depth * 0.34,
      depth
    };
  }

  function seed(size: Size) {
    const count = Math.max(42, Math.round((size.width * size.height) / 8200));
    flakes = Array.from({ length: count }, () => spawn(size, true));
    sized = { width: size.width, height: size.height };
  }

  function sky(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const wash = ctx.createLinearGradient(0, 0, 0, size.height);
    wash.addColorStop(0, rgba(p.base, isDark ? 0.65 : 0.29));
    wash.addColorStop(0.52, rgba(p.mid, isDark ? 0.25 : 0.14));
    wash.addColorStop(1, rgba(p.base, isDark ? 0.48 : 0.2));
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, size.width, size.height);

    const cloud = ctx.createRadialGradient(
      size.width * 0.32,
      size.height * 0.18,
      0,
      size.width * 0.32,
      size.height * 0.18,
      Math.max(size.width, size.height) * 0.64
    );
    cloud.addColorStop(0, rgba(p.glow, isDark ? 0.1 : 0.12));
    cloud.addColorStop(0.62, rgba(p.glow, isDark ? 0.025 : 0.045));
    cloud.addColorStop(1, rgba(p.glow, 0));
    ctx.fillStyle = cloud;
    ctx.fillRect(0, 0, size.width, size.height);
  }

  function pine(
    ctx: CanvasRenderingContext2D,
    x: number,
    ground: number,
    height: number,
    p: ReturnType<typeof resolveColors>,
    alpha: number,
    seed: number
  ) {
    ctx.fillStyle = rgba(p.base, alpha * 0.8);
    ctx.fillRect(x - height * 0.018, ground - height * 0.64, height * 0.036, height * 0.65);
    for (let tier = 0; tier < 7; tier += 1) {
      const amount = tier / 7;
      const y = ground - height * (0.96 - amount * 0.67);
      const width = height * (0.05 + amount * 0.19);
      const left = width * (0.78 + seeded(seed * 11 + tier, 3) * 0.32);
      const right = width * (0.78 + seeded(seed * 17 + tier, 6) * 0.32);
      const drop = height * (0.025 + amount * 0.04);
      ctx.beginPath();
      ctx.moveTo(x, y - height * 0.02);
      ctx.lineTo(x - left * 0.25, y + drop * 0.08);
      ctx.lineTo(x - left, y + drop);
      ctx.lineTo(x - left * 0.45, y + drop * 1.12);
      ctx.lineTo(x, y + drop * 0.64);
      ctx.lineTo(x + right * 0.48, y + drop * 1.06);
      ctx.lineTo(x + right, y + drop * 0.84);
      ctx.lineTo(x + right * 0.24, y + drop * 0.06);
      ctx.closePath();
      ctx.fillStyle = rgba(p.base, alpha * (0.63 + tier * 0.04));
      ctx.fill();

      // Snow catching on the upper side of each bough gives the silhouettes
      // a specific winter texture instead of reading as plain triangles.
      ctx.strokeStyle = rgba(p.glow, alpha * 0.36);
      ctx.lineWidth = Math.max(0.7, height * 0.008);
      ctx.beginPath();
      ctx.moveTo(x - left * 0.72, y + drop * 0.52);
      ctx.lineTo(x, y - height * 0.015);
      ctx.lineTo(x + right * 0.72, y + drop * 0.46);
      ctx.stroke();
    }
  }

  function treeLine(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, depth: 0 | 1) {
    const count = depth === 0 ? 10 : 6;
    const ground = size.height * (depth === 0 ? 0.82 : 0.96);
    const height = size.height * (depth === 0 ? 0.19 : 0.31);
    for (let i = 0; i < count; i += 1) {
      const x = ((i + 0.28 + ((i * 0.41) % 0.45)) / count) * size.width;
      pine(
        ctx,
        x,
        ground,
        height * (0.82 + ((i * 17) % 18) / 100),
        p,
        depth === 0 ? 0.22 : 0.48,
        i + depth * 14
      );
    }
  }

  function mountains(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    for (const [y, amplitude, alpha, seed] of [
      [0.54, 0.09, isDark ? 0.16 : 0.08, 4.2],
      [0.64, 0.12, isDark ? 0.25 : 0.12, 8.7]
    ] as const) {
      ctx.beginPath();
      traceRidge(ctx, size.width, size.height * y, size.height * amplitude, seed, 32);
      ctx.lineTo(size.width + 32, size.height);
      ctx.lineTo(-32, size.height);
      ctx.closePath();
      ctx.fillStyle = rgba(p.base, alpha);
      ctx.fill();
    }
  }

  function cabin(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    isDark: boolean,
    motion: number
  ) {
    const width = Math.min(150, size.width * 0.14);
    const height = width * 0.48;
    const x = size.width * 0.23;
    const ground = size.height * 0.865;

    ctx.fillStyle = rgba(p.base, isDark ? 0.66 : 0.32);
    ctx.fillRect(x - width / 2, ground - height, width, height);
    ctx.beginPath();
    ctx.moveTo(x - width * 0.62, ground - height);
    ctx.lineTo(x, ground - height * 1.62);
    ctx.lineTo(x + width * 0.62, ground - height);
    ctx.closePath();
    ctx.fill();

    // A thick snow cap softens the roof silhouette.
    ctx.strokeStyle = rgba(p.glow, isDark ? 0.25 : 0.38);
    ctx.lineWidth = Math.max(2, width * 0.027);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - width * 0.63, ground - height - 1);
    ctx.lineTo(x, ground - height * 1.64);
    ctx.lineTo(x + width * 0.63, ground - height - 1);
    ctx.stroke();

    ctx.fillStyle = rgba(p.base, isDark ? 0.82 : 0.4);
    ctx.fillRect(x + width * 0.27, ground - height * 1.48, width * 0.09, height * 0.62);

    for (const windowX of [x - width * 0.26, x + width * 0.18]) {
      ctx.fillStyle = `rgba(255, 191, 92, ${isDark ? 0.38 : 0.23})`;
      ctx.fillRect(windowX - width * 0.08, ground - height * 0.68, width * 0.16, height * 0.27);
      const glow = ctx.createRadialGradient(windowX, ground - height * 0.53, 0, windowX, ground - height * 0.53, width * 0.34);
      glow.addColorStop(0, `rgba(255, 191, 92, ${isDark ? 0.085 : 0.05})`);
      glow.addColorStop(1, "rgba(255, 191, 92, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(windowX - width * 0.36, ground - height, width * 0.72, height * 1.3);
    }

    const seconds = t / 1000 * motion;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i += 1) {
      const age = ((seconds * 0.06 + i * 0.31) % 1 + 1) % 1;
      const chimneyX = x + width * 0.315;
      const chimneyY = ground - height * 1.5;
      const drift = Math.sin(seconds * 0.25 + i) * width * 0.16 + age * width * 0.18;
      ctx.strokeStyle = rgba(p.glow, Math.sin(age * Math.PI) * (isDark ? 0.035 : 0.045));
      ctx.lineWidth = 2 + age * 6;
      ctx.beginPath();
      ctx.moveTo(chimneyX, chimneyY);
      ctx.quadraticCurveTo(chimneyX + drift * 0.25, chimneyY - height * 0.42, chimneyX + drift, chimneyY - height * (0.5 + age));
      ctx.stroke();
    }
    ctx.restore();
  }

  function snowBanks(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const layers = [
      { y: 0.79, alpha: isDark ? 0.08 : 0.13, phase: 0.8 },
      { y: 0.9, alpha: isDark ? 0.15 : 0.21, phase: 2.6 }
    ];
    for (const layer of layers) {
      ctx.beginPath();
      ctx.moveTo(0, size.height);
      for (let x = -16; x <= size.width + 16; x += 12) {
        const y = size.height * layer.y + Math.sin(x / 80 + layer.phase) * 8 + Math.sin(x / 29 + layer.phase) * 2;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(size.width, size.height);
      ctx.closePath();
      ctx.fillStyle = rgba(p.glow, layer.alpha);
      ctx.fill();
    }
  }

  function gusts(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    if (!motion) return;
    const seconds = t / 1000;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i += 1) {
      const y = size.height * (0.24 + i * 0.16);
      const x = ((seconds * (14 + i * 3) + i * 137) % (size.width + 140)) - 100;
      const gradient = ctx.createLinearGradient(x, y, x + 110, y);
      gradient.addColorStop(0, rgba(p.glow, 0));
      gradient.addColorStop(0.48, rgba(p.glow, 0.075));
      gradient.addColorStop(1, rgba(p.glow, 0));
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 54, y - 4, x + 110, y + 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function frame(ctx: CanvasRenderingContext2D, t: number, size: Size, motion: boolean) {
    const p = resolveColors(palette);
    const isDark = document.documentElement.classList.contains("dark");
    if (size.width !== sized.width || size.height !== sized.height) seed(size);
    ctx.clearRect(0, 0, size.width, size.height);
    sky(ctx, size, p, isDark);
    mountains(ctx, size, p, isDark);
    treeLine(ctx, size, p, 0);
    snowBanks(ctx, size, p, isDark);
    cabin(ctx, t, size, p, isDark, motion ? 1 : 0);
    treeLine(ctx, size, p, 1);
    gusts(ctx, t, size, p, motion ? 1 : 0);

    if (motion) {
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0.016;
      for (const flake of flakes) {
        flake.y += flake.speed * dt;
        flake.x += (Math.sin(t / 950 + flake.phase) * flake.drift + 8) * dt;
        if (flake.y - flake.radius > size.height || flake.x > size.width + 22) Object.assign(flake, spawn(size));
      }
      last = t;
    }

    ctx.save();
    ctx.shadowColor = rgba(p.glow, 0.5);
    ctx.shadowBlur = 4;
    for (const flake of flakes) {
      if (flake.depth > 0.73 && flake.radius > 2.2) {
        ctx.strokeStyle = rgba(p.glow, flake.alpha * 0.86);
        ctx.lineWidth = 0.55 + flake.depth * 0.35;
        for (let arm = 0; arm < 3; arm += 1) {
          const angle = arm * Math.PI / 3 + flake.phase * 0.08;
          const dx = Math.cos(angle) * flake.radius * 1.45;
          const dy = Math.sin(angle) * flake.radius * 1.45;
          ctx.beginPath();
          ctx.moveTo(flake.x - dx, flake.y - dy);
          ctx.lineTo(flake.x + dx, flake.y + dy);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = rgba(p.glow, flake.alpha);
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  return {
    draw(ctx, t, _dpr, size) {
      frame(ctx, t, size, true);
    },
    reducedFrame(ctx, _dpr, size) {
      frame(ctx, 0, size, false);
    }
  };
}

function rgba(rgb: string, alpha: number): string {
  return `rgba(${rgb}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export const snowScene: AmbientSceneDef = {
  id: "snow",
  label: "Snow",
  icon: Snowflake,
  accent: "208 72% 60%",
  palette: {
    dark: { base: "38, 62, 90", mid: "79, 125, 161", particle: "199, 229, 247", glow: "242, 251, 255" },
    light: { base: "118, 149, 175", mid: "128, 177, 207", particle: "72, 133, 170", glow: "245, 251, 255" }
  },
  create: createSnow
};
