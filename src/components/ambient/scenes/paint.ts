/** Shared, allocation-light drawing helpers for the procedural scene renderers. */

export function rgba(rgb: string, alpha: number): string {
  return `rgba(${rgb}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

/** Stable pseudo-random value in [0, 1), used for natural-looking static detail. */
export function seeded(index: number, salt = 0): number {
  const value = Math.sin(index * 91.913 + salt * 47.77) * 43_758.5453;
  return value - Math.floor(value);
}

/** Trace an irregular landscape ridge without generating new random geometry per frame. */
export function traceRidge(
  ctx: CanvasRenderingContext2D,
  width: number,
  baseY: number,
  amplitude: number,
  seed: number,
  step = 18
) {
  ctx.moveTo(-step, baseY);
  for (let x = -step; x <= width + step; x += step) {
    const index = Math.round(x / step);
    const broad = Math.sin(index * 0.47 + seed) * amplitude * 0.55;
    const detail = (seeded(index, seed) - 0.5) * amplitude * 0.72;
    ctx.lineTo(x, baseY + broad + detail);
  }
}
