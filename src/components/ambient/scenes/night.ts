import { Moon } from "lucide-react";
import type { AmbientScene, AmbientSceneDef, ScenePalette, Size } from "./registry";
import { resolveColors } from "./registry";
import { seeded, traceRidge } from "./paint";

function createNight(palette: ScenePalette): AmbientScene {
  function stars(
    ctx: CanvasRenderingContext2D,
    t: number,
    size: Size,
    p: ReturnType<typeof resolveColors>,
    motion: number
  ) {
    ctx.save();
    ctx.shadowColor = rgba(p.glow, 0.52);
    ctx.shadowBlur = 4;
    for (let i = 0; i < 74; i += 1) {
      const x = seeded(i, 2) * size.width;
      const y = seeded(i, 7) * size.height * 0.67;
      const pulse = 0.13 + (Math.sin(t / 1000 * motion * (0.62 + (i % 5) * 0.12) + i * 1.9) + 1) * 0.105;
      const radius = i % 13 === 0 ? 1.2 : 0.4 + seeded(i, 11) * 0.55;
      ctx.fillStyle = rgba(p.glow, pulse);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function mountains(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const layers = [
      { y: 0.66, alpha: isDark ? 0.24 : 0.11, shift: 0.2 },
      { y: 0.77, alpha: isDark ? 0.44 : 0.2, shift: 2.1 }
    ];
    for (const layer of layers) {
      ctx.beginPath();
      traceRidge(
        ctx,
        size.width,
        size.height * layer.y,
        size.height * (layer.shift < 1 ? 0.09 : 0.125),
        layer.shift,
        layer.shift < 1 ? 36 : 28
      );
      ctx.lineTo(size.width, size.height);
      ctx.lineTo(0, size.height);
      ctx.closePath();
      ctx.fillStyle = rgba(p.base, layer.alpha);
      ctx.fill();
    }
  }

  function milkyWay(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    ctx.save();
    ctx.translate(size.width * 0.38, size.height * 0.25);
    ctx.rotate(-0.22);
    ctx.scale(1.75, 0.42);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size.width * 0.38);
    glow.addColorStop(0, rgba(p.glow, isDark ? 0.055 : 0.032));
    glow.addColorStop(0.48, rgba(p.mid, isDark ? 0.025 : 0.018));
    glow.addColorStop(1, rgba(p.glow, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(-size.width * 0.45, -size.width * 0.42, size.width * 0.9, size.width * 0.84);
    ctx.restore();
  }

  function foregroundPines(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    for (let i = 0; i < 14; i += 1) {
      const x = seeded(i, 31) * size.width;
      const ground = size.height * (0.87 + seeded(i, 32) * 0.13);
      const height = size.height * (0.07 + seeded(i, 33) * 0.11);
      ctx.fillStyle = rgba(p.base, isDark ? 0.54 : 0.25);
      ctx.fillRect(x - 1, ground - height * 0.7, 2, height * 0.72);
      for (let tier = 0; tier < 4; tier += 1) {
        const progress = tier / 4;
        const y = ground - height * (0.95 - progress * 0.58);
        const width = height * (0.08 + progress * 0.15);
        ctx.beginPath();
        ctx.moveTo(x, y - height * 0.08);
        ctx.lineTo(x - width, y + height * 0.18);
        ctx.lineTo(x + width, y + height * 0.18);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function moon(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const x = size.width * 0.73;
    const y = size.height * 0.225;
    const radius = Math.min(size.width, size.height) * 0.052;
    const halo = ctx.createRadialGradient(x, y, radius * 0.1, x, y, radius * 6.4);
    halo.addColorStop(0, rgba(p.glow, isDark ? 0.22 : 0.17));
    halo.addColorStop(0.34, rgba(p.glow, isDark ? 0.075 : 0.055));
    halo.addColorStop(1, rgba(p.glow, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - radius * 7, y - radius * 7, radius * 14, radius * 14);

    const face = ctx.createRadialGradient(x - radius * 0.28, y - radius * 0.32, radius * 0.12, x, y, radius);
    face.addColorStop(0, rgba(p.glow, isDark ? 0.72 : 0.46));
    face.addColorStop(1, rgba(p.particle, isDark ? 0.38 : 0.25));
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Subtle crater marks keep the moon from reading as a flat dot.
    ctx.fillStyle = rgba(p.base, isDark ? 0.16 : 0.09);
    for (const crater of [[-0.28, -0.12, 0.16], [0.24, 0.19, 0.11], [0.04, 0.38, 0.08], [0.34, -0.28, 0.07]]) {
      ctx.beginPath();
      ctx.arc(x + crater[0] * radius, y + crater[1] * radius, crater[2] * radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function shootingStar(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    if (!motion) return;
    const phase = ((t / 6200) % 1 + 1) % 1;
    if (phase < 0.72 || phase > 0.91) return;
    const progress = (phase - 0.72) / 0.19;
    const x = size.width * (0.1 + progress * 0.42);
    const y = size.height * (0.23 + progress * 0.17);
    const tail = 12 + progress * 20;
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = rgba(p.glow, Math.sin(progress * Math.PI) * 0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - tail, y - tail * 0.42);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.restore();
  }

  function frame(ctx: CanvasRenderingContext2D, t: number, size: Size, motion: boolean) {
    const p = resolveColors(palette);
    const isDark = document.documentElement.classList.contains("dark");
    const sky = ctx.createLinearGradient(0, 0, 0, size.height);
    sky.addColorStop(0, rgba(p.base, isDark ? 0.7 : 0.32));
    sky.addColorStop(0.64, rgba(p.mid, isDark ? 0.25 : 0.13));
    sky.addColorStop(1, rgba(p.base, isDark ? 0.54 : 0.22));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, size.width, size.height);
    milkyWay(ctx, size, p, isDark);
    stars(ctx, t, size, p, motion ? 1 : 0);
    moon(ctx, size, p, isDark);
    shootingStar(ctx, t, size, p, motion ? 1 : 0);
    mountains(ctx, size, p, isDark);

    const haze = ctx.createLinearGradient(0, size.height * 0.56, 0, size.height);
    haze.addColorStop(0, rgba(p.glow, 0));
    haze.addColorStop(1, rgba(p.mid, isDark ? 0.16 : 0.08));
    ctx.fillStyle = haze;
    ctx.fillRect(0, size.height * 0.54, size.width, size.height * 0.46);
    foregroundPines(ctx, size, p, isDark);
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

export const nightScene: AmbientSceneDef = {
  id: "night",
  label: "Night Sky",
  icon: Moon,
  accent: "251 76% 66%",
  palette: {
    dark: { base: "20, 25, 67", mid: "50, 46, 118", particle: "191, 191, 255", glow: "232, 230, 255" },
    light: { base: "192, 195, 229", mid: "121, 114, 195", particle: "75, 70, 151", glow: "242, 240, 255" }
  },
  create: createNight
};
