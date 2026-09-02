import { Droplets } from "lucide-react";
import type { AmbientScene, AmbientSceneDef, ScenePalette, Size } from "./registry";
import { resolveColors } from "./registry";
import { seeded } from "./paint";

interface Stream {
  x: number;
  width: number;
  speed: number;
  phase: number;
  alpha: number;
}

function createWaterfall(palette: ScenePalette): AmbientScene {
  let streams: Stream[] = [];
  let lastWidth = 0;

  function seed(size: Size) {
    const count = Math.max(18, Math.round(size.width / 34));
    streams = Array.from({ length: count }, (_, index) => ({
      x: size.width * (0.29 + ((index + 0.15 + Math.random() * 0.7) / count) * 0.42),
      width: 0.7 + Math.random() * 4.2,
      speed: 0.55 + Math.random() * 0.85,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.055 + Math.random() * 0.15
    }));
    lastWidth = size.width;
  }

  function gorge(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const wash = ctx.createLinearGradient(0, 0, 0, size.height);
    wash.addColorStop(0, rgba(p.base, isDark ? 0.66 : 0.28));
    wash.addColorStop(0.56, rgba(p.mid, isDark ? 0.21 : 0.12));
    wash.addColorStop(1, rgba(p.base, isDark ? 0.56 : 0.25));
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, size.width, size.height);

    // Rock faces frame the falling water, so the vertical motion has a source
    // and a destination rather than floating in an empty blue field.
    for (const side of [-1, 1]) {
      const edge = side < 0 ? 0 : size.width;
      const inner = (amount: number) => side < 0
        ? size.width * amount
        : size.width * (1 - amount);
      ctx.beginPath();
      ctx.moveTo(edge, 0);
      ctx.lineTo(edge, size.height);
      ctx.lineTo(inner(0.26), size.height);
      ctx.lineTo(inner(0.23), size.height * 0.84);
      ctx.lineTo(inner(0.3), size.height * 0.7);
      ctx.lineTo(inner(0.22), size.height * 0.55);
      ctx.lineTo(inner(0.29), size.height * 0.37);
      ctx.lineTo(inner(0.24), size.height * 0.18);
      ctx.lineTo(inner(0.3), 0);
      ctx.closePath();
      const rock = ctx.createLinearGradient(edge, 0, inner(0.3), 0);
      rock.addColorStop(0, rgba(p.base, isDark ? 0.72 : 0.3));
      rock.addColorStop(1, rgba(p.base, isDark ? 0.42 : 0.17));
      ctx.fillStyle = rock;
      ctx.fill();

      // Horizontal fractures and mossy ledges give scale to the gorge walls.
      ctx.strokeStyle = rgba(p.glow, isDark ? 0.045 : 0.065);
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 8; i += 1) {
        const y = size.height * (0.08 + i * 0.105 + seeded(i, side) * 0.025);
        const from = inner(0.02 + seeded(i, 9) * 0.05);
        const to = inner(0.17 + seeded(i, 13) * 0.08);
        ctx.beginPath();
        ctx.moveTo(from, y);
        ctx.lineTo(to, y + (seeded(i, 17) - 0.5) * 7);
        ctx.stroke();
      }
    }

    ctx.fillStyle = rgba(p.base, isDark ? 0.64 : 0.24);
    ctx.fillRect(size.width * 0.25, size.height * 0.13, size.width * 0.5, 8);
  }

  function waterSheet(ctx: CanvasRenderingContext2D, size: Size, p: ReturnType<typeof resolveColors>, isDark: boolean) {
    const startY = size.height * 0.13;
    const endY = size.height * 0.84;
    ctx.beginPath();
    ctx.moveTo(size.width * 0.35, startY);
    ctx.bezierCurveTo(size.width * 0.34, size.height * 0.38, size.width * 0.31, size.height * 0.66, size.width * 0.29, endY);
    ctx.lineTo(size.width * 0.71, endY);
    ctx.bezierCurveTo(size.width * 0.68, size.height * 0.64, size.width * 0.66, size.height * 0.37, size.width * 0.65, startY);
    ctx.closePath();
    const sheet = ctx.createLinearGradient(0, startY, 0, endY);
    sheet.addColorStop(0, rgba(p.glow, isDark ? 0.1 : 0.13));
    sheet.addColorStop(0.44, rgba(p.particle, isDark ? 0.16 : 0.12));
    sheet.addColorStop(0.82, rgba(p.glow, isDark ? 0.2 : 0.17));
    sheet.addColorStop(1, rgba(p.glow, 0.04));
    ctx.fillStyle = sheet;
    ctx.fill();
  }

  function fall(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.shadowColor = rgba(p.glow, 0.28);
    ctx.shadowBlur = 3;
    for (const stream of streams) {
      const time = t / 1000 * stream.speed * motion;
      const sway = Math.sin(time + stream.phase) * 5;
      const bend = Math.cos(time * 0.7 + stream.phase) * 7;
      const startY = size.height * 0.13;
      const endY = size.height * 0.84;
      const gradient = ctx.createLinearGradient(stream.x, startY, stream.x + bend, endY);
      gradient.addColorStop(0, rgba(p.glow, stream.alpha * 0.6));
      gradient.addColorStop(0.32, rgba(p.particle, stream.alpha));
      gradient.addColorStop(0.78, rgba(p.glow, stream.alpha * 0.82));
      gradient.addColorStop(1, rgba(p.glow, 0));
      ctx.strokeStyle = gradient;
      ctx.lineWidth = stream.width;
      ctx.setLineDash(motion ? [20 + stream.width * 3, 8 + stream.width * 2] : []);
      ctx.lineDashOffset = motion ? -time * 170 : 0;
      ctx.beginPath();
      ctx.moveTo(stream.x, startY);
      ctx.bezierCurveTo(
        stream.x + sway,
        size.height * 0.33,
        stream.x - bend * 0.65,
        size.height * 0.59,
        stream.x + bend * 0.25,
        endY
      );
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  function pool(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    const y = size.height * 0.84;
    const glow = ctx.createRadialGradient(size.width / 2, y, 0, size.width / 2, y, Math.max(size.width, size.height) * 0.48);
    glow.addColorStop(0, rgba(p.glow, 0.15));
    glow.addColorStop(1, rgba(p.base, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, y - 92, size.width, 156);

    ctx.save();
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 7; i += 1) {
      const phase = ((t / 1900 * motion + i * 0.221) % 1 + 1) % 1;
      ctx.strokeStyle = rgba(p.glow, (1 - phase) * 0.16);
      ctx.beginPath();
      ctx.ellipse(size.width / 2, y, 9 + phase * size.width * 0.34, 2 + phase * 11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function mist(ctx: CanvasRenderingContext2D, t: number, size: Size, p: ReturnType<typeof resolveColors>, motion: number) {
    const seconds = t / 1000 * motion;
    for (let i = 0; i < 3; i += 1) {
      const x = size.width * (0.5 + Math.sin(seconds * 0.35 + i * 2) * 0.08);
      const y = size.height * (0.73 + i * 0.05);
      const cloud = ctx.createRadialGradient(x, y, 0, x, y, size.width * 0.25);
      cloud.addColorStop(0, rgba(p.glow, 0.08 - i * 0.012));
      cloud.addColorStop(1, rgba(p.glow, 0));
      ctx.fillStyle = cloud;
      ctx.fillRect(0, y - 42, size.width, 86);
    }

    // Individual spray catches light at the plunge pool. Stable seeds avoid
    // flicker while the ballistic arc supplies the motion.
    ctx.save();
    ctx.shadowColor = rgba(p.glow, 0.45);
    ctx.shadowBlur = 3;
    for (let i = 0; i < 34; i += 1) {
      const phase = ((seconds * (0.18 + seeded(i, 2) * 0.16) + seeded(i, 7)) % 1 + 1) % 1;
      const side = seeded(i, 11) < 0.5 ? -1 : 1;
      const x = size.width * 0.5 + side * phase * size.width * (0.05 + seeded(i, 13) * 0.2);
      const y = size.height * 0.84 - Math.sin(phase * Math.PI) * size.height * (0.025 + seeded(i, 17) * 0.075);
      ctx.fillStyle = rgba(p.glow, (1 - phase) * 0.18);
      ctx.beginPath();
      ctx.arc(x, y, 0.7 + seeded(i, 19) * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function frame(ctx: CanvasRenderingContext2D, t: number, size: Size, motion: boolean) {
    const p = resolveColors(palette);
    const isDark = document.documentElement.classList.contains("dark");
    if (Math.abs(size.width - lastWidth) > 1) seed(size);
    ctx.clearRect(0, 0, size.width, size.height);
    gorge(ctx, size, p, isDark);
    waterSheet(ctx, size, p, isDark);
    fall(ctx, t, size, p, motion ? 1 : 0);
    pool(ctx, t, size, p, motion ? 1 : 0);
    mist(ctx, t, size, p, motion ? 1 : 0);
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

export const waterfallScene: AmbientSceneDef = {
  id: "waterfall",
  label: "Waterfall",
  icon: Droplets,
  accent: "194 72% 46%",
  palette: {
    dark: { base: "15, 50, 58", mid: "30, 125, 140", particle: "151, 220, 226", glow: "219, 251, 250" },
    light: { base: "91, 128, 113", mid: "65, 163, 174", particle: "54, 143, 157", glow: "224, 247, 242" }
  },
  create: createWaterfall
};
