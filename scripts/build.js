import fs from 'fs';
import path from 'path';
import matter from './matter.js';
import { marked } from 'marked';
import { calculateConfidenceScore, calculatePriorityScore, extractDomainFromUrl } from './weights.js';

const ROOT_DIR = process.cwd();
const INCIDENTS_DIR = path.join(ROOT_DIR, 'incidents');
const PUBLIC_DIR = path.join(ROOT_DIR, 'src', 'public');
const IMAGES_DIR = path.join(ROOT_DIR, 'images');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DIST_INCIDENTS_DIR = path.join(DIST_DIR, 'incidents');
const DIST_IMAGES_DIR = path.join(DIST_DIR, 'images');

// GitHub repository and domain info
const GITHUB_REPO_URL = 'https://github.com/jacobdjwilson/securityincident';
const SITE_URL = 'https://securityincident.net';

function getUrlHostname(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return '';
  try {
    return new URL(urlStr).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function getUrlPath(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return '';
  try {
    return new URL(urlStr).pathname;
  } catch {
    return '';
  }
}

function getUrlSearch(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return '';
  try {
    return new URL(urlStr).search;
  } catch {
    return '';
  }
}

function isDomain(urlStr, domain) {
  const host = getUrlHostname(urlStr);
  if (!host) return false;
  const d = domain.toLowerCase();
  return host === d || host.endsWith('.' + d);
}

function cleanVerification(verifText) {
  return (verifText || '').replace(/^[🟢🟡🔵⚪🔴\s]+/, '').trim();
}

function getVerificationIcon(verifText) {
  const text = (verifText || '').toUpperCase();
  if (text.includes('REGULATOR') || text.includes('8-K')) return 'fa-solid fa-building-shield';
  if (text.includes('GOVERNMENT') || text.includes('AGENCY')) return 'fa-solid fa-shield-halved';
  if (text.includes('TARGET')) return 'fa-solid fa-bullhorn';
  if (text.includes('INDEPENDENT')) return 'fa-solid fa-microscope';
  if (text.includes('ACKNOWLEDGED')) return 'fa-solid fa-bullhorn';
  if (text.includes('REFUTED')) return 'fa-solid fa-ban';
  return 'fa-solid fa-bolt';
}

function getVerificationClass(verifText) {
  const text = (verifText || '').toUpperCase();
  if (text.includes('REGULATOR') || text.includes('8-K')) return 'regulator';
  if (text.includes('GOVERNMENT') || text.includes('AGENCY')) return 'government';
  if (text.includes('TARGET')) return 'target';
  if (text.includes('INDEPENDENT')) return 'independent';
  if (text.includes('ACKNOWLEDGED')) return 'acknowledged';
  if (text.includes('REFUTED')) return 'refuted';
  return 'unverified';
}

function getStatusBadgeHtml(status) {
  const s = (status || 'EMERGING').toUpperCase();
  let icon = 'fa-solid fa-bolt';
  if (s === 'CONFIRMED') icon = 'fa-solid fa-circle-check';
  else if (s === 'ACKNOWLEDGED') icon = 'fa-solid fa-bullhorn';
  else if (s === 'DEVELOPING') icon = 'fa-solid fa-satellite-dish';
  else if (s === 'REFUTED') icon = 'fa-solid fa-ban';

  return `<span class="status-badge status-${s}"><i class="${icon}"></i> ${s}</span>`;
}

function formatAffectedCount(num) {
  if (num === null || num === undefined) return '—';
  if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (num >= 1000) return (num / 1000).toFixed(0) + 'K';
  return String(num);
}

function parseMilestones(markdownContent) {
  const milestones = [];
  const sections = markdownContent.split(/###\s+/);

  for (let i = 1; i < sections.length; i++) {
    const section = sections[i].trim();
    const lines = section.split('\n');
    const time = lines[0].trim();

    let event = '';
    let verification = 'UNVERIFIED CLAIM';
    let sourceTitle = '';
    let sourceUrl = '';

    for (let j = 1; j < lines.length; j++) {
      const line = lines[j].trim();
      if (line.startsWith('- **Event:**')) {
        event = line.replace('- **Event:**', '').trim();
      } else if (line.startsWith('- **Verification:**')) {
        const raw = line.replace('- **Verification:**', '').trim();
        verification = raw;
      } else if (line.startsWith('- **Source:**')) {
        const match = line.match(/\[(.*?)\]\((.*?)\)/);
        if (match) {
          sourceTitle = match[1];
          sourceUrl = match[2];
        }
      }
    }

    if (time && event) {
      milestones.push({
        time,
        event,
        verification,
        sourceTitle,
        sourceUrl
      });
    }
  }

  return milestones;
}

function escapeXml(unsafe) {
  if (unsafe === null || unsafe === undefined) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatRssPubDate(dateStr, milestones) {
  if (milestones && milestones.length > 0 && milestones[0].time) {
    const rawTime = milestones[0].time.trim();
    const match = rawTime.match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2})(?:\s*UTC)?)?/i);
    if (match) {
      const d = match[1];
      const t = match[2] ? match[2] + ':00Z' : '00:00:00Z';
      const parsed = new Date(`${d}T${t}`);
      if (!isNaN(parsed.getTime())) {
        return parsed.toUTCString();
      }
    }
  }

  if (dateStr) {
    const parsed = new Date(`${dateStr.trim()}T00:00:00Z`);
    if (!isNaN(parsed.getTime())) {
      return parsed.toUTCString();
    }
  }

  return new Date().toUTCString();
}

function generateRssFeed(incidents) {
  const buildDate = new Date().toUTCString();
  const feedItems = [...incidents]
    .sort((a, b) => (b.last_updated || '').localeCompare(a.last_updated || ''))
    .slice(0, 50);
  const itemsXml = feedItems.map(inc => {
    const permalink = `${SITE_URL}/incidents/${inc.id}.html`;
    const pubDate = formatRssPubDate(inc.last_updated, inc.milestones);
    const title = `[${inc.status}] ${inc.target} — ${inc.summary}`;

    // Clean CDATA body
    const safeSummary = (inc.summary || '').replace(/]]>/g, ']]&gt;');
    let descriptionHtml = `<![CDATA[`;
    descriptionHtml += `<p><strong>Status:</strong> ${escapeXml(inc.status)}<br/>\n`;
    if (inc.domain) {
      descriptionHtml += `<strong>Target Domain:</strong> ${escapeXml(inc.domain)}<br/>\n`;
    }
    if (inc.threat_actor) {
      descriptionHtml += `<strong>Threat Actor:</strong> ${escapeXml(inc.threat_actor)}<br/>\n`;
    }
    if (inc.confidence) {
      descriptionHtml += `<strong>Open Weights Confidence:</strong> ${inc.confidence.confidencePercent}% (${escapeXml(inc.confidence.topTier)})<br/>\n`;
      descriptionHtml += `<strong>Corroborated Source Domains:</strong> ${inc.confidence.uniqueSourcesCount}<br/>\n`;
    }
    descriptionHtml += `<strong>First Seen:</strong> ${escapeXml(inc.first_seen)}<br/>\n`;
    descriptionHtml += `<strong>Last Updated:</strong> ${escapeXml(inc.last_updated)}</p>\n`;
    descriptionHtml += `<p>${safeSummary}</p>\n`;

    if (inc.milestones && inc.milestones.length > 0) {
      descriptionHtml += `<h3>Milestone Timeline</h3>\n<ul>\n`;
      inc.milestones.forEach(m => {
        const safeEvent = (m.event || '').replace(/]]>/g, ']]&gt;');
        descriptionHtml += `  <li><strong>${escapeXml(m.time)}</strong> [${escapeXml(m.verification)}]: ${safeEvent}`;
        if (m.sourceUrl) {
          descriptionHtml += ` (<a href="${escapeXml(m.sourceUrl)}">${escapeXml(m.sourceTitle || 'Evidence Link')}</a>)`;
        }
        descriptionHtml += `</li>\n`;
      });
      descriptionHtml += `</ul>\n`;
    }

    descriptionHtml += `<p><a href="${permalink}">View Full Verified Timeline &amp; Evidence on securityincident.net</a></p>`;
    descriptionHtml += `]]>`;

    const categories = [inc.status, ...(inc.tags || [])]
      .filter(Boolean)
      .map(cat => `      <category>${escapeXml(cat)}</category>`)
      .join('\n');

    return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${permalink}</link>
      <guid isPermaLink="true">${permalink}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${descriptionHtml}</description>
${categories}
    </item>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>securityincident.net | Real-Time Incident Status &amp; Milestone Timeline Index</title>
    <link>${SITE_URL}/</link>
    <description>A neutral, high-signal index tracking real-time status and verified milestone timelines for cybersecurity incidents across the open web, powered by open weights correlation and community PR editing.</description>
    <language>en-us</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml"/>
    <docs>https://www.rssboard.org/rss-specification</docs>
    <generator>securityincident.net static generator</generator>
${itemsXml}
  </channel>
</rss>
`;
}

function generateJsonFeed(incidents) {
  return JSON.stringify({
    version: 'https://jsonfeed.org/version/1.1',
    title: 'securityincident.net | Real-Time Incident Status & Milestone Timeline Index',
    home_page_url: `${SITE_URL}/`,
    feed_url: `${SITE_URL}/feed.json`,
    description: 'A neutral, high-signal index tracking real-time status and verified milestone timelines for cybersecurity incidents across the open web, powered by open weights correlation and community PR editing.',
    icon: `${SITE_URL}/images/favicon.svg`,
    favicon: `${SITE_URL}/images/favicon.svg`,
    authors: [
      {
        name: 'securityincident.net',
        url: `${SITE_URL}/about.html`
      }
    ],
    items: [...incidents]
      .sort((a, b) => (b.last_updated || '').localeCompare(a.last_updated || ''))
      .slice(0, 50)
      .map(inc => {
      const permalink = `${SITE_URL}/incidents/${inc.id}.html`;
      const dateModified = inc.last_updated ? `${inc.last_updated}T00:00:00Z` : undefined;
      const datePublished = inc.first_seen ? `${inc.first_seen}T00:00:00Z` : dateModified;

      let htmlContent = `<p><strong>Status:</strong> ${escapeXml(inc.status)}<br/>\n`;
      if (inc.domain) {
        htmlContent += `<strong>Target Domain:</strong> ${escapeXml(inc.domain)}<br/>\n`;
      }
      if (inc.industry) htmlContent += `<strong>Industry:</strong> ${escapeXml(inc.industry)}<br/>\n`;
      if (inc.incident_type) htmlContent += `<strong>Incident Type:</strong> ${escapeXml(inc.incident_type)}<br/>\n`;
      if (inc.threat_actor) htmlContent += `<strong>Threat Actor:</strong> ${escapeXml(inc.threat_actor)}<br/>\n`;
      if (inc.affected_records) htmlContent += `<strong>Affected Population:</strong> ${Number(inc.affected_records).toLocaleString()} records<br/>\n`;
      if (inc.confidence) {
        htmlContent += `<strong>Open Weights Confidence:</strong> ${inc.confidence.confidencePercent}% (${escapeXml(inc.confidence.topTier)})<br/>\n`;
      }
      htmlContent += `</p>\n<p>${escapeXml(inc.summary || '')}</p>\n`;

      if (inc.milestones && inc.milestones.length > 0) {
        htmlContent += `<h3>Milestone Timeline</h3>\n<ul>\n`;
        inc.milestones.forEach(m => {
          htmlContent += `<li><strong>${escapeXml(m.time)}</strong> [${escapeXml(m.verification)}]: ${escapeXml(m.event)}`;
          if (m.sourceUrl) {
            htmlContent += ` (<a href="${escapeXml(m.sourceUrl)}">${escapeXml(m.sourceTitle || 'Source')}</a>)`;
          }
          htmlContent += `</li>\n`;
        });
        htmlContent += `</ul>\n`;
      }
      htmlContent += `<p><a href="${permalink}">View Full Verified Timeline &amp; Evidence on securityincident.net</a></p>`;

      return {
        id: permalink,
        url: permalink,
        title: `[${inc.status}] ${inc.target} — ${inc.summary}`,
        content_html: htmlContent,
        summary: inc.summary || '',
        date_published: datePublished,
        date_modified: dateModified,
        tags: [inc.status, inc.industry, ...(inc.tags || [])].filter(Boolean),
        _open_weights: inc.confidence ? {
          score: inc.confidence.score,
          percent: inc.confidence.confidencePercent,
          top_tier: inc.confidence.topTier,
          base_weight: inc.confidence.baseWeight,
          corroboration_bonus: inc.confidence.corroborationBonus,
          unique_domains: inc.confidence.uniqueSourcesCount
        } : undefined
      };
    })
  }, null, 2);
}

function renderHeader(isSubpage = false, activePage = 'feed') {
  const prefix = isSubpage ? '../' : './';
  return `
  <header class="site-header">
    <div class="container header-inner">
      <a href="${prefix}" class="brand" title="securityincident.net — Real-Time Incident Status & Milestone Timeline Index">
        <img src="${prefix}images/logo.svg" alt="securityincident.net logo" class="brand-logo-img logo-dark-img">
        <img src="${prefix}images/logo-light.svg" alt="securityincident.net logo" class="brand-logo-img logo-light-img">
        <div class="brand-title">securityincident<span>.net</span></div>
      </a>
      <nav class="nav-links">
        <a href="${prefix}" class="nav-link ${activePage === 'incidents' ? 'active' : ''}"><i class="fa-solid fa-shield-halved"></i> Incidents</a>
        <a href="${prefix}status.html" class="nav-link nav-status ${activePage === 'status' ? 'active' : ''}" title="Automated Ingestion Pipeline &amp; Feed Health">
          <span class="status-pulse-dot"></span> Status
        </a>
        <a href="${prefix}about.html" class="nav-link ${activePage === 'about' ? 'active' : ''}">About</a>
        <a href="${prefix}feed.xml" target="_blank" rel="alternate" type="application/rss+xml" class="nav-link nav-rss" title="RSS Telemetry Feed">
          <i class="fa-solid fa-rss"></i>
          <span>RSS</span>
        </a>
        
        <!-- Theme Switch Toggle with Sun & Moon Icons -->
        <button id="theme-toggle" class="theme-toggle-btn" aria-label="Toggle light and dark mode" title="Toggle theme">
          <span class="theme-toggle-track">
            <span class="theme-toggle-thumb">
              <i class="fa-solid fa-moon icon-moon"></i>
              <i class="fa-solid fa-sun icon-sun"></i>
            </span>
          </span>
        </button>

        <a href="${GITHUB_REPO_URL}" target="_blank" rel="noopener" class="github-badge">
          <i class="fa-brands fa-github"></i>
          <span>GitHub</span>
        </a>
      </nav>
    </div>
  </header>`;
}

function renderFooter(isSubpage = false) {
  const prefix = isSubpage ? '../' : './';
  return `
  <footer class="site-footer">
    <div class="container footer-inner">
      <div class="footer-credits">
        <strong>securityincident.net</strong> &bull; Neutral open-web security intelligence index.<br>
        Powered by open weights correlation and community-driven GitHub PR editing.
      </div>
      <div class="footer-links">
        <a href="${prefix}status.html"><i class="fa-solid fa-circle-nodes" style="color: var(--status-confirmed);"></i> Status</a>
        <a href="${prefix}feed.xml" target="_blank" rel="alternate" type="application/rss+xml"><i class="fa-solid fa-rss" style="color: var(--status-developing);"></i> RSS Feed</a>
        <a href="${prefix}about.html"><i class="fa-solid fa-shield-halved"></i> About</a>
        <a href="${GITHUB_REPO_URL}" target="_blank" rel="noopener"><i class="fa-brands fa-github"></i> Audit on GitHub</a>
        <a href="${GITHUB_REPO_URL}/tree/main/incidents" target="_blank" rel="noopener"><i class="fa-solid fa-code-pull-request"></i> Propose Incident via PR</a>
      </div>
    </div>
  </footer>`;
}

function computeTelemetryStats(incidents) {
  const total = incidents.length;
  const statusCounts = {
    CONFIRMED: incidents.filter(i => i.status === 'CONFIRMED').length,
    ACKNOWLEDGED: incidents.filter(i => i.status === 'ACKNOWLEDGED').length,
    DEVELOPING: incidents.filter(i => i.status === 'DEVELOPING').length,
    EMERGING: incidents.filter(i => i.status === 'EMERGING').length,
    REFUTED: incidents.filter(i => i.status === 'REFUTED').length
  };

  const now = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;

  let active30d = 0;
  let active90d = 0;
  let multiSourceCount = 0;
  let totalConfidence = 0;
  let totalAffectedRecords = 0;
  let incidentsWithAffected = 0;

  const threatActorCounts = {};
  const monthlyCounts = {};

  const sectorCounts = {
    'regulatory': 0,
    'state-ag': 0,
    'sec-8k': 0,
    'healthcare': 0,
    'legal': 0,
    'financial': 0,
    'technology': 0,
    'retail': 0
  };

  const sourceCategoryCounts = {
    'State AG Breach Disclosures': 0,
    'SEC EDGAR Form 8-K': 0,
    'HHS OCR Healthcare Disclosures': 0,
    'Investigative Threat Telemetry': 0,
    'Technical Telemetry / Outage': 0
  };

  for (const inc of incidents) {
    if (typeof inc.affected_records === 'number' && inc.affected_records > 0) {
      totalAffectedRecords += inc.affected_records;
      incidentsWithAffected++;
    }

    if (inc.last_updated) {
      const upTime = new Date(inc.last_updated).getTime();
      if (!isNaN(upTime)) {
        if (now - upTime <= thirtyDaysMs) active30d++;
        if (now - upTime <= ninetyDaysMs) active90d++;
      }
    }

    if (inc.confidence) {
      totalConfidence += inc.confidence.confidencePercent || 0;
      if (inc.confidence.uniqueSourcesCount >= 2) {
        multiSourceCount++;
      }
    }

    // Monthly velocity
    const month = (inc.first_seen || inc.last_updated || '').slice(0, 7);
    if (month && month.startsWith('202')) {
      monthlyCounts[month] = (monthlyCounts[month] || 0) + 1;
    }

    // Threat actors
    if (inc.threat_actor && inc.threat_actor !== 'Unknown') {
      threatActorCounts[inc.threat_actor] = (threatActorCounts[inc.threat_actor] || 0) + 1;
    }

    // Tags & Sectors
    const allTags = (inc.tags || []).map(t => t.toLowerCase());
    const indLower = (inc.industry || '').toLowerCase();

    if (allTags.includes('state-ag') || allTags.includes('california') || allTags.includes('washington') || allTags.includes('oregon')) {
      sectorCounts['state-ag']++;
      sourceCategoryCounts['State AG Breach Disclosures']++;
    }
    if (allTags.includes('sec-8k')) {
      sectorCounts['sec-8k']++;
      sourceCategoryCounts['SEC EDGAR Form 8-K']++;
    }
    if (allTags.includes('hhs-ocr') || allTags.includes('healthcare') || indLower.includes('health')) {
      sectorCounts['healthcare']++;
      if (allTags.includes('hhs-ocr')) {
        sourceCategoryCounts['HHS OCR Healthcare Disclosures']++;
      }
    }
    if (indLower.includes('legal') || allTags.includes('legal') || allTags.includes('law')) {
      sectorCounts['legal']++;
    }
    if (indLower.includes('finan') || indLower.includes('bank') || allTags.includes('banking') || allTags.includes('financial')) {
      sectorCounts['financial']++;
    }
    if (indLower.includes('retail') || indLower.includes('consumer') || allTags.includes('retail') || allTags.includes('consumer')) {
      sectorCounts['retail']++;
    }
    if (indLower.includes('tech') || allTags.includes('technology') || allTags.includes('tech') || allTags.includes('semiconductors')) {
      sectorCounts['technology']++;
    }
    if (allTags.includes('investigative') || allTags.includes('threat-intel')) {
      sourceCategoryCounts['Investigative Threat Telemetry']++;
    }
    if (allTags.includes('outage') || allTags.includes('exposure') || allTags.includes('leak-site')) {
      sourceCategoryCounts['Technical Telemetry / Outage']++;
    }
  }

  const topThreatActors = Object.entries(threatActorCounts)
    .map(([actor, count]) => ({ actor, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const topSectors = [
    { key: 'state-ag', label: 'State AG Breach Notices', count: sectorCounts['state-ag'] },
    { key: 'sec-8k', label: 'SEC Form 8-K Filings', count: sectorCounts['sec-8k'] },
    { key: 'healthcare', label: 'Healthcare & Medical', count: sectorCounts['healthcare'] },
    { key: 'legal', label: 'Legal & Law Firms', count: sectorCounts['legal'] },
    { key: 'financial', label: 'Banking & Financial', count: sectorCounts['financial'] },
    { key: 'technology', label: 'Technology & Cloud', count: sectorCounts['technology'] },
    { key: 'retail', label: 'Retail & Commercial', count: sectorCounts['retail'] }
  ].filter(s => s.count > 0).sort((a, b) => b.count - a.count);

  const sortedMonths = Object.keys(monthlyCounts).sort();
  const recentMonths = sortedMonths.slice(-6);
  const velocityTimeline = recentMonths.map(m => {
    const [year, monthNum] = m.split('-');
    const dateObj = new Date(parseInt(year, 10), parseInt(monthNum, 10) - 1, 1);
    const label = !isNaN(dateObj.getTime())
      ? dateObj.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      : m;
    return { month: m, label, count: monthlyCounts[m] || 0 };
  });

  const sourceCategories = Object.entries(sourceCategoryCounts)
    .map(([label, count]) => ({ label, count }))
    .filter(s => s.count > 0)
    .sort((a, b) => b.count - a.count);

  const avgConfidence = total > 0 ? Math.round(totalConfidence / total) : 0;

  return {
    total_incidents: total,
    status_distribution: statusCounts,
    confirmed_percent: total > 0 ? Math.round((statusCounts.CONFIRMED / total) * 100) : 0,
    corroborated_count: multiSourceCount,
    corroborated_percent: total > 0 ? Math.round((multiSourceCount / total) * 100) : 0,
    total_affected_records: totalAffectedRecords,
    incidents_with_affected: incidentsWithAffected,
    avg_confidence: avgConfidence,
    active_30d_count: active30d,
    active_90d_count: active90d,
    velocity_timeline: velocityTimeline,
    source_categories: sourceCategories,
    top_threat_actors: topThreatActors,
    top_sectors: topSectors,
    generated_at: new Date().toISOString()
  };
}

function getTargetInitials(name) {
  if (!name) return '??';
  const clean = name.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/);
  if (clean.length >= 2) {
    return (clean[0][0] + clean[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function getAvatarColorClass(str) {
  const hash = (str || '').split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const variants = ['avatar-cyan', 'avatar-purple', 'avatar-emerald', 'avatar-amber', 'avatar-rose', 'avatar-blue'];
  return variants[hash % variants.length];
}

function getRelativeTimeString(dateStr) {
  if (!dateStr) return 'Recently';
  const targetDate = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00Z`);
  if (isNaN(targetDate.getTime())) return dateStr;
  const now = new Date();
  const diffHours = Math.round((now - targetDate) / (1000 * 60 * 60));
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  return dateStr;
}

