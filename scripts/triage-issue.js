/**
 * Automated Incident Triage Processor
 * Executes structured decisions submitted via .github/ISSUE_TEMPLATE/incident-feedback.yml
 * strictly after owner authorization (owner auto-approve on open, or `approved` label by owner).
 * Zero external dependencies beyond repo's scripts/matter.js and scripts/validate.js.
 */

import fs from 'fs';
import path from 'path';
import matter from './matter.js';
import { validateIncidentFile } from './validate.js';

const ROOT_DIR = process.cwd();
const INCIDENTS_DIR = path.join(ROOT_DIR, 'incidents');
const SAFE_ID_REGEX = /^\d{4}-\d{2}-[a-z0-9-]+$/;

/**
 * Parse GitHub Issue Form markdown body into keyed sections.
 */
export function parseIssueFormBody(body) {
  const fields = {
    action: '',
    incident_id: '',
    duplicate_or_value: '',
    details: ''
  };

  if (!body || typeof body !== 'string') return fields;

  const normalized = body.replace(/\r\n/g, '\n');
  const sections = normalized.split(/^###\s+/m).slice(1);

  for (const section of sections) {
    const nl = section.indexOf('\n');
    if (nl === -1) continue;
    const heading = section.slice(0, nl).trim().toLowerCase();
    const rawValue = section.slice(nl + 1).trim();
    const value = rawValue === '_No response_' ? '' : rawValue;

    if (heading === 'action') fields.action = value;
    else if (heading === 'incident id') fields.incident_id = value.trim().replace(/\.md$/i, '');
    else if (heading.includes('duplicate id') || heading.includes('corrected value')) fields.duplicate_or_value = value;
    else if (heading.includes('reason') || heading.includes('verified source')) fields.details = value;
  }

  return fields;
}

function extractFirstUrl(text) {
  const match = (text || '').match(/https?:\/\/[^\s)>"']+/i);
  return match ? match[0] : '';
}

function extractMilestoneBlocks(content) {
  const idx = content.indexOf('## Timeline');
  if (idx === -1) return [];
  const tl = content.slice(idx + '## Timeline'.length).trim();
  return tl.split(/(?=^###\s+)/m).map(b => b.trim()).filter(Boolean);
}

function utcNowParts() {
  const now = new Date();
  const dateIso = now.toISOString().slice(0, 10);
  const timeUtc = `${dateIso} ${now.toISOString().slice(11, 16)} UTC`;
  return { dateIso, timeUtc };
}

/**
 * Apply a validated triage action to /incidents/.
 * Returns { ok, changed, commitMessage, summary, closeIssue }
 */
export function applyTriageAction(fields, issueNumber = null) {
  const action = (fields.action || '').trim();
  const incidentId = (fields.incident_id || '').trim();
  const extraValue = (fields.duplicate_or_value || '').trim();
  const details = (fields.details || '').trim();
  const refTag = issueNumber ? ` (closes #${issueNumber})` : '';

  if (!SAFE_ID_REGEX.test(incidentId)) {
    return {
      ok: false,
      changed: false,
      closeIssue: false,
      summary: `Invalid or missing Incident ID: \`${incidentId || '(empty)'}\`. Expected format: \`YYYY-MM-<slug>\`.`
    };
  }

  const incidentFile = `${incidentId}.md`;
  const incidentPath = path.join(INCIDENTS_DIR, incidentFile);

  if (!fs.existsSync(incidentPath)) {
    return {
      ok: false,
      changed: false,
      closeIssue: false,
      summary: `Incident file \`incidents/${incidentFile}\` was not found (it may already have been removed or merged).`
    };
  }

  const { dateIso, timeUtc } = utcNowParts();

  // 1. Dismiss / delete inaccurate incident
  if (/^dismiss\b/i.test(action)) {
    fs.unlinkSync(incidentPath);
    return {
      ok: true,
      changed: true,
      closeIssue: true,
      commitMessage: `triage: dismiss ${incidentId}${refTag}`,
      summary: `Dismissed and removed \`incidents/${incidentFile}\`${details ? ` — ${details}` : ''}. Site rebuild triggered.`
    };
  }

  // 2. Mark as Duplicate & merge unique milestone URLs
  if (/^mark as duplicate\b/i.test(action)) {
    const dupId = extraValue.replace(/\.md$/i, '').trim();
    if (!SAFE_ID_REGEX.test(dupId) || dupId === incidentId) {
      return {
        ok: false,
        changed: false,
        closeIssue: false,
        summary: `Please provide a valid target canonical Incident ID in **Duplicate ID or Corrected Value** (got \`${dupId || '(empty)'}\`).`
      };
    }

    const dupFile = `${dupId}.md`;
    const dupPath = path.join(INCIDENTS_DIR, dupFile);
    if (!fs.existsSync(dupPath)) {
      return {
        ok: false,
        changed: false,
        closeIssue: false,
        summary: `Target canonical incident \`incidents/${dupFile}\` was not found.`
      };
    }

    const srcParsed = matter(fs.readFileSync(incidentPath, 'utf-8'));
    const dstRaw = fs.readFileSync(dupPath, 'utf-8');
    const dstParsed = matter(dstRaw);
    const srcBlocks = extractMilestoneBlocks(srcParsed.content);

    let mergedBody = dstParsed.content.trim();
    let added = 0;
    for (const block of srcBlocks) {
      const url = extractFirstUrl(block);
      if (url && !mergedBody.includes(url)) {
        mergedBody += '\n\n' + block;
        added++;
      }
    }

    fs.writeFileSync(dupPath, matter.stringify(mergedBody + '\n', dstParsed.data), 'utf-8');
    const errors = validateIncidentFile(dupFile);
    if (errors.length > 0) {
      fs.writeFileSync(dupPath, dstRaw, 'utf-8');
      return {
        ok: false,
        changed: false,
        closeIssue: false,
        summary: `Merge aborted due to schema validation errors on \`${dupFile}\`:\n- ${errors.join('\n- ')}`
      };
    }

    fs.unlinkSync(incidentPath);
    return {
      ok: true,
      changed: true,
      closeIssue: true,
      commitMessage: `triage: merge duplicate ${incidentId} into ${dupId}${refTag}`,
      summary: `Merged \`incidents/${incidentFile}\` into \`incidents/${dupFile}\` (+${added} unique milestone(s)) and removed the duplicate. Site rebuild triggered.`
    };
  }

  // 3. Mark as Refuted
  if (/^mark as refuted\b/i.test(action)) {
    const raw = fs.readFileSync(incidentPath, 'utf-8');
    const parsed = matter(raw);
    parsed.data.status = 'REFUTED';
    parsed.data.last_updated = dateIso;

    const sourceUrl = extractFirstUrl(details);
    const reasonText = details.replace(sourceUrl, '').trim() || 'Marked as refuted via triage review.';
    let milestone = `\n\n### ${timeUtc}\n- **Event:** ${reasonText}\n- **Verification:** REFUTED`;
    if (sourceUrl) milestone += `\n- **Source:** [Verification Source](${sourceUrl})`;

    const updatedBody = parsed.content.trim() + milestone + '\n';
    fs.writeFileSync(incidentPath, matter.stringify(updatedBody, parsed.data), 'utf-8');

    const errors = validateIncidentFile(incidentFile);
    if (errors.length > 0) {
      fs.writeFileSync(incidentPath, raw, 'utf-8');
      return {
        ok: false,
        changed: false,
        closeIssue: false,
        summary: `Refute update failed validation:\n- ${errors.join('\n- ')}`
      };
    }

    return {
      ok: true,
      changed: true,
      closeIssue: true,
      commitMessage: `triage: refute ${incidentId}${refTag}`,
      summary: `Updated \`incidents/${incidentFile}\` to **REFUTED** and recorded the triage milestone. Site rebuild triggered.`
    };
  }

  // 4. Fix Title / Domain / Metadata
  if (/^fix title/i.test(action)) {
    const raw = fs.readFileSync(incidentPath, 'utf-8');
    const parsed = matter(raw);
    const updates = [];

    if (!extraValue) {
      return {
        ok: false,
        changed: false,
        closeIssue: false,
        summary: 'Please provide corrected metadata in **Duplicate ID or Corrected Value** (e.g., `target: IKEA` or `domain: ikea.com`).'
      };
    }

    const lines = extraValue.split(/[,;\n]+/).map(l => l.trim()).filter(Boolean);
    let matchedStructured = false;
    for (const line of lines) {
      const m = line.match(/^(target|domain|status|industry|incident_type|threat_actor)\s*:\s*(.*)$/i);
      if (m) {
        matchedStructured = true;
        const key = m[1].toLowerCase();
        const val = m[2].trim();
        if (key === 'domain') {
          parsed.data.domain = val.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
        } else if (key === 'status') {
          parsed.data.status = val.toUpperCase();
        } else {
          parsed.data[key] = val;
        }
        updates.push(`\`${key}\` → \`${parsed.data[key] || '(empty)'}\``);
      }
    }

    if (!matchedStructured) {
      parsed.data.target = extraValue;
      updates.push(`\`target\` → \`${extraValue}\``);
    }
    parsed.data.last_updated = dateIso;

    fs.writeFileSync(incidentPath, matter.stringify(parsed.content.trim() + '\n', parsed.data), 'utf-8');
    const errors = validateIncidentFile(incidentFile);
    if (errors.length > 0) {
      fs.writeFileSync(incidentPath, raw, 'utf-8');
      return {
        ok: false,
        changed: false,
        closeIssue: false,
        summary: `Metadata update failed validation:\n- ${errors.join('\n- ')}`
      };
    }

    return {
      ok: true,
      changed: true,
      closeIssue: true,
      commitMessage: `triage: update metadata for ${incidentId}${refTag}`,
      summary: `Updated \`incidents/${incidentFile}\`: ${updates.join(', ')}. Site rebuild triggered.`
    };
  }

  // 5. Add Verified Source
  if (/^add verified source\b/i.test(action)) {
    const sourceUrl = extractFirstUrl(details) || extractFirstUrl(extraValue);
    if (!sourceUrl) {
      return {
        ok: false,
        changed: false,
        closeIssue: false,
        summary: 'Please include a direct `https://...` source URL in **Reason / Verified Source URL**.'
      };
    }

    const raw = fs.readFileSync(incidentPath, 'utf-8');
    const parsed = matter(raw);
    if (parsed.content.includes(sourceUrl)) {
      return {
        ok: true,
        changed: false,
        closeIssue: true,
        summary: `Source URL \`${sourceUrl}\` is already present in \`incidents/${incidentFile}\`.`
      };
    }

    let host = 'source';
    try {
      host = new URL(sourceUrl).hostname.replace(/^www\./, '').toLowerCase();
    } catch {}

    const targetDomain = (parsed.data.domain || '').toLowerCase();
    const isOfficial = Boolean(targetDomain && (host === targetDomain || host.endsWith(`.${targetDomain}`)));
    const verification = isOfficial ? 'CONFIRMED BY TARGET' : 'INDEPENDENT VERIFICATION';
    const note = details.replace(sourceUrl, '').trim() || `Verified source added via triage review (${host}).`;

    parsed.data.last_updated = dateIso;
    const milestone = `\n\n### ${timeUtc}\n- **Event:** ${note}\n- **Verification:** ${verification}\n- **Source:** [${host}](${sourceUrl})\n`;

    fs.writeFileSync(incidentPath, matter.stringify(parsed.content.trim() + milestone, parsed.data), 'utf-8');
    const errors = validateIncidentFile(incidentFile);
    if (errors.length > 0) {
      fs.writeFileSync(incidentPath, raw, 'utf-8');
      return {
        ok: false,
        changed: false,
        closeIssue: false,
        summary: `Adding source failed validation:\n- ${errors.join('\n- ')}`
      };
    }

    return {
      ok: true,
      changed: true,
      closeIssue: true,
      commitMessage: `triage: add source to ${incidentId}${refTag}`,
      summary: `Added verified source (\`${verification}\`) to \`incidents/${incidentFile}\`. Site rebuild triggered.`
    };
  }

  return {
    ok: false,
    changed: false,
    closeIssue: false,
    summary: `Unrecognized triage action: \`${action || '(empty)'}\`.`
  };
}

function writeOutput(key, value) {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (!outputPath) return;
  const safeVal = String(value ?? '').replace(/\r?\n/g, ' ');
  fs.appendFileSync(outputPath, `${key}=${safeVal}\n`, 'utf-8');
}

function main() {
  const body = process.env.ISSUE_BODY || '';
  const issueNumber = process.env.ISSUE_NUMBER || '';
  const fields = parseIssueFormBody(body);

  console.log('🔎 Parsed triage issue fields:', {
    action: fields.action,
    incident_id: fields.incident_id,
    duplicate_or_value: fields.duplicate_or_value
  });

  const result = applyTriageAction(fields, issueNumber || null);
  console.log(result.ok ? '✅' : '⚠️', result.summary);

  const commentPath = path.join(ROOT_DIR, '.cache', 'triage-comment.md');
  fs.mkdirSync(path.dirname(commentPath), { recursive: true });
  fs.writeFileSync(commentPath, result.summary + '\n', 'utf-8');

  writeOutput('ok', result.ok ? 'true' : 'false');
  writeOutput('changed', result.changed ? 'true' : 'false');
  writeOutput('close_issue', result.closeIssue ? 'true' : 'false');
  writeOutput('commit_message', result.commitMessage || '');
  writeOutput('comment_file', commentPath);
}

if (process.argv[1] && path.basename(process.argv[1]) === 'triage-issue.js') {
  main();
}
