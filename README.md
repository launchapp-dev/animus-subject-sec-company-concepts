# animus-subject-sec-company-concepts

SEC EDGAR XBRL company concept facts subject backend plugin for Animus.

This plugin reads the official SEC EDGAR `companyconcept` JSON API and exposes reported XBRL concept facts as `sec.company_concept_fact` subjects. By default it lists recent Apple `us-gaap/Assets` facts in `USD`.

## Install

```sh
animus plugin install launchapp-dev/animus-subject-sec-company-concepts
```

## Use

```sh
animus subject list --kind sec.company_concept_fact --limit 5 --json
```

```sh
animus subject get --kind sec.company_concept_fact --id sec.company_concept_fact:0000320193:us-gaap:Assets:USD:0000320193-26-000013:2026-03-28:2026:Q2:2026-05-01 --json
```

## Configuration

- `SEC_COMPANY_CONCEPTS_CIK`: optional CIK. Defaults to `0000320193`.
- `SEC_COMPANY_CONCEPTS_TAXONOMY`: optional XBRL taxonomy. Defaults to `us-gaap`.
- `SEC_COMPANY_CONCEPTS_CONCEPT`: optional XBRL concept tag. Defaults to `Assets`.
- `SEC_COMPANY_CONCEPTS_UNIT`: optional XBRL unit. Defaults to `USD`.
- `SEC_COMPANY_CONCEPTS_FORMS`: optional comma-separated form filter, such as `10-K,10-Q,20-F`.
- `SEC_COMPANY_CONCEPTS_API_URL`: optional SEC companyconcept API base URL. Defaults to `https://data.sec.gov/api/xbrl/companyconcept`.
- `SEC_COMPANY_CONCEPTS_ARCHIVE_BASE_URL`: optional SEC archive base URL. Defaults to `https://www.sec.gov/Archives/edgar/data`.
- `SEC_COMPANY_CONCEPTS_LOCAL_QUERY`: optional local text query applied to facts after fetch.
- `SEC_COMPANY_CONCEPTS_LIMIT`: optional maximum fact count from 1 to 1000. Defaults to 50.
- `SEC_COMPANY_CONCEPTS_USER_AGENT`: optional SEC-compliant User-Agent string with contact information.

## Source

- SEC EDGAR APIs: https://www.sec.gov/search-filings/edgar-application-programming-interfaces
- SEC companyconcept endpoint: https://data.sec.gov/api/xbrl/companyconcept/CIK0000320193/us-gaap/Assets.json
- SEC companyfacts bulk endpoint reference: https://www.sec.gov/Archives/edgar/daily-index/xbrl/companyfacts.zip
