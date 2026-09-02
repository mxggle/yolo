import { Trees } from "lucide-react";
import type { AmbientScene, AmbientSceneDef, ScenePalette, Size } from "./registry";
import { resolveColors } from "./registry";
import { seeded } from "./paint";

/**
 * A forest clearing at dusk. The important detail here is the depth order:
 * distant ridge -> tree line -> close trunks -> drifting ground mist. That
 * makes the movement read as a place rather than as a generic green pattern.
 */
function createForest(palette: ScenePalette): AmbientScene {
  function backdrop(
    ctx: CanvasRenderingContext2D,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    isDark: boolean
  ) {
    const sky = ctx.createLinearGradient(0, 0, 0, size.height);
    sky.addColorStop(0, rgba(p.base, isDark ? 0.64 : 0.26));
    sky.addColorStop(0.58, rgba(p.mid, isDark ? 0.24 : 0.16));
    sky.addColorStop(1, rgba(p.base, isDark ? 0.58 : 0.3));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, size.width, size.height);

    const clearing = ctx.createRadialGradient(
      size.width * 0.56,
      size.height * 0.2,
      0,
      size.width * 0.56,
      size.height * 0.2,
      Math.max(size.width, size.height) * 0.58
    );
    clearing.addColorStop(0, rgba(p.glow, isDark ? 0.18 : 0.14));
    clearing.addColorStop(0.48, rgba(p.glow, isDark ? 0.055 : 0.05));
    clearing.addColorStop(1, rgba(p.glow, 0));
    ctx.fillStyle = clearing;
    ctx.fillRect(0, 0, size.width, size.height);
  }

  function ridge(
    ctx: CanvasRenderingContext2D,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    y: number,
    alpha: number,
    phase: number
  ) {
    ctx.beginPath();
    ctx.moveTo(0, size.height);
    for (let x = -16; x <= size.width + 16; x += 12) {
      const contour =
        Math.sin(x / 74 + phase) * 11 + Math.sin(x / 29 + phase * 1.7) * 3;
      ctx.lineTo(x, y + contour);
    }
    ctx.lineTo(size.width, size.height);
    ctx.closePath();
    ctx.fillStyle = rgba(p.base, alpha);
    ctx.fill();
  }

  function lightShafts(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    ctx.save();
    ctx.globalCompositeOperation = isDark ? "screen" : "source-over";
    for (let i = 0; i < 4; i += 1) {
      const topX = size.width * (0.46 + i * 0.055);
      const bottomX = topX + size.width * (-0.16 + i * 0.1);
      const beam = ctx.createLinearGradient(topX, size.height * 0.05, bottomX, size.height * 0.82);
      beam.addColorStop(0, rgba(p.glow, isDark ? 0.035 : 0.045));
      beam.addColorStop(0.7, rgba(p.glow, isDark ? 0.014 : 0.02));
      beam.addColorStop(1, rgba(p.glow, 0));
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(topX - size.width * 0.018, size.height * 0.04);
      ctx.lineTo(topX + size.width * 0.018, size.height * 0.04);
      ctx.lineTo(bottomX + size.width * 0.09, size.height * 0.84);
      ctx.lineTo(bottomX - size.width * 0.09, size.height * 0.84);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function pine(
    ctx: CanvasRenderingContext2D,
    x: number,
    ground: number,
    height: number,
    sway: number,
    color: string,
    alpha: number,
    seed: number
  ) {
    const trunkWidth = Math.max(1.2, height * 0.035);
    ctx.save();
    ctx.translate(x, ground);
    ctx.rotate(sway);
    ctx.fillStyle = rgba(color, alpha * 0.72);
    ctx.fillRect(-trunkWidth / 2, -height * 0.78, trunkWidth, height * 0.79);

    // Dense, asymmetric branch whorls read as a living conifer instead of a
    // stack of perfect triangles.
    for (let tier = 0; tier < 8; tier += 1) {
      const progress = tier / 8;
      const top = -height * (0.97 - progress * 0.68);
      const width = height * (0.045 + progress * 0.19);
      const left = width * (0.76 + seeded(seed * 13 + tier, 4) * 0.36);
      const right = width * (0.76 + seeded(seed * 17 + tier, 7) * 0.36);
      const drop = height * (0.035 + progress * 0.045);
      ctx.beginPath();
      ctx.moveTo(0, top - height * 0.025);
      ctx.lineTo(-left * 0.28, top + drop * 0.18);
      ctx.lineTo(-left, top + drop);
      ctx.lineTo(-left * 0.52, top + drop * 1.15);
      ctx.lineTo(0, top + drop * 0.7);
      ctx.lineTo(right * 0.55, top + drop * 1.1);
      ctx.lineTo(right, top + drop * 0.86);
      ctx.lineTo(right * 0.27, top + drop * 0.15);
      ctx.closePath();
      ctx.fillStyle = rgba(color, alpha * (0.62 + tier * 0.038));
      ctx.fill();
    }
    ctx.restore();
  }

  function treeLine(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    motion: number,
    depth: 0 | 1 | 2
  ) {
    const count = depth === 0 ? 13 : depth === 1 ? 9 : 6;
    const ground = size.height * (depth === 0 ? 0.73 : depth === 1 ? 0.84 : 0.98);
    const heightBase = size.height * (depth === 0 ? 0.18 : depth === 1 ? 0.29 : 0.42);
    const alpha = depth === 0 ? 0.22 : depth === 1 ? 0.4 : 0.62;
    for (let i = 0; i < count; i += 1) {
      const x = ((i + 0.35 + ((i * 0.37) % 0.55)) / count) * size.width;
      const height = heightBase * (0.82 + ((i * 37) % 21) / 100);
      const sway = Math.sin(t / (4700 + depth * 900) * motion + i * 1.9) * 0.012 * (depth + 1);
      pine(ctx, x, ground, height, sway, depth === 0 ? p.mid : p.base, alpha, i + depth * 20);
    }
  }

  function foreground(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    // Close trunks frame the clearing, with branch forks and faint bark catches.
    const trunks = [
      { x: 0.035, h: 0.9, lean: 0.022 },
      { x: 0.14, h: 0.72, lean: -0.014 },
      { x: 0.86, h: 0.76, lean: 0.012 },
      { x: 0.975, h: 0.93, lean: -0.02 }
    ];
    for (let i = 0; i < trunks.length; i += 1) {
      const trunk = trunks[i];
      const x = size.width * trunk.x;
      const baseY = size.height;
      const topY = size.height * (1 - trunk.h);
      const width = size.width * (0.012 + trunk.h * 0.014);
      ctx.fillStyle = rgba(p.base, isDark ? 0.78 : 0.42);
      ctx.beginPath();
      ctx.moveTo(x - width, baseY);
      ctx.lineTo(x - width * 0.36 + size.width * trunk.lean, topY);
      ctx.lineTo(x + width * 0.32 + size.width * trunk.lean, topY);
      ctx.lineTo(x + width, baseY);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = rgba(p.glow, isDark ? 0.035 : 0.055);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - width * 0.25, baseY);
      ctx.lineTo(x + size.width * trunk.lean, topY + size.height * 0.1);
      ctx.stroke();

      const branchY = topY + size.height * (0.18 + seeded(i, 3) * 0.12);
      const branchSide = i < 2 ? 1 : -1;
      ctx.strokeStyle = rgba(p.base, isDark ? 0.68 : 0.36);
      ctx.lineWidth = Math.max(2, width * 0.5);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x + size.width * trunk.lean * 0.7, branchY + size.height * 0.09);
      ctx.quadraticCurveTo(
        x + branchSide * size.width * 0.075,
        branchY + size.height * 0.03,
        x + branchSide * size.width * 0.13,
        branchY
      );
      ctx.stroke();
    }

    // Fern fronds and low undergrowth give the foreground an organic edge.
    ctx.strokeStyle = rgba(p.mid, isDark ? 0.18 : 0.13);
    ctx.lineWidth = 1;
    for (let i = 0; i < 24; i += 1) {
      const x = seeded(i, 21) * size.width;
      const baseY = size.height * (0.91 + seeded(i, 22) * 0.09);
      const height = size.height * (0.035 + seeded(i, 23) * 0.065);
      const bend = (seeded(i, 24) - 0.5) * height;
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.quadraticCurveTo(x + bend * 0.35, baseY - height * 0.58, x + bend, baseY - height);
      ctx.stroke();
      for (let leaf = 1; leaf <= 3; leaf += 1) {
        const y = baseY - height * (leaf / 4);
        const spread = height * (0.1 + leaf * 0.035);
        ctx.beginPath();
        ctx.moveTo(x + bend * leaf / 4, y);
        ctx.lineTo(x + bend * leaf / 4 - spread, y - 3);
        ctx.moveTo(x + bend * leaf / 4, y);
        ctx.lineTo(x + bend * leaf / 4 + spread, y - 4);
        ctx.stroke();
      }
    }
  }

  function mist(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    motion: number
  ) {
    const seconds = t / 1000 * motion;
    for (let band = 0; band < 3; band += 1) {
      const y = size.height * (0.65 + band * 0.095) + Math.sin(seconds * 0.33 + band) * 7;
      const x = size.width * (0.5 + Math.sin(seconds * (0.12 + band * 0.025) + band * 2.2) * 0.16);
      const fog = ctx.createRadialGradient(x, y, 0, x, y, size.width * (0.38 + band * 0.06));
      fog.addColorStop(0, rgba(p.glow, 0.075 - band * 0.012));
      fog.addColorStop(0.7, rgba(p.glow, 0.024));
      fog.addColorStop(1, rgba(p.glow, 0));
      ctx.fillStyle = fog;
      ctx.fillRect(0, y - 48, size.width, 108);
    }
  }

  function fireflies(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    motion: number
  ) {
    const seconds = t / 1000 * motion;
    ctx.save();
    ctx.shadowColor = rgba(p.glow, 0.82);
    ctx.shadowBlur = 7;
    for (let i = 0; i < 17; i += 1) {
      const phase = seconds * (0.43 + (i % 4) * 0.07) + i * 2.17;
      const x = ((i * 61.7 + 14) % 100) / 100 * size.width + Math.sin(phase) * 13;
      const y = size.height * (0.43 + ((i * 29) % 35) / 100) + Math.cos(phase * 1.35) * 9;
      const blink = Math.max(0, Math.sin(phase * 1.72) * 0.5 + 0.48);
      ctx.fillStyle = rgba(p.glow, 0.035 + blink * 0.25);
      ctx.beginPath();
      ctx.arc(x, y, 0.8 + (i % 3) * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function frame(ctx: CanvasRenderingContext2D, t: number, size: Size, motion: boolean) {
    const p = resolveColors(palette);
    const isDark = document.documentElement.classList.contains("dark");
    const velocity = motion ? 1 : 0;
    ctx.clearRect(0, 0, size.width, size.height);
    backdrop(ctx, size, p, isDark);
    lightShafts(ctx, size, p, isDark);
    ridge(ctx, size, p, size.height * 0.62, isDark ? 0.2 : 0.12, 0.5);
    ridge(ctx, size, p, size.height * 0.72, isDark ? 0.34 : 0.19, 2.4);
    treeLine(ctx, t, size, p, velocity, 0);
    mist(ctx, t, size, p, velocity);
    treeLine(ctx, t, size, p, velocity, 1);
    treeLine(ctx, t, size, p, velocity, 2);
    fireflies(ctx, t, size, p, velocity);
    foreground(ctx, size, p, isDark);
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

export const forestScene: AmbientSceneDef = {
  id: "forest",
  label: "Forest",
  icon: Trees,
  accent: "145 46% 42%",
  palette: {
    dark: { base: "18, 53, 39", mid: "39, 111, 77", particle: "156, 210, 143", glow: "215, 245, 184" },
    light: { base: "75, 124, 83", mid: "92, 161, 104", particle: "44, 118, 67", glow: "214, 239, 188" }
  },
  create: createForest
};
