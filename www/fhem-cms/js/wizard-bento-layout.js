import { validateFreeformCanvas, validateFreeformWidget } from './fcui-freeform-layout.js';

const MAX_WIDGETS = 200;
const MAX_CANVAS_HEIGHT = 7680;

function isInteger(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function validateItem(item) {
  if (!item || typeof item !== 'object' || typeof item.id !== 'string'
    || !/^[A-Za-z0-9_-]{1,64}$/.test(item.id)
    || !isInteger(item.priority, 1, 11)
    || !isInteger(item.columns, 1, 12)
    || !isInteger(item.minWidth, 10, 7680)
    || !isInteger(item.minHeight, 10, 7680)
    || !isInteger(item.height, item.minHeight, 7680)
    || typeof item.stretchable !== 'boolean') {
    throw new Error('Ungültige Layout-Metadaten für Wizard-Widget');
  }
}

export function planWizardBento(items, canvas, { columns, margin, gap, top = 0, step = 1 } = {}) {
  validateFreeformCanvas(canvas);
  if (!Array.isArray(items) || items.length > MAX_WIDGETS
    || !isInteger(columns, 1, 12) || !isInteger(margin, 0, 1000)
    || !isInteger(gap, 0, 1000) || !isInteger(top, 0, MAX_CANVAS_HEIGHT)
    || ![1, 20].includes(step)) {
    throw new Error('Ungültige Einstellungen für das Wizard-Layout');
  }
  const alignUp = value => Math.ceil(value / step) * step;
  const alignDown = value => Math.floor(value / step) * step;
  margin = alignUp(margin);
  gap = alignUp(gap);
  const width = alignDown(canvas.width - 2 * margin);
  if (width < columns * 10 + (columns - 1) * gap) {
    throw new Error('Das Zielgerät ist für dieses Raster zu schmal');
  }
  const ordered = items.map((item, index) => {
    validateItem(item);
    return { ...item, index };
  });
  if (new Set(ordered.map(({ id }) => id)).size !== ordered.length) {
    throw new Error('Widget-IDs im Wizard-Layout müssen eindeutig sein');
  }
  ordered.sort((left, right) => left.priority - right.priority || left.index - right.index);
  const edge = column => Math.round(column * (width + gap) / columns / step) * step;
  const spanWidth = (start, span) => edge(start + span) - edge(start) - gap;
  const rows = [];
  let row = [];
  let used = 0;
  for (const item of ordered) {
    let span = Math.min(item.columns, columns);
    while (span < columns && spanWidth(0, span) < item.minWidth) span++;
    if (spanWidth(0, span) < item.minWidth) {
      throw new Error(`Widget „${item.id}“ passt nicht in das Zielgerät`);
    }
    if (row.length && used + span > columns) {
      rows.push(row);
      row = [];
      used = 0;
    }
    while (used + span <= columns && spanWidth(used, span) < item.minWidth) span++;
    if (used + span > columns) {
      if (row.length) rows.push(row);
      row = [];
      used = 0;
      span = Math.min(item.columns, columns);
      while (span < columns && spanWidth(0, span) < item.minWidth) span++;
    }
    row.push({ ...item, span });
    used += span;
  }
  if (row.length) rows.push(row);

  const rectangles = [];
  let y = alignUp(margin + top);
  for (const entries of rows) {
    let remaining = columns - entries.reduce((sum, item) => sum + item.span, 0);
    const flexible = entries.filter(item => item.stretchable);
    let next = 0;
    while (remaining && flexible.length) {
      let expanded = false;
      for (let attempt = 0; attempt < flexible.length; attempt++) {
        const index = (next + attempt) % flexible.length;
        const candidate = flexible[index];
        candidate.span++;
        let column = 0;
        const fits = entries.every(item => {
          const valid = spanWidth(column, item.span) >= item.minWidth;
          column += item.span;
          return valid;
        });
        if (fits) {
          remaining--;
          next = (index + 1) % flexible.length;
          expanded = true;
          break;
        }
        candidate.span--;
      }
      if (!expanded) break;
    }
    const rowHeight = alignUp(Math.max(...entries.map(item => item.height)));
    let col = 0;
    for (const item of entries) {
      const rect = { x: margin + edge(col), y, w: spanWidth(col, item.span),
        h: item.stretchable ? rowHeight : alignUp(item.height), z: 1 };
      if (rect.w < item.minWidth) throw new Error(`Widget „${item.id}“ ist zu schmal`);
      rectangles.push({ id: item.id, rect });
      col += item.span;
    }
    y += rowHeight + gap;
  }
  const requiredHeight = rows.length ? y - gap + margin : Math.max(canvas.height, top + 2 * margin);
  const height = Math.max(canvas.height, requiredHeight);
  if (height > MAX_CANVAS_HEIGHT) throw new Error('Das Wizard-Layout überschreitet die maximale Canvas-Höhe');
  const resultCanvas = { ...canvas, height };
  validateFreeformCanvas(resultCanvas);
  for (const item of rectangles) validateFreeformWidget(item, resultCanvas);
  const occupied = rectangles.reduce((sum, { rect }) => sum + rect.w * rect.h, 0);
  const whitespace = 1 - occupied / (resultCanvas.width * resultCanvas.height);
  return {
    canvas: resultCanvas,
    rectangles,
    whitespace,
    whitespaceTargetMet: whitespace >= 0.25 && whitespace <= 0.30,
  };
}
