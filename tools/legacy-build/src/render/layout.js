// Translate the panel's saved cell coordinates into boxes inside the page.
export function pixelBox(at, { width, height, cols, rows, gap }) {
  const spacing = (size, count) => Math.min(gap, Math.max(0, (size - count) / Math.max(1, count - 1)));
  const gx = spacing(width, cols);
  const gy = spacing(height, rows);
  const cellWidth = Math.max(0, (width - (cols - 1) * gx) / cols);
  const cellHeight = Math.max(0, (height - (rows - 1) * gy) / rows);
  return {
    left: at.x * (cellWidth + gx),
    top: at.y * (cellHeight + gy),
    width: at.w * cellWidth + (at.w - 1) * gx,
    height: at.h * cellHeight + (at.h - 1) * gy,
  };
}

export function pagePadding(appearance, { top, docked }) {
  const custom = appearance.pagePadding;
  return {
    top: custom ?? (top ? 17 : 10),
    side: custom ?? 14,
    bottom: custom != null ? Math.max(custom, 17) : top || docked ? 10 : 17,
  };
}
