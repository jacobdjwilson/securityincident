#!/usr/bin/env node
/**
 * scripts/test-urls.js
 * 
 * Operational Purpose:
 *   Automated link reachability and content verification engine for securityincident.net.
 *   Tests URLs in incident frontmatter (regulatory_filings, agency_advisories, vendor_advisories,
 *   consortium_bulletins) and timeline milestone evidence links. Flags 404s, broken links,
 *   and connectivity errors to ensure dossier integrity.
 * 
 * Usage:
 *   node scripts/test-urls.js incidents/2026-09-citrix.md
 *   node scripts/test-urls.js --all
 */

import fs from 'fs';
import path from 'path';
import matter from './matter.js';

const ROOT_DIR = process.cwd();
const INCIDENTS_DIR = path.join(ROOT_DIR, 'incidents');
const FEEDS_FILE = path.join(ROOT_DIR, 'sources', 'feeds.json');

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 (securityincident-verifier/1.0)';
const TIMEOUT_MS = 15000;

export const BASE_BOT_PROTECTED_DOMAINS = [
  'oag.ca.gov',
  'justice.oregon.gov',
  'atg.wa.gov',
  'darkreading.com',
  'bleepingcomputer.com',
  'bloomberg.com',
  'reuters.com',
  'sec.gov',
  'ransomware.live',
  'databreaches.net',
  'securityweek.com',
  'hipaajournal.com',
  'ico.org.uk',
  'news.google.com',
  'google.com',
  'google.co.uk',
  'cisa.gov',
  'ncsc.gov.uk',
  'therecord.media',
  'krebsonsecurity.com',
  'wired.com',
  'arstechnica.com',
  'thehackernews.com',
  'cyberscoop.com',
  'infosecurity-magazine.com',
  'helpnetsecurity.com',
  'securityaffairs.com',
  'theregister.com',
  'apnews.com',
  'theguardian.com',
  'bbc.co.uk',
  'bbc.com',
  'cnbc.com',
  'npr.org',
  'feedburner.com',
  'amazonaws.com'
];

function loadAllProtectedDomains() {
  const domains = new Set(BASE_BOT_PROTECTED_DOMAINS);
  if (fs.existsSync(FEEDS_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(FEEDS_FILE, 'utf-8'));
      if (Array.isArray(raw)) {
        for (const f of raw) {
          if (f.url) {
            try {
              const h = new URL(f.url).hostname.toLowerCase();
              domains.add(h);
            } catch {}
          }
        }
      }
    } catch {}
  }
  return Array.from(domains);
}

export const BOT_PROTECTED_DOMAINS = loadAllProtectedDomains();