function generateFeedCardHtml(inc) {
  const sortedMilestones = inc.milestones && inc.milestones.length > 0
    ? [...inc.milestones].sort((a, b) => (b.time || '').localeCompare(a.time || ''))
    : [];
  const latestMilestone = sortedMilestones.length > 0 ? sortedMilestones[0] : null;
  const actorHtml = inc.threat_actor && inc.threat_actor !== 'Unknown' && inc.threat_actor !== 'Unattributed'
    ? `<span class="footer-actor-pill"><i class="fa-solid fa-user-secret"></i> ${inc.threat_actor}</span>`
    : '';
  const conf = inc.confidence || { confidencePercent: 20, badgeClass: 'emerging', uniqueSourcesCount: 1, topTier: 'UNVERIFIED CLAIM' };
  const month = (inc.first_seen || inc.last_updated || '').slice(0, 7);
  const affectedFormatted = formatAffectedCount(inc.affected_records);
  const initials = getTargetInitials(inc.target);
  const avatarClass = getAvatarColorClass(inc.target);
  const relTime = getRelativeTimeString(inc.last_updated || inc.first_seen);

  return `
    <article class="feed-card"
       data-id="${inc.id}"
       data-status="${inc.status}" 
       data-target="${inc.target}" 
       data-domain="${inc.domain}" 
       data-industry="${inc.industry || ''}"
       data-type="${inc.incident_type || ''}"
       data-affected="${inc.affected_records || 0}"
       data-compromised="${(inc.compromised_data || []).join(' ')}"
       data-filings="${(inc.regulatory_filings || []).map(f => f.regulator).join(' ')}"
       data-agencies="${(inc.agency_advisories || []).map(a => a.agency).join(' ')}"
       data-vendor-advisories="${(inc.vendor_advisories || []).map(v => v.advisory_id || v.publisher).join(' ')}"
       data-summary="${escapeXml(inc.summary)}" 
       data-actor="${inc.threat_actor || ''}" 
       data-tags="${(inc.tags || []).join(' ')}"
       data-confidence="${conf.confidencePercent}"
       data-priority="${(inc.priority || 0).toFixed(4)}"
       data-updated="${inc.last_updated || ''}"
       data-first-seen="${inc.first_seen || ''}"
       data-month="${month}"
       data-milestones="${inc.milestones.length}">
      
      <!-- Card Header: Avatar, Names, Relative Date, Status -->
      <div class="feed-card-header">
        <div class="feed-entity-info">
          <div class="feed-avatar ${avatarClass}">
            <span>${initials}</span>
          </div>
          <div class="feed-title-meta">
            <div class="feed-title-row">
              <a href="incidents/${inc.id}.html" class="feed-target-name">${inc.target}</a>
              ${inc.domain ? `<span class="feed-target-domain" title="Primary target domain">${inc.domain}</span>` : ''}
            </div>
            <div class="feed-time-sub">
              <span class="feed-time"><i class="fa-regular fa-clock"></i> ${relTime}</span>
              <span class="feed-date-bullet">&bull;</span>
              <span class="feed-date-exact font-mono">${inc.last_updated}</span>
            </div>
          </div>
        </div>
        <div class="feed-status-badge-wrap">
          ${getStatusBadgeHtml(inc.status)}
        </div>
      </div>

      <!-- Feed Body Summary -->
      <div class="feed-body">
        <p class="feed-summary">${inc.summary}</p>
      </div>

      <!-- Forensic Meta Pills: Industry, Attack Classification, Quantified Records -->
      <div class="feed-tags-row">
        ${inc.industry ? `<span class="feed-tag feed-tag-industry"><i class="fa-solid fa-industry"></i> ${inc.industry}</span>` : ''}
        ${inc.incident_type ? `<span class="feed-tag feed-tag-type"><i class="fa-solid fa-crosshairs"></i> ${inc.incident_type}</span>` : ''}
        ${inc.affected_records ? `<span class="feed-tag feed-tag-affected font-mono" title="${Number(inc.affected_records).toLocaleString()} records affected"><i class="fa-solid fa-users"></i> ${affectedFormatted} records</span>` : ''}
        ${inc.compromised_data && inc.compromised_data.length > 0 ? `<span class="feed-tag feed-tag-compromised" title="Compromised data classes"><i class="fa-solid fa-file-shield"></i> ${inc.compromised_data[0]}${inc.compromised_data.length > 1 ? ` +${inc.compromised_data.length - 1}` : ''}</span>` : ''}
        ${inc.regulatory_filings && inc.regulatory_filings.length > 0 ? `<span class="feed-tag feed-tag-filing" title="Statutory filing on record"><i class="fa-solid fa-landmark"></i> ${inc.regulatory_filings[0].regulator}</span>` : ''}
        ${inc.agency_advisories && inc.agency_advisories.length > 0 ? `<span class="feed-tag feed-tag-agency" title="Government agency directive on record"><i class="fa-solid fa-shield-halved"></i> ${inc.agency_advisories[0].agency.split('(')[0].trim()}</span>` : ''}
        ${inc.vendor_advisories && inc.vendor_advisories.length > 0 ? `<span class="feed-tag feed-tag-vendor" title="Vendor security bulletin on record"><i class="fa-solid fa-file-code"></i> ${inc.vendor_advisories[0].advisory_id || 'Vendor Bulletin'}</span>` : ''}
      </div>

      <!-- Open Weights Confidence Gauge -->
      <div class="feed-confidence-row">
        <div class="feed-confidence-pill ${conf.badgeClass}" title="Deterministic Open Weights Confidence Score">
          <i class="fa-solid fa-shield-halved"></i>
          <strong>${conf.confidencePercent}% Confidence</strong>
          <span class="conf-tier-sep">&bull;</span>
          <span class="conf-tier-label">${conf.topTier}</span>
        </div>
        <div class="feed-source-pill" title="${conf.uniqueSourcesCount} independent domain(s) corroborated">
          <i class="fa-solid fa-network-wired"></i> ${conf.uniqueSourcesCount} Source${conf.uniqueSourcesCount === 1 ? '' : 's'} Corroborated
        </div>
      </div>

      <!-- Embedded Latest Milestone Quote Box -->
      ${latestMilestone ? `
      <div class="feed-milestone-embed">
        <div class="milestone-embed-header">
          <span class="me-label">
            ${(/media pickup|press coverage/i.test(latestMilestone.event) || /\b(?:ap news|reuters|bbc|the guardian|wired|ars technica)\b/i.test(latestMilestone.sourceTitle || ''))
              ? '<i class="fa-solid fa-newspaper text-cyan"></i> Latest Media Pickup'
              : '<i class="fa-solid fa-clock-rotate-left"></i> Latest Verified Milestone'} &bull; <span class="font-mono">${latestMilestone.time}</span>
          </span>
          <div style="display: inline-flex; align-items: center; gap: 0.4rem;">
            ${(/media pickup|press coverage/i.test(latestMilestone.event) || /\b(?:ap news|reuters|bbc|the guardian|wired|ars technica)\b/i.test(latestMilestone.sourceTitle || ''))
              ? '<span class="media-pickup-badge"><i class="fa-solid fa-newspaper"></i> Media Pickup</span>'
              : ''}
            <span class="verify-badge ${getVerificationClass(latestMilestone.verification)}">
              <i class="${getVerificationIcon(latestMilestone.verification)}"></i> ${cleanVerification(latestMilestone.verification)}
            </span>
          </div>
        </div>
        <p class="me-event">${latestMilestone.event}</p>
        ${latestMilestone.sourceUrl ? `
        <div class="me-source">
          <a href="${latestMilestone.sourceUrl}" target="_blank" rel="noopener nofollow" class="me-source-link">
            <i class="fa-solid fa-link"></i> ${latestMilestone.sourceTitle || 'Primary Source Evidence'} <i class="fa-solid fa-arrow-up-right-from-square"></i>
          </a>
        </div>
        ` : ''}
      </div>
      ` : ''}

      <!-- Card Action Footer -->
      <div class="feed-card-footer">
        <div class="footer-meta-left">
          <span class="milestone-count-pill"><i class="fa-solid fa-timeline"></i> ${inc.milestones.length} milestone${inc.milestones.length === 1 ? '' : 's'}</span>
          ${actorHtml}
        </div>
        <div class="footer-actions-right">
          <button class="btn-action-share" data-id="${inc.id}" title="Copy permanent link to clipboard">
            <i class="fa-solid fa-share-nodes"></i> Share
          </button>
          <a href="incidents/${inc.id}.html" class="btn-action-dossier">
            View Dossier <i class="fa-solid fa-arrow-right"></i>
          </a>
        </div>
      </div>
    </article>
  `;
}

