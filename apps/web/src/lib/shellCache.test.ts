import { describe, expect, it } from 'vitest';
import { staticAssetUrls } from './shellCache';

const origin = 'http://localhost:3000';

describe('staticAssetUrls', () => {
  it('keeps only same-origin build assets, deduplicated, as paths', () => {
    const urls = staticAssetUrls([
      { name: `${origin}/_next/static/chunks/604.abc.js` },
      { name: `${origin}/_next/static/chunks/604.abc.js` },
      { name: `${origin}/_next/static/css/x.css` },
      { name: 'http://localhost:8080/api/v1/fleet/snapshot' },
      { name: 'https://tiles.openfreemap.org/styles/dark' },
      { name: `${origin}/api/other` },
      { name: 'not a url' },
    ], origin);
    expect(urls).toEqual(['/_next/static/chunks/604.abc.js', '/_next/static/css/x.css']);
  });

  it('drops query strings so cached keys match later requests', () => {
    expect(staticAssetUrls([{ name: `${origin}/_next/static/chunks/a.js?v=1` }], origin)).toEqual(['/_next/static/chunks/a.js']);
  });

  it('ignores assets served from another origin with the same path', () => {
    expect(staticAssetUrls([{ name: 'https://cdn.example.com/_next/static/chunks/a.js' }], origin)).toEqual([]);
  });
});
