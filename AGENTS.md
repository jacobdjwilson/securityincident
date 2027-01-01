# AGENTS.md - Development Philosophy & Agent Guidelines

> **Project:** `securityincident.net` (Security Event / Incident Status & Milestone Tracker)  
> **Repository:** A neutral, high-signal index of security incident statuses and verifiable milestone timelines, powered by open weights correlation and community-driven GitHub PR editing.  
> **Audience:** AI Coding Agents & Human Contributors

---

## 1. Project Mission & Identity

**`securityincident.net`** is a neutral, high-signal index tracking the real-time status and verifiable milestone timelines of cybersecurity incidents across the open web.

Modern security incidents are plagued by misinformation, premature categorization, and corporate PR ambiguity. This project provides a reliable and neutral source of cybersecurity intelligence by curating security data across its entire lifecycle, ranging from early rumors to formal regulatory filings.

To deliver maximum clarity, we establish clear levels of confidence and correlate diverse data sources using open weights. Built entirely on open editing through GitHub pull requests, **securityincident.net** empowers security professionals, researchers, and organizations to maintain a transparent, verifiable, and high-signal record of security incidents without corporate bias or editorial filler.

---

## 2. Core Development Philosophy

### I. Neutral Intelligence Through Open Curation
* Curating security data across its entire lifecycle, ranging from early rumors to formal regulatory filings.
* Establishing clear levels of confidence and correlating diverse data sources using open weights without corporate bias or editorial filler.

### II. Status & Timeline Over Speculative Categorization
* In early stages, the "category" or "type" of an incident is almost always inaccurate or fluid. An incident initially announced as an "unplanned IT outage" frequently morphs into an "unauthorized access event," which later becomes a "data exfiltration" or "ransomware extortion."
* We do **not** force incidents into speculative classifications.
* Instead, we index two fundamental ground truths:
  1. **Current Observable Status** (`EMERGING`, `DEVELOPING`, `ACKNOWLEDGED`, `CONFIRMED`, `REFUTED`).
  2. **Chronological Milestone Timeline** with explicit primary-source attribution and verification badges.

### III. 100% Git-Native & Flat Files (Zero Database)
* **Zero Databases:** No SQL, NoSQL, or external database services. The filesystem is the single source of truth.
* All incident data resides in plain Markdown files with YAML frontmatter inside `/incidents/`.
* Every update, status change, and milestone addition is tracked through Git history, making every revision fully auditable, attributable, and open to Pull Requests.

### IV. High-Density Telemetry Aesthetic
* Designed with a professional, dark-mode cybersecurity telemetry aesthetic:
  * Curated color palettes with functional status hues (emerald green, amber orange, crimson red, slate gray).
  * High information density suited for threat intelligence analysts and security engineers.
  * Instant, client-side zero-latency search and status filtering (pure Vanilla JS).
  * Subtle micro-animations, glassmorphic card borders, and clear typographic hierarchy using modern system-first typography.

### V. Source Truth & Verifiability
* We never report unverified rumors as established facts.
* Every milestone in a timeline must have a verification tag and a direct public source link (regulatory filing, official target disclosure, or archived threat actor leak post).

---

## 3. Status & Verification Model

### Macro Incident Statuses (5-Tier Telemetry Model)

| Status | Icon | Color | Description | Primary Sources |
| :--- | :---: | :---: | :--- | :--- |
| **`CONFIRMED`** | `fa-circle-check` | 🟢 Green | **Highest assurance:** Officially verified by the target or government regulator. | SEC Form 8-K Item 1.05, State AG breach portals (CA, WA, OR), HHS OCR healthcare disclosures, formal press releases. |
| **`ACKNOWLEDGED`** | `fa-bullhorn` | 🟡 Yellow | Target publicly confirms an "IT disruption" or active investigation, but has not yet confirmed a breach or data loss. | Target status pages, banner notices, initial press replies. |
| **`DEVELOPING`** | `fa-satellite-dish` | 🟠 Orange | Corroborated intelligence: independent researchers verify samples or observable outages align with claims. | Independent technical telemetry, sample schema audits. |
| **`EMERGING`** | `fa-bolt` | 🔴 Red | Early threat actor claims, dark web extortion blogs, or unverified community chatter before target comment. | Dark web ransomware leak sites, extortion blogs, threat actor forum posts. |
| **`REFUTED`** | `fa-ban` | 🔘 Gray | Proven false alarm, recycled historical leak, or public web scrape mislabeled as a breach. | Target verification, HaveIBeenPwned research, researcher audits. |