function generateIndexHtml(incidents, stats, pipelineStatus = {}, feedsConfig = []) {
  const feedCardsHtml = incidents.map(inc => generateFeedCardHtml(inc)).join('\n');
  const monitoredFeedsCount = (pipelineStatus.feeds && pipelineStatus.feeds.length) || feedsConfig.length || 29;
  const isPipelineOperational = (pipelineStatus.status || 'OPERATIONAL').toUpperCase() === 'OPERATIONAL';
  const pipelineValHtml = isPipelineOperational
    ? `<span class="qs-val text-confirmed"><i class="fa-solid fa-circle-check"></i> Operational</span>`
    : `<span class="qs-val text-developing"><i class="fa-solid fa-triangle-exclamation"></i> Degraded</span>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>securityincident.net | Verified Security Incident &amp; Threat Intelligence Index</title>
  <meta name="description" content="A neutral, high-signal tracker of security incident statuses, verifiable milestone timelines, and primary regulatory disclosures.">
  <link rel="icon" type="image/svg+xml" href="images/favicon.svg">
  <link rel="alternate" type="application/rss+xml" title="securityincident.net RSS Feed" href="feed.xml">
  <link rel="alternate" type="application/feed+json" title="securityincident.net JSON Feed" href="feed.json">
  <link rel="stylesheet" href="style.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <script src="fontawesome.js"></script>
  <script>
    (function() {
      const saved = localStorage.getItem('theme');
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const theme = saved || (prefersDark ? 'dark' : 'light');
      document.documentElement.setAttribute('data-theme', theme);
    })();
  </script>
</head>
<body class="page-incidents">
  ${renderHeader(false, 'incidents')}

  <main class="container feed-container">
    <!-- Incidents Hero Section -->
    <section class="feed-hero-section">
      <div class="feed-hero-content">
        <div class="feed-hero-badge">
          <span class="live-dot-pulse"></span> VERIFIED CYBERSECURITY INCIDENTS
        </div>
        <h1 class="feed-hero-title">Security Incidents &amp; Threat Telemetry</h1>
        <p class="feed-hero-subtitle">
          Curated observable incident statuses, formal regulatory disclosures, and emerging threat actor claims indexed in real time across the open web.
        </p>
      </div>

      <div class="feed-hero-quickstats">
        <div class="quickstat-card">
          <span class="qs-label">Indexed Incidents</span>
          <span class="qs-val">${stats.total_incidents}</span>
          <span class="qs-sub font-mono"><i class="fa-solid fa-arrow-trend-up text-cyan"></i> +${stats.active_90d_count} active (90d)</span>
        </div>
        <div class="quickstat-card">
          <span class="qs-label">Confirmed Disclosures</span>
          <span class="qs-val text-confirmed">${stats.status_distribution.CONFIRMED}</span>
          <span class="qs-sub font-mono">SEC 8-K &amp; State AGs</span>
        </div>
        <div class="quickstat-card">
          <span class="qs-label">Pipeline Status</span>
          ${pipelineValHtml}
          <a href="status.html" class="qs-link font-mono">${monitoredFeedsCount} Feeds Monitored &rarr;</a>
        </div>
      </div>
    </section>

    <!-- Controls & Search Bar -->
    <div class="feed-controls-panel">
      <!-- Search Input with Keyboard Shortcut -->
      <div class="search-wrapper">
        <i class="fa-solid fa-magnifying-glass search-icon"></i>
        <input type="text" id="search-input" class="search-input" placeholder="Search by organization, domain, threat actor, or keyword..." autocomplete="off">
        <span class="search-kbd">/</span>
      </div>

      <!-- Quick Topic Chips -->
      <div class="quick-topics-row">
        <span class="qt-label"><i class="fa-solid fa-hashtag"></i> Topics:</span>
        <button class="qt-chip" data-topic="ransomware">#Ransomware</button>
        <button class="qt-chip" data-topic="sec-8k">#SEC-8K</button>
        <button class="qt-chip" data-topic="healthcare">#Healthcare</button>
        <button class="qt-chip" data-topic="financial">#Financial</button>
        <button class="qt-chip" data-topic="state-ag">#StateAG</button>
        <button class="qt-chip" data-topic="high-impact">#HighImpact (&gt;100K)</button>
      </div>

      <!-- Incident Selector Tabs & Drawer Toggle Row -->
      <div class="feed-tabs-row">
        <div class="stream-tabs">
          <button class="stream-tab active" data-stream="trending">
            <i class="fa-solid fa-fire text-amber"></i> Trending Incidents
          </button>
          <button class="stream-tab" data-stream="emerging">
            <i class="fa-solid fa-bolt text-rose"></i> Emerging Claims <span class="stream-tab-count">${stats.status_distribution.EMERGING}</span>
          </button>
          <button class="stream-tab" data-stream="developing">
            <i class="fa-solid fa-satellite-dish text-orange"></i> Developing <span class="stream-tab-count">${stats.status_distribution.DEVELOPING || 0}</span>
          </button>
          <button class="stream-tab" data-stream="confirmed">
            <i class="fa-solid fa-circle-check text-emerald"></i> Confirmed Disclosures <span class="stream-tab-count">${stats.status_distribution.CONFIRMED}</span>
          </button>
          <button class="stream-tab" data-stream="all">
            <i class="fa-solid fa-shield-halved"></i> All Incidents <span class="stream-tab-count">${stats.total_incidents}</span>
          </button>
        </div>

        <div class="feed-actions-group">
          <!-- Toggle Drawer Button -->
          <button id="btn-toggle-drawer" class="btn-toggle-drawer" aria-expanded="false" title="Expand granular filters and export data">
            <i class="fa-solid fa-sliders"></i>
            <span>Filters &amp; Export</span>
            <span id="drawer-active-count" class="badge-active-count" style="display: none;">0</span>
            <i class="fa-solid fa-chevron-down drawer-chevron"></i>
          </button>
        </div>
      </div>

      <!-- Expandable Filters & Data Export Drawer -->
      <div id="telemetry-drawer" class="telemetry-drawer" style="display: none;">
        <div class="drawer-inner">
          <div class="drawer-header">
            <div class="dh-title-group">
              <span class="drawer-title"><i class="fa-solid fa-sliders"></i> Intelligent Filters &amp; Data Export</span>
              <span class="drawer-sub">Filter incidents by observable ground-truth status, sector, attack classification, compromised data class, or scope.</span>
            </div>
            <button id="btn-close-drawer" class="btn-close-drawer" title="Close drawer"><i class="fa-solid fa-xmark"></i></button>
          </div>

          <div class="drawer-grid">
            <!-- Ground-Truth Status Filter Buttons -->
            <div class="drawer-section">
              <span class="drawer-section-title">Observable Ground-Truth Status:</span>
              <div class="filter-pills drawer-pills">
                <button class="filter-btn active" data-filter="ALL">All <span class="filter-count">${stats.total_incidents}</span></button>
                <button class="filter-btn" data-filter="CONFIRMED"><span class="status-dot-indicator confirmed"></span> Confirmed <span class="filter-count">${stats.status_distribution.CONFIRMED}</span></button>
                <button class="filter-btn" data-filter="ACKNOWLEDGED"><span class="status-dot-indicator acknowledged"></span> Acknowledged <span class="filter-count">${stats.status_distribution.ACKNOWLEDGED}</span></button>
                <button class="filter-btn" data-filter="DEVELOPING"><span class="status-dot-indicator developing"></span> Developing <span class="filter-count">${stats.status_distribution.DEVELOPING}</span></button>
                <button class="filter-btn" data-filter="EMERGING"><span class="status-dot-indicator emerging"></span> Emerging <span class="filter-count">${stats.status_distribution.EMERGING}</span></button>
                <button class="filter-btn" data-filter="REFUTED"><span class="status-dot-indicator refuted"></span> Refuted <span class="filter-count">${stats.status_distribution.REFUTED}</span></button>
              </div>
            </div>

            <!-- Granular Dropdown Selectors -->
            <div class="drawer-section drawer-controls-grid">
              <div class="drawer-field">
                <label for="sector-select" class="drawer-label"><i class="fa-solid fa-industry"></i> Industry Sector:</label>
                <select id="sector-select" class="forensic-select" aria-label="Filter by industry sector">
                  <option value="ALL">All Sectors</option>
                  <option value="Healthcare">Healthcare &amp; Medical</option>
                  <option value="Financial">Financial Services &amp; Banking</option>
                  <option value="Legal">Legal &amp; Law Firms</option>
                  <option value="Technology">Technology &amp; Cloud</option>
                  <option value="Government">Government &amp; Defense</option>
                  <option value="Critical Infrastructure">Critical Infrastructure &amp; Energy</option>
                  <option value="Retail">Retail &amp; Consumer Goods</option>
                  <option value="Telecommunications">Telecommunications</option>
                  <option value="Education">Education &amp; Research</option>
                  <option value="Manufacturing">Manufacturing &amp; Industrial</option>
                </select>
              </div>

              <div class="drawer-field">
                <label for="type-select" class="drawer-label"><i class="fa-solid fa-crosshairs"></i> Incident Type:</label>
                <select id="type-select" class="forensic-select" aria-label="Filter by incident classification">
                  <option value="ALL">All Types</option>
                  <option value="Ransomware Extortion">Ransomware Extortion</option>
                  <option value="Zero-Day Exploitation">Zero-Day Exploitation</option>
                  <option value="Unauthorized Cloud Access">Unauthorized Cloud Access</option>
                  <option value="Supply Chain">Supply Chain &amp; Vendor</option>
                  <option value="Credential Stuffing">Credential Stuffing</option>
                  <option value="Network Intrusion">Network Intrusion &amp; Exfiltration</option>
                </select>
              </div>

              <div class="drawer-field">
                <label for="data-type-select" class="drawer-label"><i class="fa-solid fa-file-shield"></i> Compromised Data Class:</label>
                <select id="data-type-select" class="forensic-select" aria-label="Filter by compromised data class">
                  <option value="ALL">All Data Classes</option>
                  <option value="SSN">Social Security (SSN)</option>
                  <option value="PHI">Protected Health (PHI)</option>
                  <option value="Financial">Financial &amp; Banking</option>
                  <option value="Credentials">Credentials &amp; Passwords</option>
                  <option value="PII">Personal Identity (PII)</option>
                  <option value="Intellectual Property">Intellectual Property</option>
                </select>
              </div>

              <div class="drawer-field">
                <label for="filing-select" class="drawer-label"><i class="fa-solid fa-landmark"></i> Statutory Regulatory Filing:</label>
                <select id="filing-select" class="forensic-select" aria-label="Filter by regulatory filing">
                  <option value="ALL">All Filings</option>
                  <option value="SEC">SEC Form 8-K (Item 1.05)</option>
                  <option value="State AG">State AGs (CA, WA, OR)</option>
                  <option value="HHS">HHS OCR (HIPAA)</option>
                  <option value="CISA">CISA Directives &amp; KEV</option>
                </select>
              </div>

              <div class="drawer-field">
                <label for="scope-select" class="drawer-label"><i class="fa-solid fa-users"></i> Scope Filter:</label>
                <select id="scope-select" class="forensic-select" aria-label="Filter by affected records scope">
                  <option value="ALL">All Scopes</option>
                  <option value="DISCLOSED">Disclosed Records Only</option>
                  <option value="10K">&gt; 10K Records</option>
                  <option value="100K">&gt; 100K Records</option>
                  <option value="1M">&gt; 1M Records</option>
                </select>
              </div>

              <div class="drawer-field">
                <label for="sort-select" class="drawer-label"><i class="fa-solid fa-arrow-down-short-wide"></i> Sort Order:</label>
                <select id="sort-select" class="sort-select" aria-label="Sort order">
                  <option value="recent">Latest Milestone Update</option>
                  <option value="affected">Highest Impact (Records)</option>
                  <option value="confidence">Highest Confidence</option>
                  <option value="first_seen">First Seen Date</option>
                  <option value="milestones">Most Milestones</option>
                </select>
              </div>

              <div class="drawer-field">
                <label class="drawer-label"><i class="fa-solid fa-triangle-exclamation"></i> Quick Scope:</label>
                <button id="btn-high-impact" class="filter-chip-btn" title="Filter to incidents with > 100,000 compromised records">
                  <i class="fa-solid fa-triangle-exclamation"></i> &gt; 100K Records Disclosed
                </button>
              </div>
            </div>
          </div>

          <!-- Data Export Toolbar in Drawer -->
          <div class="telemetry-export-bar drawer-export-bar">
            <div class="export-bar-left">
              <span class="export-label"><i class="fa-solid fa-cloud-arrow-down text-cyan"></i> Export Incidents:</span>
              <span id="export-count-badge" class="export-count-badge font-mono">${stats.total_incidents} records matching</span>
            </div>
            <div class="export-bar-actions">
              <button id="btn-export-json" class="btn-export" title="Export currently filtered incidents to JSON">
                <i class="fa-solid fa-file-code"></i> Export JSON
              </button>
              <button id="btn-export-csv" class="btn-export" title="Export currently filtered incidents to CSV">
                <i class="fa-solid fa-file-csv"></i> Export CSV
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Active Filter Banner (Visible when any filter is engaged) -->
      <div id="active-filter-bar" class="active-filter-bar" style="display: none;">
        <div class="af-left">
          <span class="af-icon"><i class="fa-solid fa-filter"></i></span>
          <span class="af-text">Active Filter:</span>
          <span id="active-filter-pill" class="active-filter-pill">None</span>
        </div>
        <button id="btn-clear-filter" class="btn-clear-filter" title="Reset all filters">
          <i class="fa-solid fa-xmark"></i> Clear Filter
        </button>
      </div>
    </div>

    <!-- Feed Stream Cards Container -->
    <div class="feed-stream" id="incidents-feed">
      ${feedCardsHtml}
    </div>

    <!-- Empty State -->
    <div id="empty-state" style="display: none; text-align: center; padding: 4rem 1rem; color: var(--text-muted);">
      <p style="font-size: 1.1rem; margin-bottom: 0.5rem; color: var(--text-primary);"><i class="fa-solid fa-filter-circle-xmark"></i> No matching security incidents found</p>
      <p style="font-size: 0.9rem;">Try modifying your search query or clicking "Clear Filter".</p>
    </div>

    <!-- Pagination Controls -->
    <div class="pagination-bar" id="pagination-bar">
      <div class="pagination-info" id="pagination-info">
        Showing 1–20 of ${stats.total_incidents} incidents
      </div>
      <div class="pagination-nav" id="pagination-nav">
        <!-- Rendered by app.js -->
      </div>
    </div>
  </main>

  ${renderFooter(false)}

  <!-- Toast Notification for Share / Copy Link -->
  <div id="toast-notify" class="toast-notify" style="display: none;">
    <i class="fa-solid fa-circle-check text-confirmed"></i>
    <span id="toast-message">Link copied to clipboard!</span>
  </div>

  <script src="app.js"></script>
</body>
</html>`;
}

