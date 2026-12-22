---
id: 2024-01-microsoft-midnight-blizzard
target: Microsoft
domain: microsoft.com
status: CONFIRMED
first_seen: 2024-01-12
last_updated: 2024-03-08
threat_actor: Midnight Blizzard (APT29)
industry: Technology
incident_type: Nation-State Password Spray & Cloud Access
affected_records: null
compromised_data:
  - Senior Leadership Corporate Email Accounts
  - Cybersecurity Strategy Communications
  - Source Code Repositories
regulatory_filings:
  - regulator: U.S. Securities and Exchange Commission (SEC)
    form: Form 8-K Item 1.05 (Material Cybersecurity Incidents)
    accession_number: 0001193125-24-011295
    filing_date: 2024-01-19
    url: https://www.sec.gov/Archives/edgar/data/789019/000119312524011295/0001193125-24-011295-index.htm
    description: >-
      Item 1.05. Material Cybersecurity Incidents


      On January 12, 2024, Microsoft (the "Company" or "we") detected that
      beginning in late November 2023, a nation-state associated threat actor
      had gained access to and exfiltrated information from a very small
      percentage of employee email accounts including members of our senior
      leadership team and employees in our cybersecurity, legal, and other
      functions, on the basis of preliminary analysis. We were able to remove
      the threat actor's access to the email accounts on or about January 13,
      2024. We are examining the information accessed to determine the impact of
      the incident. We also continue to investigate the extent of the incident.
      We have notified and are working with law enforcement. We are also
      notifying relevant regulatory authorities with respect to unauthorized
      access to personal information. As of the date of this filing, the
      incident has not had a material impact on the Company's operations. The
      Company has not yet determined whether the incident is reasonably likely
      to materially impact the Company's financial condition or results of
      operations.


      This Form 8-K contains forward-looking statements, which are any
      predictions, projections or other statements about future events based on
      current expectations and assumptions that are subject to risks and
      uncertainties, which are described in our filings with the Securities and
      Exchange Commission. Forward-looking statements speak only as of the date
      they are made. Readers are cautioned not to put undue reliance on
      forward-looking statements, and the Company undertakes no duty to update
      any forward-looking statement to conform the statement to actual results
      or changes in the Company's expectations.
  - regulator: SEC
    form: Form 8-K Item 1.05
    accession_number: 0001193125-24-062997
    url: https://www.sec.gov/Archives/edgar/data/789019/000119312524062997/0001193125-24-062997-index.htm
    filing_date: 2024-03-08
    description: >-
      Item 1.05.

      Material Cybersecurity Incidents


      As disclosed in the Original Filing, the Company detected that beginning
      in late November 2023, a nation-state threat actor had gained access to
      and exfiltrated information from a very small percentage of employee email
      accounts including members of our senior leadership team and employees in
      our cybersecurity, legal, and other functions. Since the date of the
      Original Filing, the Company has determined that the threat actor used and
      continues to use information it obtained to gain, or attempt to gain,
      unauthorized access to some of the Company's source code repositories and
      internal systems. The threat actor's ongoing attack is characterized by a
      sustained, significant commitment of the threat actor's resources,
      coordination, and focus. Our active investigations of the threat actor's
      activities are ongoing, findings of our investigations will continue to
      evolve, and further unauthorized access may occur.


      We have increased our security investments, cross-enterprise coordination
      and mobilization, and have enhanced our ability to defend ourselves and
      secure and harden our environment against this advanced persistent threat.
      We continue to coordinate with federal law enforcement with respect to its
      ongoing investigation of the threat actor and the incident.


      As of the date of this filing, the incident has not had a material impact
      on the Company's operations. The Company has not yet determined that the
      incident is reasonably likely to materially impact the Company's financial
      condition or results of operations.


      This Form 8-K contains forward-looking statements, which are any
      predictions, projections or other statements about future events based on
      current expectations and assumptions that are subject to risks and
      uncertainties, which are described in our filings with the SEC.
      Forward-looking statements speak only as of the date they are made.
      Readers are cautioned not to put undue reliance on forward-looking
      statements, and the Company undertakes no duty to update any
      forward-looking statement to conform the statement to actual results or
      changes in the Company's expectations.
vendor_advisories:
  - publisher: Microsoft Security Response Center (MSRC)
    advisory_id: MSRC Incident Advisory
    title: Microsoft Actions Following Attack by Nation-State Actor Midnight Blizzard
    severity: Critical
    release_date: 2024-01-19
    url: https://msrc.microsoft.com/blog/2024/01/microsoft-actions-following-attack-by-nation-state-actor-midnight-blizzard/
    description: Official Microsoft Security Response Center disclosure detailing
      password spray operations by Nobelium / Midnight Blizzard against
      non-production legacy test tenants, privilege granting to malicious OAuth
      applications, and access to corporate email accounts.
summary: Microsoft disclosed via SEC Form 8-K Item 1.05 that nation-state actor
  Midnight Blizzard accessed senior leadership email accounts and attempted to
  access source code repositories.
tags:
  - regulatory
  - sec-8k
  - nation-state
  - apt29
  - confirmed
  - investigative
  - acknowledged
---

## Summary

Microsoft disclosed via SEC Form 8-K Item 1.05 that nation-state actor Midnight Blizzard accessed senior leadership email accounts and attempted to access source code repositories.

## Regulatory Filings

- **U.S. Securities and Exchange Commission (SEC):** [Form 8-K Item 1.05 (Material Cybersecurity Incidents)](https://www.sec.gov/Archives/edgar/data/789019/000119312524011295/0001193125-24-011295-index.htm) (2024-01-19)
- **SEC:** [Form 8-K Item 1.05](https://www.sec.gov/Archives/edgar/data/789019/000119312524062997/0001193125-24-062997-index.htm) (2024-03-08)

## Timeline

### 2024-03-08 17:00 UTC
- **Event:** Microsoft Form 8-K update discloses threat actor used exfiltrated email secrets to gain unauthorized access to internal source code repositories.
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [SEC EDGAR 8-K Item 1.05 Update (Adsh 0001193125-24-062997)](https://www.sec.gov/Archives/edgar/data/789019/000119312524062997/0001193125-24-062997-index.htm)

### 2024-01-19 21:00 UTC
- **Event:** Microsoft files Form 8-K Item 1.05 detailing Midnight Blizzard intrusion into senior executive email accounts and cybersecurity staff communications.
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [SEC EDGAR 8-K Item 1.05 (Adsh 0001193125-24-011295)](https://www.sec.gov/Archives/edgar/data/789019/000119312524011295/0001193125-24-011295-index.htm)

### 2024-01-12 18:00 UTC
- **Event:** Microsoft security team detects Russian state-sponsored threat actor Midnight Blizzard accessing corporate email systems via legacy OAuth tenant test account.
- **Verification:** CONFIRMED BY TARGET
- **Source:** [Microsoft Security Response Center (MSRC) Advisory](https://msrc.microsoft.com/blog/2024/01/microsoft-actions-following-attack-by-nation-state-actor-midnight-blizzard/)
