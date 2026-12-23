# securityincident.net - Architecture & Technical Specification

> **Mission:** A neutral, high-signal index of security incident statuses and verifiable milestone timelines, powered by open weights correlation and community-driven GitHub PR editing.

---

## 1. Core Principles & Philosophy

### Core Principles
1. **Neutral Intelligence Through Open Curation:** We provide a reliable and neutral source of cybersecurity intelligence by curating security data across its entire lifecycle, ranging from early rumors to formal regulatory filings.
2. **Open Weights Correlation & Community PR Editing:** To deliver maximum clarity, we establish clear levels of confidence and correlate diverse data sources using open weights. Built entirely on open editing through GitHub pull requests, we empower security professionals, researchers, and organizations to maintain a transparent, verifiable, and high-signal record of security incidents without corporate bias or editorial filler.
3. **Status & Timeline Over Speculative Categorization:** Security incident classifications change constantly during an investigation. Instead of speculative types, we track the observable ground truth of what has been claimed, acknowledged, or officially confirmed.
4. **100% Git-Native & Flat Files:** Zero databases. All data lives in `incidents/*.md` as plain Markdown with YAML frontmatter. Every update is tracked with Git history, auditable, and PR-friendly.
5. **Zero-Cost & Serverless Hosting:** Built statically and deployed to **GitHub Pages** via **GitHub Actions**.

### Non-Goals
* No complex SQL or NoSQL databases.
* No speculative tracking of internal mitigation/remediation unless officially documented in primary sources.
* No editorial bloat or unverified re-blogging.

---

## 2. Status & Verification Model

### Macro Incident Statuses (5-Tier Telemetry Model)
Every incident is categorized into exactly one of five top-level ground-truth statuses:

```
[ 🔴 EMERGING ] ──> [ 🟠 DEVELOPING ] ──> [ 🟡 ACKNOWLEDGED ] ──> [ 🟢 CONFIRMED ]
       │                     │                      │
       └─────────────────────┴──────────────────────┴─────────> [ 🔘 REFUTED ]
```

| Status | Badge | Color | Description | Primary Sources |
| :--- | :--- | :---: | :--- | :--- |
| **Confirmed** | `CONFIRMED` | 🟢 Green | **Highest assurance:** Officially verified by the target or government regulator. | SEC Form 8-K Item 1.05, State AG breach portals (CA, WA, OR), HHS OCR healthcare disclosures, formal press releases. |
| **Acknowledged** | `ACKNOWLEDGED` | 🟡 Yellow | Target publicly confirms an "IT disruption" or active investigation, but has not yet confirmed a breach or data loss. | Target status pages, banner notices, initial press replies. |
| **Developing** | `DEVELOPING` | 🟠 Orange | Corroborated intelligence: independent researchers verify samples or observable outages align with claims. | Independent technical telemetry, sample schema audits. |
| **Emerging** | `EMERGING` | 🔴 Red | Early threat actor claims, dark web extortion blogs, or unverified community chatter before target comment. | Dark web ransomware leak sites, extortion blogs, threat actor forum posts. |
| **Refuted** | `REFUTED` | 🔘 Gray | Proven false alarm, recycled historical leak, or public web scrape mislabeled as a breach. | Target verification, HaveIBeenPwned research, researcher audits. |

### Milestone Verification Badges
Each milestone entry in the timeline is labeled with its verification level:
* `CONFIRMED BY REGULATOR` (🟢 Green): SEC Form 8-K, State Attorney General notice (CA DOJ, WA AG, OR DOJ), HHS OCR breach report, UK ICO statutory breach notice.
* `GOVERNMENT ADVISORY` (🟣 Purple): Authoritative sovereign agency directives: CISA KEV Catalog & BODs, UK NCSC, FBI PIN/Flash alerts, CCCS, BSI directives.
* `CONFIRMED BY TARGET` (🟢 Green / Teal): Target press release, official blog post, vendor security bulletin (Microsoft MSRC, Cisco PSIRT).
* `INDEPENDENT VERIFICATION` (🟠 Orange): Independent researcher or news outlet verifying data validity, HaveIBeenPwned audit, industry ISAC alerts.
* `ACKNOWLEDGED` (🟡 Yellow): Target public confirmation of IT disruption or active investigation without confirming data compromise.
* `UNVERIFIED CLAIM` (🔴 Red): Threat actor leak post, breach forum listing, anonymous extortion post.
* `REFUTED` (🔘 Gray): Explicitly disproven or denied with evidence.