### Milestone Verification Tiers & Granular Open Weights (v2.0)

Confidence scores are computed deterministically across four orthogonal dimensions (Primary Authority Base, Evidence Specificity, Corroboration Curve, and Temporal Dynamics):

* `CONFIRMED BY REGULATOR` (🟢 Green, Base 0.65): Statutory disclosures submitted to government regulatory authorities: SEC Form 8-K Item 1.05, State Attorney General portals (CA DOJ, WA AG, OR DOJ), HHS OCR breach reports, FTC/FCC notices, EU/UK DPAs.
* `GOVERNMENT ADVISORY` (🟣 Purple, Base 0.62): Authoritative sovereign cybersecurity directives and alerts: CISA KEV Catalog & Binding Operational Directives (BOD), UK NCSC advisories, FBI PIN / Flash alerts, CCCS, BSI directives.
* `CONFIRMED BY TARGET` (🟢 Green / Teal, Base 0.50): Target press releases, company security blog disclosures, official vendor security bulletins (e.g., Citrix Support Bulletins, Microsoft MSRC, Cisco PSIRT).
* `INDEPENDENT VERIFICATION` (🟠 Orange, Base 0.32): Cybersecurity researcher forensic analysis, HaveIBeenPwned audit, reputable investigative reporting, industry consortium / ISAC alerts.
* `ACKNOWLEDGED` (🟡 Yellow, Base 0.18): Target public confirmation of IT disruption or active investigation without confirming data compromise.
* `UNVERIFIED CLAIM` (🔴 Red, Base 0.06): Threat actor forum post, leak site listing, unverified community chatter (low baseline floor).
* `REFUTED` (🔘 Gray, Base 0.00): Explicitly disproven with evidence.

#### Multi-Dimensional Scoring Dimensions
1. **Primary Authority Base Floor:** 0.06 to 0.65 base weight depending on top verification tier (0.65 for regulators, 0.62 for sovereign government agencies).
2. **Evidence Specificity Bonus (+0% to +23%):** Statutory regulatory filing on record (+12%) or Sovereign Agency / Vendor Advisory (+8%), verified primary domain (+3%), disclosed compromised data classes (+4%), and quantified affected records count (+4%).
3. **Corroboration & Multi-Source Curve (+0% to +25%):** Logarithmic scale for independent domains (2 domains: +7%, 3 domains: +12%, 4 domains: +16%, 5+ domains: +20%), plus a +5% cross-tier boost when threat telemetry is corroborated by target, agency, or regulator.
4. **Temporal Dynamics & Milestone Depth (-10% to +5%):** Milestone depth (&ge;3: +3%, &ge;5: +5%). Dormant uncorroborated claims decay (-3% at 14d, -5% at 30d).

---

## 4. Repository & File Structure

```
securityincident/
├── .github/
│   ├── artifacts/                     # Versioned JSON configuration artifacts & schemas
│   │   ├── workflow-config.json       # Pipeline cadence, operational thresholds, caching & git config
│   │   ├── ai-models.json             # Task-based AI routing, fallback chains & retry policies
│   │   └── incident-categories.json   # Standardized sector, attack type, and data class taxonomies
│   ├── ai-prompts/                    # Standalone standardized Markdown AI instruction sets
│   │   ├── summarize-incident.md      # Executive briefing instruction set with active verbs
│   │   ├── categorize-incident.md     # Sector, attack type & domain classification schema
│   │   └── extract-impact.md          # Quantified affected records & sensitive data class parser
│   ├── scripts/                       # Standardized Python CI/CD automation & release gate scripts
│   │   ├── ai_incident_processor.py   # Cached, quota-aware AI enrichment preserving regulatory filings
│   │   ├── git_ingest_publisher.py    # Zero-inline branch sync, change check & PR publishing engine
│   │   └── verify_code_integrity.py   # CI release gate validating docstrings, prompts & JSON artifacts
│   └── workflows/
│       ├── deploy.yml                 # GitHub Actions: build, validate & deploy dist/ to GitHub Pages
│       ├── validate-pr.yml            # GitHub Actions: PR build & schema/feed validation
│       ├── ingest.yml                 # Automated signal-first ingestion & direct publish
│       └── codeql.yml                 # CodeQL SAST security analysis
├── incidents/                         # Dynamic flat-file database (YYYY-MM-<target-slug>.md)
│   └── [Curated high-signal incident dossiers maintained via automated ingestion & PRs]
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
│   └── public/
│       ├── style.css                  # Vanilla CSS dual-mode telemetry styling & export toolbar
│       ├── app.js                     # Vanilla JS search, multi-field filtering & JSON/CSV export
│       └── fontawesome.js             # FontAwesome icon bundle
├── ARCHITECTURE.md                    # Detailed technical specification
├── AGENTS.md                          # Development philosophy & agent working guidelines
├── package.json                       # Minimal dependencies (yaml, marked)
└── README.md                          # Project overview & quickstart
```

