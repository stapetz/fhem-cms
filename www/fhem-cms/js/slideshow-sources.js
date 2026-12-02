import { validateAssetState } from './asset-contract.js';

const ID = /^[0-9a-f]{32}$/;

export function validateSlideshowSelection(selection) {
  if (!selection || typeof selection !== 'object' || Array.isArray(selection)
    || !['files', 'folder'].includes(selection.mode)
    || !['manual', 'name', 'date', 'shuffle'].includes(selection.order)) {
    throw new Error('Ungültige Slideshow-Bildauswahl');
  }
  if (selection.mode === 'files') {
    if (Object.keys(selection).sort().join(',') !== 'ids,mode,order'
      || !Array.isArray(selection.ids) || selection.ids.length > 2000
      || selection.ids.some(id => typeof id !== 'string' || !ID.test(id))
      || new Set(selection.ids).size !== selection.ids.length) {
      throw new Error('Ungültige Slideshow-Dateiauswahl');
    }
  } else if (Object.keys(selection).sort().join(',') !== 'folder,mode,order'
    || typeof selection.folder !== 'string'
    || (selection.folder !== 'root' && !ID.test(selection.folder))
    || selection.order === 'manual') {
    throw new Error('Ungültige Slideshow-Ordnerauswahl');
  }
}

export function resolveSlideshowSources(state, selection, random = Math.random) {
  validateAssetState(state);
  validateSlideshowSelection(selection);
  if (typeof random !== 'function') throw new Error('Ungültiger Slideshow-Zufallsgenerator');
  const missing = [];
  let images;
  if (selection.mode === 'files') {
    const assets = new Map(state.assets.map(asset => [asset.id, asset]));
    images = selection.ids.flatMap(id => {
      const asset = assets.get(id);
      if (!asset || !asset.image) {
        missing.push(id);
        return [];
      }
      return [asset];
    });
  } else {
    if (selection.folder !== 'root' && !state.folders.some(folder => folder.id === selection.folder)) {
      throw new Error('Der ausgewählte Slideshow-Ordner existiert nicht mehr.');
    }
    images = state.assets.filter(asset => asset.folder === selection.folder && asset.image);
  }
  const byName = (left, right) => left.name.localeCompare(right.name, 'de') || left.id.localeCompare(right.id);
  if (selection.order === 'name') {
    images.sort(byName);
  } else if (selection.order === 'date') {
    images.sort((left, right) => {
      if (left.uploadedAt === undefined) return right.uploadedAt === undefined ? byName(left, right) : 1;
      if (right.uploadedAt === undefined) return -1;
      return left.uploadedAt - right.uploadedAt || byName(left, right);
    });
  } else if (selection.order === 'shuffle') {
    for (let index = images.length - 1; index > 0; index--) {
      const value = random();
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
        throw new Error('Ungültiger Zufallswert für Slideshow-Reihenfolge');
      }
      const other = Math.floor(value * (index + 1));
      [images[index], images[other]] = [images[other], images[index]];
    }
  }
  return { sources: images.map(asset => asset.href), missing,
    unknownDates: selection.order === 'date' ? images.filter(asset => asset.uploadedAt === undefined).map(asset => asset.id) : [] };
}
