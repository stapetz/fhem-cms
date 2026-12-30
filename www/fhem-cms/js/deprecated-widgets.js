export function assertWidgetCreationAllowed(widget) {
  if (widget?.type === 'fhem-solarflow') {
    throw new Error('SolarFlow ist veraltet und kann nicht neu angelegt oder kopiert werden. Bitte „Solar und Energiefluss“ verwenden.');
  }
}
