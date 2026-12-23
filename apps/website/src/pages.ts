import { faqs } from './landing/faqs.ts';
import { platformNames, players, siteConfig, type Platform } from './site-config.ts';

// Every public page: its address, its title and description for search
// results, and its link-preview text where that differs. Each route's `head`
// comes from here, so the prerendered HTML carries these tags.

export interface PageMeta {
  path: string;
  title: string;
  description: string;
  /** Link-preview title and description, when they differ from the page's own. */
  share?: { title: string; description: string };
}

export const pages = {
  home: {
    path: '/',
    title: 'Lyra Lyrics: synced desktop lyrics for Mac, Windows, Linux',
    description: 'Free, open-source lyrics companion for Mac, Windows and Linux. Synced lyrics for whatever’s playing, powered by LRCLIB. Not a streaming app.',
    share: {
      title: 'Lyra — Keep the song in sight',
      description: 'Live lyrics for the song you’re playing, right on your desktop. Free and open source for macOS, Windows and Linux.',
    },
  },
  download: {
    path: '/download',
    title: 'Download Lyra',
    description: 'Free for macOS, Windows and Linux. Lyra works with Spotify, Apple Music, YouTube Music and most other players.',
  },
  macos: {
    path: '/macos',
    title: 'Lyra for macOS, synced lyrics for Spotify and Apple Music',
    description: 'Free, open-source synced lyrics on your Mac. Lyra follows Spotify, Apple Music and other apps in Now Playing. One universal build, signed and notarized.',
  },
  windows: {
    path: '/windows',
    title: 'Lyra for Windows, synced desktop lyrics',
    description: 'Free, open-source synced lyrics on Windows 10 and 11. Lyra follows Spotify, Apple Music, browsers and other players in the media controls.',
  },
  linux: {
    path: '/linux',
    title: 'Lyra for Linux, synced desktop lyrics (AppImage, deb, rpm)',
    description: 'Free, open-source synced lyrics on Linux, as an AppImage, deb or rpm. Lyra follows Spotify, browsers and any other player that supports MPRIS.',
  },
} satisfies Record<string, PageMeta>;

/** Title and description for unknown addresses. */
export const notFoundPage = {
  title: 'Page not found — Lyra',
  description: 'There’s nothing at this address.',
};

/** The link-preview image every page shares. */
export const shareImage = '/og-image.png';

/** A route's `head`: title, description, link-preview text and canonical link. */
export function pageHead(page: PageMeta) {
  const url = siteConfig.origin + page.path;
  const preview = page.share ?? page;
  return {
    meta: [
      { title: page.title },
      { name: 'description', content: page.description },
      { property: 'og:url', content: url },
      { property: 'og:title', content: preview.title },
      { property: 'og:description', content: preview.description },
    ],
    links: [{ rel: 'canonical', href: url }],
  };
}

const id = (name: string) => `${siteConfig.origin}/#${name}`;
const license = 'https://opensource.org/licenses/MIT';

/** A script tag carrying schema.org data, safe to put in the HTML. */
export function jsonLd(data: object) {
  return { type: 'application/ld+json', children: JSON.stringify(data).replaceAll('<', '\\u003c') };
}

/**
 * schema.org description of the home page: the site, its maker, the app, its
 * source code, and the questions the page answers. Every fact here is also on
 * the page; there are no ratings or reviews to claim.
 */
export function structuredData(version: string = __LYRA_STABLE_VERSION__) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite', '@id': id('website'), url: siteConfig.origin + '/', name: 'Lyra', alternateName: 'Lyra Lyrics',
        inLanguage: 'en-GB', publisher: { '@id': id('organization') },
      },
      {
        '@type': 'Organization', '@id': id('organization'), name: 'Eiselabs', url: siteConfig.origin + '/',
        logo: siteConfig.origin + '/apple-touch-icon.png', sameAs: [siteConfig.repository, siteConfig.maker.profile],
      },
      {
        '@type': 'SoftwareApplication', '@id': id('app'), name: 'Lyra Lyrics', alternateName: 'Lyra',
        description: pages.home.description,
        applicationCategory: 'MultimediaApplication', applicationSubCategory: 'Synced lyrics',
        operatingSystem: 'macOS, Windows, Linux',
        ...(version ? { softwareVersion: version } : {}),
        url: siteConfig.origin + '/', downloadUrl: siteConfig.origin + pages.download.path,
        installUrl: siteConfig.releases + '/latest',
        image: siteConfig.origin + shareImage, screenshot: siteConfig.origin + shareImage,
        featureList: [
          'Synced lyrics for the song that is playing, found automatically',
          'Word-by-word karaoke highlighting',
          'A full lyrics window, the Marquee dynamic panel and a karaoke overlay',
          `Works with ${players.named.join(', ')} and most players in the computer’s media controls`,
          'Timing adjustments remembered for each song',
          'No account, telemetry or analytics',
        ],
        isAccessibleForFree: true, license,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        author: { '@id': id('organization') }, publisher: { '@id': id('organization') },
      },
      {
        '@type': 'SoftwareSourceCode', '@id': id('source'), name: 'Lyra source code', codeRepository: siteConfig.repository,
        programmingLanguage: ['Rust', 'TypeScript'], license, targetProduct: { '@id': id('app') },
      },
      {
        '@type': 'FAQPage', '@id': id('faq'), url: siteConfig.origin + '/#faq',
        mainEntity: faqs.map(([question, answer]) => ({
          '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
        })),
      },
    ],
  };
}

/** schema.org breadcrumbs for a page one level below home. */
export function breadcrumbs(page: PageMeta, name: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Lyra', item: siteConfig.origin + '/' },
      { '@type': 'ListItem', position: 2, name, item: siteConfig.origin + page.path },
    ],
  };
}

/** A platform page's head: its tags and its breadcrumbs. */
export function platformHead(platform: Platform) {
  return { ...pageHead(pages[platform]), scripts: [jsonLd(breadcrumbs(pages[platform], `Lyra for ${platformNames[platform]}`))] };
}