---

## 5. Incident Markdown Schema Standard

Every incident file in `/incidents/` follows the filename format `YYYY-MM-<target-slug>.md` and contains the following structure:

```markdown
---
id: "YYYY-MM-<target-slug>"
target: "Organization Name"
domain: "organization.com"
status: "CONFIRMED" # EMERGING | DEVELOPING | ACKNOWLEDGED | CONFIRMED | REFUTED
industry: "Healthcare" # Healthcare | Financial Services | Technology | Legal | Retail & Consumer Goods | ...
incident_type: "Ransomware Extortion" # Ransomware Extortion | Unauthorized Cloud Access | Supply Chain | ...
threat_actor: "RansomHub" # Actor name or "Unknown / Unattributed"
affected_records: 125000 # Quantified count or null
compromised_data:
  - "Social Security Numbers (SSNs)"
  - "Protected Health Information (PHI)"
regulatory_filings:
  - regulator: "SEC"
    form: "Form 8-K (Item 1.05)"
    accession_number: "0001193125-26-049812"
    filing_date: "YYYY-MM-DD"
    url: "https://www.sec.gov/Archives/edgar/data/1193125/000119312526049812/0001193125-26-049812-index.htm"
    description: "Item 1.05 Material Cybersecurity Incident disclosure filed with the SEC."
first_seen: "YYYY-MM-DD"
last_updated: "YYYY-MM-DD"
summary: "1-2 sentence high-signal summary of the event."
tags:
  - "regulatory"
  - "sec-8k"
  - "healthcare"
---

## Summary

1-2 sentence factual summary grounded directly in primary sources.

## Regulatory Filings

- **SEC:** [Form 8-K (Item 1.05)](https://www.sec.gov/Archives/edgar/data/1193125/000119312526049812/0001193125-26-049812-index.htm) (YYYY-MM-DD)

## Timeline

### YYYY-MM-DD HH:MM UTC
- **Event:** Exact description of the verified milestone.
- **Verification:** CONFIRMED BY REGULATOR # or CONFIRMED BY TARGET, INDEPENDENT VERIFICATION, UNVERIFIED CLAIM, REFUTED
- **Source:** [Primary Source Title](https://example.com/source)
```

---

## 6. Agent Architecture & Coding Standards

To ensure operational resilience, CI/CD predictability, and security across autonomous agent runs, all scripts, configurations, and workflows must strictly adhere to the following architecture standards:

### I. Workflow Architecture & Script Modularity
* **Zero Inline Scripts in Workflows:** GitHub Actions workflows must reference external scripts (e.g. in `.github/scripts/` or `npm run ...`) rather than embedding inline multi-line bash or shell logic.
* **Single Responsibility & Cohesive Modules:** Each script in `.github/scripts/` must fulfill a focused operational domain. Common operational utilities must be unified into cohesive modules with clear CLI arguments (e.g. `git_ingest_publisher.py --sync`, `--check-changes`, `--publish`) rather than sprawling into one-off micro-scripts.
* **Standardized Script Architecture:** All Python scripts in `.github/scripts/` must implement:
  1. **Header & Docstring:** Declare `Operational Purpose:`, `Required Environment Variables:`, `Outputs:`, and `JSON Artifact Dependencies:`.
  2. **Imports:** Standard Library -> Third-party -> Typing.
  3. **Configuration Loader:** Dedicated `ConfigLoader` class loading strictly from `.github/artifacts/` with fail-fast validation.
  4. **Domain Logic:** Modular, type-annotated functions with explicit error handling.
  5. **Standardized Process Entrypoint:** `if __name__ == "__main__":` with clean exit codes (`0`: Success, `1`: Error, `2`: Quota exhaustion/pipeline retry).

### II. Configuration Artifacts & Zero Hardcoding
* **No Hardcoded Values:** Scripts must never hardcode configuration values, timeouts, thresholds, model names, prompt paths, branch names, or API endpoints in script source.
* **Versioned JSON Artifacts:** All configuration must be loaded from JSON artifacts in `.github/artifacts/` (`workflow-config.json`, `ai-models.json`, `incident-categories.json`).
* **Self-Documenting Schemas:** Artifacts must declare `_comment` attributes explaining operational rationale, explicit units (`_seconds`, `_mb`, `_days`, `_limit`), and POSIX path conventions (`/`).

