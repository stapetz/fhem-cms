const TAGS = new Set(('div span p h1 h2 h3 h4 h5 h6 header footer main section article aside nav '
  + 'ul ol li table thead tbody tfoot tr th td caption colgroup col br hr strong em b i small pre code '
  + 'svg g path circle ellipse rect line polyline polygon text tspan defs lineargradient radialgradient stop').split(' '));
const ATTRS = new Set(('id class style colspan rowspan width height viewbox d fill stroke stroke-width '
  + 'stroke-linecap stroke-linejoin x y x1 y1 x2 y2 cx cy r rx ry points transform offset stop-color '
  + 'font-size text-anchor preserveaspectratio').split(' '));
export const SOURCE_PREVIEW_CSP = "default-src 'none'; script-src 'none'; connect-src 'none'; "
  + "style-src 'unsafe-inline'; img-src 'none'; font-src 'none'; frame-src 'none'; "
  + "object-src 'none'; form-action 'none'; base-uri 'none'";

export function buildSourcePreview(html, styles = []) {
  if (typeof html !== 'string' || new TextEncoder().encode(html).length > 1048576
    || !Array.isArray(styles) || styles.some(css => typeof css !== 'string')
    || styles.reduce((sum, css) => sum + new TextEncoder().encode(css).length, 0) > 2097152) {
    throw new Error('Quellvorschau überschreitet die zulässige Größe');
  }
  const source = document.createElement('template');
  source.innerHTML = html;
  const output = document.createElement('div');
  let count = 0;
  const copy = (node, parent, depth) => {
    if (++count > 10000 || depth > 100) throw new Error('Quellvorschau ist zu komplex');
    if (node.nodeType === Node.TEXT_NODE) { parent.append(document.createTextNode(node.textContent)); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.localName.toLowerCase();
    if (tag === 'style') { styles.push(node.textContent); return; }
    if (['html', 'head', 'body'].includes(tag)) {
      for (const child of node.childNodes) copy(child, parent, depth + 1);
      return;
    }
    // Active elements become plain text, never controls or custom-element instances.
    if (!TAGS.has(tag)) {
      if (['a', 'button', 'label'].includes(tag) || tag.includes('-')) {
        const replacement = document.createElement('span');
        replacement.textContent = node.textContent;
        parent.append(replacement);
      }
      return;
    }
    const clone = node.namespaceURI === 'http://www.w3.org/2000/svg'
      ? document.createElementNS(node.namespaceURI, node.localName) : document.createElement(tag);
    for (const attr of node.attributes) {
      if (ATTRS.has(attr.name.toLowerCase()) && attr.value.length <= 8192) clone.setAttribute(attr.name, attr.value);
    }
    if (tag === 'li' && node.hasAttribute('data-col')) {
      const geometry = ['data-col', 'data-row', 'data-sizex', 'data-sizey'].map(key => Number(node.getAttribute(key)));
      if (geometry.every(value => Number.isInteger(value) && value >= 1 && value <= 100)) {
        clone.style.gridColumn = `${geometry[0]} / span ${geometry[2]}`;
        clone.style.gridRow = `${geometry[1]} / span ${geometry[3]}`;
        clone.classList.add('cms-source-tile');
      }
    }
    for (const child of node.childNodes) copy(child, clone, depth + 1);
    parent.append(clone);
  };
  styles = [...styles];
  for (const node of source.content.childNodes) copy(node, output, 0);
  const css = styles.join('\n');
  if (new TextEncoder().encode(css).length > 2097152) throw new Error('Quellstyles überschreiten 2 MiB');
  const layout = '.gridster > ul { display:grid!important; grid-template-columns:repeat(12,minmax(50px,1fr)); '
    + 'grid-auto-rows:75px; gap:10px; position:relative!important; list-style:none; padding:0; } '
    + '.cms-source-tile {position:relative!important; top:auto!important; left:auto!important; '
    + 'width:auto!important; height:auto!important; overflow:hidden; } '
    + 'html,body {min-height:100%;} body {margin:12px;}';
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${SOURCE_PREVIEW_CSP}">`
    + `<style>${`${css}\n${layout}`.replace(/</g, '\\3c ')}</style></head><body>${output.innerHTML}</body></html>`;
}

export function sourceStylesheetUrls(html, sourceUrl, route) {
  const source = document.createElement('template'); source.innerHTML = html;
  const base = new URL(sourceUrl);
  if (typeof route !== 'string' || !route.startsWith('/') || !route.endsWith('/')
    || !base.pathname.startsWith(route)) throw new Error('Ungültiger Quellstylesheet-Pfad');
  const urls = [...new Set([...source.content.querySelectorAll('link[rel="stylesheet"][href]')].map(node => {
    const url = new URL(node.getAttribute('href'), base);
    if (url.origin !== base.origin || url.username || url.password || url.search || url.hash
      || !url.pathname.startsWith(route) || !/\.css$/i.test(url.pathname)
      || !/^\/[A-Za-z0-9_./-]+$/.test(url.pathname)) {
      throw new Error('Quellvorschau enthält ein nicht unterstütztes Stylesheet');
    }
    return url.href;
  }))];
  if (urls.length > 12) throw new Error('Quellvorschau enthält mehr als 12 Stylesheets');
  return urls;
}
