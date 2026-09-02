import { Waves } from "lucide-react";
import type { AmbientScene, AmbientSceneDef, ScenePalette, Size } from "./registry";
import { resolveColors } from "./registry";
import { seeded } from "./paint";

/** A low viewpoint looking out from a shoreline, with a real horizon and surf. */
function createSea(palette: ScenePalette): AmbientScene {
  function skyAndHorizon(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    isDark: boolean
  ) {
    const horizonY = size.height * 0.4;
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, rgba(p.base, isDark ? 0.62 : 0.27));
    sky.addColorStop(1, rgba(p.mid, isDark ? 0.19 : 0.13));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, size.width, horizonY + 1);

    const sunX = size.width * 0.26;
    const sunY = size.height * 0.16;
    const halo = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, Math.min(size.width, size.height) * 0.32);
    halo.addColorStop(0, `rgba(255, 218, 164, ${isDark ? 0.19 : 0.22})`);
    halo.addColorStop(0.36, `rgba(255, 218, 164, ${isDark ? 0.065 : 0.085})`);
    halo.addColorStop(1, "rgba(255, 218, 164, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size.width, horizonY + 40);

    const sunRadius = Math.max(9, Math.min(size.width, size.height) * 0.026);
    const sunFace = ctx.createRadialGradient(
      sunX - sunRadius * 0.25,
      sunY - sunRadius * 0.25,
      0,
      sunX,
      sunY,
      sunRadius
    );
    sunFace.addColorStop(0, `rgba(255, 244, 212, ${isDark ? 0.78 : 0.9})`);
    sunFace.addColorStop(1, `rgba(244, 184, 107, ${isDark ? 0.38 : 0.48})`);
    ctx.fillStyle = sunFace;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
    ctx.fill();

    // Long, thin cloud banks drift at glacial speed. Their asymmetric spacing
    // breaks up the otherwise perfect gradient sky without becoming busy.
    for (let i = 0; i < 4; i += 1) {
      const cloudY = size.height * (0.09 + i * 0.067);
      const travel = ((t / (90_000 + i * 14_000) + seeded(i, 4)) % 1 + 1) % 1;
      const cloudX = travel * (size.width * 1.35) - size.width * 0.2;
      const cloudWidth = size.width * (0.12 + seeded(i, 9) * 0.18);
      const cloud = ctx.createLinearGradient(cloudX - cloudWidth, cloudY, cloudX + cloudWidth, cloudY);
      cloud.addColorStop(0, rgba(p.glow, 0));
      cloud.addColorStop(0.5, rgba(p.glow, isDark ? 0.035 : 0.06));
      cloud.addColorStop(1, rgba(p.glow, 0));
      ctx.strokeStyle = cloud;
      ctx.lineWidth = 2 + i * 0.7;
      ctx.beginPath();
      ctx.moveTo(cloudX - cloudWidth, cloudY);
      ctx.quadraticCurveTo(cloudX, cloudY - 2 - i, cloudX + cloudWidth, cloudY + 1);
      ctx.stroke();
    }

    // A small distant headland anchors the horizon without competing with the timer.
    ctx.beginPath();
    ctx.moveTo(size.width * 0.72, horizonY + 3);
    ctx.quadraticCurveTo(size.width * 0.82, horizonY - 18, size.width * 0.94, horizonY + 4);
    ctx.lineTo(size.width, horizonY + 8);
    ctx.lineTo(size.width * 0.72, horizonY + 8);
    ctx.closePath();
    ctx.fillStyle = rgba(p.base, isDark ? 0.34 : 0.18);
    ctx.fill();

    // Three distant gulls are a quiet scale cue rather than a particle effect.
    ctx.strokeStyle = rgba(p.glow, isDark ? 0.13 : 0.16);
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 3; i += 1) {
      const x = size.width * (0.58 + i * 0.055);
      const y = size.height * (0.17 + (i % 2) * 0.025);
      const wing = 3 + i * 0.6;
      ctx.beginPath();
      ctx.quadraticCurveTo(x - wing * 0.45, y - 2, x - wing, y);
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + wing * 0.45, y - 2, x + wing, y);
      ctx.stroke();
    }
  }

  function ocean(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const horizonY = size.height * 0.4;
    const water = ctx.createLinearGradient(0, horizonY, 0, size.height);
    water.addColorStop(0, rgba(p.mid, isDark ? 0.2 : 0.18));
    water.addColorStop(0.56, rgba(p.base, isDark ? 0.46 : 0.28));
    water.addColorStop(1, rgba(p.base, isDark ? 0.66 : 0.42));
    ctx.fillStyle = water;
    ctx.fillRect(0, horizonY, size.width, size.height - horizonY);

    ctx.strokeStyle = rgba(p.glow, isDark ? 0.2 : 0.17);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(size.width, horizonY);
    ctx.stroke();
  }

  function swell(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    row: number,
    motion: number
  ) {
    const depth = row / 9;
    const y = size.height * (0.43 + depth * 0.55);
    const phase = t / 1000 * (0.16 + depth * 0.43) * motion + row * 1.31;
    const amplitude = 1.8 + depth * 11;
    const wavelength = 80 - depth * 30;

    ctx.beginPath();
    for (let x = -16; x <= size.width + 16; x += 7) {
      const crest = Math.sin(x / wavelength + phase) * amplitude;
      const chop = Math.sin(x / 15 - phase * 1.8) * amplitude * 0.18;
      if (x === -16) ctx.moveTo(x, y + crest + chop);
      else ctx.lineTo(x, y + crest + chop);
    }
    ctx.strokeStyle = rgba(p.glow, 0.045 + depth * 0.13);
    ctx.lineWidth = 0.55 + depth * 1.05;
    ctx.stroke();
  }

  function surf(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    const seconds = t / 1000 * motion;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 7; i += 1) {
      const phase = ((seconds * 0.22 + i * 0.17) % 1 + 1) % 1;
      const y = size.height * (0.66 + phase * 0.28);
      const width = size.width * (0.28 + phase * 0.7);
      const x = size.width * (0.5 + Math.sin(i * 2.7) * 0.08);
      const alpha = (1 - phase) * (0.05 + phase * 0.1);
      ctx.strokeStyle = rgba(p.glow, alpha);
      ctx.lineWidth = 0.8 + phase * 1.1;
      ctx.beginPath();
      ctx.moveTo(x - width / 2, y);
      ctx.quadraticCurveTo(x, y - 4 - phase * 7, x + width / 2, y + 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function sunTrail(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    const seconds = t / 1000 * motion;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 15; i += 1) {
      const depth = i / 14;
      const y = size.height * (0.44 + depth * 0.42);
      const x = size.width * 0.26 + Math.sin(seconds * 0.5 + i * 1.7) * (4 + depth * 24);
      const width = 5 + depth * 28 + Math.sin(seconds + i) * 2;
      ctx.strokeStyle = rgba(p.glow, 0.025 + (1 - depth) * 0.07);
      ctx.lineWidth = 0.7 + depth * 0.6;
      ctx.beginPath();
      ctx.moveTo(x - width / 2, y);
      ctx.lineTo(x + width / 2, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function foamPatches(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    motion: number,
    isDark: boolean
  ) {
    const seconds = t / 1000 * motion;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 26; i += 1) {
      const depth = 0.28 + seeded(i, 3) * 0.68;
      const y = size.height * (0.44 + depth * 0.5);
      const drift = Math.sin(seconds * (0.15 + depth * 0.2) + i * 2.4) * (5 + depth * 22);
      const x = seeded(i, 11) * size.width + drift;
      const width = 2 + depth * (5 + seeded(i, 17) * 13);
      ctx.strokeStyle = rgba(p.glow, (isDark ? 0.025 : 0.045) + depth * (isDark ? 0.075 : 0.1));
      ctx.lineWidth = 0.55 + depth * 0.7;
      ctx.beginPath();
      ctx.moveTo(x - width, y);
      ctx.quadraticCurveTo(x, y - 1.5 - depth * 2, x + width, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function frame(ctx: CanvasRenderingContext2D, t: number, size: Size, motion: boolean) {
    const p = resolveColors(palette);
    const isDark = document.documentElement.classList.contains("dark");
    const velocity = motion ? 1 : 0;
    ctx.clearRect(0, 0, size.width, size.height);
    skyAndHorizon(ctx, t, size, p, isDark);
    ocean(ctx, size, p, isDark);
    sunTrail(ctx, t, size, p, velocity);
    for (let row = 0; row < 10; row += 1) swell(ctx, t, size, p, row, velocity);
    foamPatches(ctx, t, size, p, velocity, isDark);
    surf(ctx, t, size, p, velocity);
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

export const seaScene: AmbientSceneDef = {
  id: "sea",
  label: "Sea",
  icon: Waves,
  accent: "202 84% 49%",
  palette: {
    dark: { base: "11, 47, 73", mid: "20, 105, 144", particle: "132, 214, 234", glow: "190, 239, 250" },
    light: { base: "126, 185, 212", mid: "59, 148, 188", particle: "40, 120, 165", glow: "228, 246, 250" }
  },
  create: createSea
};