### III. Standalone AI Prompts & Instruction Sets
* **No Inline Prompts:** AI calls must never define prompt strings inline within application source code.
* **Standalone Markdown Prompts:** All instruction sets reside in `.github/ai-prompts/*.md` adhering to the standardized prompt structure:
  1. `# AI Instruction Set for <Task Name>`
  2. `## Purpose`
  3. `## Goals`
  4. `## Instructions` / `## Extraction Instructions` / `## Conversion Instructions`
  5. `## Verification and Quality Assurance`
  6. **Runtime Sentinel:** Horizontal rule `---` followed by a terminal context delimiter.

### IV. Programmatic-First Efficiency, Judicial AI Quotas & Persistent Caching
* **Programmatic First (Minimize AI API Calls):** Always solve tasks deterministically in code (parsing, normalization, deduplication, validation, filtering, and schema updates) before invoking an AI model. Never burn LLM calls on work that regex, token matching, structured parsers, or static rules can perform reliably and for free.
* **Efficient Model Selection & Targeted Calls:** When AI genuinely adds value (e.g., concise factual summarization, sector/type classification, or selective Search Grounding for unknown official domains), route to the smallest sufficient model (`gemini-3.5-flash-lite` for structured metadata with `responseSchema` and `thinking_budget: 0`), reserving larger models strictly for complex multi-source extraction.
* **Persistent SHA-256 Caching:** To prevent quota exhaustion and duplicate processing, all AI calls must be queried against a persistent disk cache (`.cache/ai-cache.json`). Identical raw articles, prompts, or organization domain lookups must never be sent to the API more than once.
* **Task-Based Routing, Fast-Fail & Telemetry:** Operations route via `.github/artifacts/ai-models.json` with bounded backoff on HTTP 429 (`RESOURCE_EXHAUSTED`), fast-fail on non-retryable client errors (`400`/`404`), and concise per-model status diagnostics written to `$GITHUB_STEP_SUMMARY` so quota or configuration issues are never silent.
* **Deterministic Fallback & Header Auth:** Pass `GEMINI_API_KEY` via the `x-goog-api-key` header (never URL query strings). Use selective Gemini Google Search Grounding instead of the deprecated Google Custom Search API. When `GEMINI_API_KEY` is absent, scripts execute graceful deterministic fallback without halting the build.

### V. Regulatory Invariance Standard
* **Regulatory Truth Invariance:** Material statutory filings (SEC Form 8-K Item 1.05, State AG breach portal disclosures, HHS OCR disclosures) are legal ground truths. They must be parsed deterministically and **NEVER** modified, overridden, or synthesized by AI models.

### VI. Production Dynamic Telemetry & Zero Hardcoded UI Values
* **Zero Hardcoded Metrics:** No static counts, operational metrics, dates, or feed totals in templates, HTML strings, or client scripts. Every metric on the website (e.g. total indexed incidents, active 90-day count, confirmed disclosures, active monitored feeds count, pipeline status, and rolling velocity timeline) must be computed dynamically at build/runtime from authoritative configuration artifacts (`sources/feeds.json`, `sources/pipeline-status.json`) and flat files in `incidents/`.
* **Automated Ingestion Feed Reconciliation:** When new feeds or regulatory endpoints are registered in `sources/feeds.json`, continuous ingestion workflows and static site generation must auto-reconcile and dynamically register them into `sources/pipeline-status.json` and the website telemetry tables without requiring code modifications or manual duplication.
* **Rolling Dynamic Timelines:** Historical velocity and trend timelines must never use hardcoded date arrays. They must be generated dynamically from active dataset timestamps across rolling multi-month windows.
* **5-Tier Bidirectional Telemetry Support:** The entire 5-tier status progression (`CONFIRMED`, `ACKNOWLEDGED`, `DEVELOPING`, `EMERGING`, `REFUTED`) must have end-to-end support across HTML templates, Stream Tabs, Granular Filter Pills, Drawer Selectors, and semantic CSS tokens.

