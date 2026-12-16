export function sliderCommandReading(command, names) {
  return names.includes(command) ? command
    : command === 'dim' && names.includes('pct') ? 'pct' : '';
}

export function sliderReadingNumber(value) {
  if (typeof value !== 'string') return null;
  const match = /^([-+]?(?:\d+(?:[.,]\d*)?|\.\d+))\s*%?$/.exec(value.trim());
  if (!match) return null;
  const number = Number(match[1].replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

export function sliderValueNumber(value) {
  if (typeof value !== 'string') return null;
  const match = /^([-+]?(?:\d+(?:[.,]\d*)?|\.\d+))(?:\s*%|\s+[^\d\s][^\s]*)?$/.exec(value.trim());
  if (!match) return null;
  const number = Number(match[1].replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

export function sliderManualCommands(sets) {
  if (typeof sets !== 'string') return [];
  return [...sets.split(/\s+/).map((token) => /^([A-Za-z0-9_.-]{1,128})(?::textField)?$/.exec(token)?.[1])
    .filter(Boolean), ...sliderDeclaredRanges(sets).filter((range) => !validSliderRange(range)).map((range) => range.command)];
}

export function validSliderRange(range) {
  if (!range || !['min', 'max', 'step'].every((field) => typeof range[field] === 'number'
    && Number.isFinite(range[field]) && Math.abs(range[field]) <= 1000000000)) return false;
  const count = (range.max - range.min) / range.step;
  return range.step > 0 && range.max > range.min && Number.isFinite(count) && count <= 10000;
}

export function sliderDeclaredRanges(sets) {
  if (typeof sets !== 'string') return [];
  const result = [];
  const pattern = /(?:^|\s)([A-Za-z0-9_.-]{1,128}):slider,([-+]?(?:\d+(?:\.\d*)?|\.\d+)),([-+]?(?:\d+(?:\.\d*)?|\.\d+)),([-+]?(?:\d+(?:\.\d*)?|\.\d+))(?=\s|$)/g;
  for (const match of sets.matchAll(pattern)) {
    const [min, step, max] = match.slice(2).map(Number);
    if (![min, step, max].every(Number.isFinite) || step <= 0 || max <= min
      || !Number.isFinite((max - min) / step)) continue;
    result.push({ command: match[1], min, step, max });
  }
  return result;
}

function numericOptionRanges(sets) {
  if (typeof sets !== 'string') return [];
  const declared = new Set(sliderDeclaredRanges(sets).map(range => range.command));
  const result = [];
  for (const token of sets.split(/\s+/)) {
    const match = /^([A-Za-z0-9_.-]{1,128}):([A-Za-z0-9_.+-]+(?:,[A-Za-z0-9_.+-]+)+)$/.exec(token);
    if (!match || declared.has(match[1])) continue;
    const values = match[2].split(',').filter(value => /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value))
      .map(Number).sort((left, right) => left - right);
    if (values.length < 2 || values.some(value => !Number.isFinite(value))) continue;
    const unique = [...new Set(values)];
    if (unique.length !== values.length) continue;
    const [min, next] = unique;
    const step = next - min;
    const count = (unique.at(-1) - min) / step;
    if (step <= 0 || !Number.isFinite(count) || count > 10000
      || unique.some((value, index) => Math.abs(value - (min + index * step)) > 1e-7)) continue;
    result.push({command:match[1], min, step, max:unique.at(-1)});
  }
  return result;
}

export function sliderCommands(sets) {
  return [...sliderDeclaredRanges(sets).filter(validSliderRange), ...numericOptionRanges(sets).filter(validSliderRange)];
}

export function sliderRangeAllowed(range, sets, command) {
  if (!validSliderRange(range) || !sliderManualCommands(sets).includes(command)) return false;
  const declared = sliderDeclaredRanges(sets).find((item) => item.command === command);
  if (!declared) return true;
  const aligned = (value) => Math.abs(value - Math.round(value)) < 1e-7;
  return range.min >= declared.min && range.max <= declared.max
    && aligned((range.min - declared.min) / declared.step)
    && aligned((range.max - declared.min) / declared.step)
    && range.step >= declared.step && aligned(range.step / declared.step);
}
