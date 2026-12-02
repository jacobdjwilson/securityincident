---
id: 2026-08-quantum-health
target: Quantum Health
domain: quantumhealth.com
status: CONFIRMED
first_seen: 2026-08-14
last_updated: 2026-12-01
threat_actor: Unknown / Unattributed
summary: Washington State Attorney General formal data breach disclosure notice
  filed by Quantum Health affecting 5909 residents.
tags:
  - regulatory
  - state-ag
  - washington
  - confirmed
  - california
  - investigative
  - developing
  - media-pickup
industry: Healthcare
incident_type: Network Intrusion & Data Exfiltration
affected_records: 15321
compromised_data:
  - Social Security Numbers (SSNs)
  - Protected Health Information (PHI)
  - Clinical & Diagnostic Records
regulatory_filings:
  - regulator: State of California Department of Justice
    form: SB-24 Data Breach Notice (sb24-628342)
    url: https://oag.ca.gov/ecrime/databreach/reports/sb24-628342
    description: Official statutory data breach notification submitted by Quantum
      Health to the California Department of Justice under California Civil Code
      § 1798.82 (SB-24), disclosing unauthorized access to personal identifiable
      information of California residents.
    accession_number: sb24-628342
  - regulator: Washington State Office of the Attorney General
    form: RCW 19.255 Data Breach Notice (BreachA42356)
    url: https://agportal-s3bucket.s3.amazonaws.com/databreach/BreachA42356.pdf
    description: Official statutory data breach notification submitted by Quantum
      Health to the Washington State Office of the Attorney General pursuant to
      RCW 19.255.010, disclosing unauthorized system access impacting residents.
    accession_number: BreachA42356
  - regulator: California Department of Justice
    form: SB-24 Data Breach Notice (sb24-628342)
    url: https://oag.ca.gov/ecrime/databreach/reports/sb24-628342
    filing_date: 2026-08-14
    description: Official statutory data breach notification submitted by Quantum
      Health to the California Department of Justice under California Civil Code
      § 1798.82 (SB-24), disclosing unauthorized access to personal identifiable
      information of California residents.
    accession_number: sb24-628342
  - regulator: Washington Attorney General
    form: RCW 19.255 Data Breach Notice (BreachA42356)
    accession_number: BreachA42356
    url: https://agportal-s3bucket.s3.amazonaws.com/databreach/BreachA42356.pdf
    filing_date: 2026-10-27
    description: Official statutory data breach notification submitted by Quantum
      Health to the Washington State Office of the Attorney General pursuant to
      RCW 19.255.010, disclosing unauthorized system access impacting 15,321
      residents.
---

## Incident Overview

The **Quantum Health** cybersecurity event represents a confirmed **Network Intrusion & Data Exfiltration** within the **Healthcare** sector, attributed to the **Unknown / Unattributed** cyber threat collective. Discovered through technical indicators and regulatory breach filings, the event resulted in unauthorized access to sensitive internal IT environments, with the exact population scope undergoing regulatory audit.

Initial forensics indicate that threat actors successfully circumvented boundary defenses, leading to anomalous data staging and unauthorized exfiltration of sensitive assets. Following discovery, incident response teams initiated containment procedures, isolated affected nodes, and engaged external digital forensics specialists.

## Compromised Assets & Data Scope

Forensic telemetry and statutory disclosure filings confirm exposure of the following sensitive asset categories:
- **Primary Data Classes:** Social Security Numbers (SSNs), Protected Health Information (PHI), Clinical & Diagnostic Records.
- **Infrastructure Impact:** Core operational servers and cloud databases subjected to unauthorized query and exfiltration.
- **Risk Assessment:** Compromised credentials and identity data carry heightened risk of secondary spearphishing, fraudulent identity claims, and unauthorized account access.

## Statutory Disclosures & Compliance

In adherence to statutory breach notification mandates, official filings have been registered with federal and state regulatory authorities to inform affected stakeholders and oversight bodies. Regulatory authorities continue to monitor post-incident technical remediation and audit controls.

## Timeline

### 2026-08-14 16:30 UTC
- **Event:** Washington State Attorney General Breach Notice (RCW 19.255)
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [Washington State Attorney General Breach Notice (RCW 19.255)](https://agportal-s3bucket.s3.amazonaws.com/databreach/BreachA42356.pdf)

### 2026-08-14 17:00 UTC
- **Event:** California Attorney General Data Breach Notice (SB-24)
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [California Attorney General Data Breach Notice (SB-24)](https://oag.ca.gov/ecrime/databreach/reports/sb24-628342)

### 2026-10-27 17:00 UTC
- **Event:** California Attorney General Data Breach Notice (SB-24)
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [California Attorney General Data Breach Notice (SB-24)](https://oag.ca.gov/ecrime/databreach/reports/sb24-631987)

### 2026-10-27 16:30 UTC
- **Event:** Washington State Attorney General Breach Notice (RCW 19.255)
- **Verification:** CONFIRMED BY REGULATOR
- **Source:** [Washington State Attorney General Breach Notice (RCW 19.255)](https://agportal-s3bucket.s3.amazonaws.com/databreach/BreachA43518.pdf)

### 2026-12-01 14:12 UTC
- **Event:** Press Coverage: Quantum Health Ransomware Suspects Arrested in Ukraine
- **Verification:** INDEPENDENT VERIFICATION
- **Source:** [HIPAA Journal Healthcare Breaches Report](https://www.hipaajournal.com/quantum-health-ransomware-attack-suspects-arrested/)
