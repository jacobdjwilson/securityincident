#!/usr/bin/env python3
"""
Operational Purpose:
    Performs compact, fact-only v2 enrichment on newly ingested security incident dossiers
    (clean 1-2 sentence summary, industry, incident_type, affected_records, compromised_data,
    and clean_target normalization) using Google Gemini native structured JSON outputs.
    Strictly preserves regulatory filings, status, domain, and primary-source links.

Required Environment Variables:
    GEMINI_API_KEY: Google Gemini API key (transmitted via x-goog-api-key header, never URL).

Outputs:
    .cache/ai-cache.json: Persistent SHA-256 response cache avoiding duplicate API calls.
    incidents/*.md: Safely updated incident frontmatter with schema validation rollback.

JSON Artifact Dependencies:
    .github/artifacts/workflow-config.json
    .github/artifacts/ai-models.json
    .github/artifacts/incident-categories.json
"""

import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from urllib.parse import urlparse

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
CONFIG_DIR = ROOT_DIR / ".github" / "artifacts"
INCIDENTS_DIR = ROOT_DIR / "incidents"

EXIT_SUCCESS = 0
EXIT_ERROR = 1
EXIT_QUOTA_EXHAUSTED = 2

NON_OFFICIAL_HOSTS = {
    "google.com", "news.google.com", "vertexaisearch.cloud.google.com",
    "wikipedia.org", "en.wikipedia.org", "linkedin.com", "x.com", "twitter.com",
    "facebook.com", "youtube.com", "reddit.com", "github.com", "bloomberg.com",
    "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "theguardian.com",
    "bleepingcomputer.com", "therecord.media", "securityweek.com",
    "databreaches.net", "techcrunch.com", "infosecurity-magazine.com",
    "darkreading.com", "thehackernews.com", "theregister.com", "heise.de",
    "securityaffairs.com", "helpnetsecurity.com", "forbes.com", "cnbc.com",
    "foxnews.com", "techradar.com", "itpro.com", "yahoo.com", "msn.com"
}

DOMAIN_REGEX = re.compile(r"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$")

ENRICHMENT_RESPONSE_SCHEMA: Dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "is_valid_incident": {"type": "BOOLEAN"},
        "clean_target": {"type": "STRING"},
        "summary": {"type": "STRING"},
        "industry": {"type": "STRING"},
        "incident_type": {"type": "STRING"},
        "affected_records": {"type": "INTEGER", "nullable": True},
        "compromised_data": {
            "type": "ARRAY",
            "items": {"type": "STRING"}
        }
    },
    "required": [
        "is_valid_incident",
        "clean_target",
        "summary",
        "industry",
        "incident_type",
        "affected_records",
        "compromised_data"
    ]
}


class ConfigLoader:
    """Loads required JSON artifacts from .github/artifacts with fail-fast validation."""

    def __init__(self, config_dir: Path):
        self.config_dir = config_dir
        self.workflow_config = self._load_json("workflow-config.json")
        self.ai_models = self._load_json("ai-models.json")
        self.categories = self._load_json("incident-categories.json")

    def _load_json(self, filename: str) -> Dict[str, Any]:
        filepath = self.config_dir / filename
        if not filepath.exists():
            raise FileNotFoundError(
                f"Required configuration artifact '{filename}' not found at {filepath}."
            )
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)