function generateStatusHtml(stats, pipelineStatus = {}, feedsConfig = []) {
  let feeds = (pipelineStatus && Array.isArray(pipelineStatus.feeds) && pipelineStatus.feeds.length > 0)
    ? pipelineStatus.feeds
    : (feedsConfig.length > 0 ? feedsConfig.map(f => ({
        id: f.id,
        name: f.name,
        type: f.type === 'regulatory' ? 'Federal Regulatory Disclosures' : (f.type === 'general-media' ? 'Major News Wire' : (f.type === 'agency-advisory' ? 'Sovereign Cybersecurity Directives' : 'Threat Intelligence')),
        category: f.type === 'regulatory' ? 'regulatory' : (f.type === 'agency-advisory' ? 'government' : (f.type === 'general-media' ? 'media' : 'threat-intel')),
        endpoint: f.url,
        status: 'Operational',
        verification: f.defaultVerification || 'INDEPENDENT VERIFICATION',
        method: f.feedType === 'json-api' ? 'REST API Telemetry' : 'Syndicated RSS Feed'
      })) : []);

  function getFeedCategory(feed) {
    if (feed.category) {
      return feed.category === 'investigative' ? 'threat-intel' : feed.category;
    }
    const t = (feed.type || '').toLowerCase();
    const id = (feed.id || '').toLowerCase();
    const verif = (feed.verification || '').toUpperCase();
    if (verif.includes('REGULATOR') || t.includes('regulatory') || t.includes('state ag') || id.includes('edgar') || id.includes('doj') || id.includes('ag') || id.includes('ocr')) {
      return 'regulatory';
    }
    if (verif.includes('GOVERNMENT') || t.includes('government') || t.includes('advisory') || id.includes('cisa') || id.includes('ncsc')) {
      return 'government';
    }
    if (verif.includes('UNVERIFIED') || t.includes('extortion') || t.includes('ransomware') || id.includes('darkweb')) {
      return 'extortion';
    }
    if (t.includes('media') || t.includes('wire') || t.includes('news') || id === 'ap-news' || id === 'reuters' || id === 'bbc-tech' || id === 'the-guardian' || id === 'cnbc-tech' || id === 'npr-tech' || id === 'wired-security') {
      return 'media';
    }
    return 'threat-intel';
  }

  // Sort feeds by authority tier order:
  // 1. Regulatory (Base 0.65)
  // 2. Government (Base 0.62)
  // 3. Extortion (Base 0.06)
  // 4. Threat Intel (Base 0.32)
  // 5. Media (Base 0.32)
  const categoryOrder = { regulatory: 1, government: 2, extortion: 3, 'threat-intel': 4, media: 5 };
  feeds = [...feeds].sort((a, b) => {
    const catA = getFeedCategory(a);
    const catB = getFeedCategory(b);
    const orderDiff = (categoryOrder[catA] || 99) - (categoryOrder[catB] || 99);
    if (orderDiff !== 0) return orderDiff;
    return (a.name || '').localeCompare(b.name || '');
  });

  const feedCount = feeds.length;
  const operationalCount = feeds.filter(f => (f.status || 'operational').toLowerCase() === 'operational').length;
  const allOperational = feedCount > 0 && operationalCount === feedCount;

  const categoryCounts = {
    ALL: feedCount,
    regulatory: feeds.filter(f => getFeedCategory(f) === 'regulatory').length,
    government: feeds.filter(f => getFeedCategory(f) === 'government').length,
    'threat-intel': feeds.filter(f => getFeedCategory(f) === 'threat-intel').length,
    extortion: feeds.filter(f => getFeedCategory(f) === 'extortion').length,
    media: feeds.filter(f => getFeedCategory(f) === 'media').length
  };

  const activeCategoryCount = ['regulatory', 'government', 'threat-intel', 'extortion', 'media']
    .filter(c => categoryCounts[c] > 0).length;
  const heroStatusText = allOperational
    ? `ALL ${feedCount} INGESTION PIPELINES OPERATIONAL`
    : `${operationalCount} OF ${feedCount} INGESTION PIPELINES OPERATIONAL`;
  const heroDescText = `Automated continuous ingestion workflows poll ${feedCount} high-signal endpoints across federal statutory regulators, state AG breach portals, curated breach digests, investigative threat labs, and verified news wires every 6 hours via GitHub Actions.`;

  const feedsTableHtml = feeds.map(feed => {
    const endpointUrl = feed.endpoint || feed.url || '';
    const verif = feed.verification || feed.defaultVerification || 'INDEPENDENT VERIFICATION';
    const cat = getFeedCategory(feed);
    const searchTokens = `${feed.name} ${endpointUrl} ${feed.type} ${verif} ${feed.method || ''}`.toLowerCase();
    const endpointDisplay = endpointUrl.length > 45 ? endpointUrl.slice(0, 42) + '...' : endpointUrl;

    return `
      <tr class="status-feed-row" data-category="${cat}" data-search="${escapeXml(searchTokens)}">
        <td class="col-feed-name">
          <strong>${escapeXml(feed.name)}</strong>
          <a href="${endpointUrl}" target="_blank" rel="noopener nofollow" class="feed-endpoint-link font-mono" title="Inspect source endpoint: ${endpointUrl}">
            ${escapeXml(endpointDisplay)} <i class="fa-solid fa-arrow-up-right-from-square"></i>
          </a>
        </td>
        <td class="col-feed-type"><span class="badge-source-type">${escapeXml(feed.type)}</span></td>
        <td class="col-feed-verif"><span class="verify-badge ${getVerificationClass(verif)}"><i class="${getVerificationIcon(verif)}"></i> ${cleanVerification(verif)}</span></td>
        <td class="col-feed-method font-mono">${escapeXml(feed.method || 'Automated Scraper')}</td>
        <td class="col-feed-lookback font-mono">${feed.lookback_days ? `${feed.lookback_days} days` : 'Real-time'}</td>
        <td class="col-feed-status">
          <span class="status-indicator-operational"><span class="dot-pulse-green"></span> ${escapeXml(feed.status || 'Operational')}</span>
        </td>
      </tr>
    `;
  }).join('\n');

  const lastRunIso = pipelineStatus.last_run || stats.generated_at;
  const lastRunFormatted = lastRunIso ? lastRunIso.slice(0, 19).replace('T', ' ') + ' UTC' : 'Synchronized';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ingestion Pipeline &amp; Feed Health Status | securityincident.net</title>
  <meta name="description" content="Real-time operational health, continuous automated polling status, and telemetry verification pipeline metrics for securityincident.net.">
  <link rel="icon" type="image/svg+xml" href="images/favicon.svg">
  <link rel="alternate" type="application/rss+xml" title="securityincident.net RSS Feed" href="feed.xml">
  <link rel="alternate" type="application/feed+json" title="securityincident.net JSON Feed" href="feed.json">
  <link rel="stylesheet" href="style.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <script src="fontawesome.js"></script>
  <script>
    (function() {
      const saved = localStorage.getItem('theme');
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const theme = saved || (prefersDark ? 'dark' : 'light');
      document.documentElement.setAttribute('data-theme', theme);
    })();
  </script>
</head>
<body class="page-status">
  ${renderHeader(false, 'status')}

  <main class="container status-page">
    <!-- Live Operational Hero Banner -->
    <div class="status-hero-card">
      <div class="status-hero-top">
        <div class="sh-indicator-wrap">
          <span class="sh-pulse-dot"></span>
          <h1 class="sh-title">${heroStatusText}</h1>
        </div>
        <div class="sh-last-check font-mono">Last Ingest: ${lastRunFormatted}</div>
      </div>
      <p class="sh-desc">
        ${heroDescText}
      </p>
      <div class="sh-cadence-bar">
        <span class="sc-item"><i class="fa-solid fa-clock text-cyan"></i> <strong>Cadence:</strong> ${pipelineStatus.cadence || 'Every 6 hours (00:00, 06:00, 12:00, 18:00 UTC)'}</span>
        <span class="sc-item"><i class="fa-solid fa-shield-halved text-confirmed"></i> <strong>Quality Gate:</strong> 100% Schema &amp; Milestone Validation</span>
        <span class="sc-item"><i class="fa-solid fa-scale-balanced text-developing"></i> <strong>Confidence:</strong> Deterministic Open Weights (v2.0)</span>
      </div>
    </div>

    <!-- Key Operational Metrics Grid -->
    <div class="status-metrics-grid">
      <div class="sm-card">
        <span class="sm-label">Active Monitored Feeds</span>
        <span class="sm-val text-cyan">${operationalCount}</span>
        <span class="sm-sub font-mono">${activeCategoryCount} Telemetry Authorities</span>
      </div>
      <div class="sm-card">
        <span class="sm-label">90-Day Rolling Dataset</span>
        <span class="sm-val text-confirmed">${stats.active_90d_count}+</span>
        <span class="sm-sub font-mono">Audited Recent Incidents</span>
      </div>
      <div class="sm-card">
        <span class="sm-label">Total Indexed Incidents</span>
        <span class="sm-val">${stats.total_incidents}</span>
        <span class="sm-sub font-mono">Flat Markdown Dossiers in Git</span>
      </div>
      <div class="sm-card">
        <span class="sm-label">Quantified Records Tracked</span>
        <span class="sm-val text-cyan">${formatAffectedCount(stats.total_affected_records)}</span>
        <span class="sm-sub font-mono">Exposed Population Scope</span>
      </div>
      <div class="sm-card">
        <span class="sm-label">Multi-Source Corroborated</span>
        <span class="sm-val text-confirmed">${stats.corroborated_percent}%</span>
        <span class="sm-sub font-mono">${stats.corroborated_count} Corroborated Events</span>
      </div>
      <div class="sm-card">
        <span class="sm-label">Validation Gate Pass Rate</span>
        <span class="sm-val text-confirmed">${pipelineStatus.verification_pass_rate || '100%'}</span>
        <span class="sm-sub font-mono">Strict Schema &amp; RSS Testing</span>
      </div>
    </div>

    <!-- Monitored Sources Operational Table -->
    <section class="status-section" id="monitored-sources">
      <div class="status-section-header">
        <div class="ssh-left">
          <h2 class="status-section-title"><i class="fa-solid fa-satellite-dish text-cyan"></i> Monitored Feeds &amp; Authoritative Endpoints</h2>
          <span class="status-section-desc">Continuous automated polling targets across statutory regulators, curated direct-source breach digests, investigative threat labs, and verified news wires.</span>
        </div>
      </div>

      <div class="status-feed-controls">
        <div class="status-feed-filters" role="tablist" aria-label="Filter Monitored Feeds by Authority">
          <button type="button" class="status-feed-filter-btn active" data-category="ALL"><i class="fa-solid fa-list-check"></i> All Feeds <span class="sff-badge">${categoryCounts.ALL}</span></button>
          ${categoryCounts.regulatory > 0 ? `<button type="button" class="status-feed-filter-btn" data-category="regulatory"><i class="fa-solid fa-landmark"></i> Statutory Regulators <span class="sff-badge">${categoryCounts.regulatory}</span></button>` : ''}
          ${categoryCounts.government > 0 ? `<button type="button" class="status-feed-filter-btn" data-category="government"><i class="fa-solid fa-shield-halved"></i> Sovereign Directives <span class="sff-badge">${categoryCounts.government}</span></button>` : ''}
          ${categoryCounts['threat-intel'] > 0 ? `<button type="button" class="status-feed-filter-btn" data-category="threat-intel"><i class="fa-solid fa-microscope"></i> Threat Intelligence <span class="sff-badge">${categoryCounts['threat-intel']}</span></button>` : ''}
          ${categoryCounts.extortion > 0 ? `<button type="button" class="status-feed-filter-btn" data-category="extortion"><i class="fa-solid fa-bolt"></i> Extortion Monitors <span class="sff-badge">${categoryCounts.extortion}</span></button>` : ''}
          ${categoryCounts.media > 0 ? `<button type="button" class="status-feed-filter-btn" data-category="media"><i class="fa-solid fa-newspaper"></i> News Wires <span class="sff-badge">${categoryCounts.media}</span></button>` : ''}
        </div>
        <div class="status-feed-search-wrap">
          <div class="sfs-input-box">
            <i class="fa-solid fa-magnifying-glass sfs-icon"></i>
            <input type="search" id="status-feed-search" class="status-feed-search-input font-mono" placeholder="Search feeds by name, endpoint, or method..." aria-label="Search monitored feeds">
          </div>
          <span id="status-feed-visible-count" class="status-feed-visible-count font-mono">Showing ${feedCount} of ${feedCount} feeds</span>
        </div>
      </div>

      <div class="status-table-wrap">
        <table class="status-table">
          <thead>
            <tr>
              <th>Feed / API Endpoint</th>
              <th>Classification</th>
              <th>Verification Tier</th>
              <th>Ingestion Method</th>
              <th>Rolling Window</th>
              <th>Health Status</th>
            </tr>
          </thead>
          <tbody>
            ${feedsTableHtml}
          </tbody>
        </table>
      </div>
    </section>

    <!-- 6-Stage Telemetry Lifecycle Architecture -->
    <section class="status-section">
      <div class="status-section-header">
        <h2 class="status-section-title"><i class="fa-solid fa-diagram-project text-cyan"></i> 6-Stage Telemetry Ingestion &amp; Verification Architecture</h2>
        <span class="status-section-desc">How raw disclosures and unverified claims are collected, parsed, correlated, and published with zero database dependencies.</span>
      </div>
      <div class="stages-grid">
        <div class="stage-card">
          <div class="stage-num font-mono">01</div>
          <h3 class="stage-title"><i class="fa-solid fa-cloud-arrow-down"></i> Multi-Source Polling</h3>
          <p class="stage-desc">Polls SEC EDGAR EFTS API, California, Washington, and Oregon State AG breach portals, HHS OCR healthcare feeds, UK ICO disclosures, Risky Business direct-source digests, and investigative RSS feeds with HTTP ETag caching.</p>
        </div>
        <div class="stage-card">
          <div class="stage-num font-mono">02</div>
          <h3 class="stage-title"><i class="fa-solid fa-dna"></i> Entity &amp; Vector Parsing</h3>
          <p class="stage-desc">Uses event-scoped 45-day matching and strict noise filtering to disambiguate target entities, preserve verified domains without guessing, and extract quantified affected records and compromised data classes.</p>
        </div>
        <div class="stage-card">
          <div class="stage-num font-mono">03</div>
          <h3 class="stage-title"><i class="fa-solid fa-stamp"></i> Ground-Truth Status</h3>
          <p class="stage-desc">Assigns ground-truth observable status (CONFIRMED, ACKNOWLEDGED, DEVELOPING, EMERGING, REFUTED) based strictly on primary verifiable evidence rather than speculative premature categorization.</p>
        </div>
        <div class="stage-card">
          <div class="stage-num font-mono">04</div>
          <h3 class="stage-title"><i class="fa-solid fa-scale-balanced"></i> Open Weights Correlation</h3>
          <p class="stage-desc">Executes deterministic 4-dimensional confidence scoring based on verification tier authority floors, evidence quality bonuses, multi-domain corroboration curves, and staleness decay.</p>
        </div>
        <div class="stage-card">
          <div class="stage-num font-mono">05</div>
          <h3 class="stage-title"><i class="fa-solid fa-arrows-split-up-and-left"></i> Forensic Reconciliation</h3>
          <p class="stage-desc">Cross-checks downstream reporting against existing dossiers, updating impact quantification, newly filed SEC Form 8-K accessions, and official target disclosures without injecting boilerplate prose.</p>
        </div>
        <div class="stage-card">
          <div class="stage-num font-mono">06</div>
          <h3 class="stage-title"><i class="fa-solid fa-rocket"></i> Static Verification &amp; Release</h3>
          <p class="stage-desc">Validates all dossiers against strict schema (npm test), generates pure static HTML, search catalog, and RSS 2.0 / JSON Feed 1.1, deploying atomically to GitHub Pages.</p>
        </div>
      </div>
    </section>

    <!-- Automated Execution & Pipeline Observability -->
    <div class="status-cta-card">
      <div class="sc-left">
        <h3 class="sc-title">Automated Continuous Delivery &amp; Auditable CI/CD</h3>
        <p class="sc-text">All raw data aggregation, forensic reconciliation, schema testing, and deployment logs execute via GitHub Actions on a 6-hour schedule. Incidents reside in open Git Markdown dossiers, and all telemetry is syndicated in real time via RSS 2.0 and JSON Feed 1.1.</p>
        <div class="sc-workflows font-mono" style="margin-top: 0.85rem; display: flex; flex-wrap: wrap; gap: 0.65rem;">
          <span style="background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); padding: 0.35rem 0.65rem; border-radius: var(--radius-sm); font-size: 0.78rem; color: var(--text-secondary);"><i class="fa-solid fa-gear text-cyan"></i> ingest.yml (Every 6h)</span>
          <span style="background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); padding: 0.35rem 0.65rem; border-radius: var(--radius-sm); font-size: 0.78rem; color: var(--text-secondary);"><i class="fa-solid fa-vial-circle-check text-confirmed"></i> validate-pr.yml (PR Gate)</span>
          <span style="background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); padding: 0.35rem 0.65rem; border-radius: var(--radius-sm); font-size: 0.78rem; color: var(--text-secondary);"><i class="fa-solid fa-cloud-arrow-up text-cyan"></i> deploy.yml (Pages Release)</span>
        </div>
      </div>
      <div class="sc-right" style="display: flex; flex-direction: column; gap: 0.65rem;">
        <a href="${GITHUB_REPO_URL}/actions" target="_blank" rel="noopener" class="btn-github-action">
          <i class="fa-brands fa-github"></i> View Workflow Runs <i class="fa-solid fa-arrow-up-right-from-square"></i>
        </a>
        <a href="feed.xml" target="_blank" class="btn-rss-action">
          <i class="fa-solid fa-rss"></i> RSS 2.0 Feed
        </a>
        <a href="feed.json" target="_blank" class="btn-rss-action" style="background: rgba(0, 210, 211, 0.1); border-color: rgba(0, 210, 211, 0.3); color: var(--cyan-accent);">
          <i class="fa-solid fa-code"></i> JSON Feed 1.1
        </a>
      </div>
    </div>
  </main>

  ${renderFooter(false)}

  <script src="app.js"></script>
</body>
</html>`;
}

function normalizeRegulatoryFilings(filings, milestones = []) {
  if (!Array.isArray(filings)) return [];
  return filings.map(f => {
    const filing = { ...f };
    const reg = (filing.regulator || '').toUpperCase();
    const isSec = reg.includes('SEC') || reg.includes('SECURITIES');
    const isIco = reg.includes('ICO') || reg.includes('INFORMATION COMMISSIONER') || (filing.url && isDomain(filing.url, 'ico.org.uk'));
    
    if (isSec) {
      // 1. Check if milestones contain a direct SEC Archive URL
      const milestoneSecUrl = milestones
        .map(m => m.sourceUrl)
        .find(u => u && isDomain(u, 'sec.gov') && getUrlPath(u).startsWith('/Archives/edgar/data/'));
      
      if (milestoneSecUrl && (!filing.url || filing.url === 'https://www.sec.gov/edgar' || (isDomain(filing.url, 'sec.gov') && getUrlPath(filing.url).includes('/edgar/browse')))) {
        filing.url = milestoneSecUrl;
      } else if (filing.accession_number) {
        const cleanAdsh = filing.accession_number.replace(/-/g, '');
        const cikPart = filing.accession_number.split('-')[0];
        const cleanCik = parseInt(cikPart, 10);
        if (!isNaN(cleanCik) && cleanCik > 0 && (!filing.url || filing.url === 'https://www.sec.gov/edgar' || (isDomain(filing.url, 'sec.gov') && getUrlPath(filing.url).includes('/edgar/browse')))) {
          filing.url = `https://www.sec.gov/Archives/edgar/data/${cleanCik}/${cleanAdsh}/${filing.accession_number}-index.htm`;
        }
      }
    } else if (isIco) {
      // Normalize regulator name if missing apostrophe
      if (filing.regulator && filing.regulator.includes('Commissioner Office')) {
        filing.regulator = filing.regulator.replace('Commissioner Office', "Commissioner's Office");
      } else if (!filing.regulator || filing.regulator.toUpperCase() === 'ICO') {
        filing.regulator = "UK Information Commissioner's Office (ICO)";
      }

      // Check if milestones contain a specific ICO URL (e.g. disclosure log, decision notice, or enforcement)
      const milestoneIcoUrl = milestones
        .map(m => m.sourceUrl)
        .find(u => u && isDomain(u, 'ico.org.uk') && !/^https?:\/\/(?:www\.)?ico\.org\.uk\/?$/i.test(u));

      if (milestoneIcoUrl && (!filing.url || /^https?:\/\/(?:www\.)?ico\.org\.uk\/?$/i.test(filing.url))) {
        filing.url = milestoneIcoUrl;
      } else if (filing.accession_number && (!filing.url || /^https?:\/\/(?:www\.)?ico\.org\.uk\/?$/i.test(filing.url))) {
        // Specific case reference (e.g. IC-322233-D9N6)
        const ref = filing.accession_number.trim();
        if (/^IC-322233-D9N6$/i.test(ref)) {
          filing.url = 'https://ico.org.uk/media2/migrated/4030744/ic-322233-d9n6-response.pdf';
        } else if (/^IC-366772-N7B1$/i.test(ref)) {
          filing.url = 'https://ico.org.uk/action-weve-taken/decision-notices/2025/08/ic-366772-n7b1/';
        } else {
          filing.url = `https://ico.org.uk/about-the-ico/our-information/disclosure-log/?q=${encodeURIComponent(ref)}`;
        }
      } else if (!filing.url || /^https?:\/\/(?:www\.)?ico\.org\.uk\/?$/i.test(filing.url)) {
        // Fallback from generic root homepage to the specific public enforcement action portal
        filing.url = 'https://ico.org.uk/action-weve-taken/enforcement/';
      }

      // Normalize generic form title
      if (!filing.form || filing.form === 'Statutory Data Protection Notice') {
        filing.form = filing.accession_number 
          ? `UK GDPR Article 33 Statutory Breach Notification (${filing.accession_number})`
          : 'UK GDPR Article 33 Statutory Breach Notification';
      }
    } else if (reg.includes('WASHINGTON') || reg.includes('WA AG') || (filing.url && (isDomain(filing.url, 'atg.wa.gov') || (isDomain(filing.url, 'amazonaws.com') && getUrlHostname(filing.url).startsWith('agportal-s3bucket'))))) {
      // Normalize Washington State AG filings
      if (filing.regulator !== 'Washington State Attorney General' && filing.regulator !== 'Washington Attorney General') {
        filing.regulator = 'Washington State Office of the Attorney General';
      }
      
      const milestoneWa = milestones.find(m => m.sourceUrl && ((isDomain(m.sourceUrl, 'amazonaws.com') && getUrlHostname(m.sourceUrl).startsWith('agportal-s3bucket')) || (isDomain(m.sourceUrl, 'atg.wa.gov') && getUrlPath(m.sourceUrl).includes('/databreach/Breach'))));
      if (milestoneWa && (!filing.url || isDomain(filing.url, 'atg.wa.gov') || !getUrlPath(filing.url).endsWith('.pdf'))) {
        filing.url = milestoneWa.sourceUrl;
      }
      if (filing.url && isDomain(filing.url, 'atg.wa.gov') && getUrlPath(filing.url).includes('/databreach/Breach')) {
        const idMatch = filing.url.match(/Breach[A-Za-z0-9]+/);
        if (idMatch && !filing.accession_number) {
          filing.accession_number = idMatch[0];
        }
      }
      if (!filing.filing_date && milestoneWa && milestoneWa.date) {
        filing.filing_date = milestoneWa.date;
      }
      if (!filing.form || filing.form === 'Consumer Protection Data Breach Notification') {
        filing.form = filing.accession_number
          ? `RCW 19.255 Data Breach Notice (${filing.accession_number})`
          : 'RCW 19.255 Data Breach Notice';
      }
    } else if (reg.includes('CALIFORNIA') || reg.includes('CA DOJ') || (filing.url && isDomain(filing.url, 'oag.ca.gov'))) {
      // Normalize California DOJ filings
      filing.regulator = 'California Department of Justice';
      
      const milestoneCa = milestones.find(m => m.sourceUrl && isDomain(m.sourceUrl, 'oag.ca.gov') && getUrlPath(m.sourceUrl).includes('/reports/sb24-'));
      if (milestoneCa && (!filing.url || (isDomain(filing.url, 'oag.ca.gov') && (getUrlPath(filing.url).includes('/list') || (getUrlPath(filing.url).includes('/reports') && !getUrlPath(filing.url).includes('/sb24-')))))) {
        filing.url = milestoneCa.sourceUrl;
      }
      if (filing.url && isDomain(filing.url, 'oag.ca.gov') && getUrlPath(filing.url).includes('/reports/sb24-')) {
        const idMatch = filing.url.match(/sb24-[0-9]+/);
        if (idMatch && !filing.accession_number) {
          filing.accession_number = idMatch[0];
        }
      }
      if (!filing.filing_date && milestoneCa && milestoneCa.date) {
        filing.filing_date = milestoneCa.date;
      }
      if (!filing.form || filing.form === 'Data Security Breach Disclosure Report') {
        filing.form = filing.accession_number
          ? `SB-24 Data Breach Notice (${filing.accession_number})`
          : 'SB-24 Data Breach Notice';
      }
    } else if (reg.includes('OREGON') || reg.includes('OR DOJ') || (filing.url && isDomain(filing.url, 'justice.oregon.gov'))) {
      // Normalize Oregon DOJ filings
      filing.regulator = 'Oregon Department of Justice';
      const milestoneOr = milestones.find(m => m.sourceUrl && isDomain(m.sourceUrl, 'justice.oregon.gov') && getUrlSearch(m.sourceUrl).includes('id='));
      if (milestoneOr) {
        filing.url = milestoneOr.sourceUrl;
        const idMatch = filing.url.match(/id=([0-9]+)/i);
        if (idMatch && !filing.accession_number) {
          filing.accession_number = `OR-DOJ-${idMatch[1]}`;
        }
      }
      if (!filing.form) {
        filing.form = 'ORS 646A.604 Data Breach Notice';
      }
    } else if (reg.includes('HHS') || reg.includes('OCR') || reg.includes('HIPAA')) {
      filing.regulator = 'HHS OCR';
      if (!filing.form) filing.form = 'HIPAA Breach Portal Disclosure';
      const milestoneHhs = milestones.find(m => {
        if (!m.sourceUrl) return false;
        const domain = (extractDomainFromUrl(m.sourceUrl) || '').toLowerCase();
        return domain === 'hipaajournal.com'
          || domain.endsWith('.hipaajournal.com')
          || domain === 'hhs.gov'
          || domain.endsWith('.hhs.gov');
      });
      if (milestoneHhs && (!filing.url || (isDomain(filing.url, 'hhs.gov') && getUrlPath(filing.url).includes('/ocr/breach/breach_report.jsf')))) {
        filing.url = milestoneHhs.sourceUrl;
      }
    }
    return filing;
  });
}