---

## 3. Granular Open Weights Mathematical Correlation Model (v2.0)

Unlike opaque proprietary risk ratings, `securityincident.net` relies on an open-source, deterministic mathematical correlation model configured in [`sources/weights.json`](sources/weights.json) and executed via [`scripts/weights.js`](scripts/weights.js).

### Composite Confidence Score Formula

The confidence score $C$ for any incident is evaluated continuously across four orthogonal dimensions:

$$C = \min\left(1.00, \max\left(0.02, W_{\text{base}} + B_{\text{evidence}} + B_{\text{corroboration}} + T_{\text{temporal}}\right)\right)$$

Where:
* **$W_{\text{base}}$** is the baseline authority floor corresponding to the highest verification tier achieved:
  * `CONFIRMED BY REGULATOR`: $0.65$ ($65\%$) — SEC Form 8-K Item 1.05, State AG breach portals, HHS OCR, FTC/FCC disclosures.
  * `GOVERNMENT ADVISORY`: $0.62$ ($62\%$) — CISA KEV Catalog & Emergency Directives (BOD), UK NCSC, FBI PIN/Flash alerts, CCCS, BSI.
  * `CONFIRMED BY TARGET`: $0.50$ ($50\%$) — Target corporate press releases, security advisories, vendor bulletins (Citrix, Microsoft MSRC).
  * `INDEPENDENT VERIFICATION`: $0.32$ ($32\%$) — Threat intelligence telemetry, researcher sample audits, industry ISAC alerts.
  * `ACKNOWLEDGED`: $0.18$ ($18\%$) — Target publicly acknowledges IT disruption or active investigation.
  * `UNVERIFIED CLAIM`: $0.06$ ($6\%$) — Unilateral threat actor claim, dark web leak site listing, forum dump.
  * `REFUTED`: $0.00$ ($0\%$) — Disproven claim or recycled historical breach.
* **$B_{\text{evidence}}$** represents concrete data quality & specificity bonuses ($0.00 \le B_{\text{evidence}} \le 0.23$):
  * Statutory regulatory filing on record: $+0.12$ (or Sovereign Agency / Vendor Advisory: $+0.08$)
  * Verified primary domain resolution: $+0.03$
  * Disclosed compromised data categories: $+0.04$
  * Disclosed affected record count: $+0.04$
* **$B_{\text{corroboration}}$** is the logarithmic cross-domain corroboration curve ($0.00 \le B_{\text{corroboration}} \le 0.25$):
  * $N_{\text{domains}} = 2$: $+0.07$
  * $N_{\text{domains}} = 3$: $+0.12$
  * $N_{\text{domains}} = 4$: $+0.16$
  * $N_{\text{domains}} \ge 5$: $+0.20$
  * Cross-tier correlation boost (threat actor claim corroborated by target, agency, or regulatory disclosure): $+0.05$
* **$T_{\text{temporal}}$** incorporates milestone progression and uncorroborated staleness decay ($-0.10 \le T_{\text{temporal}} \le +0.05$):
  * Milestone depth: $\ge 3$ milestones ($+0.03$), $\ge 5$ milestones ($+0.05$)
  * Dormant uncorroborated claim decay: $-0.03$ after 14 days, $-0.05$ after 30 days without independent corroboration.

### Time-Decayed Trending Priority Score (`calculatePriorityScore`)

Homepage **Trending** ordering is decoupled from confidence scoring and computed deterministically in `scripts/weights.js` to prevent old mega-dossiers from dominating recent breaches:

$$P = \left(W_{\text{status}} + B_{\text{impact}} + B_{\text{corrob}} + B_{\text{filing}} + B_{\text{depth}}\right) \times 0.5^{\,\text{ageDays} / 14}$$

