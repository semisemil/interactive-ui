export function dragRatio(position: number, origin: number, size: number): number {
  if (!Number.isFinite(position) || !Number.isFinite(origin) || !Number.isFinite(size) || size <= 0) return 0;
  return Math.max(0, Math.min(1, (position - origin) / size));
}

export function sliderValue(ratio: number, max: number): number {
  return Math.round(Math.max(0, Math.min(1, ratio)) * max);
}
