import { ASSET_IMAGE } from './asset-contract.js';

export const LIQUID_DEFAULTS = { liquidIntensity: 47, liquidTransparency: 12 };
export const NAVIGATION_STYLES = [
  ['classic', 'Klassisch'], ['tabs', 'Register'], ['underline', 'Unterstrichen'], ['cards', 'Kacheln'],
];
export const CMS_THEMES = [
  ['dark', 'Forest Green'], ['light', 'Hell'], ['liquid-glass', 'Liquid Glass'],
  ['oled-black', 'OLED Black'], ['catppuccin-mocha', 'Catppuccin Mocha'],
];

export function navigationStyle(navigation) {
  const style = navigation?.style === undefined ? 'classic' : navigation.style;
  if (!NAVIGATION_STYLES.some(([value]) => value === style)) throw new Error('Ungültiger Navigationsstil');
  return style;
}

export function setLiquidAppearance(element, settings = {}) {
  const intensity = settings.liquidIntensity === undefined ? LIQUID_DEFAULTS.liquidIntensity : settings.liquidIntensity;
  const transparency = settings.liquidTransparency === undefined ? LIQUID_DEFAULTS.liquidTransparency : settings.liquidTransparency;
  if (![intensity, transparency].every((value) => Number.isInteger(value) && value >= 0 && value <= 100)) {
    throw new Error('Ungültige Liquid-Glass-Einstellungen');
  }
  element.style.setProperty('--cms-liquid-blur', `${intensity * 0.3}px`);
  element.style.setProperty('--cms-liquid-gloss', String(intensity * 0.002));
  element.style.setProperty('--cms-liquid-opacity', String(1 - transparency / 100));
}

export function schema5PageBackground(config, pageId) {
  const page = config.pages.find((entry) => entry.id === pageId);
  if (!page) throw new Error('Unbekannte Seite');
  if (Object.hasOwn(page, 'overrideBackground') && typeof page.overrideBackground !== 'boolean') {
    throw new Error('Ungültige Hintergrundvererbung');
  }
  const background = config.settings?.sharedBackground === true && page.overrideBackground !== true
    ? config.pages[0].background : page.background;
  if (background !== undefined && (typeof background !== 'string' || !ASSET_IMAGE.test(background))) {
    throw new Error('Ungültiges Hintergrundbild');
  }
  return background || '';
}
