export function pageLiveUrl(href, pageId) {
  if (typeof href !== 'string' || !href || typeof pageId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(pageId)) return '';
  try {
    const url = new URL(href);
    url.searchParams.delete('mode');
    url.searchParams.delete('cms-device');
    url.hash = `/${pageId}`;
    return url.href;
  } catch {
    return '';
  }
}