import { describe, expect, it } from 'vitest';
import { faqs } from './landing/faqs.ts';
import { pages, structuredData } from './pages.ts';

describe('pages', () => {
  const all = Object.values(pages);

  it('gives every page its own address, title and description', () => {
    for (const key of ['path', 'title', 'description'] as const) {
      expect(new Set(all.map(page => page[key])).size).toBe(all.length);
    }
  });

  it('keeps titles and descriptions short enough for search results', () => {
    for (const { path, title, description } of all) {
      expect(title.length, path).toBeLessThanOrEqual(60);
      expect(description.length, path).toBeLessThanOrEqual(160);
    }
  });
});

describe('structuredData', () => {
  const node = (version: string, type: string) => structuredData(version)['@graph'].find(entry => entry['@type'] === type);

  it('names the version when there is a stable one', () => {
    expect(node('1.2.3', 'SoftwareApplication')).toMatchObject({ softwareVersion: '1.2.3', offers: { price: '0' } });
    expect(node('', 'SoftwareApplication')).not.toHaveProperty('softwareVersion');
  });

  it('answers the same questions the page shows', () => {
    expect(node('', 'FAQPage')?.mainEntity).toHaveLength(faqs.length);
  });
});