* **$W_{\text{status}}$:** `CONFIRMED` ($2.0$), `ACKNOWLEDGED` ($1.65$), `DEVELOPING` ($1.45$), `EMERGING` ($0.7$), `REFUTED` ($0.0$).
* **$B_{\text{impact}}$:** $\min(\log_{10}(\text{affected\_records}) / 7, 1.0) \times 1.5$.
* **$B_{\text{corrob}}$:** $\min(\log_2(1 + N_{\text{domains}}) / 4, 1.0) \times 1.2$.
* **$B_{\text{filing}}$:** $0.8$ for SEC Form 8-K, $0.4$ for other statutory filings.
* **$B_{\text{depth}}$:** $\min(\log_2(1 + N_{\text{milestones}}) / 3, 1.0) \times 0.6$ (capped so high milestone counts never run away).
* **Exponential Decay:** 14-day half-life anchored to `last_updated`.

---

## 4. Flat File Specification (`incidents/<id>.md`)

Every incident is stored as a standalone Markdown file inside `/incidents/`.

### File Naming Convention
`YYYY-MM-<target-slug>.md` (e.g., `2026-07-river-financial.md`, `2026-09-citrix.md`)

### Schema Structure
```markdown
---
id: "2026-07-river-financial"
target: "River Financial"
domain: "riverbankandtrust.com"
status: "CONFIRMED" # EMERGING | DEVELOPING | ACKNOWLEDGED | CONFIRMED | REFUTED
first_seen: "2026-07-06"
last_updated: "2026-07-30"
threat_actor: "Unknown / Unattributed"
industry: "Financial Services" # Healthcare | Financial Services | Technology | Legal | Retail & Consumer Goods | ...
incident_type: "Network Intrusion & Data Exfiltration"
affected_records: 48000 # Disclosed affected individuals count or null
compromised_data:
  - "Social Security Numbers (SSNs)"
  - "Financial Account Numbers"
  - "Direct Deposit & Banking Details"
regulatory_filings:
  - regulator: "SEC"
    form: "Form 8-K (Item 1.05)"
    accession_number: "0001193125-26-295704"
    url: "https://www.sec.gov/Archives/edgar/data/1641601/000119312526295704/0001193125-26-295704-index.htm"
agency_advisories: [] # Sovereign Agency Directives (CISA, NCSC, FBI)
vendor_advisories: [] # Vendor Security Bulletins (MSRC, Cisco PSIRT, Citrix CTX)
consortium_bulletins: [] # Industry Working Group Alerts (Health-ISAC, FS-ISAC)
summary: "River Financial Corporation disclosed an unauthorized network intrusion into its banking network involving corporate data exfiltration."
tags:
  - "regulatory"
  - "sec-8k"
  - "banking"
  - "confirmed"
---

## Summary

Concise, factual summary grounded in the primary disclosure (no template filler).

## Regulatory Filings

- **SEC:** [Form 8-K (Item 1.05)](https://www.sec.gov/Archives/edgar/data/1641601/000119312526295704/0001193125-26-295704-index.htm) (2026-07-06)

## Timeline

### 2026-07-06 17:15 UTC
- **Event:** SEC Form 8-K Item 1.05 Initial Disclosure: River Financial detects unauthorized network intrusion and begins forensic investigation.
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [SEC EDGAR 8-K Item 1.05 (Adsh 0001193125-26-295704)](https://www.sec.gov/Archives/edgar/data/1641601/000119312526295704/0001193125-26-295704-index.htm)
```

---

## 5. Technical Architecture & Ingestion