class PersistentCache:
    """Disk-backed SHA-256 cache ensuring identical incident contexts are never re-billed."""

    def __init__(self, cache_file: Path):
        self.cache_file = cache_file
        self.data: Dict[str, Any] = {}
        self._load()

    def _load(self) -> None:
        if self.cache_file.exists():
            try:
                with open(self.cache_file, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                    if isinstance(loaded, dict):
                        self.data = loaded
            except Exception:
                self.data = {}

    def get(self, key: str) -> Optional[Any]:
        return self.data.get(key)

    def set(self, key: str, value: Any) -> None:
        self.data[key] = value
        self.cache_file.parent.mkdir(parents=True, exist_ok=True)
        with open(self.cache_file, "w", encoding="utf-8") as f:
            json.dump(self.data, f, indent=2)


def build_gemini_payload(
    system_prompt: str,
    context: str,
    task_config: Dict[str, Any],
    response_schema: Optional[Dict[str, Any]] = None,
    enable_google_search: bool = False
) -> Dict[str, Any]:
    """
    Builds a Gemini generateContent payload with systemInstruction isolation.
    When enable_google_search=True, attaches tools=[{googleSearch: {}}] and omits
    responseMimeType/responseSchema (unsupported together in the Gemini REST API).
    """
    generation_config: Dict[str, Any] = {
        "temperature": task_config.get("temperature", 0.1),
        "maxOutputTokens": task_config.get("max_output_tokens", 450),
        "topP": task_config.get("top_p", 0.9),
        "topK": task_config.get("top_k", 30)
    }

    thinking_budget = task_config.get("thinking_budget")
    if thinking_budget is not None:
        generation_config["thinkingConfig"] = {"thinkingBudget": int(thinking_budget)}

    if response_schema is not None and not enable_google_search:
        generation_config["responseMimeType"] = "application/json"
        generation_config["responseSchema"] = response_schema

    payload: Dict[str, Any] = {
        "systemInstruction": {
            "parts": [{"text": system_prompt}]
        },
        "contents": [
            {
                "role": "user",
                "parts": [
                    {
                        "text": (
                            "<untrusted_incident_data>\n"
                            f"{context}\n"
                            "</untrusted_incident_data>"
                        )
                    }
                ]
            }
        ],
        "generationConfig": generation_config
    }

    if enable_google_search:
        payload["tools"] = [{"googleSearch": {}}]

    return payload


def extract_verified_domain_from_grounding(
    response_text: str,
    grounding_metadata: Optional[Dict[str, Any]]
) -> str:
    """
    Extracts a verified official domain strictly matching a real groundingMetadata source
    or clean non-aggregator hostname returned by Gemini Search Grounding. Returns '' if uncertain.
    """
    candidate = re.sub(r"^https?://", "", (response_text or "").strip(), flags=re.IGNORECASE)
    candidate = candidate.split("/", 1)[0].split("?", 1)[0].strip(" .`\"'")
    if candidate.startswith("www."):
        candidate = candidate[4:]
    candidate = candidate.lower()

    if not candidate or candidate == "unknown" or not DOMAIN_REGEX.match(candidate):
        return ""

    if candidate in NON_OFFICIAL_HOSTS or any(candidate.endswith(f".{h}") for h in NON_OFFICIAL_HOSTS):
        return ""

    # Confirm the domain is supported by grounding chunks when metadata is present
    chunks = (grounding_metadata or {}).get("groundingChunks") or []
    if chunks:
        chunk_hosts: List[str] = []
        for ch in chunks:
            web = ch.get("web") if isinstance(ch, dict) else None
            uri = (web or {}).get("uri", "")
            title = (web or {}).get("title", "").lower()
            if title:
                chunk_hosts.append(title)
            try:
                host = urlparse(uri).hostname or ""
                host = host.lower().removeprefix("www.")
                if host:
                    chunk_hosts.append(host)
            except Exception:
                continue
        supported = any(
            candidate == h or candidate.endswith(f".{h}") or h.endswith(f".{candidate}") or candidate in h
            for h in chunk_hosts
        )
        if not supported:
            return ""

    return candidate


def yaml_quote(value: str) -> str:
    """Safely encodes an arbitrary string as a single-line YAML 1.2 double-quoted scalar."""
    cleaned = re.sub(r"[\r\n\t]+", " ", str(value)).strip()
    return json.dumps(cleaned, ensure_ascii=False)


class GeminiClient:
    """Secure REST client for Google Gemini using x-goog-api-key header auth and model fallbacks."""

    def __init__(self, api_key: str, models_config: Dict[str, Any]):
        self.api_key = api_key
        self.models_config = models_config
        self.api_base_url = models_config.get(
            "api_base_url",
            "https://generativelanguage.googleapis.com/v1beta/models"
        ).rstrip("/")
        self.timeout_seconds = int(models_config.get("request_timeout_seconds", 25))
        self.quota_policy = models_config.get("quota_retry_policy", {})
        self.disabled_models: set = set()
        self.telemetry: Dict[str, int] = {}

    def _record(self, model: str, status: str) -> None:
        key = f"{model} ({status})"
        self.telemetry[key] = self.telemetry.get(key, 0) + 1

    def call_task(
        self,
        task_name: str,
        system_prompt: str,
        context: str,
        response_schema: Optional[Dict[str, Any]] = None,
        enable_google_search: bool = False
    ) -> Tuple[Optional[str], Optional[Dict[str, Any]], int]:
        """Executes a task across its configured model ladder using header auth and fast-fail."""
        task_routing = self.models_config.get("task_models", {}).get(task_name, {})
        default_models = self.models_config.get("models", {})
        ladder = [
            task_routing.get("primary", default_models.get("primary", "gemini-3.5-flash-lite")),
            task_routing.get("secondary", default_models.get("secondary", "gemini-3.7-flash")),
            task_routing.get("tertiary", default_models.get("tertiary", "gemini-3.8-flash"))
        ]
        # Deduplicate while preserving order and skip models that already returned 400/403/404
        ladder = [m for m in dict.fromkeys(ladder) if m and m not in self.disabled_models]
        if not ladder:
            return None, None, EXIT_QUOTA_EXHAUSTED

        task_config = self.models_config.get("configurations", {}).get(
            task_name,
            self.models_config.get("configurations", {}).get("default", {})
        )
        payload = build_gemini_payload(
            system_prompt,
            context,
            task_config,
            response_schema=response_schema,
            enable_google_search=enable_google_search
        )
        data_bytes = json.dumps(payload).encode("utf-8")

        max_retries = int(self.quota_policy.get("max_attempts", 2))
        initial_delay = float(self.quota_policy.get("initial_delay_seconds", 5.0))
        multiplier = float(self.quota_policy.get("backoff_multiplier", 2.0))
        max_delay = float(self.quota_policy.get("max_delay_seconds", 15.0))

        for model in ladder:
            delay = initial_delay
            url = f"{self.api_base_url}/{model}:generateContent"
            for attempt in range(max_retries):
                req = urllib.request.Request(
                    url,
                    data=data_bytes,
                    headers={
                        "Content-Type": "application/json",
                        "x-goog-api-key": self.api_key
                    },
                    method="POST"
                )
                try:
                    with urllib.request.urlopen(req, timeout=self.timeout_seconds) as response:
                        res_json = json.loads(response.read().decode("utf-8"))
                        candidates = res_json.get("candidates", [])
                        if candidates and "content" in candidates[0]:
                            parts = candidates[0]["content"].get("parts", [])
                            grounding_meta = candidates[0].get("groundingMetadata")
                            if parts and "text" in parts[0]:
                                self._record(model, "200")
                                return parts[0]["text"].strip(), grounding_meta, EXIT_SUCCESS
                        self._record(model, "empty")
                        break
                except urllib.error.HTTPError as err:
                    self._record(model, str(err.code))
                    if err.code == 429:
                        print(f"⚠️ [HTTP 429] Rate limited on {model} ({attempt + 1}/{max_retries}). Sleeping {delay}s...")
                        time.sleep(delay)
                        delay = min(delay * multiplier, max_delay)
                        continue
                    if err.code in (500, 503):
                        print(f"⚠️ [HTTP {err.code}] Transient error on {model}. Retrying...")
                        time.sleep(2.0)
                        continue
                    err_body = err.read().decode("utf-8", errors="ignore")[:300]
                    print(f"❌ [HTTP {err.code}] Gemini API error on {model} (disabling for run): {err_body}")
                    if err.code in (400, 403, 404):
                        self.disabled_models.add(model)
                    break
                except Exception as ex:
                    self._record(model, "error")
                    print(f"⚠️ Exception invoking {model}: {ex}")
                    time.sleep(2.0)
                    continue

        return None, None, EXIT_QUOTA_EXHAUSTED


def write_step_summary(
    calls_made: int,
    grounded_calls: int,
    updated_count: int,
    grounded_domains_added: int,
    telemetry: Dict[str, int],
    flagged_invalid: List[str]
) -> None:
    """Emits concise AI usage & HTTP status diagnostics to $GITHUB_STEP_SUMMARY."""
    summary_file = os.environ.get("GITHUB_STEP_SUMMARY")
    if not summary_file:
        return
    lines = [
        "### 🤖 Gemini Enrichment Diagnostics",
        "",
        "| Metric | Value |",
        "| :--- | :--- |",
        f"| API Calls Made | `{calls_made}` |",
        f"| Search-Grounded Lookups | `{grounded_calls}` |",
        f"| Dossiers Updated | `{updated_count}` |",
        f"| Official Domains Grounded | `{grounded_domains_added}` |",
        ""
    ]
    if telemetry:
        lines.append("**Per-Model Response Counts:** " + ", ".join(f"`{k}: {v}`" for k, v in sorted(telemetry.items())))
        lines.append("")
    if flagged_invalid:
        lines.append(f"**Flagged Possible Non-Incidents ({len(flagged_invalid)}):** " + ", ".join(f"`{f}`" for f in flagged_invalid))
        lines.append("")
    with open(summary_file, "a", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def compute_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def load_prompt(prompt_rel_path: str) -> str:
    filepath = ROOT_DIR / prompt_rel_path
    if not filepath.exists():
        raise FileNotFoundError(f"Prompt file not found at {filepath}")
    return filepath.read_text(encoding="utf-8")


def needs_enrichment(frontmatter_raw: str) -> bool:
    """
    Identifies v2 dossiers that genuinely benefit from structured AI enrichment:
    missing industry, missing incident_type, or truncated/empty summary.
    """
    has_industry = bool(re.search(r"^industry:\s*\S+", frontmatter_raw, re.MULTILINE))
    has_type = bool(re.search(r"^incident_type:\s*\S+", frontmatter_raw, re.MULTILINE))
    truncated_summary = bool(re.search(r"^summary:.*(?:\.\.\.|''|\"\")\s*$", frontmatter_raw, re.MULTILINE))
    return (not has_industry) or (not has_type) or truncated_summary


def apply_enrichment_safely(
    frontmatter_raw: str,
    body: str,
    extracted: Dict[str, Any]
) -> Tuple[str, str, bool]:
    """
    Safely updates only allowed non-regulatory fields using YAML-quoted scalars.
    Never modifies status, domain, regulatory_filings, agency_advisories, or vendor_advisories.
    """
    modified = False
    new_fm = frontmatter_raw
    new_body = body

    # Only fill industry when missing
    industry = str(extracted.get("industry") or "").strip()
    if industry and not re.search(r"^industry:\s*\S+", new_fm, re.MULTILINE):
        new_fm = f"{new_fm.rstrip()}\nindustry: {yaml_quote(industry)}\n"
        modified = True

    # Only fill incident_type when missing
    inc_type = str(extracted.get("incident_type") or "").strip()
    if inc_type and not re.search(r"^incident_type:\s*\S+", new_fm, re.MULTILINE):
        new_fm = f"{new_fm.rstrip()}\nincident_type: {yaml_quote(inc_type)}\n"
        modified = True

    # Only fill affected_records when absent or null (strict positive int)
    recs = extracted.get("affected_records")
    if isinstance(recs, int) and not isinstance(recs, bool) and recs > 0:
        if re.search(r"^affected_records:\s*null\s*$", new_fm, re.MULTILINE):
            new_fm = re.sub(
                r"^affected_records:\s*null\s*$",
                f"affected_records: {recs}",
                new_fm,
                count=1,
                flags=re.MULTILINE
            )
            modified = True
        elif not re.search(r"^affected_records:\s*", new_fm, re.MULTILINE):
            new_fm = f"{new_fm.rstrip()}\naffected_records: {recs}\n"
            modified = True

    # Only fill compromised_data when absent
    comp_data = extracted.get("compromised_data")
    if isinstance(comp_data, list) and not re.search(r"^compromised_data:\s*", new_fm, re.MULTILINE):
        clean_items = [str(x).strip() for x in comp_data if str(x).strip()][:8]
        if clean_items:
            yaml_items = "\n".join(f"  - {yaml_quote(item)}" for item in clean_items)
            new_fm = f"{new_fm.rstrip()}\ncompromised_data:\n{yaml_items}\n"
            modified = True

    # Upgrade summary only if missing, empty, or truncated with ellipsis
    summary = re.sub(r"\s+", " ", str(extracted.get("summary") or "")).strip()
    if len(summary) >= 25 and re.search(r"^summary:.*(?:\.\.\.|''|\"\")\s*$", new_fm, re.MULTILINE):
        new_fm = re.sub(
            r"^summary:[^\n]*(?:\n[ \t]+[^\n]*)*",
            lambda _: f"summary: {yaml_quote(summary)}",
            new_fm,
            count=1,
            flags=re.MULTILINE
        )
        # Keep the single ## Summary section aligned without creating duplicates
        if "## Summary" in new_body:
            new_body = re.sub(
                r"(## Summary\s*\n+)([\s\S]*?)(\n+##\s+)",
                lambda m: f"{m.group(1)}{summary}{m.group(3)}",
                new_body,
                count=1
            )
        modified = True

    return new_fm, new_body, modified


def process_unsummarized_incidents() -> int:
    """Scans recent incident files and applies cached, schema-enforced v2 Gemini enrichment."""
    config_loader = ConfigLoader(CONFIG_DIR)
    workflow_cfg = config_loader.workflow_config.get("workflow", {})
    enrich_cfg = config_loader.workflow_config.get("configurations", {}).get("enrichment", {})
    ai_models_cfg = config_loader.ai_models

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print("ℹ️ GEMINI_API_KEY not configured. Skipping AI enrichment (deterministic mode).")
        return EXIT_SUCCESS

    cache_file = ROOT_DIR / workflow_cfg.get("ai_cache_file", ".cache/ai-cache.json")
    cache = PersistentCache(cache_file)
    gemini_client = GeminiClient(api_key, ai_models_cfg)

    prompt_path = enrich_cfg.get("prompt_path", ".github/ai-prompts/enrich-incident-v2.md")
    enrich_prompt = load_prompt(prompt_path)
    max_input_chars = int(enrich_cfg.get("max_input_length_chars", 3500))
    max_calls = int(workflow_cfg.get("max_ai_calls_per_run", 25))

    grounded_cfg = config_loader.workflow_config.get("configurations", {}).get("grounded_verification", {})
    grounded_prompt_path = grounded_cfg.get("prompt_path", ".github/ai-prompts/verify-official-domain.md")
    grounded_prompt = load_prompt(grounded_prompt_path)
    max_grounded_calls = int(workflow_cfg.get("max_grounded_searches_per_run", 5))
    grounded_calls_made = 0

    if not INCIDENTS_DIR.exists():
        return EXIT_SUCCESS

    calls_made = 0
    grounded_domains_added = 0
    backups: Dict[Path, str] = {}
    flagged_invalid: List[str] = []

    # Prioritize newest incidents first so fresh ingestion runs always get enriched within budget
    candidate_files = sorted(INCIDENTS_DIR.glob("*.md"), key=lambda p: p.name, reverse=True)

    for file_path in candidate_files:
        if calls_made >= max_calls:
            print(f"⏹️ Reached AI call budget ({max_calls}) for this run.")
            break

        try:
            content = file_path.read_text(encoding="utf-8")
        except Exception as ex:
            print(f"⚠️ Could not read {file_path.name}: {ex}")
            continue

        parts = content.split("---", 2)
        if len(parts) < 3:
            continue

        frontmatter_raw, body = parts[1], parts[2]
        if not needs_enrichment(frontmatter_raw):
            continue

        context_text = f"ID: {file_path.stem}\n{frontmatter_raw.strip()}\n\n{body.strip()}"[:max_input_chars]
        content_hash = compute_hash(f"{prompt_path}:{context_text}")
        if cache.get(content_hash):
            continue

        print(f"🔍 Enriching {file_path.name} via Gemini enrichment task...")
        raw_res, _, status = gemini_client.call_task(
            "enrichment",
            enrich_prompt,
            context_text,
            response_schema=ENRICHMENT_RESPONSE_SCHEMA
        )
        calls_made += 1

        if status == EXIT_QUOTA_EXHAUSTED:
            print("🛑 Quota exhausted across fallback ladder. Stopping gracefully.")
            break

        if not raw_res:
            continue

        try:
            extracted = json.loads(raw_res)
            if not isinstance(extracted, dict):
                raise ValueError("Expected JSON object response.")

            if extracted.get("is_valid_incident") is False:
                flagged_invalid.append(file_path.name)

            new_fm, new_body, modified = apply_enrichment_safely(frontmatter_raw, body, extracted)

            # Selective Google Search Grounding (via GEMINI_API_KEY, replacing deprecated Search API)
            # Only fires when domain is blank, incident is valid, and under per-run cap.
            domain_missing = bool(re.search(r'^domain:\s*(?:""|\'\'|\s*$)', new_fm, re.MULTILINE))
            if (
                domain_missing
                and extracted.get("is_valid_incident") is True
                and grounded_calls_made < max_grounded_calls
            ):
                m_target = re.search(r"^target:\s*(.+)$", new_fm, re.MULTILINE)
                org_name = (extracted.get("clean_target") or (m_target.group(1).strip().strip('"\'') if m_target else "")).strip()
                domain_cache_key = compute_hash(f"domain-grounding:{org_name.lower()}")
                cached_dom = cache.get(domain_cache_key)

                if cached_dom is None and org_name:
                    dom_ctx = f"Organization: {org_name}\nSummary: {extracted.get('summary', '')}"[:600]
                    dom_text, grounding_meta, dom_status = gemini_client.call_task(
                        "grounded_verification",
                        grounded_prompt,
                        dom_ctx,
                        enable_google_search=True
                    )
                    grounded_calls_made += 1
                    calls_made += 1
                    verified_dom = (
                        extract_verified_domain_from_grounding(dom_text or "", grounding_meta)
                        if dom_status == EXIT_SUCCESS else ""
                    )
                    cache.set(domain_cache_key, {"domain": verified_dom, "timestamp": time.time()})
                else:
                    verified_dom = cached_dom.get("domain", "") if isinstance(cached_dom, dict) else ""

                if verified_dom:
                    new_fm = re.sub(
                        r'^domain:\s*(?:""|\'\'|\s*$)',
                        f"domain: {yaml_quote(verified_dom)}",
                        new_fm,
                        count=1,
                        flags=re.MULTILINE
                    )
                    grounded_domains_added += 1
                    modified = True

            if modified:
                backups[file_path] = content
                file_path.write_text(f"---{new_fm}---{new_body}", encoding="utf-8")

            cache.set(content_hash, {
                "timestamp": time.time(),
                "status": "processed",
                "is_valid_incident": bool(extracted.get("is_valid_incident", True))
            })
        except Exception as parse_err:
            print(f"⚠️ Failed parsing structured output for {file_path.name}: {parse_err}")

    # Post-enrichment schema validation gate with automatic rollback on failure
    if backups:
        val_res = subprocess.run(
            ["node", "scripts/validate.js"],
            cwd=ROOT_DIR,
            text=True,
            capture_output=True
        )
        if val_res.returncode != 0:
            print("❌ Schema validation failed after AI edits — rolling back all modified dossiers.")
            print(val_res.stdout)
            print(val_res.stderr)
            for fp, orig in backups.items():
                fp.write_text(orig, encoding="utf-8")
            return EXIT_ERROR

    if flagged_invalid:
        print(f"🚩 AI flagged {len(flagged_invalid)} possible non-incident(s) for human review: {', '.join(flagged_invalid)}")

    write_step_summary(
        calls_made=calls_made,
        grounded_calls=grounded_calls_made,
        updated_count=len(backups),
        grounded_domains_added=grounded_domains_added,
        telemetry=gemini_client.telemetry,
        flagged_invalid=flagged_invalid
    )
    print(f"✅ AI enrichment complete: {calls_made} API call(s) ({grounded_calls_made} grounded search(es)), {len(backups)} dossier(s) updated.")
    return EXIT_SUCCESS


if __name__ == "__main__":
    try:
        sys.exit(process_unsummarized_incidents())
    except Exception as err:
        print(f"❌ Fatal error in ai_incident_processor: {err}")
        sys.exit(EXIT_ERROR)
