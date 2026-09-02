import { Waves } from "lucide-react";
import type { AmbientScene, AmbientSceneDef, ScenePalette, Size } from "./registry";
import { resolveColors } from "./registry";
import { seeded, traceRidge } from "./paint";

/**
 * A river is defined by perspective: it begins as a narrow source at the
 * horizon and widens toward the viewer. Keeping the moving highlights clipped
 * inside that channel makes it read very differently from the open sea scene.
 */
function createRiver(palette: ScenePalette): AmbientScene {
  function riverPath(ctx: CanvasRenderingContext2D, size: Size) {
    const horizon = size.height * 0.29;
    ctx.beginPath();
    ctx.moveTo(size.width * 0.46, horizon);
    ctx.bezierCurveTo(
      size.width * 0.53,
      size.height * 0.43,
      size.width * 0.34,
      size.height * 0.69,
      -size.width * 0.06,
      size.height
    );
    ctx.lineTo(size.width * 1.06, size.height);
    ctx.bezierCurveTo(
      size.width * 0.77,
      size.height * 0.72,
      size.width * 0.65,
      size.height * 0.48,
      size.width * 0.55,
      horizon
    );
    ctx.closePath();
  }

  function landscape(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const sky = ctx.createLinearGradient(0, 0, 0, size.height);
    sky.addColorStop(0, withAlpha(p.base, isDark ? 0.58 : 0.26));
    sky.addColorStop(0.38, withAlpha(p.mid, isDark ? 0.18 : 0.12));
    sky.addColorStop(1, withAlpha(p.base, isDark ? 0.48 : 0.23));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, size.width, size.height);

    const opening = ctx.createRadialGradient(size.width * 0.5, size.height * 0.18, 0, size.width * 0.5, size.height * 0.18, size.width * 0.56);
    opening.addColorStop(0, withAlpha(p.glow, isDark ? 0.16 : 0.17));
    opening.addColorStop(1, withAlpha(p.glow, 0));
    ctx.fillStyle = opening;
    ctx.fillRect(0, 0, size.width, size.height * 0.6);

    // Distant ridges and a continuous forested floodplain make this read as a
    // landscape. The water is painted over it afterwards and carves the channel.
    ctx.beginPath();
    traceRidge(ctx, size.width, size.height * 0.27, size.height * 0.085, 2.4, 24);
    ctx.lineTo(size.width + 24, size.height);
    ctx.lineTo(-24, size.height);
    ctx.closePath();
    ctx.fillStyle = withAlpha(p.base, isDark ? 0.24 : 0.11);
    ctx.fill();

    const ground = ctx.createLinearGradient(0, size.height * 0.27, 0, size.height);
    ground.addColorStop(0, withAlpha(p.mid, isDark ? 0.17 : 0.1));
    ground.addColorStop(1, withAlpha(p.base, isDark ? 0.72 : 0.31));
    ctx.fillStyle = ground;
    ctx.fillRect(0, size.height * 0.29, size.width, size.height * 0.71);

    // Uneven conifers and shrubs line the banks. They are drawn before the
    // channel, so the widening river naturally occludes them in perspective.
    for (let i = 0; i < 30; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const depth = seeded(i, 4);
      const x = side < 0
        ? size.width * seeded(i, 8) * 0.43
        : size.width * (0.57 + seeded(i, 8) * 0.43);
      const groundY = size.height * (0.31 + depth * 0.42);
      const treeHeight = size.height * (0.025 + depth * 0.1);
      ctx.fillStyle = withAlpha(p.base, isDark ? 0.42 + depth * 0.2 : 0.18 + depth * 0.1);
      ctx.fillRect(x - treeHeight * 0.025, groundY - treeHeight * 0.6, treeHeight * 0.05, treeHeight * 0.62);
      for (let tier = 0; tier < 3; tier += 1) {
        const y = groundY - treeHeight * (0.9 - tier * 0.22);
        const width = treeHeight * (0.13 + tier * 0.11);
        ctx.beginPath();
        ctx.moveTo(x, y - treeHeight * 0.08);
        ctx.lineTo(x - width, y + treeHeight * 0.22);
        ctx.lineTo(x + width, y + treeHeight * 0.22);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function water(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    ctx.save();
    riverPath(ctx, size);
    ctx.clip();
    const waterWash = ctx.createLinearGradient(0, size.height * 0.28, 0, size.height);
    waterWash.addColorStop(0, withAlpha(p.glow, isDark ? 0.13 : 0.17));
    waterWash.addColorStop(0.34, withAlpha(p.mid, isDark ? 0.29 : 0.2));
    waterWash.addColorStop(1, withAlpha(p.base, isDark ? 0.65 : 0.29));
    ctx.fillStyle = waterWash;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.restore();

    // Broken shoreline highlights articulate the S-curve without outlining it
    // like a diagram.
    ctx.save();
    riverPath(ctx, size);
    ctx.strokeStyle = withAlpha(p.glow, isDark ? 0.075 : 0.1);
    ctx.lineWidth = 1.2;
    ctx.setLineDash([18, 15, 5, 11]);
    ctx.stroke();
    ctx.restore();
  }

  function current(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    ctx.save();
    riverPath(ctx, size);
    ctx.clip();
    ctx.lineCap = "round";
    for (let row = 0; row < 13; row += 1) {
      const depth = row / 12;
      const y = size.height * (0.32 + depth * 0.62);
      const phase = t / 1000 * (0.3 + depth * 0.6) * motion + row * 1.6;
      const width = size.width * (0.08 + depth * 0.94);
      const start = size.width * 0.5 - width / 2;
      const amplitude = 1.4 + depth * 6.5;
      ctx.strokeStyle = withAlpha(p.glow, 0.035 + depth * 0.12);
      ctx.lineWidth = 0.65 + depth * 1.1;
      ctx.beginPath();
      for (let x = start; x <= start + width; x += 7) {
        const wave = Math.sin(x / (38 + depth * 34) + phase) * amplitude + Math.sin(x / 14 - phase * 1.4) * amplitude * 0.25;
        if (x === start) ctx.moveTo(x, y + wave);
        else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function reflections(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    ctx.save();
    riverPath(ctx, size);
    ctx.clip();
    ctx.lineCap = "round";
    const seconds = t / 1000 * motion;
    for (let i = 0; i < 22; i += 1) {
      const depth = ((i * 0.173 + seconds * 0.018) % 1 + 1) % 1;
      const y = size.height * (0.35 + depth * 0.56);
      const width = 3 + depth * (7 + (i % 5) * 5);
      const x = size.width * (0.5 + Math.sin(i * 2.9 + seconds * 0.5) * (0.025 + depth * 0.27));
      ctx.strokeStyle = withAlpha(p.glow, 0.04 + (1 - depth) * 0.08);
      ctx.lineWidth = 0.7 + depth * 0.6;
      ctx.beginPath();
      ctx.moveTo(x - width, y);
      ctx.lineTo(x + width, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function stones(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    ctx.save();
    riverPath(ctx, size);
    ctx.clip();
    for (let i = 0; i < 8; i += 1) {
      const depth = 0.48 + (i % 4) * 0.1;
      const y = size.height * depth;
      const x = size.width * (0.3 + ((i * 0.271) % 0.42));
      const radius = 2 + (i % 3) * 1.6;
      ctx.fillStyle = withAlpha(p.base, isDark ? 0.38 : 0.18);
      ctx.beginPath();
      ctx.ellipse(x, y, radius * 1.45, radius * 0.65, -0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = withAlpha(p.glow, isDark ? 0.08 : 0.12);
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.ellipse(x, y + radius * 0.75, radius * 2.8, radius * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function frame(ctx: CanvasRenderingContext2D, t: number, size: Size, motion: boolean) {
    const p = resolveColors(palette);
    const isDark = document.documentElement.classList.contains("dark");
    const velocity = motion ? 1 : 0;
    ctx.clearRect(0, 0, size.width, size.height);
    landscape(ctx, size, p, isDark);
    water(ctx, size, p, isDark);
    current(ctx, t, size, p, velocity);
    reflections(ctx, t, size, p, velocity);
    stones(ctx, size, p, isDark);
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

function withAlpha(rgb: string, alpha: number): string {
  return `rgba(${rgb}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export const riverScene: AmbientSceneDef = {
  id: "river",
  label: "River",
  icon: Waves,
  accent: "187 76% 42%",
  palette: {
    dark: { base: "18, 52, 64", mid: "12, 38, 52", particle: "120, 200, 212", glow: "150, 222, 230" },
    light: { base: "91, 132, 108", mid: "80, 166, 170", particle: "65, 145, 155", glow: "206, 238, 226" }
  },
  create: createRiver
};