```
securityincident/
├── .github/
│   └── workflows/
│       ├── deploy.yml                 # Builds static site, validates & deploys to GitHub Pages
│       ├── validate-pr.yml            # Builds static site & validates schemas/feeds on PRs
│       ├── ingest.yml                 # Scheduled signal-first ingestion & direct publish
│       └── codeql.yml                 # CodeQL SAST security analysis
├── incidents/                         # Dynamic flat-file database (YYYY-MM-<target-slug>.md)
│   └── [Curated high-signal incident dossiers maintained via ingestion & PRs]
├── sources/
│   ├── feeds.json                     # Active regulatory, breach & investigative feed sources
│   ├── pipeline-status.json           # Live pipeline sync timestamps and feed telemetry
│   └── weights.json                   # Open Weights deterministic confidence scoring weights
├── scripts/
│   ├── build.js                       # Static generator: outputs dist/ (HTML, compact search index, RSS 2.0, JSON Feed v1.1)
│   ├── weights.js                     # Confidence & time-decayed Trending Priority scoring engine
│   ├── validate.js                    # Schema, milestone, feed & anti-boilerplate validator
│   ├── test-urls.js                   # Link reachability verifier (tolerates transient 0/5xx errors)
│   ├── ingest.js                      # Signal-first feed & regulatory aggregator
│   ├── ingest-history.js              # Historical data populator with rate-limiting & reconciliation
│   ├── reconcile-enrichment.js        # Downstream cross-checking & forensic reconciliation engine
│   ├── regulatory/
│   │   ├── sec-edgar.js               # SEC EDGAR Form 8-K Item 1.05 / 8.01 EFTS client
│   │   ├── state-ag.js                # Multi-state breach notification scrapers (CA, WA, OR)
│   │   ├── hhs-ocr.js                 # HHS OCR federal healthcare data breach syndication
│   │   └── ico.js                     # UK ICO statutory casework & enforcement scraper
│   └── serve.js                       # Local lightweight HTTP preview server
├── src/
│   └── public/                        # CSS, client-side JS, favicon, web assets
│       ├── style.css                  # Vanilla CSS (dual-mode dark/light, high-density telemetry, responsive)
│       ├── app.js                     # Client-side filtering, instant search, sorting, charts & pagination
│       └── fontawesome.js             # FontAwesome icon bundle
├── images/                            # Brand assets (logos, favicons, COLOR.md, BRANDING.md)
├── package.json                       # Build scripts and minimal dependencies (yaml, marked)
└── README.md
```

### The Signal-First Ingestion Pipeline (v2)
1. **SEC EDGAR EFTS:** Real-time polling for Form 8-K Item 1.05 and Item 8.01 material cybersecurity incident filings and amendments.
2. **Multi-State AG Portals:** Automated extraction across California DOJ (SB-24), Washington State AG (RCW 19.255), and Oregon DOJ portals. New incidents require `affected_records >= 1,000` (smaller filings still enrich existing verified incidents).
3. **HHS OCR Healthcare Disclosures:** Federal healthcare data breach syndication tracking HIPAA covered entities and affected individual tallies.
4. **UK ICO Regulatory Disclosures:** Statutory breach/enforcement monitoring with guide/policy/navigation filtering.
5. **High-Signal Breach & Investigative RSS:** BankInfoSecurity, TechCrunch Security, 404 Media, broad Google News breaking breach discovery (`when:2d`, `-patch -vulnerability`), investigative infosec press, and mainstream news wires. Uncorroborated `ransomware.live` claims and pure CVE/Patch Tuesday/KEV advisories (`cisa-advisories`, `ncsc-uk`) are excluded.
6. **Event-Scoped Matching & Reconciliation:** Headline-only entity matching with an expanded blocklist and **45-day event window** prevents unrelated stories from inflating legacy dossiers. Zero boilerplate is stamped.

### Rate Considerations & Network Politeness
All automated ingest scripts adhere to strict network politeness rules:
1. **Request Delays:** Minimum 1200ms delay between consecutive HTTP requests.
2. **Identification:** User-Agent explicitly identifies the crawler: `securityincident-telemetry-bot/1.0 (+https://securityincident.net; intelligence@securityincident.net)`.
3. **Stateless Deduplication:** URLs across all markdown records are pre-indexed before ingestion to eliminate redundant network overhead and avoid duplicate milestones.

---

## 6. High-Value Flat-File Intelligence Specification

Rather than merely linking to external third-party articles or serving superficial stubs, `securityincident.net` stores complete, self-contained forensic dossiers directly in Git-tracked flat Markdown files:

