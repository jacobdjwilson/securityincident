---
id: 2024-01-hewlett-packard-enterprise
target: Hewlett Packard Enterprise
domain: hpe.com
status: CONFIRMED
first_seen: 2024-01-19
last_updated: 2026-12-02
threat_actor: Midnight Blizzard (APT29)
industry: Technology
incident_type: Nation-State Cloud Intrusion
affected_records: null
compromised_data:
  - Cybersecurity Team Mailboxes
  - Executive Communications
  - Legal & Business Unit Records
regulatory_filings:
  - regulator: SEC
    form: Form 8-K Item 1.05
    accession_number: 0001645590-24-000009
    url: https://www.sec.gov/Archives/edgar/data/1645590/000164559024000009/0001645590-24-000009-index.htm
    filing_date: 2024-01-24
    description: >-
      Item 1.05Material Cybersecurity Incidents


      On December 12, 2023, Hewlett Packard Enterprise Company (the "Company,"
      "HPE," or "we") was notified that a suspected nation-state actor, believed
      to be the threat actor Midnight Blizzard, the state-sponsored actor also
      known as Cozy Bear, had gained unauthorized access to HPE's cloud-based
      email environment. The Company, with assistance from external
      cybersecurity experts, immediately activated our response process to
      investigate, contain, and remediate the incident, eradicating the
      activity. Based on our investigation, we now believe that the threat actor
      accessed and exfiltrated data beginning in May 2023 from a small
      percentage of HPE mailboxes belonging to individuals in our cybersecurity,
      go-to-market, business segments, and other functions.


      While our investigation of this incident and its scope remains ongoing,
      the Company now understands this incident is likely related to earlier
      activity by this threat actor, of which we were notified in June 2023,
      involving unauthorized access to and exfiltration of a limited number of
      SharePoint files as early as May 2023. Following the notice in June, we
      immediately investigated with the assistance of external cybersecurity
      experts and took containment and remediation measures intended to
      eradicate the activity. Upon undertaking such actions, we determined that
      such activity did not materially impact the Company. 


      We have notified and are cooperating with law enforcement and are also
      assessing our regulatory notification obligations, and we will make
      notifications as appropriate based on our investigation findings. As of
      the date of this filing, the incident has not had a material impact on the
      Company's operations, and the Company has not determined the incident is
      reasonably likely to materially impact the Company's financial condition
      or results of operations. 


      Forward-looking statements.


      This Form 8-K contains forward-looking statements within the meaning of
      the safe harbor provisions of the Private Securities Litigation Reform Act
      of 1995. Such statements involve risks, uncertainties, and assumptions. If
      the risks or uncertainties ever materialize or the assumptions prove
      incorrect, the results of Hewlett Packard Enterprise Company and its
      consolidated subsidiaries ("Hewlett Packard Enterprise") may differ
      materially from those expressed or implied by such forward-looking
      statements and assumptions. The words "believe," "expect," "anticipate,"
      "intend," "will," "may," and similar expressions are intended to identify
      such forward-looking statements. If the risks or uncertainties ever
      materialize or the assumptions prove incorrect, the results of Hewlett
      Packard Enterprise may differ materially from those expressed or implied
      by such forward-looking statements and assumptions. All statements other
      than statements of historical fact are statements that could be deemed
      forward-looking statements, including but not limited to any ongoing
      investigations, potential findings, or potential financial or operational
      impacts of the aforementioned incident. Risks, uncertainties and
      assumptions include those that are described in Hewlett Packard
      Enterprise's Annual Report on Form 10-K for the fiscal year ended October
      31, 2023, Quarterly Reports on Form 10-Q, Current Reports on Form 8-K, and
      that are otherwise described or updated from time to time in Hewlett
      Packard Enterprise's Securities and Exchange Commission reports. Hewlett
      Packard Enterprise assumes no obligation and does not intend to update
      these forward-looking statements, except as required by applicable law.
summary: Hewlett Packard Enterprise filed Form 8-K Item 1.05 disclosing that
  nation-state actor Midnight Blizzard compromised its cloud-based Office 365
  email environment.
tags:
  - regulatory
  - sec-8k
  - technology
  - nation-state
  - confirmed
  - threat-intel
  - developing
  - media-pickup
  - cve-2026-137285
cve_ids:
  - CVE-2026-137285
vendor_advisories:
  - publisher: Hewlett Packard Enterprise
    advisory_id: HPE Patches Two 10.0-Rated Flaws That Could Allow Full Appli
    title: HPE Patches Two 10.0-Rated Flaws That Could Allow Full Appliance Takeover
      and Data Access
    severity: Critical
    release_date: 2026-12-02
    cve_ids:
      - CVE-2026-137285
    url: https://thehackernews.com/2026/12/hpe-patches-two-100-rated-flaws-that.html
    description: "Hewlett Packard Enterprise (HPE) has shipped security updates for
      two maximum-severity security flaws in Networking Central On-Premises
      (COP) that, if successfully exploited, could allow an attacker to seize
      control of affected devices and access sensitive information. The
      vulnerabilities are listed below - CVE-2026-137285 (CVSS score: 10.0) - A
      hard-coded credentials vulnerability that"
---

## Incident Overview

Hewlett Packard Enterprise filed Form 8-K Item 1.05 disclosing that nation-state actor Midnight Blizzard compromised its cloud-based Office 365 email environment.

## Compromised Assets & Data Scope

- **Primary Data Classes:** Cybersecurity Team Mailboxes, Executive Communications, Legal & Business Unit Records.

## Statutory Disclosures & Compliance

- Statutory filing submitted to SEC (Form 8-K (Item 1.05)) under accession 0001645590-24-000009.

## Timeline

### 2024-01-19 16:30 UTC
- **Event:** HPE notified that nation-state actor Midnight Blizzard gained unauthorized access to Office 365 cloud email environment.
- **Verification:** CONFIRMED BY TARGET
- **Source:** [SEC EDGAR 8-K Item 1.05 Filing (hpe-20240119.htm)](https://www.sec.gov/Archives/edgar/data/1645590/000164559024000009/hpe-20240119.htm)

### 2024-01-24 16:00 UTC
- **Event:** SEC Form 8-K Item 1.05 Disclosure
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [SEC EDGAR 8-K Filing (0001645590-24-000009)](https://www.sec.gov/Archives/edgar/data/1645590/000164559024000009/0001645590-24-000009-index.htm)

### 2026-12-02 14:57 UTC
- **Event:** Press Coverage: HPE Patches Two 10.0-Rated Flaws That Could Allow Full Appliance Takeover and Data Access
- **Verification:** INDEPENDENT VERIFICATION
- **Source:** [The Hacker News Report](https://thehackernews.com/2026/12/hpe-patches-two-100-rated-flaws-that.html)