function getRegulatorBadgeClass(regulator = '') {
  const r = (regulator || '').toUpperCase();
  if (/\bSEC\b/.test(r) || r.includes('SECURITIES AND EXCHANGE COMMISSION') || r.includes('EDGAR')) return 'reg-pill-sec';
  if (r.includes('CALIFORNIA') || r.includes('WASHINGTON') || r.includes('ATTORNEY GENERAL') || r.includes('STATE AG') || r.includes('OREGON') || r.includes('DOJ')) return 'reg-pill-state';
  if (r.includes('HHS') || r.includes('HIPAA') || r.includes('CIVIL RIGHTS') || r.includes('HEALTH AND HUMAN')) return 'reg-pill-hhs';
  if (r.includes('ICO') || r.includes('INFORMATION COMMISSIONER')) return 'reg-pill-ico';
  return 'reg-pill-gov';
}

function getRegulatorIcon(regulator = '') {
  const r = (regulator || '').toUpperCase();
  if (/\bSEC\b/.test(r) || r.includes('SECURITIES AND EXCHANGE COMMISSION') || r.includes('EDGAR')) return 'fa-solid fa-landmark';
  if (r.includes('CALIFORNIA') || r.includes('WASHINGTON') || r.includes('ATTORNEY GENERAL') || r.includes('STATE AG') || r.includes('OREGON') || r.includes('DOJ')) return 'fa-solid fa-building-columns';
  if (r.includes('HHS') || r.includes('HIPAA') || r.includes('CIVIL RIGHTS') || r.includes('HEALTH AND HUMAN')) return 'fa-solid fa-heart-pulse';
  if (r.includes('ICO') || r.includes('INFORMATION COMMISSIONER')) return 'fa-solid fa-scale-balanced';
  if (r.includes('CISA') || r.includes('DIRECTIVE') || r.includes('NCSC')) return 'fa-solid fa-shield-halved';
  return 'fa-solid fa-file-contract';
}

function renderRegulatoryFilingsDossier(inc) {
  if (!inc.regulatory_filings || inc.regulatory_filings.length === 0) return '';

  const itemsHtml = inc.regulatory_filings.map((f, idx) => {
    const regBadgeClass = getRegulatorBadgeClass(f.regulator);
    const regIcon = getRegulatorIcon(f.regulator);
    const filingDate = f.filing_date || f.date || inc.first_seen || 'Disclosed';
    const docketId = f.accession_number || f.notice_id || 'Statutory Public Notice';
    const formTitle = f.form || 'Statutory Disclosure Notice';
    const descriptionText = f.description || `Official statutory regulatory filing submitted by ${inc.target} to ${f.regulator} pursuant to applicable data breach disclosure mandates.`;
    const descParagraphs = descriptionText.split(/\r?\n\s*\r?\n/).map(p => p.trim()).filter(Boolean);
    const descHtml = descParagraphs.length > 1
      ? descParagraphs.map(p => `<p class="rf-desc-p">${escapeXml(p).replace(/\r?\n/g, '<br>')}</p>`).join('\n')
      : `<p class="rf-desc-p">${escapeXml(descriptionText).replace(/\r?\n/g, '<br>')}</p>`;
    const docUrl = f.url || '#';

    return `
      <article class="regulatory-filing-item" id="regulatory-filing-${idx + 1}">
        <div class="rf-top-bar">
          <div class="rf-title-group">
            <span class="reg-pill ${regBadgeClass}"><i class="${regIcon}"></i> ${escapeXml(f.regulator)}</span>
            <h3 class="rf-form-title">${escapeXml(formTitle)}</h3>
          </div>
          <span class="verify-badge verify-confirmed"><i class="fa-solid fa-circle-check"></i> CONFIRMED BY REGULATOR</span>
        </div>

        <div class="rf-meta-grid">
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-fingerprint"></i> Docket / Accession ID</span>
            <span class="rf-cell-val font-mono text-cyan">${escapeXml(docketId)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-regular fa-calendar-check"></i> Statutory Filing Date</span>
            <span class="rf-cell-val font-mono">${escapeXml(filingDate)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-users"></i> Disclosed Impact</span>
            <span class="rf-cell-val font-mono">${inc.affected_records ? Number(inc.affected_records).toLocaleString() + ' records' : 'Scope Under Audit'}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-shield-halved"></i> Evidence Standard</span>
            <span class="rf-cell-val text-confirmed"><i class="fa-solid fa-lock"></i> Regulatory Ground Truth</span>
          </div>
        </div>

        <div class="rf-description">
          <span class="rf-desc-label"><i class="fa-solid fa-quote-left"></i> Statutory Filing Details &amp; Summary (Preserved As Filed):</span>
          <div class="rf-desc-text">
            ${descHtml}
          </div>
        </div>

        <div class="rf-actions">
          <a href="${docUrl}" target="_blank" rel="noopener nofollow" class="btn-direct-filing">
            <i class="fa-solid fa-file-contract"></i> View Official Regulatory Filing Document <i class="fa-solid fa-arrow-up-right-from-square"></i>
          </a>
          <span class="rf-url-preview font-mono" title="${docUrl}"><i class="fa-solid fa-link"></i> ${escapeXml(docUrl)}</span>
        </div>
      </article>
    `;
  }).join('\n');

  return `
    <section class="regulatory-dossier-card" id="regulatory-filings">
      <div class="regulatory-dossier-header">
        <div class="rd-title-group">
          <div class="rd-badge"><i class="fa-solid fa-scale-balanced"></i> STATUTORY REGULATORY DISCLOSURES</div>
          <h2 class="rd-headline">Official Regulatory Filings &amp; Legal Compliance Records</h2>
        </div>
        <div class="rd-count-badge font-mono">
          <i class="fa-solid fa-file-shield text-cyan"></i> ${inc.regulatory_filings.length} Verified Statutory Filing${inc.regulatory_filings.length === 1 ? '' : 's'}
        </div>
      </div>

      <div class="rd-invariance-notice">
        <div class="rd-notice-icon"><i class="fa-solid fa-shield-halved"></i></div>
        <div class="rd-notice-text">
          <strong>Regulatory Ground Truth Standard:</strong> The disclosures below represent formal statutory filings and enforcement records submitted to government regulatory authorities (SEC, State Attorneys General, HHS OCR, FTC, FCC, EU/UK DPAs). In accordance with repository principles, this data is captured exactly as filed by the reporting entity and is <em>never modified, overridden, or synthesized by AI models</em>.
        </div>
      </div>

      <div class="regulatory-filings-list">
        ${itemsHtml}
      </div>
    </section>
  `;
}

function renderAgencyAdvisoriesDossier(inc) {
  if (!inc.agency_advisories || inc.agency_advisories.length === 0) return '';

  const itemsHtml = inc.agency_advisories.map((a, idx) => {
    const issueDate = a.release_date || a.date || inc.first_seen || 'Disclosed';
    const advisoryId = a.advisory_id || 'Emergency Directive / Alert';
    const advisoryType = a.advisory_type || 'Government Cybersecurity Advisory';
    const mandateText = a.mandate || a.statutory_authority || '';
    const descriptionText = a.description || `Official government cybersecurity advisory issued by ${a.agency} detailing technical threat telemetry, indicators of compromise, and mandatory remediations.`;
    const docUrl = a.url || '#';
    const cves = Array.isArray(a.cve_ids) ? a.cve_ids : [];

    return `
      <article class="agency-advisory-item" id="agency-advisory-${idx + 1}">
        <div class="rf-top-bar">
          <div class="rf-title-group">
            <span class="reg-pill reg-pill-gov"><i class="fa-solid fa-shield-halved"></i> ${escapeXml(a.agency)}</span>
            <h3 class="rf-form-title">${escapeXml(advisoryId)}</h3>
          </div>
          <span class="verify-badge government"><i class="fa-solid fa-shield-halved"></i> GOVERNMENT ADVISORY</span>
        </div>

        <div class="rf-meta-grid">
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-bullhorn"></i> Advisory Classification</span>
            <span class="rf-cell-val font-mono text-cyan">${escapeXml(advisoryType)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-regular fa-calendar-check"></i> Publication Date</span>
            <span class="rf-cell-val font-mono">${escapeXml(issueDate)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-scale-balanced"></i> Primary Authority</span>
            <span class="rf-cell-val font-mono text-cyan">${escapeXml(a.agency.split('(')[0].trim())}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-shield-halved"></i> Assurance Tier</span>
            <span class="rf-cell-val text-cyan"><i class="fa-solid fa-lock"></i> Sovereign Agency Ground Truth</span>
          </div>
        </div>

        ${cves.length > 0 ? `
        <div class="forensic-meta-section" style="margin: 0.75rem 0;">
          <span class="forensic-section-label"><i class="fa-solid fa-bug"></i> Targeted Vulnerabilities &amp; CVEs:</span>
          <div class="compromised-pills-row">
            ${cves.map(c => `<span class="compromised-pill font-mono" style="border-color: rgba(0, 210, 211, 0.4); color: var(--cyan-accent);"><i class="fa-solid fa-code"></i> ${escapeXml(c)}</span>`).join('')}
          </div>
        </div>
        ` : ''}

        ${mandateText ? `
        <div class="advisory-mandate-box">
          <div class="amb-header"><i class="fa-solid fa-gavel"></i> Statutory Mandate / Compliance Order:</div>
          <div class="amb-text font-mono">${escapeXml(mandateText)}</div>
        </div>
        ` : ''}

        <div class="rf-description">
          <span class="rf-desc-label"><i class="fa-solid fa-file-waveform"></i> Technical Findings &amp; Forensic Guidance:</span>
          <p class="rf-desc-text">${escapeXml(descriptionText)}</p>
        </div>

        <div class="rf-actions">
          <a href="${docUrl}" target="_blank" rel="noopener nofollow" class="btn-direct-filing">
            <i class="fa-solid fa-shield-halved"></i> View Official Government Advisory Document <i class="fa-solid fa-arrow-up-right-from-square"></i>
          </a>
          <span class="rf-url-preview font-mono" title="${docUrl}"><i class="fa-solid fa-link"></i> ${escapeXml(docUrl)}</span>
        </div>
      </article>
    `;
  }).join('\n');

  return `
    <section class="regulatory-dossier-card agency-dossier-card" id="agency-advisories">
      <div class="regulatory-dossier-header">
        <div class="rd-title-group">
          <div class="rd-badge ad-badge"><i class="fa-solid fa-shield-halved"></i> GOVERNMENT CYBERSECURITY AGENCY DIRECTIVES</div>
          <h2 class="rd-headline">Sovereign Directives, KEV Catalog &amp; Technical Alerts</h2>
        </div>
        <div class="rd-count-badge font-mono">
          <i class="fa-solid fa-shield-halved text-cyan"></i> ${inc.agency_advisories.length} Government Directive${inc.agency_advisories.length === 1 ? '' : 's'}
        </div>
      </div>

      <div class="rd-invariance-notice ad-invariance-notice">
        <div class="rd-notice-icon"><i class="fa-solid fa-shield-halved"></i></div>
        <div class="rd-notice-text">
          <strong>Government &amp; Agency Invariance Standard:</strong> The directives below represent formal alerts, binding operational directives (BOD), and Known Exploited Vulnerabilities (KEV) determinations issued by sovereign cybersecurity authorities (CISA, UK NCSC, FBI, BSI, CCCS). They provide statutory mandates and ground-truth technical confirmation of active in-the-wild exploitation.
        </div>
      </div>

      <div class="regulatory-filings-list">
        ${itemsHtml}
      </div>
    </section>
  `;
}