### VII. Signal-First & Zero-Boilerplate Dossiers (v2)
* **Fact-Only Dossier Standard:** Every incident dossier must contain only verifiable facts: `## Summary`, optional `## Regulatory Filings` (when statutory filings exist), and `## Timeline`. Generic template filler prose is strictly prohibited and enforced by the anti-boilerplate gate in `scripts/validate.js`.
* **Event-Scoped Identity:** Ingestion must use headline-only entity matching with a strict blocklist and a **45-day event window** (`findExistingIncidentFilePath()`) to prevent unrelated future news from accumulating inside legacy dossiers.
* **No Low-Signal Firehoses:** Uncorroborated `ransomware.live` claims, pure CVE/Patch Tuesday/KEV advisories, and uncorroborated State AG notices under `1,000` records must not create new incidents.
* **Authoritative Disentanglement:** Non-statutory agencies and vendor advisories must never be conflated with statutory regulatory filings. Statutory `regulatory_filings` are strictly reserved for legal filings submitted to regulatory bodies (SEC, State AGs, HHS OCR, UK ICO).

### VIII. Steady-State Autonomous Publishing & Traceability
* **Direct Continuous Publishing:** In steady-state operation, automated ingestion workflows commit and push verified updates directly to `main` without PR approval bottlenecks (`git_automation.publish_mode: "direct"`), triggering immediate production deployment via `deploy.yml`.
* **Actionable Step Summaries:** Workflows must write rich markdown execution summaries, audit statistics, and modified dossier tables to `$GITHUB_STEP_SUMMARY`.
* **Fail-Safe Error Reporting:** In the event of validation, build, or link reachability failures, the pipeline halts without corrupting `main`, emitting actionable diagnostic remediation guidance directly to `$GITHUB_STEP_SUMMARY`.
* **Autonomous Pipeline Health & Run Monitoring:** Autonomous agents and developers must proactively monitor continuous ingestion and deployment workflow runs (`gh run list`). When pipeline failures or regressions are detected, agents must methodically trace the failure logs, resolve upstream or downstream errors, and restore continuous delivery health.

---

## 7. Agent Working Guidelines & Invariants

When contributing to or modifying this codebase, all autonomous agents and human developers MUST adhere to the following rules:

1. **Strict Review Before Commit**:
   * **NEVER** automatically commit or push code to GitHub without explicit review and approval from the repository owner.
   * Always present file diffs and summaries of changes for review prior to staging or committing.

2. **Zero Dependency Bloat**:
   * Do not introduce heavy frontend frameworks (React, Vue, Tailwind, Angular, etc.) into the static client.
   * Keep runtime zero-dependency; use standard Vanilla CSS and Vanilla JS for frontend behavior.
   * Limit build dependencies to minimal, well-maintained tools (`yaml`, `marked`).

3. **Validate Builds & Schema Compliance Before Proposing**:
   * Always execute `npm test` and `npm run build` after modifying scripts, styles, workflows, or incident files to verify zero schema violations, clean RSS feed generation, and valid output generation in `dist/`.

4. **Preserve Documentation Integrity**:
   * Maintain cross-references across `README.md`, `ARCHITECTURE.md`, and `AGENTS.md`.
   * Update schema descriptions if new frontmatter fields or milestone verification tiers are added.

5. **Security & Privacy First**:
   * In private development mode, ensure no private API tokens, keys, or sensitive unreleased data are exposed in public workflows or links.

6. **Zero Hardcoded Telemetry & Dynamic State Invariance**:
   * Treat the website as a live, production-grade telemetry dashboard—never leave test fixtures, hardcoded counts, or stubs in code.
   * Verify that all pipeline hero titles, feed counts, status badges, and quickstats reflect the actual runtime counts and feeds dynamically.

7. **Mobile & Cross-Device Telemetry Responsiveness**:
   * Ensure dense telemetry grids, tables, stream tabs, and filter drawers gracefully wrap and adapt across mobile phone and desktop viewports without horizontal clipping or broken elements.

8. **Mandatory Workflow Run Review & Proactive Failure Remediation**:
   * **Review Runs on Every Modification:** Every time a modification, bugfix, or enhancement is made to the repository, the agent MUST review recent GitHub Actions workflow runs (`gh run list`) and inspect any failed runs (`gh run view <run-id> --log-failed`).
   * **Diagnose & Holistically Resolve Failures:** Determine if there are failures across recent runs (such as link reachability checks, schema validations, feed ingestion errors, CodeQL alerts, or deployment jobs), identify their root causes, and methodically implement fixes.
   * **Sustain Pipeline Health:** Holistically improve the codebase and workflow resilience to keep all CI/CD workflows green and robust, while strictly honoring all existing `AGENTS.md` architectural standards and human review requirements.

