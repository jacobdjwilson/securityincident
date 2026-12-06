---
id: 2023-12-vf-corporation
target: VF Corporation
domain: vfc.com
status: CONFIRMED
first_seen: '2023-12-13'
last_updated: '2024-01-18'
threat_actor: ALPHV / BlackCat
industry: Retail & Consumer Goods
incident_type: Ransomware Extortion & Encryption
affected_records: 35500000
compromised_data:
  - Customer Personal Information
  - Order History Records
  - Account Contact Details
  - Order Records
  - Account Details
regulatory_filings:
  - regulator: U.S. Securities and Exchange Commission (SEC)
    form: Form 8-K Item 1.05 (Material Cybersecurity Incidents)
    accession_number: 0000950123-23-011228
    filing_date: '2023-12-18'
    url: >-
      https://www.sec.gov/Archives/edgar/data/103379/000095012323011228/0000950123-23-011228-index.htm
    description: >-
      Item 1.05 Material Cybersecurity Incident disclosure filed by V.F.
      Corporation reporting threat actor disruption of commercial operations,
      fulfillment systems, and exfiltration of personal consumer data.
summary: >-
  VF Corporation (parent of Vans, The North Face, and Timberland) filed Form 8-K
  Item 1.05 following an ALPHV ransomware attack compromising 35.5 million
  customer records.
tags:
  - regulatory
  - sec-8k
  - retail
  - ransomware
  - confirmed
---
## Incident Overview

VF Corporation (parent of Vans, The North Face, and Timberland) filed Form 8-K Item 1.05 following an ALPHV ransomware attack compromising 35.5 million customer records.

## Compromised Assets & Data Scope

- **Primary Data Classes:** Customer Personal Information, Order History Records, Account Contact Details.
- **Disclosed Affected Population:** Approximately 35,500,000 individuals or records.

## Statutory Disclosures & Compliance

- Statutory filing submitted to SEC (Form 8-K (Item 1.05)) under accession 0000950123-23-011228.

## Timeline

### 2023-12-13 19:00 UTC
- **Event:** Threat actor encrypts operational IT systems and exfiltrates corporate data from apparel conglomerate VF Corp.
- **Verification:** CONFIRMED BY TARGET
- **Source:** [VF Corporation Incident Briefing](https://www.vfc.com/news)

### 2023-12-18 17:30 UTC
- **Event:** VF Corp files Form 8-K Item 1.05 disclosing material disruption to retail logistics and e-commerce order processing.
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [SEC EDGAR 8-K Item 1.05 (Adsh 0000950123-23-011228)](https://www.sec.gov/Archives/edgar/data/103379/000095012323011228/0000950123-23-011228-index.htm)

### 2024-01-18 18:00 UTC
- **Event:** Form 8-K Item 1.05 update confirms 35.5 million individual customer records compromised during the intrusion.
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [SEC EDGAR 8-K Item 1.05 Update (Adsh 0001193125-24-010243)](https://www.sec.gov/Archives/edgar/data/103379/000119312524010243/0001193125-24-010243-index.htm)