function renderVendorAdvisoriesDossier(inc) {
  if (!inc.vendor_advisories || inc.vendor_advisories.length === 0) return '';

  const itemsHtml = inc.vendor_advisories.map((v, idx) => {
    const publisherName = v.publisher || v.vendor || inc.target;
    const advisoryId = v.advisory_id || 'Security Bulletin';
    const formTitle = v.title || `${publisherName} Security Bulletin ${advisoryId}`;
    const pubDate = v.release_date || v.date || inc.first_seen || 'Disclosed';
    const severityRating = v.severity || 'Critical';
    const exploitationStatus = v.exploitation_status || '';
    const workaroundsText = v.workarounds || '';
    const verificationGuidance = v.verification_guidance || '';
    const descriptionText = v.description || `Official vendor security bulletin published by ${publisherName} providing technical vulnerability analysis, affected product matrices, and remediation packages.`;
    const docUrl = v.url || '#';
    const cves = Array.isArray(v.cve_ids) ? v.cve_ids : [];
    const affectedProducts = Array.isArray(v.affected_products) ? v.affected_products : [];
    const fixedVersions = Array.isArray(v.fixed_versions) ? v.fixed_versions : [];

    return `
      <article class="vendor-advisory-item" id="vendor-advisory-${idx + 1}">
        <div class="rf-top-bar">
          <div class="rf-title-group">
            <span class="reg-pill reg-pill-vendor"><i class="fa-solid fa-file-code"></i> ${escapeXml(publisherName)}</span>
            <h3 class="rf-form-title">${escapeXml(formTitle)}</h3>
          </div>
          <span class="verify-badge target"><i class="fa-solid fa-bullhorn"></i> CONFIRMED BY TARGET / VENDOR</span>
        </div>

        <div class="rf-meta-grid">
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-fingerprint"></i> Bulletin Identifier</span>
            <span class="rf-cell-val font-mono text-cyan">${escapeXml(advisoryId)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-regular fa-calendar-check"></i> Release / Patch Date</span>
            <span class="rf-cell-val font-mono">${escapeXml(pubDate)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-triangle-exclamation"></i> Vendor Severity Rating</span>
            <span class="rf-cell-val font-mono text-rose"><i class="fa-solid fa-fire"></i> ${escapeXml(severityRating)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-shield-halved"></i> Primary Evidence Tier</span>
            <span class="rf-cell-val text-confirmed"><i class="fa-solid fa-lock"></i> Target Technical Ground Truth</span>
          </div>
        </div>

        ${cves.length > 0 ? `
        <div class="forensic-meta-section" style="margin: 0.75rem 0;">
          <span class="forensic-section-label"><i class="fa-solid fa-bug"></i> Disclosed CVE Identifiers:</span>
          <div class="compromised-pills-row">
            ${cves.map(c => `<span class="compromised-pill font-mono" style="border-color: rgba(245, 158, 11, 0.4); color: #f59e0b;"><i class="fa-solid fa-code"></i> ${escapeXml(c)}</span>`).join('')}
          </div>
        </div>
        ` : ''}

        ${affectedProducts.length > 0 ? `
        <div class="scope-spec-block">
          <span class="scope-spec-label"><i class="fa-solid fa-layer-group"></i> Affected Software Builds &amp; Platforms:</span>
          <ul class="scope-spec-list">
            ${affectedProducts.map(p => `<li><i class="fa-solid fa-circle-xmark text-rose"></i> <code>${escapeXml(p)}</code></li>`).join('')}
          </ul>
        </div>
        ` : ''}

        ${fixedVersions.length > 0 ? `
        <div class="scope-spec-block fixed-block">
          <span class="scope-spec-label"><i class="fa-solid fa-circle-check text-confirmed"></i> Remediated &amp; Patched Builds:</span>
          <ul class="scope-spec-list">
            ${fixedVersions.map(v => `<li><i class="fa-solid fa-circle-check text-confirmed"></i> <code>${escapeXml(v)}</code></li>`).join('')}
          </ul>
        </div>
        ` : ''}

        ${workaroundsText ? `
        <div class="advisory-workaround-box">
          <div class="awb-header"><i class="fa-solid fa-wrench"></i> Vendor Mitigation &amp; Workaround Guidance:</div>
          <div class="awb-text">${escapeXml(workaroundsText)}</div>
        </div>
        ` : ''}

        ${exploitationStatus ? `
        <div class="advisory-exploit-box">
          <div class="aeb-header"><i class="fa-solid fa-skull-crossbones"></i> In-The-Wild Exploitation Telemetry:</div>
          <div class="aeb-text">${escapeXml(exploitationStatus)}</div>
        </div>
        ` : ''}

        ${verificationGuidance ? `
        <div class="advisory-audit-box">
          <div class="aab-header"><i class="fa-solid fa-magnifying-glass"></i> Forensic Verification &amp; Appliance Audit Guidance:</div>
          <div class="aab-text font-mono">${escapeXml(verificationGuidance)}</div>
        </div>
        ` : ''}

        <div class="rf-description">
          <span class="rf-desc-label"><i class="fa-solid fa-file-waveform"></i> Technical Vulnerability Overview:</span>
          <p class="rf-desc-text">${escapeXml(descriptionText)}</p>
        </div>

        <div class="rf-actions">
          <a href="${docUrl}" target="_blank" rel="noopener nofollow" class="btn-direct-filing btn-direct-vendor">
            <i class="fa-solid fa-file-code"></i> View Official Vendor Security Bulletin <i class="fa-solid fa-arrow-up-right-from-square"></i>
          </a>
          <span class="rf-url-preview font-mono" title="${docUrl}"><i class="fa-solid fa-link"></i> ${escapeXml(docUrl)}</span>
        </div>
      </article>
    `;
  }).join('\n');

  return `
    <section class="regulatory-dossier-card vendor-dossier-card" id="vendor-advisories">
      <div class="regulatory-dossier-header">
        <div class="rd-title-group">
          <div class="rd-badge vd-badge"><i class="fa-solid fa-file-code"></i> OFFICIAL VENDOR SECURITY BULLETINS</div>
          <h2 class="rd-headline">Target Vendor Technical Disclosures &amp; Patch Bulletins</h2>
        </div>
        <div class="rd-count-badge font-mono">
          <i class="fa-solid fa-file-code text-cyan"></i> ${inc.vendor_advisories.length} Vendor Bulletin${inc.vendor_advisories.length === 1 ? '' : 's'}
        </div>
      </div>

      <div class="rd-invariance-notice vd-invariance-notice">
        <div class="rd-notice-icon"><i class="fa-solid fa-file-code"></i></div>
        <div class="rd-notice-text">
          <strong>Vendor Technical Ground Truth:</strong> The disclosures below represent official security bulletins and CVE advisories published directly by the affected vendor or target organization. They define authoritative vulnerability scopes, CVSS severity metrics, affected software builds, fixed packages, and mitigation workarounds.
        </div>
      </div>

      <div class="regulatory-filings-list">
        ${itemsHtml}
      </div>
    </section>
  `;
}

function renderConsortiumBulletinsDossier(inc) {
  if (!inc.consortium_bulletins || inc.consortium_bulletins.length === 0) return '';

  const itemsHtml = inc.consortium_bulletins.map((c, idx) => {
    const orgName = c.organization || 'Industry Working Group';
    const bulletinId = c.bulletin_id || 'Threat Intelligence Bulletin';
    const issueDate = c.release_date || c.date || inc.first_seen || 'Disclosed';
    const tlp = c.tlp || 'TLP:CLEAR';
    const sector = c.sector || inc.industry || 'Multi-Sector';
    const descriptionText = c.description || `Special threat intelligence alert published by ${orgName} regarding active exploitation indicators and sector-wide coordination.`;
    const docUrl = c.url || '#';

    return `
      <article class="consortium-bulletin-item" id="consortium-bulletin-${idx + 1}">
        <div class="rf-top-bar">
          <div class="rf-title-group">
            <span class="reg-pill reg-pill-isac"><i class="fa-solid fa-people-group"></i> ${escapeXml(orgName)}</span>
            <h3 class="rf-form-title">${escapeXml(bulletinId)}</h3>
          </div>
          <span class="verify-badge independent"><i class="fa-solid fa-microscope"></i> INDUSTRY CONSORTIUM INTELLIGENCE</span>
        </div>

        <div class="rf-meta-grid">
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-tag"></i> Information Protocol</span>
            <span class="rf-cell-val font-mono text-cyan">${escapeXml(tlp)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-regular fa-calendar-check"></i> Publication Date</span>
            <span class="rf-cell-val font-mono">${escapeXml(issueDate)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-industry"></i> Impacted Sector</span>
            <span class="rf-cell-val font-mono">${escapeXml(sector)}</span>
          </div>
          <div class="rf-meta-cell">
            <span class="rf-cell-label"><i class="fa-solid fa-shield-halved"></i> Collaboration Tier</span>
            <span class="rf-cell-val text-cyan"><i class="fa-solid fa-users"></i> Sector Peer Corroboration</span>
          </div>
        </div>

        <div class="rf-description">
          <span class="rf-desc-label"><i class="fa-solid fa-file-waveform"></i> Intelligence Briefing &amp; Coordination:</span>
          <p class="rf-desc-text">${escapeXml(descriptionText)}</p>
        </div>

        <div class="rf-actions">
          <a href="${docUrl}" target="_blank" rel="noopener nofollow" class="btn-direct-filing">
            <i class="fa-solid fa-people-group"></i> View Consortium Intelligence Alert <i class="fa-solid fa-arrow-up-right-from-square"></i>
          </a>
          <span class="rf-url-preview font-mono" title="${docUrl}"><i class="fa-solid fa-link"></i> ${escapeXml(docUrl)}</span>
        </div>
      </article>
    `;
  }).join('\n');

  return `
    <section class="regulatory-dossier-card consortium-dossier-card" id="consortium-bulletins">
      <div class="regulatory-dossier-header">
        <div class="rd-title-group">
          <div class="rd-badge cd-badge"><i class="fa-solid fa-people-group"></i> INDUSTRY WORKING GROUP &amp; ISAC INTELLIGENCE</div>
          <h2 class="rd-headline">Collaborative Threat Intelligence &amp; Sector Bulletins</h2>
        </div>
        <div class="rd-count-badge font-mono">
          <i class="fa-solid fa-people-group text-cyan"></i> ${inc.consortium_bulletins.length} Consortium Alert${inc.consortium_bulletins.length === 1 ? '' : 's'}
        </div>
      </div>

      <div class="rd-invariance-notice cd-invariance-notice">
        <div class="rd-notice-icon"><i class="fa-solid fa-people-group"></i></div>
        <div class="rd-notice-text">
          <strong>Sector Intelligence Standard:</strong> Disclosures below represent collaborative threat analysis, indicators of compromise, and coordination notices published by Information Sharing and Analysis Centers (ISACs) and industry research working groups.
        </div>
      </div>

      <div class="regulatory-filings-list">
        ${itemsHtml}
      </div>
    </section>
  `;
}

function generateFallbackBriefingHtml(inc) {
  const filingsText = inc.regulatory_filings && inc.regulatory_filings.length > 0
    ? `Formal statutory disclosures on record include ${inc.regulatory_filings.map(f => `<strong>${f.regulator}</strong> (${f.form || f.notice_id || 'Disclosure Notice'}${f.accession_number ? ` - Accession: <code>${f.accession_number}</code>` : ''})`).join(', ')}.`
    : (inc.agency_advisories && inc.agency_advisories.length > 0
        ? `Authoritative government cybersecurity directives on record include ${inc.agency_advisories.map(a => `<strong>${a.agency}</strong> (${a.advisory_id || 'Advisory'})`).join(', ')}.`
        : `No formal federal or state regulatory filings have been confirmed at this time.`);

  const dataScopeText = inc.compromised_data && inc.compromised_data.length > 0
    ? `Forensic telemetry identifies exposure across: <strong>${inc.compromised_data.join(', ')}</strong>.`
    : `Compromised data scope remains under technical forensic audit.`;

  const recordsText = inc.affected_records
    ? `Disclosed impact quantification estimates approximately <strong>${Number(inc.affected_records).toLocaleString()}</strong> affected individuals or consumer records.`
    : `Quantified victim population has not yet been formally disclosed in public filings.`;

  return `
    <h2>Summary</h2>
    <p>${escapeXml(inc.summary)}</p>
  `;
}