### 1. Granular Structured Metadata
* **Industry / Sector:** Standardized taxonomy (`Healthcare`, `Financial Services`, `Technology`, `Legal`, `Retail & Consumer Goods`, `Manufacturing & Construction`, `Transportation & Logistics`, `Government & Public Sector`, `Education & Research`).
* **Incident Classification:** Explicit attack vector (`Ransomware Extortion`, `Unauthorized Cloud Access`, `Third-Party Vendor Compromise`, `Credential Stuffing Attack`, `Zero-Day Vulnerability Exploitation`, `Network Intrusion & Data Exfiltration`).
* **Attributed Threat Actor:** Threat group identification when corroborated (e.g. `ShinyHunters`, `RansomHub`, `Akira`, `LockBit 3.0`) or neutral attribution labeling.
* **Affected Population Scope:** Disclosed number of impacted individuals or systems.
* **Compromised Asset Categories:** Specific exposed data categories (e.g. `Social Security Numbers (SSNs)`, `Protected Health Information (PHI)`, `Banking Details`, `Call Detail Records (CDRs)`).
* **Statutory Regulatory Filings:** Direct references to formal SEC Form 8-K Item 1.05 accession numbers, State Attorney General breach notices, and HHS OCR records with direct links.

### 2. Clean, Fact-Only Markdown Dossiers (v2)
Each flat file in `incidents/` contains only verifiable, non-boilerplate sections:
* `## Summary`: Concise factual summary grounded directly in primary sources.
* `## Regulatory Filings`: Present only when statutory filings exist, with direct document links.
* `## Timeline`: Verifiable milestones with timestamps, verification badges, and primary source links.

### 3. High-Density Telemetry & Client-Side Interactivity
* **Interactive Trend Charts:** Pure CSS/JS telemetry charts (Status distribution, monthly velocity, primary regulatory sources, targeted sectors) with click-to-filter capability.
* **Aggregate Disclosed Impact Metric:** Real-time calculated tally of cumulative disclosed impacted individuals and confirmed disclosure scopes.
* **Multi-Field Intelligent Filtering:** Instant dropdown filtering across:
  * **Industry Sector:** Healthcare, Financial, Legal, Technology, Government, Critical Infrastructure, Retail, Telecommunications, Education, Manufacturing.
  * **Incident Classification:** Ransomware Extortion, Zero-Day Exploitation, Unauthorized Cloud Access, Supply Chain, Credential Stuffing, Network Intrusion.
  * **Compromised Data Class:** SSN, PHI, Financial, Credentials, PII, Intellectual Property.
  * **Statutory Regulatory Filing:** SEC Form 8-K, State AGs (CA, WA, OR), HHS OCR (HIPAA), CISA Directives.
  * **Affected Records Scope:** Disclosed Only, >10K Records, >100K Records, >1M Records.
* **Client-Side Telemetry Export Toolbar:** Instant 1-click export of currently filtered records directly to:
  * **JSON (`.json`):** Full telemetry payload with filtering metadata, timestamps, and structured arrays.
  * **CSV (`.csv`):** Standard RFC-4180 compliant CSV format for spreadsheet analysis and board reporting.
* **Sorting Capabilities:** Instant client-side sorting by Latest Update, Highest Impact (Records), Highest Confidence, First Seen, and Most Milestones.
* **Dual View Presentation:** High-density incident cards and ultra-dense triage table with sortable columns.
* **Instant Client-Side Search:** Zero-latency multi-attribute search across target names, domains, industries, attack vectors, compromised data, and threat actors.
* **Client-Side Pagination:** Smooth client-side pagination (20, 50, 100 items per page) without page reloads.

---

## 7. Multi-Phase Development Roadmap

### Phase 1: Open Weights Correlation Engine & High-Assurance Telemetry (COMPLETED)
- [x] Defined open-source correlation model in `sources/weights.json`.
- [x] Built deterministic scoring engine in `scripts/weights.js`.
- [x] High-density telemetry cards with visual confidence meters and source counts.
- [x] Dedicated Open Weights Telemetry breakdown component on detail pages.
- [x] Client-side sorting controls in `src/public/app.js` (Sort by: Latest Update, Highest Confidence, First Seen, Most Milestones).
- [x] Populated 90 days of security incident data across July - September 2026.
- [x] Dual-mode Vanilla CSS styling for dark SOC mode and light analyst mode.