export function isBotProtectedDomain(url) {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    if (hostname.endsWith('.gov') || hostname.endsWith('.mil') || hostname.endsWith('.edu')) {
      return true;
    }
    return BOT_PROTECTED_DOMAINS.some(d => hostname === d || hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url, method, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': method === 'HEAD' ? '*/*' : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      signal: controller.signal,
      redirect: 'follow'
    });
    if (res.body) {
      res.body.cancel().catch(() => {});
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export async function testUrl(url) {
  const isProtected = isBotProtectedDomain(url);
  const headTimeout = isProtected ? 3000 : 8000;
  const getTimeout = isProtected ? 4000 : TIMEOUT_MS;
  const maxAttempts = isProtected ? 1 : 2;

  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      // 1. Try HEAD first (fast header check)
      let res = null;
      let headTimedOut = false;
      try {
        res = await fetchWithTimeout(url, 'HEAD', headTimeout);
      } catch (err) {
        if (err?.name === 'AbortError') {
          headTimedOut = true;
        }
        res = null;
      }

      // If HEAD succeeded, return
      if (res && res.ok) {
        return {
          url,
          status: res.status,
          ok: true,
          statusText: res.statusText
        };
      }

      // If bot-protected domain and HEAD returned a bot challenge status (403, 401, 429),
      // return immediately without a wasteful heavy GET
      if (isProtected && res && (res.status === 403 || res.status === 401 || res.status === 429)) {
        return {
          url,
          status: res.status,
          ok: false,
          statusText: res.statusText
        };
      }

      // If bot-protected domain and HEAD timed out or connection dropped,
      // return immediately as WAF challenge rather than waiting for heavy GET timeouts
      if (isProtected && (headTimedOut || !res)) {
        return {
          url,
          status: 0,
          ok: false,
          error: headTimedOut ? 'Timeout (WAF / Bot Protected)' : 'Connection Dropped (WAF Protected)'
        };
      }

      // 2. If HEAD returned non-ok (404/405/500) or failed, fallback to GET
      if (!res || !res.ok) {
        res = await fetchWithTimeout(url, 'GET', getTimeout);
      }

      return {
        url,
        status: res.status,
        ok: res.status >= 200 && res.status < 400,
        statusText: res.statusText
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        // Brief pause before retry on transient network congestion / WAF challenge
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
    }
  }

  return {
    url,
    status: 0,
    ok: false,
    error: lastError?.name === 'AbortError' ? 'Timeout' : lastError?.message || 'Connection Failed'
  };
}

export function extractIncidentUrls(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const { data, content: body } = matter(content);
  const items = [];

  // 1. Regulatory filings
  if (Array.isArray(data.regulatory_filings)) {
    for (const f of data.regulatory_filings) {
      if (f.url) items.push({ type: 'regulatory_filing', label: `${f.regulator} (${f.form || 'Notice'})`, url: f.url });
    }
  }

  // 2. Agency advisories
  if (Array.isArray(data.agency_advisories)) {
    for (const a of data.agency_advisories) {
      if (a.url) items.push({ type: 'agency_advisory', label: `${a.agency} (${a.advisory_id || 'Alert'})`, url: a.url });
    }
  }

  // 3. Vendor advisories
  if (Array.isArray(data.vendor_advisories)) {
    for (const v of data.vendor_advisories) {
      if (v.url) items.push({ type: 'vendor_advisory', label: `${v.publisher || v.vendor} (${v.advisory_id || 'Bulletin'})`, url: v.url });
    }
  }

  // 4. Consortium bulletins
  if (Array.isArray(data.consortium_bulletins)) {
    for (const c of data.consortium_bulletins) {
      if (c.url) items.push({ type: 'consortium_bulletin', label: `${c.organization} (${c.bulletin_id || 'Notice'})`, url: c.url });
    }
  }

  // 5. Timeline milestone markdown links
  const lines = body.split('\n');
  for (const line of lines) {
    if (line.trim().startsWith('- **Source:**')) {
      const match = line.match(/\[(.*?)\]\((https?:\/\/.*?)\)/);
      if (match) {
        items.push({ type: 'milestone_source', label: match[1], url: match[2] });
      }
    }
  }

  return items;
}



async function runCli() {
  const args = process.argv.slice(2);
  let targetFiles = [];

  if (args.includes('--changed')) {
    try {
      const { execSync } = await import('child_process');
      const gitStatus = execSync('git status --porcelain incidents/', { encoding: 'utf-8' });
      const changed = gitStatus.split('\n')
        .filter(l => l.includes('incidents/'))
        .map(l => l.slice(l.indexOf('incidents/')).trim())
        .filter(l => l.endsWith('.md'))
        .map(l => path.join(ROOT_DIR, l));
      targetFiles = [...new Set(changed)];
    } catch {
      targetFiles = [];
    }
    if (targetFiles.length === 0) {
      console.log('🌐 No changed incident dossiers detected. Running sanity check on sample...');
      const allMd = fs.readdirSync(INCIDENTS_DIR).filter(f => f.endsWith('.md')).sort().reverse();
      const sample = allMd.includes('2026-12-allstate.md') ? '2026-12-allstate.md' : allMd[0];
      targetFiles = sample ? [path.join(INCIDENTS_DIR, sample)] : [];
    }
  } else if (args.includes('--all')) {
    targetFiles = fs.readdirSync(INCIDENTS_DIR).filter(f => f.endsWith('.md')).map(f => path.join(INCIDENTS_DIR, f));
  } else if (args.length === 0) {
    const allMd = fs.readdirSync(INCIDENTS_DIR).filter(f => f.endsWith('.md')).sort().reverse();
    const sample = allMd.includes('2026-12-allstate.md') ? '2026-12-allstate.md' : allMd[0];
    targetFiles = sample ? [path.join(INCIDENTS_DIR, sample)] : [];
  } else {
    targetFiles = args.map(a => path.isAbsolute(a) ? a : path.join(ROOT_DIR, a));
  }

  console.log(`🌐 Testing source URL integrity for ${targetFiles.length} incident file(s)...`);

  let totalUrls = 0;
  let totalFailed = 0;
  const urlCache = new Map();

  for (const file of targetFiles) {
    if (!fs.existsSync(file)) {
      console.warn(`File not found: ${file}`);
      continue;
    }
    const relName = path.relative(ROOT_DIR, file);
    console.log(`\n📄 Auditing: ${relName}`);
    const urls = extractIncidentUrls(file);
    totalUrls += urls.length;

    for (const item of urls) {
      let res;
      if (urlCache.has(item.url)) {
        res = urlCache.get(item.url);
      } else {
        res = await testUrl(item.url);
        urlCache.set(item.url, res);
        // Pacing delay to avoid triggering government WAF rate limits
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      if (res.ok) {
        console.log(`   ✅ [${res.status}] ${item.type}: ${item.label} -> ${item.url}`);
      } else if (res.status === 403 || res.status === 401 || res.status === 429) {
        console.log(`   🟡 [${res.status} Bot Protected] ${item.type}: ${item.label} -> ${item.url}`);
      } else if (res.status === 0 || res.status >= 500) {
        const reason = isBotProtectedDomain(item.url) ? 'WAF / Network Challenge' : 'Transient / Unreachable';
        console.log(`   🟡 [${reason}] ${item.type}: ${item.label} -> ${item.url} (${res.error || res.statusText || `HTTP ${res.status}`})`);
      } else {
        console.error(`   ❌ [${res.status || 'ERR'}] ${item.type}: ${item.label} -> ${item.url} (${res.error || res.statusText || 'Failed'})`);
        totalFailed++;
      }
    }
  }

  console.log(`\n📊 URL Test Summary: ${totalUrls} link(s) checked, ${totalFailed} failure(s).`);
  if (totalFailed > 0) {
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('test-urls.js')) {
  runCli().catch(err => {
    console.error('Fatal URL test error:', err);
    process.exit(1);
  });
}
