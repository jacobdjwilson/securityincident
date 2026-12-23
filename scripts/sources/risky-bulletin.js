/**
 * Risky Business Newsletter Direct-Source Extraction Adapter
 * Monitors the official untracked RSS feed (https://risky.biz/feeds/newsletters)
 * and extracts verified primary/reporting links directly from the canonical web
 * edition's "Breaches, hacks, and security incidents" section (never storing
 * email tracking redirects from news.risky.biz/r/*).
 */

const FEED_URL = 'https://risky.biz/feeds/newsletters';
const USER_AGENT = 'securityincident-telemetry-bot/1.0 (+https://securityincident.net; intelligence@securityincident.net)';
const REQUEST_TIMEOUT_MS = 15000;
const REQUEST_DELAY_MS = 800;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

const HTML_ENTITIES = {
  '&amp;': '&',
  '&#038;': '&',
  '&#38;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&ndash;': '-',
  '&mdash;': '--',
  '&rsquo;': "'",
  '&lsquo;': "'",
  '&rdquo;': '"',
  '&ldquo;': '"'
};

function decodeHtml(raw) {
  if (!raw) return '';
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([a-f\d]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&(?:[a-z\d]+|#\d+|#x[a-f\d]+);/gi, entity => HTML_ENTITIES[entity.toLowerCase()] || entity)
    .replace(/\s+/g, ' ')
    .trim();
}

function isTrackingUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase() === 'news.risky.biz' && parsed.pathname.startsWith('/r/');
  } catch {
    return true;
  }
}

/**
 * Parse RSS items from https://risky.biz/feeds/newsletters
 */
export function parseNewsletterRss(xml) {
  const bulletins = [];
  const rawItems = (xml || '').split('<item>');
  for (let i = 1; i < rawItems.length; i++) {
    const block = rawItems[i].split('</item>')[0];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

    const title = decodeHtml(titleMatch ? titleMatch[1] : '');
    const link = decodeHtml(linkMatch ? linkMatch[1] : '');
    const pubDate = decodeHtml(dateMatch ? dateMatch[1] : '');

    // Strictly ingest Risky Bulletin news digests, skipping commentary essays
    if (title && link && /^Risky Bulletin:/i.test(title)) {
      bulletins.push({ title, link, pubDate });
    }
  }
  return bulletins;
}

/**
 * Extract structured breach entries from the canonical Risky Bulletin HTML page.
 * Returns only entries containing at least one direct, non-tracking HTTPS/HTTP link.
 */
export function parseBreachesSection(html) {
  if (!html) return [];
  const headerMatch = html.match(/Breaches,\s*hacks,\s*and\s*security\s*incidents[\s\S]*?<\/h[23]>/i);
  if (!headerMatch) return [];

  const startIdx = headerMatch.index + headerMatch[0].length;
  const tail = html.slice(startIdx);
  const stopMatch = tail.match(/<(?:h[23]|figure)\b/i);
  const sectionHtml = stopMatch ? tail.slice(0, stopMatch.index) : tail;

  const entries = [];
  const paragraphs = sectionHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi);

  for (const pMatch of paragraphs) {
    const pHtml = pMatch[1];
    const strongMatch = pHtml.match(/^\s*<strong[^>]*>([\s\S]*?)<\/strong>\s*:?\s*/i);
    if (!strongMatch) continue;

    const headline = decodeHtml(strongMatch[1]).replace(/:\s*$/, '').trim();
    if (!headline || headline.length < 4) continue;

    const links = [];
    for (const aMatch of pHtml.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const url = aMatch[1].replace(/&amp;/g, '&').trim();
      const label = decodeHtml(aMatch[2]).trim();
      if (/^https?:\/\//i.test(url) && !isTrackingUrl(url)) {
        if (!links.some(l => l.url === url)) {
          links.push({ url, label: label || new URL(url).hostname.replace(/^www\./, '') });
        }
      }
    }

    if (links.length === 0) continue;

    // Strip the trailing "[Label // Label]" citation block from the summary prose
    const bodyWithoutHeadline = pHtml.slice(strongMatch[0].length);
    const bodyWithoutLinks = bodyWithoutHeadline.replace(/\[\s*(?:<a\b[\s\S]*?<\/a>\s*(?:\/\/\s*)?)+\]\s*$/i, '');
    const summary = decodeHtml(bodyWithoutLinks).replace(/\s*\[\s*\]\s*$/, '').trim();

    entries.push({ headline, summary, links });
  }

  return entries;
}

/**
 * Fetch recent Risky Bulletin issues and return extracted breach items with direct source URLs.
 * @param {Object} options
 * @param {number} [options.maxIssues=3] max recent issues to fetch per run
 * @param {Set<string>} [options.seenBulletins=new Set()] already-processed bulletin URLs
 * @returns {Promise<{ items: Array, processedBulletins: Array<string> }>}
 */
export async function fetchRiskyBulletinIncidents({ maxIssues = 3, seenBulletins = new Set() } = {}) {
  const items = [];
  const processedBulletins = [];
  console.log('📰 Polling Risky Business Newsletters RSS (direct source extraction)...');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(FEED_URL, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'application/rss+xml, application/xml, text/xml'
      },
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      console.warn(`   ⚠️ Risky Business RSS returned HTTP ${res.status}`);
      return { items, processedBulletins };
    }

    const xml = await res.text();
    const bulletins = parseNewsletterRss(xml).slice(0, maxIssues);
    console.log(`   📥 Found ${bulletins.length} recent Risky Bulletin issue(s) to inspect.`);

    for (const bulletin of bulletins) {
      if (seenBulletins.has(bulletin.link)) {
        continue;
      }

      const pageController = new AbortController();
      const pageTimeout = setTimeout(() => pageController.abort(), REQUEST_TIMEOUT_MS);
      try {
        const pageRes = await fetch(bulletin.link, {
          headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html' },
          signal: pageController.signal
        });
        clearTimeout(pageTimeout);

        if (!pageRes.ok) {
          console.warn(`   ⚠️ HTTP ${pageRes.status} fetching ${bulletin.link}`);
          await sleep(REQUEST_DELAY_MS);
          continue;
        }

        const html = await pageRes.text();
        const entries = parseBreachesSection(html);
        console.log(`   🔎 Extracted ${entries.length} breach item(s) from "${bulletin.title}"`);

        for (const entry of entries) {
          items.push({
            ...entry,
            pubDate: bulletin.pubDate,
            bulletinTitle: bulletin.title,
            bulletinUrl: bulletin.link
          });
        }

        processedBulletins.push(bulletin.link);
      } catch (err) {
        clearTimeout(pageTimeout);
        console.warn(`   ⚠️ Failed fetching ${bulletin.link}: ${err.message}`);
      }

      await sleep(REQUEST_DELAY_MS);
    }
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn(`   ⚠️ Risky Business RSS error: ${err.message}`);
  }

  return { items, processedBulletins };
}