### Phase 2: Automated Ingestion & Regulatory Pipelines (COMPLETED)
- [x] Scheduled SEC EDGAR Form 8-K Item 1.05 EFTS polling (`scripts/regulatory/sec-edgar.js` & `.github/workflows/ingest.yml`).
- [x] Multi-State Attorney General data breach portal scrapers (`scripts/regulatory/state-ag.js` for California DOJ SB-24 and Washington State AG RCW 19.255 statutory disclosures).
- [x] Canonical entity resolution across historical months (`findExistingIncidentFilePath` in `scripts/ingest.js`).
- [x] Automated PR proposing workflow for verified regulatory disclosures (`.github/workflows/ingest.yml`).
- [x] Rate limiting (1200ms delay), HTTP 304 conditional cache validation, and User-Agent identification.

### Phase 3: Direct Raw Feeds, Reconciliation Engine & Forensic UI Controls (COMPLETED)
- [x] Integrated HHS OCR federal healthcare cybersecurity breach syndication (`scripts/regulatory/hhs-ocr.js`).
- [x] Expanded multi-state AG portal coverage with Oregon Department of Justice statutory breach disclosures.
- [x] Integrated real-time dark web extortion telemetry feed (`scripts/regulatory/darkweb.js`).
- [x] Developed downstream intelligence reconciliation & forensic audit engine (`scripts/reconcile-enrichment.js`).
- [x] Implemented Disclosed Impact aggregate counter (total affected records & disclosed scopes) in top telemetry strip.
- [x] Added forensic filtering controls: Sector filter, Compromised Data Class filter, High-Impact toggle (>100K records), and Highest Impact sorting.
- [x] Upgraded scheduled CI/CD ingestion workflow (`.github/workflows/ingest.yml`) with automated PR summaries and reconcile-only dispatch.
- [x] Enhanced historical populator (`scripts/ingest-history.js`) with rich forensic metadata and automated post-ingestion reconciliation.

### Phase 4: Intelligent Filtering, Data Export & Agent Standards (COMPLETED)
- [x] Machine-readable JSON Feed v1.1 syndication (`dist/feed.json`) with deterministic Open Weights confidence metadata.
- [x] Historical benchmark regulatory backfill for landmark SEC Form 8-K Item 1.05 and HHS OCR filings from inception.
- [x] Granular multi-field filtering on Analytics Deck: Industry Sector, Attack Vector Type, Compromised Data Class, Statutory Filing, and Population Scope.
- [x] Client-side 1-click Export to JSON and RFC-4180 CSV with real-time matching record counts.
- [x] Adopted standardized Agent Coding Architecture: External scripts in `.github/scripts/`, zero inline workflow logic, versioned JSON artifacts in `.github/artifacts/`, and standalone Markdown prompts in `.github/ai-prompts/`.
- [x] Quota-aware AI incident processing with persistent SHA-256 disk cache and statutory regulatory invariance.
- [x] Automated CI code integrity release gate (`.github/scripts/verify_code_integrity.py`).

### Phase 5: Production Hardening, Dynamic Telemetry & Mobile Polish (COMPLETED)
- [x] **Zero Hardcoded Telemetry:** Converted all operational metrics, feed counters, pipeline status hero titles, quickstats, and velocity timelines to 100% dynamic generation from runtime data and authoritative configs.
- [x] **Automated Feed Reconciliation:** Ingestion pipelines automatically synchronize new feeds from `sources/feeds.json` into `sources/pipeline-status.json` and static builds.
- [x] **Multi-Source News Timeline Pickup:** Broadened ingestion sources to include mainstream news wires (AP, Reuters, BBC, The Guardian, CNBC, NPR, etc.) with automated "Media Pickup" timeline badges.
- [x] **5-Tier Bidirectional UI Stream Synchronization:** Dedicated "Developing" stream tab and status filter buttons with complete bidirectional state updates and semantic color palette.
- [x] **Mobile Cross-Device Responsiveness:** Hardened typography, responsive flex-wrap controls, drawer grid layouts, and telemetry tables for full fidelity on mobile devices.