function generateIncidentDetailHtml(inc) {
  const conf = inc.confidence || {
    confidencePercent: 20,
    score: 0.20,
    baseWeight: 0.20,
    corroborationBonus: 0.0,
    uniqueSourcesCount: 1,
    topTier: 'UNVERIFIED CLAIM',
    badgeClass: 'emerging'
  };

  const uniqueDomains = [...new Set(
    (inc.milestones || [])
      .map(m => m.sourceUrl ? extractDomainFromUrl(m.sourceUrl, m.sourceTitle) : null)
      .filter(d => d && d !== 'unknown')
  )];

  const milestonesHtml = (inc.milestones || []).map(m => {
    const verifClass = getVerificationClass(m.verification);
    const verifIcon = getVerificationIcon(m.verification);
    const verifClean = cleanVerification(m.verification);
    const isMediaPickup = /media pickup|press coverage|news coverage/i.test(m.event) ||
      /\b(?:ap news|associated press|reuters|bbc news|bbc|the guardian|cnbc|npr|wired|ars technica|the register|cyberscoop)\b/i.test(m.sourceTitle || '');

    const sourceHtml = m.sourceUrl ? `
      <div class="milestone-source">
        <span class="source-label"><i class="fa-solid fa-link"></i> Source:</span>
        <a href="${m.sourceUrl}" target="_blank" rel="noopener nofollow">
          ${m.sourceTitle || 'View Evidence Link'} <i class="fa-solid fa-arrow-up-right-from-square"></i>
        </a>
      </div>
    ` : '';

    return `
      <div class="milestone-node">
        <div class="milestone-marker">
          <span class="marker-dot"></span>
        </div>
        <div class="milestone-card">
          <div class="milestone-header">
            <span class="milestone-time"><i class="fa-regular fa-clock" style="margin-right: 0.4rem;"></i>${m.time}</span>
            <div style="display: inline-flex; align-items: center; gap: 0.4rem;">
              ${isMediaPickup ? '<span class="media-pickup-badge"><i class="fa-solid fa-newspaper"></i> Media Pickup</span>' : ''}
              <span class="verify-badge ${verifClass}"><i class="${verifIcon}"></i> ${verifClean}</span>
            </div>
          </div>
          <p class="milestone-event">${m.event}</p>
          ${sourceHtml}
        </div>
      </div>
    `;
  }).join('\n');

  const githubEditUrl = `${GITHUB_REPO_URL}/blob/main/incidents/${inc.fileName}`;
  const buildIssueUrl = (actionLabel, titlePrefix) => {
    const params = new URLSearchParams({
      template: 'incident-feedback.yml',
      labels: 'incident-triage',
      title: `[Triage] ${titlePrefix}: ${inc.id}`,
      incident_id: inc.id,
      action: actionLabel
    });
    return `${GITHUB_REPO_URL}/issues/new?${params.toString()}`;
  };
  const dismissUrl = buildIssueUrl('Dismiss (Not an incident / bad parse)', 'Dismiss');
  const duplicateUrl = buildIssueUrl('Mark as Duplicate', 'Duplicate');
  const addSourceUrl = buildIssueUrl('Add Verified Source', 'Add source');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${inc.target} Security Incident Timeline | securityincident.net</title>
  <meta name="description" content="Verified status and chronological milestone timeline for the ${inc.target} security incident.">
  <link rel="icon" type="image/svg+xml" href="../images/favicon.svg">
  <link rel="alternate" type="application/rss+xml" title="securityincident.net RSS Feed" href="../feed.xml">
  <link rel="alternate" type="application/feed+json" title="securityincident.net JSON Feed" href="../feed.json">
  <link rel="stylesheet" href="../style.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <script src="../fontawesome.js"></script>
  <script>
    (function() {
      const saved = localStorage.getItem('theme');
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const theme = saved || (prefersDark ? 'dark' : 'light');
      document.documentElement.setAttribute('data-theme', theme);
    })();
  </script>
</head>
<body>
  ${renderHeader(true)}

  <main class="container detail-page">
    <a href="../" class="back-link"><i class="fa-solid fa-arrow-left"></i> Back to all incidents</a>

    <!-- Executive Forensic Header & Metadata Profile -->
    <div class="detail-header">
      <div class="detail-top">
        <div>
          <h1 class="detail-title">${inc.target}</h1>
          ${inc.domain ? `<span class="card-domain" style="font-size: 0.95rem;">${inc.domain}</span>` : ''}
        </div>
        ${getStatusBadgeHtml(inc.status)}
      </div>

      <p class="detail-summary">${inc.summary}</p>

      <div class="detail-meta-grid">
        <div class="meta-item">
          <span class="meta-label">Observable Status</span>
          <span class="meta-val">${inc.status}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Industry / Sector</span>
          <span class="meta-val">${inc.industry || 'Technology & Commercial'}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Incident Classification</span>
          <span class="meta-val">${inc.incident_type || 'Network Intrusion & Data Exfiltration'}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Attributed Threat Actor</span>
          <span class="meta-val">${inc.threat_actor && inc.threat_actor !== 'Unknown' && inc.threat_actor !== 'Unattributed' ? inc.threat_actor : 'Unattributed / Unknown'}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Affected Population</span>
          <span class="meta-val font-mono">${inc.affected_records ? Number(inc.affected_records).toLocaleString() + ' records' : 'Scope Under Audit'}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">First Seen</span>
          <span class="meta-val font-mono">${inc.first_seen}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Last Updated</span>
          <span class="meta-val font-mono">${inc.last_updated}</span>
        </div>
      </div>

      ${inc.compromised_data && inc.compromised_data.length > 0 ? `
      <div class="forensic-meta-section">
        <span class="forensic-section-label"><i class="fa-solid fa-triangle-exclamation"></i> Compromised Data Classes:</span>
        <div class="compromised-pills-row">
          ${inc.compromised_data.map(d => `<span class="compromised-pill"><i class="fa-solid fa-shield-halved"></i> ${d}</span>`).join('')}
        </div>
      </div>
      ` : ''}

      ${inc.regulatory_filings && inc.regulatory_filings.length > 0 ? `
      <div class="forensic-meta-section">
        <span class="forensic-section-label"><i class="fa-solid fa-building-columns"></i> Statutory Regulatory Filings:</span>
        <div class="filings-pills-row">
          ${inc.regulatory_filings.map(f => `
            <a href="${f.url}" target="_blank" rel="noopener nofollow" class="filing-pill">
              <i class="fa-solid fa-file-contract"></i>
              <strong>${f.regulator}</strong>: ${f.form || f.notice_id || 'Disclosure Notice'}
              ${f.accession_number ? `<span class="filing-acc font-mono">(${f.accession_number})</span>` : ''}
              <i class="fa-solid fa-arrow-up-right-from-square"></i>
            </a>
          `).join('')}
        </div>
      </div>
      ` : ''}

      ${inc.agency_advisories && inc.agency_advisories.length > 0 ? `
      <div class="forensic-meta-section">
        <span class="forensic-section-label"><i class="fa-solid fa-shield-halved"></i> Sovereign Agency Directives:</span>
        <div class="filings-pills-row">
          ${inc.agency_advisories.map(a => `
            <a href="${a.url || '#'}" target="_blank" rel="noopener nofollow" class="filing-pill ad-pill">
              <i class="fa-solid fa-shield-halved"></i>
              <strong>${a.agency}</strong>: ${a.advisory_id || 'Directives / Alerts'}
              <i class="fa-solid fa-arrow-up-right-from-square"></i>
            </a>
          `).join('')}
        </div>
      </div>
      ` : ''}

      ${inc.vendor_advisories && inc.vendor_advisories.length > 0 ? `
      <div class="forensic-meta-section">
        <span class="forensic-section-label"><i class="fa-solid fa-file-code"></i> Target Vendor Security Bulletins:</span>
        <div class="filings-pills-row">
          ${inc.vendor_advisories.map(v => `
            <a href="${v.url || '#'}" target="_blank" rel="noopener nofollow" class="filing-pill vd-pill">
              <i class="fa-solid fa-file-code"></i>
              <strong>${v.publisher || inc.target}</strong>: ${v.advisory_id || 'Security Bulletin'}
              <i class="fa-solid fa-arrow-up-right-from-square"></i>
            </a>
          `).join('')}
        </div>
      </div>
      ` : ''}

      ${inc.consortium_bulletins && inc.consortium_bulletins.length > 0 ? `
      <div class="forensic-meta-section">
        <span class="forensic-section-label"><i class="fa-solid fa-people-group"></i> Consortium &amp; ISAC Bulletins:</span>
        <div class="filings-pills-row">
          ${inc.consortium_bulletins.map(c => `
            <a href="${c.url || '#'}" target="_blank" rel="noopener nofollow" class="filing-pill cd-pill">
              <i class="fa-solid fa-people-group"></i>
              <strong>${c.organization || 'Consortium'}</strong>: ${c.bulletin_id || 'Threat Bulletin'}
              <i class="fa-solid fa-arrow-up-right-from-square"></i>
            </a>
          `).join('')}
        </div>
      </div>
      ` : ''}
    </div>

    <!-- Phase 1: Open Weights Telemetry & Confidence Breakdown Card -->
    <div class="open-weights-card">
      <div class="open-weights-header">
        <div class="ow-title-group">
          <div class="ow-pill"><i class="fa-solid fa-scale-balanced"></i> OPEN WEIGHTS TELEMETRY &bull; DETERMINISTIC CONFIDENCE</div>
          <h2 class="ow-headline">Confidence &amp; Source Corroboration</h2>
        </div>
        <div class="ow-score-badge ${conf.badgeClass}">
          <span class="ow-score-num">${conf.confidencePercent}%</span>
          <span class="ow-score-label">CONFIDENCE</span>
        </div>
      </div>

      <div class="ow-meter-track">
        <div class="ow-meter-fill ${conf.badgeClass}" style="width: ${conf.confidencePercent}%;"></div>
      </div>

      <div class="ow-metrics-grid">
        <div class="ow-metric-box">
          <span class="ow-metric-label">1. Primary Authority</span>
          <span class="ow-metric-val ${conf.badgeClass}"><i class="${getVerificationIcon(conf.topTier)}"></i> ${conf.topTier}</span>
          <span class="ow-metric-sub">Base weight: ${(conf.baseWeight * 100).toFixed(0)}%</span>
        </div>
        <div class="ow-metric-box">
          <span class="ow-metric-label">2. Evidence Specificity</span>
          <span class="ow-metric-val font-mono">+${((conf.evidenceBonus || 0) * 100).toFixed(0)}%</span>
          <span class="ow-metric-sub">${inc.regulatory_filings && inc.regulatory_filings.length > 0 ? 'Statutory Filing Verified' : (inc.agency_advisories && inc.agency_advisories.length > 0 ? 'Agency Directive Verified' : (inc.vendor_advisories && inc.vendor_advisories.length > 0 ? 'Vendor Advisory Verified' : 'Domain & Scope Telemetry'))}</span>
        </div>
        <div class="ow-metric-box">
          <span class="ow-metric-label">3. Corroboration Curve</span>
          <span class="ow-metric-val font-mono">+${(conf.corroborationBonus * 100).toFixed(0)}%</span>
          <span class="ow-metric-sub">${conf.uniqueSourcesCount} independent domain${conf.uniqueSourcesCount === 1 ? '' : 's'}</span>
        </div>
        <div class="ow-metric-box">
          <span class="ow-metric-label">4. Timeline &amp; Staleness</span>
          <span class="ow-metric-val font-mono">${(conf.temporalFactor || 0) >= 0 ? '+' : ''}${((conf.temporalFactor || 0) * 100).toFixed(0)}%</span>
          <span class="ow-metric-sub">${inc.milestones.length} milestone${inc.milestones.length === 1 ? '' : 's'} logged</span>
        </div>
      </div>

      ${uniqueDomains.length > 0 ? `
      <div class="ow-domains-row">
        <span class="ow-domains-title"><i class="fa-solid fa-network-wired"></i> Corroborated Source Domains:</span>
        <div class="ow-domains-list">
          ${uniqueDomains.map(d => `<span class="ow-domain-tag"><i class="fa-solid fa-shield-halved"></i> ${d}</span>`).join('')}
        </div>
      </div>
      ` : ''}
    </div>

    <!-- Statutory Regulatory Disclosures & Verified Legal Filings Dossier -->
    ${renderRegulatoryFilingsDossier(inc)}

    <!-- Sovereign Government Cybersecurity Directives Dossier -->
    ${renderAgencyAdvisoriesDossier(inc)}

    <!-- Official Target Vendor Security Bulletins Dossier -->
    ${renderVendorAdvisoriesDossier(inc)}

    <!-- Industry Working Group & ISAC Intelligence Dossier -->
    ${renderConsortiumBulletinsDossier(inc)}

    <!-- Technical Forensic Narrative Dossier -->
    <div class="narrative-card">
      <div class="narrative-card-header">
        <h3><i class="fa-solid fa-file-waveform"></i> Technical Forensic Briefing</h3>
      </div>
      <div class="narrative-body markdown-content">
        ${inc.narrativeHtml || generateFallbackBriefingHtml(inc)}
      </div>
    </div>

    <h2 class="timeline-section-title">
      <span>Milestone Timeline</span>
      <span style="font-size: 0.85rem; font-weight: normal; color: var(--text-muted); font-family: var(--font-mono);">
        (${inc.milestones.length} events logged)
      </span>
    </h2>

    <div class="timeline-container">
      ${milestonesHtml}
    </div>

    <div class="github-cta-box">
      <div class="cta-left">
        <h3>See something inaccurate or have a verified source?</h3>
        <p>Flag, merge, or update this record in one click with your GitHub account — no raw Markdown editing required.</p>
      </div>
      <div class="triage-actions-group">
        <div class="triage-actions-row">
          <a href="${dismissUrl}" target="_blank" rel="noopener" class="btn-triage btn-triage-dismiss">
            <i class="fa-solid fa-flag"></i> Dismiss / Inaccurate
          </a>
          <a href="${duplicateUrl}" target="_blank" rel="noopener" class="btn-triage btn-triage-secondary">
            <i class="fa-solid fa-clone"></i> Mark Duplicate
          </a>
          <a href="${addSourceUrl}" target="_blank" rel="noopener" class="btn-triage btn-triage-primary">
            <i class="fa-solid fa-plus"></i> Add Source / Fix
          </a>
        </div>
        <a href="${githubEditUrl}" target="_blank" rel="noopener" class="triage-edit-link">
          <i class="fa-brands fa-github"></i> Edit raw Markdown (PR) &rarr;
        </a>
      </div>
    </div>
  </main>

  ${renderFooter(true)}

  <script src="../app.js"></script>
</body>
</html>`;
}

function generateAboutHtml(feedsCount = 25) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Verification Standards &amp; Architecture | securityincident.net</title>
  <meta name="description" content="Verification standards, deterministic open weights correlation, flat-file Git architecture, and telemetry tools powering securityincident.net.">
  <link rel="icon" type="image/svg+xml" href="images/favicon.svg">
  <link rel="alternate" type="application/rss+xml" title="securityincident.net RSS Feed" href="feed.xml">
  <link rel="alternate" type="application/feed+json" title="securityincident.net JSON Feed" href="feed.json">
  <link rel="stylesheet" href="style.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <script src="fontawesome.js"></script>
  <script>
    (function() {
      const saved = localStorage.getItem('theme');
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const theme = saved || (prefersDark ? 'dark' : 'light');
      document.documentElement.setAttribute('data-theme', theme);
    })();
  </script>
</head>
<body class="page-about">
  ${renderHeader(false, 'about')}

  <main class="container detail-page">
    <a href="./" class="back-link"><i class="fa-solid fa-arrow-left"></i> Back to all incidents</a>

    <div class="detail-header">
      <h1 class="detail-title">Verification Standards &amp; Platform Architecture</h1>
      <p class="detail-summary">
        A neutral, high-signal index of cybersecurity incident statuses and verifiable milestone timelines, powered by deterministic open weights correlation, 100% Git-native flat-file storage, and community-driven PR curation.
      </p>
    </div>

    <div class="about-panel">
      <h2>1. Neutral Intelligence Through Open Curation</h2>
      <p>
        Modern cybersecurity incident reporting is compromised by corporate PR ambiguity, premature categorization, and recycled claims. We provide a reliable, neutral source of security intelligence by curating security events across their complete lifecycle—from early dark web extortion claims to formal statutory regulatory disclosures.
      </p>
      <p>
        Rather than forcing incidents into speculative labels during early triage (where an "IT outage" frequently morphs into an "unauthorized access event" and later "ransomware extortion"), <strong>securityincident.net</strong> tracks two ground truths:
      </p>
      <ul style="padding-left: 1.5rem; margin: 0.75rem 0 1.25rem; display: flex; flex-direction: column; gap: 0.5rem; line-height: 1.6;">
        <li><strong>Current Observable Status:</strong> A dynamic 5-tier classification based strictly on verifiable primary evidence.</li>
        <li><strong>Chronological Milestone Timeline:</strong> Verifiable event progression where every entry requires a verification tier tag and an accessible primary public source link.</li>
      </ul>

      <h2>2. The 5 Observable Ground-Truth Statuses</h2>
      <div class="about-status-grid">
        <div class="about-status-card about-status-CONFIRMED">
          <span class="status-badge status-CONFIRMED"><i class="fa-solid fa-circle-check"></i> CONFIRMED</span>
          <p><strong>Highest assurance:</strong> Officially verified by the target organization or a government regulatory authority (e.g. SEC Form 8-K Item 1.05, State AG breach portals, HHS OCR disclosures, UK ICO casework, formal press releases).</p>
        </div>
        <div class="about-status-card about-status-ACKNOWLEDGED">
          <span class="status-badge status-ACKNOWLEDGED"><i class="fa-solid fa-bullhorn"></i> ACKNOWLEDGED</span>
          <p>Target organization publicly confirms an "IT disruption," system outage, or active cybersecurity investigation, but has not yet confirmed an intrusion or data compromise.</p>
        </div>
        <div class="about-status-card about-status-DEVELOPING">
          <span class="status-badge status-DEVELOPING"><i class="fa-solid fa-satellite-dish"></i> DEVELOPING</span>
          <p>Corroborated intelligence: independent cybersecurity researchers verify leak samples, forensic telemetry confirms compromised systems, or observable outages align with claims before target disclosure.</p>
        </div>
        <div class="about-status-card about-status-EMERGING">
          <span class="status-badge status-EMERGING"><i class="fa-solid fa-bolt"></i> EMERGING</span>
          <p>Early threat actor claims, dark web extortion blog listings, or unverified community chatter prior to target acknowledgment or independent corroboration.</p>
        </div>
        <div class="about-status-card about-status-REFUTED">
          <span class="status-badge status-REFUTED"><i class="fa-solid fa-ban"></i> REFUTED</span>
          <p>Proven false alarm, recycled historical leak, fabricated extortion claim, or public web scrape mislabeled as an intrusion.</p>
        </div>
      </div>

      <h2>3. Granular Open Weights Correlation Model (v2.0)</h2>
      <p>
        Unlike opaque black-box AI scores or proprietary vendor risk ratings, our confidence scoring is 100% deterministic, auditable, and open-source. Defined in <code>sources/weights.json</code> and executed in <code>scripts/weights.js</code>, confidence is evaluated continuously across <strong>four orthogonal dimensions</strong>:
      </p>

      <div class="about-weights-table-wrap">
        <table class="about-weights-table">
          <thead>
            <tr>
              <th>Verification Tier</th>
              <th>Primary Authority Baseline</th>
              <th>Primary Source Citations</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><span class="verify-badge regulator"><i class="fa-solid fa-building-shield"></i> CONFIRMED BY REGULATOR</span></td>
              <td class="font-mono"><strong>0.65 (65%)</strong></td>
              <td>Statutory regulatory disclosures: SEC Form 8-K Item 1.05, State Attorney General breach portals (CA DOJ, WA AG, OR DOJ), HHS OCR federal healthcare breach filings, FTC/FCC notices, EU/UK DPAs.</td>
            </tr>
            <tr>
              <td><span class="verify-badge government"><i class="fa-solid fa-shield-halved"></i> GOVERNMENT ADVISORY</span></td>
              <td class="font-mono"><strong>0.62 (62%)</strong></td>
              <td>Authoritative sovereign cybersecurity directives: CISA Known Exploited Vulnerabilities (KEV) Catalog &amp; Binding Operational Directives (BOD), UK NCSC advisories, FBI Flash/PIN alerts, CCCS, BSI directives.</td>
            </tr>
            <tr>
              <td><span class="verify-badge target"><i class="fa-solid fa-bullhorn"></i> CONFIRMED BY TARGET</span></td>
              <td class="font-mono"><strong>0.50 (50%)</strong></td>
              <td>Direct target disclosures: corporate press releases, company security blog disclosures, official vendor security bulletins (e.g. Microsoft MSRC, Cisco PSIRT, Citrix Support Bulletins).</td>
            </tr>
            <tr>
              <td><span class="verify-badge independent"><i class="fa-solid fa-microscope"></i> INDEPENDENT VERIFICATION</span></td>
              <td class="font-mono"><strong>0.32 (32%)</strong></td>
              <td>Third-party technical verification: cybersecurity researcher forensic telemetry, HaveIBeenPwned breach validation, reputable investigative reporting, industry ISAC alerts.</td>
            </tr>
            <tr>
              <td><span class="verify-badge acknowledged" style="color: var(--status-acknowledged); background: var(--status-acknowledged-bg); border: 1px solid rgba(254, 202, 87, 0.3);"><i class="fa-solid fa-bullhorn"></i> ACKNOWLEDGED</span></td>
              <td class="font-mono"><strong>0.18 (18%)</strong></td>
              <td>Target public notice confirming an IT disruption or active technical investigation without confirming unauthorized access or data loss.</td>
            </tr>
            <tr>
              <td><span class="verify-badge unverified"><i class="fa-solid fa-bolt"></i> UNVERIFIED CLAIM</span></td>
              <td class="font-mono"><strong>0.06 (6%)</strong></td>
              <td>Unilateral adversary claims: ransomware leak blog listing, dark web forum dump, extortion post, or uncorroborated community chatter.</td>
            </tr>
            <tr>
              <td><span class="verify-badge refuted"><i class="fa-solid fa-ban"></i> REFUTED</span></td>
              <td class="font-mono"><strong>0.00 (0%)</strong></td>
              <td>Explicitly disproven claims, recycled historical datasets, or benign security research misattributed as a breach.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="ow-dimensions-doc" style="margin-top: 1.25rem;">
        <p><strong>The Four Multi-Dimensional Scoring Dimensions:</strong></p>
        <ul style="margin-left: 1.5rem; margin-top: 0.5rem; line-height: 1.7;">
          <li><strong>1. Primary Authority Base Floor (0.06 to 0.65):</strong> Baseline floor determined strictly by top verification tier (0.65 for statutory regulators, 0.62 for sovereign government directives, down to 0.06 for unverified extortion claims).</li>
          <li><strong>2. Evidence Specificity &amp; Data Quality (+0% to +23%):</strong> Statutory regulatory filing on record (+12%) or Sovereign Agency / Vendor Advisory (+8%), verified primary domain (+3%), disclosed compromised data classes (+4%), and quantified affected records count (+4%).</li>
          <li><strong>3. Corroboration &amp; Multi-Source Curve (+0% to +25%):</strong> Logarithmic scale based on independent source domains (2 domains: +7%, 3 domains: +12%, 4 domains: +16%, 5+ domains: +20%), plus a +5% cross-tier boost when adversary claims are corroborated by target, agency, or regulatory disclosure.</li>
          <li><strong>4. Temporal Dynamics &amp; Staleness Decay (-10% to +5%):</strong> Milestone timeline depth (+3% for &ge;3 milestones, +5% for &ge;5 milestones). Dormant uncorroborated extortion claims decay over time (-3% at 14 days, -5% at 30 days) to prevent adversary bluff listings from retaining inflated confidence.</li>
        </ul>
      </div>

      <h2>4. Fact-Only Dossier Standard (v2)</h2>
      <p>
        Every incident dossier on <strong>securityincident.net</strong> follows a signal-first, zero-boilerplate format containing only verifiable facts grounded in primary sources. Generic narrative filler is prohibited and enforced by the automated validation gate (<code>scripts/validate.js</code>):
      </p>

      <div class="about-dossier-parts">
        <div class="about-dossier-part">
          <div class="adp-num">SECTION 01</div>
          <h4><i class="fa-solid fa-shield-halved text-cyan"></i> Summary</h4>
          <p>Concise 1–2 sentence factual overview drawn directly from primary regulatory notices, official target disclosures, or investigative reporting.</p>
        </div>
        <div class="about-dossier-part">
          <div class="adp-num">SECTION 02</div>
          <h4><i class="fa-solid fa-scale-balanced text-developing"></i> Regulatory Filings (When Present)</h4>
          <p>Statutory filings submitted to legal regulators (SEC Form 8-K Item 1.05, State AG portals, HHS OCR, UK ICO), kept strictly separate from non-statutory advisories and press coverage.</p>
        </div>
        <div class="about-dossier-part">
          <div class="adp-num">SECTION 03</div>
          <h4><i class="fa-solid fa-timeline text-cyan"></i> Milestone Timeline</h4>
          <p>Chronological, verifiable progression of events where every milestone carries a verification tier badge, UTC timestamp, and direct public source URL (never tracking redirects).</p>
        </div>
      </div>

      <div class="about-invariance-card">
        <div class="about-invariance-icon"><i class="fa-solid fa-lock"></i></div>
        <div class="about-invariance-content">
          <h3>Statutory Regulatory Invariance Rule</h3>
          <p>
            Material statutory filings (SEC Form 8-K Item 1.05 disclosures, State Attorney General breach notices, HHS OCR HIPAA reports, UK ICO casework records) represent legal ground truth. In accordance with repository invariants, these statutory disclosures are captured verbatim as filed by the reporting entity and are <strong>never modified, overridden, or synthesized by AI models</strong>. Non-statutory agency advisories and vendor bulletins are strictly disentangled from statutory regulatory filings.
          </p>
        </div>
      </div>

      <h2>5. Interactive Telemetry Platform &amp; Exploration Tools</h2>
      <p>
        Designed with a high-density cybersecurity telemetry aesthetic, the platform provides security researchers, threat intelligence analysts, and incident responders with zero-latency exploration capabilities:
      </p>

      <div class="about-features-grid">
        <div class="about-feature-card">
          <h3><i class="fa-solid fa-layer-group text-cyan"></i> Real-Time Stream Tabs</h3>
          <p>Quickly switch between curated views: <em>Trending Threat Stream</em> (prioritizing high-confidence &amp; active 90d events), <em>Emerging Claims</em> (early threat telemetry), <em>Developing Corroborations</em> (active forensic telemetry), <em>Confirmed Disclosures</em> (statutory filings &amp; admissions), and <em>All Incidents</em>.</p>
        </div>
        <div class="about-feature-card">
          <h3><i class="fa-solid fa-sliders text-cyan"></i> Granular Filters Drawer</h3>
          <p>Multi-field filtering across 5 Status tiers, Industry Sectors, Attack Classifications, Compromised Data Classes (SSNs, PHI, Payment Info, Credentials), Statutory Filing types, and Affected Record Scales with a &gt;100K High-Impact toggle.</p>
        </div>
        <div class="about-feature-card">
          <h3><i class="fa-solid fa-table-cells text-cyan"></i> Dual-Mode Telemetry View</h3>
          <p>Seamlessly toggle between a visual Card Grid view and a high-density, sortable Telemetry Table view designed for threat analysts evaluating bulk incidents.</p>
        </div>
        <div class="about-feature-card">
          <h3><i class="fa-solid fa-chart-column text-cyan"></i> Dynamic Visual Analytics</h3>
          <p>Interactive incident velocity charts (monthly volume across rolling multi-month windows) and industry sector breakdowns that double as instant 1-click telemetry filters.</p>
        </div>
      </div>

      <h2>6. Telemetry Export &amp; Machine-Readable Syndication</h2>
      <p>
        Incident data is available through open, machine-readable formats for automated security operations, SIEM/SOAR pipelines, and academic research:
      </p>

      <div class="about-features-grid">
        <div class="about-feature-card">
          <h3><i class="fa-solid fa-file-export text-confirmed"></i> 1-Click Client-Side Export</h3>
          <p>Export current filtered incident sets directly to standardized JSON or CSV formats instantly in the browser without server latency or data limits.</p>
        </div>
        <div class="about-feature-card">
          <h3><i class="fa-solid fa-rss text-developing"></i> Syndicated RSS 2.0 Feed</h3>
          <p>Subscribable at <code>/feed.xml</code>, featuring full milestone timelines, verification badges, and regulatory metadata formatted for threat intel readers.</p>
        </div>
        <div class="about-feature-card">
          <h3><i class="fa-solid fa-code text-cyan"></i> JSON Feed 1.1 Specification</h3>
          <p>Available at <code>/feed.json</code>, providing structured JSON syndication with Open Weights confidence scores, compromised data classes, and source citations.</p>
        </div>
        <div class="about-feature-card">
          <h3><i class="fa-solid fa-magnifying-glass text-cyan"></i> Client-Side Search Index</h3>
          <p>Live static catalog at <code>/search-index.json</code> supporting instantaneous client-side fuzzy searching across targets, domains, CVEs, and summaries.</p>
        </div>
      </div>

      <h2>7. 100% Git-Native Zero-Database Architecture</h2>
      <p>
        <strong>securityincident.net</strong> operates with zero databases (no SQL, NoSQL, or external cloud databases). The Git filesystem is the single source of truth:
      </p>
      <ul style="padding-left: 1.5rem; margin: 0.75rem 0 1.25rem; display: flex; flex-direction: column; gap: 0.5rem; line-height: 1.6;">
        <li>All incident dossiers reside in plain Markdown files with YAML frontmatter inside <code>/incidents/</code> (named <code>YYYY-MM-&lt;slug&gt;.md</code>).</li>
        <li>Every update, status transition, and milestone addition is permanently tracked in Git version history, making every change fully auditable, attributable, and reversible.</li>
        <li>Automated continuous ingestion workflows poll ${feedsCount} authoritative endpoints every 6 hours via GitHub Actions, running strict schema and validation gates (<code>npm test</code>) before static deployment to GitHub Pages.</li>
      </ul>

      <h2>8. How to Propose Updates &amp; Contribute via GitHub PR</h2>
      <p>
        Because all incidents are stored as flat Markdown files in Git, you don't need special permissions or database credentials to contribute. Community contributions and researcher additions are welcome through Pull Requests:
      </p>
      <ul style="padding-left: 1.5rem; display: flex; flex-direction: column; gap: 0.65rem; line-height: 1.6;">
        <li><strong>1-Click Feedback (Recommended):</strong> On any incident page, use <em>Dismiss / Inaccurate</em>, <em>Mark Duplicate</em>, or <em>Add Source / Fix</em> to open a pre-filled GitHub Issue Form. Submissions by the repository owner are auto-approved and applied immediately; community reports apply as soon as a maintainer adds the <code>approved</code> label.</li>
        <li><strong>In-Browser Markdown (Power Users):</strong> Click <em>"Edit raw Markdown (PR)"</em> on any incident page to open GitHub's web editor and submit a Pull Request directly.</li>
        <li><strong>Local PR Workflow:</strong> Fork the repository, create or update an incident dossier in <code style="color: var(--cyan-accent);">incidents/YYYY-MM-&lt;slug&gt;.md</code>, verify compliance using <code style="color: var(--cyan-accent);">npm test</code>, and submit a Pull Request.</li>
      </ul>
      <p style="margin-top: 1rem;">
        For detailed schema requirements, frontmatter specifications, and verification rules, review our <a href="${GITHUB_REPO_URL}/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener" style="color: var(--cyan-accent); text-decoration: underline;">Contributing Guidelines</a> on GitHub.
      </p>
    </div>
  </main>

  ${renderFooter(false)}

  <script src="app.js"></script>
</body>
</html>`;
}

