export function centeredFreeformRect(rect, canvas) {
  return {...rect, x: Math.round((canvas.width - rect.w) / 2),
    y: Math.round((canvas.height - rect.h) / 2)};
}

export function centeredGridPlacement(grid, columns, navigation, widgets, canvas) {
  const obstacles = [navigation, ...widgets.map(widget => widget.grid)].filter(Boolean);
  const bottom = Math.max(1, ...obstacles.map(item => item.row + item.h - 1));
  const canvasRows = canvas ? Math.round(canvas.height * columns / canvas.width) : bottom;
  const centerCol = Math.max(1, Math.min(columns - grid.w + 1, Math.round((columns - grid.w) / 2) + 1));
  const centerRow = Math.max(1, Math.min(1001 - grid.h, Math.round((canvasRows - grid.h) / 2) + 1));
  const columnsByDistance = Array.from({length: columns - grid.w + 1}, (_, index) => index + 1)
    .sort((a, b) => Math.abs(a - centerCol) - Math.abs(b - centerCol));
  const lastRow = Math.min(1001 - grid.h, Math.max(bottom + 1, centerRow));
  const rowsByDistance = Array.from({length: lastRow}, (_, index) => index + 1)
    .sort((a, b) => Math.abs(a - centerRow) - Math.abs(b - centerRow));
  for (const row of rowsByDistance) {
    for (const col of columnsByDistance) {
      if (obstacles.every(item => col + grid.w <= item.col || item.col + item.w <= col
        || row + grid.h <= item.row || item.row + item.h <= row)) return {...grid, col, row};
    }
  }
  throw new Error('Kein freier Platz für das neue Widget vorhanden.');
}