### Phase 6: Deep Information Extraction & Steady-State Autonomous Publishing (COMPLETED)
- [x] **Deep Technical Extraction by Default:** Ingestion and downstream reconciliation workflows extract CVE identifiers (`cve_ids`), target vendor security bulletins (`vendor_advisories`), sovereign government directives (`agency_advisories`), and construct structured 3-part narrative briefings (`## Incident Overview`, `## Compromised Assets & Data Scope`, `## Authoritative Directives & Vendor Disclosures`) by default for all dossiers.
- [x] **Authoritative Disentanglement:** Cleanly separated statutory regulatory filings (SEC Form 8-K, State AGs, HHS OCR) from government agency directives (CISA KEV, BODs, NCSC) and vendor security bulletins (Citrix CTX, Microsoft MSRC, Cisco PSIRT).
- [x] **Steady-State Autonomous Publishing:** Automated continuous ingestion publishes verified changes directly to `main` without PR approval bottlenecks, instantly triggering GitHub Pages deployment via `deploy.yml`.
- [x] **Actionable Traceability & Step Summaries:** Workflows automatically write full markdown telemetry run summaries, audit metrics, and modified dossier tables directly to `$GITHUB_STEP_SUMMARY`.
- [x] **Link Reachability & Automated Error Diagnostics:** Added automated URL integrity verification (`npm run test:urls -- --changed`) and diagnostic failure reporting with remediation guidance.

### Phase 7: v2 Signal-First Redesign & Noise Elimination (COMPLETED)
- [x] **Removed Low-Signal & Non-Incident Noise:** Pruned corpus from 3,409 → 710 verified incidents by removing uncorroborated `ransomware.live` claims (`scripts/regulatory/darkweb.js` deleted), low-impact uncorroborated State AG notices (`< 1,000` records), junk/country slugs, and pure CVE/Patch Tuesday/KEV advisories.
- [x] **Zero-Boilerplate Dossiers & CI Gate:** Stripped all template filler prose across existing dossiers, disabled boilerplate re-injection in `ingest.js`, `reconcile-enrichment.js`, and `ai_incident_processor.py`, and enforced banned-phrase rejection in `scripts/validate.js`.
- [x] **Time-Decayed Trending Priority Score:** Replaced unbounded `log10(affected) + milestones * 2` ranking with `calculatePriorityScore()` (14-day exponential half-life on `last_updated`).
- [x] **Event-Scoped Matching:** Enforced headline-only entity matching, expanded `INVALID_TARGETS`, and a **45-day event window** in `findExistingIncidentFilePath()`.
- [x] **Payload & Feed Optimization:** Capped `feed.xml` and `feed.json` to the latest 50 incidents (~128–146 KB, down from 5.6–6.7 MB) and stripped `narrativeHtml` from `search-index.json` (~1.7 MB, down from 10.2 MB).
- [x] **Simplified Workflows & Resilient URL Checks:** Unified `npm run build` + single `npm test` pass across `ingest.yml`, `deploy.yml`, and `validate-pr.yml`; updated `test-urls.js` to treat transient `0`/`5xx` external errors as warnings while still failing on `404`/`410`.
- [x] **Expanded High-Signal Breach Feeds:** Added BankInfoSecurity, TechCrunch Security, 404 Media, and a 48-hour broad Google News breach discovery query; disabled pure advisory feeds (`cisa-advisories`, `ncsc-uk`).

---

## 8. Agent Automation & CI/CD Architecture

Following the design standards established in `awesome-annual-security-reports`:
* **Zero Inline Workflow Scripts:** `.github/workflows/` workflows contain zero embedded shell script logic, delegating domain logic to `.github/scripts/` and npm scripts.
* **Deterministic Configuration:** Operational thresholds and paths are declared in `.github/artifacts/workflow-config.json`, `.github/artifacts/ai-models.json`, and `.github/artifacts/incident-categories.json`.
* **Zero Hardcoded Metrics:** Frontends, scripts, and static templates compute all values dynamically from underlying data.
* **Prompt Instructions:** Standalone instructions in `.github/ai-prompts/` ensure reproducible AI output structures across model tiers with fallback ladders.
* **Release Gating:** Automated verification of script docstrings, prompt schemas, and JSON configs runs on every pull request and deploy.