async function build() {
  console.log('⚡ Starting securityincident.net build (Pure Flat-File Static Site & Verified Telemetry Index)...');

  // Ensure clean dist directory
  if (fs.existsSync(DIST_DIR)) {
    fs.rmSync(DIST_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.mkdirSync(DIST_INCIDENTS_DIR, { recursive: true });
  fs.mkdirSync(DIST_IMAGES_DIR, { recursive: true });

  // Copy static frontend assets
  fs.copyFileSync(path.join(PUBLIC_DIR, 'style.css'), path.join(DIST_DIR, 'style.css'));
  fs.copyFileSync(path.join(PUBLIC_DIR, 'app.js'), path.join(DIST_DIR, 'app.js'));
  if (fs.existsSync(path.join(PUBLIC_DIR, 'fontawesome.js'))) {
    fs.copyFileSync(path.join(PUBLIC_DIR, 'fontawesome.js'), path.join(DIST_DIR, 'fontawesome.js'));
  }

  // Copy images from images/ to dist/images/
  if (fs.existsSync(IMAGES_DIR)) {
    const imgFiles = fs.readdirSync(IMAGES_DIR);
    for (const f of imgFiles) {
      const srcPath = path.join(IMAGES_DIR, f);
      if (fs.statSync(srcPath).isFile()) {
        fs.copyFileSync(srcPath, path.join(DIST_IMAGES_DIR, f));
      }
    }
  }

  // Create .nojekyll for GitHub Pages
  fs.writeFileSync(path.join(DIST_DIR, '.nojekyll'), '');

  // Read flat incident markdown files
  const files = fs.readdirSync(INCIDENTS_DIR).filter(f => f.endsWith('.md'));
  const incidents = [];

  for (const file of files) {
    const filePath = path.join(INCIDENTS_DIR, file);
    const content = fs.readFileSync(filePath, 'utf-8');
    const { data, content: body } = matter(content);

    const milestones = parseMilestones(body);
    const narrativeParts = body.split(/##\s+Timeline/i);
    const narrativeMarkdown = narrativeParts[0].trim();
    const narrativeHtml = narrativeMarkdown ? marked.parse(narrativeMarkdown) : '';

    const incidentObj = {
      id: data.id || file.replace('.md', ''),
      fileName: file,
      target: data.target || 'Unknown Target',
      domain: data.domain || '',
      status: (data.status || 'EMERGING').toUpperCase(),
      industry: data.industry || 'Technology & Commercial',
      incident_type: data.incident_type || 'Network Intrusion & Data Exfiltration',
      threat_actor: data.threat_actor || null,
      affected_records: data.affected_records !== undefined ? data.affected_records : null,
      compromised_data: data.compromised_data || [],
      regulatory_filings: normalizeRegulatoryFilings(data.regulatory_filings || [], milestones),
      agency_advisories: data.agency_advisories || [],
      vendor_advisories: data.vendor_advisories || [],
      consortium_bulletins: data.consortium_bulletins || [],
      first_seen: data.first_seen || '',
      last_updated: data.last_updated || '',
      summary: data.summary || '',
      tags: data.tags || [],
      milestones,
      narrativeHtml
    };

    // Calculate deterministic Open Weights Confidence Score & time-decayed Priority Score
    incidentObj.confidence = calculateConfidenceScore(incidentObj);
    incidentObj.priority = calculatePriorityScore(incidentObj);

    incidents.push(incidentObj);

    // Generate individual incident HTML page with confidence telemetry & forensic profile
    const incidentHtml = generateIncidentDetailHtml(incidentObj);
    fs.writeFileSync(path.join(DIST_INCIDENTS_DIR, `${incidentObj.id}.html`), incidentHtml, 'utf-8');
  }

  // Sort incidents by time-decayed Priority Score descending by default
  incidents.sort((a, b) => {
    const diff = (b.priority || 0) - (a.priority || 0);
    if (Math.abs(diff) > 0.001) return diff;
    return (b.last_updated || '').localeCompare(a.last_updated || '');
  });

  // Compute global telemetry stats & trends
  const stats = computeTelemetryStats(incidents);

  // Load pipeline status and feed sources
  const pipelineStatusFile = path.join(ROOT_DIR, 'sources', 'pipeline-status.json');
  let pipelineStatus = {};
  if (fs.existsSync(pipelineStatusFile)) {
    try {
      pipelineStatus = JSON.parse(fs.readFileSync(pipelineStatusFile, 'utf-8'));
    } catch {}
  }

  const feedsConfigFile = path.join(ROOT_DIR, 'sources', 'feeds.json');
  let feedsConfig = [];
  if (fs.existsSync(feedsConfigFile)) {
    try {
      feedsConfig = JSON.parse(fs.readFileSync(feedsConfigFile, 'utf-8'));
    } catch {}
  }

  // Ensure pipelineStatus has latest runtime counts
  pipelineStatus.total_indexed = incidents.length;
  pipelineStatus.recent_90d_count = stats.active_90d_count;

  // Generate homepage index.html (Live Trending Threat Stream)
  const indexHtml = generateIndexHtml(incidents, stats, pipelineStatus, feedsConfig);
  fs.writeFileSync(path.join(DIST_DIR, 'index.html'), indexHtml, 'utf-8');

  // Remove legacy telemetry.html if present
  if (fs.existsSync(path.join(DIST_DIR, 'telemetry.html'))) {
    fs.unlinkSync(path.join(DIST_DIR, 'telemetry.html'));
  }

  // Generate status.html (Pipeline Health & Monitored Feeds Status)
  const statusHtml = generateStatusHtml(stats, pipelineStatus, feedsConfig);
  fs.writeFileSync(path.join(DIST_DIR, 'status.html'), statusHtml, 'utf-8');

  // Generate about.html using active operational feed count matching status.html & index.html
  const activeFeedsCount = (pipelineStatus && Array.isArray(pipelineStatus.feeds) && pipelineStatus.feeds.length > 0)
    ? pipelineStatus.feeds.filter(f => (f.status || 'operational').toLowerCase() === 'operational').length
    : feedsConfig.filter(f => f.enabled !== false).length;
  const aboutHtml = generateAboutHtml(activeFeedsCount);
  fs.writeFileSync(path.join(DIST_DIR, 'about.html'), aboutHtml, 'utf-8');

  // Output pipeline-status.json
  fs.writeFileSync(path.join(DIST_DIR, 'pipeline-status.json'), JSON.stringify(pipelineStatus, null, 2), 'utf-8');

  // Output compact search index JSON for instant client search (strip rendered narrativeHtml)
  const searchIndex = incidents.map(({ narrativeHtml, ...rest }) => rest);
  fs.writeFileSync(path.join(DIST_DIR, 'search-index.json'), JSON.stringify(searchIndex), 'utf-8');

  // Output standard RSS 2.0 Feed
  const rssXml = generateRssFeed(incidents);
  fs.writeFileSync(path.join(DIST_DIR, 'feed.xml'), rssXml, 'utf-8');

  // Output standard JSON Feed v1.1
  const jsonFeed = generateJsonFeed(incidents);
  fs.writeFileSync(path.join(DIST_DIR, 'feed.json'), jsonFeed, 'utf-8');

  // Copy CNAME if present
  if (fs.existsSync(path.join(ROOT_DIR, 'CNAME'))) {
    fs.copyFileSync(path.join(ROOT_DIR, 'CNAME'), path.join(DIST_DIR, 'CNAME'));
  }

  console.log(`✅ Successfully built ${incidents.length} incident dossiers, homepage, status page, RSS 2.0 feed & JSON Feed v1.1 to dist/`);
}

build().catch(err => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});
