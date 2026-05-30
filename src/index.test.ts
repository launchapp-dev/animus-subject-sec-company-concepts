import { describe, expect, it } from "vitest";
import {
  archiveUrl,
  descriptionFromRecord,
  factKey,
  factSubjectId,
  formatFactValue,
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  normalizeCik,
  parseFactSubjectId,
  priorityFromRecord,
  recordsFromResponse,
  statusFromRecord,
  subjectFromRecord,
  titleFromRecord,
  toIsoDate,
} from "./index";

const config = {
  apiUrl: "https://data.sec.gov/api/xbrl/companyconcept",
  archiveBaseUrl: "https://www.sec.gov/Archives/edgar/data",
  cik: "0000320193",
  taxonomy: "us-gaap",
  concept: "Assets",
  unit: "USD",
  forms: [] as string[],
  limit: 50,
  userAgent: "animus-test opensource@launchapp.dev",
};

const response = {
  cik: 320193,
  entityName: "Apple Inc.",
  taxonomy: "us-gaap",
  tag: "Assets",
  label: "Assets",
  description: "Sum of the carrying amounts as of the balance sheet date of all assets.",
  units: {
    USD: [
      {
        end: "2025-09-27",
        val: 359241000000,
        accn: "0000320193-25-000079",
        fy: 2025,
        fp: "FY",
        form: "10-K",
        filed: "2025-10-31",
        frame: "CY2025Q3I",
      },
      {
        end: "2026-03-28",
        val: 371082000000,
        accn: "0000320193-26-000013",
        fy: 2026,
        fp: "Q2",
        form: "10-Q",
        filed: "2026-05-01",
        frame: "CY2026Q1I",
      },
    ],
  },
};

describe("SEC company concept helpers", () => {
  const records = recordsFromResponse(response, "320193", "us-gaap", "Assets", "USD");
  const latest = records[0]!;

  it("builds and parses ids", () => {
    expect(normalizeCik("320193")).toBe("0000320193");
    expect(factKey(latest)).toEqual({
      cik: "0000320193",
      taxonomy: "us-gaap",
      concept: "Assets",
      unit: "USD",
      accn: "0000320193-26-000013",
      end: "2026-03-28",
      fy: "2026",
      fp: "Q2",
      filed: "2026-05-01",
    });
    expect(factSubjectId(latest)).toBe("sec.company_concept_fact:0000320193:us-gaap:Assets:USD:0000320193-26-000013:2026-03-28:2026:Q2:2026-05-01");
    expect(parseFactSubjectId(factSubjectId(latest))).toEqual(factKey(latest));
  });

  it("maps facts to subjects", () => {
    const subject = subjectFromRecord(config, latest, "2026-05-30T00:00:00.000Z");
    expect(subject.id).toBe(factSubjectId(latest));
    expect(subject.kind).toBe("sec.company_concept_fact");
    expect(subject.title).toBe("Apple Inc. Assets 2026 Q2 (10-Q)");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("10-Q");
    expect(subject.priority).toBe(2);
    expect(subject.assignee).toBe("Apple Inc.");
    expect(subject.custom?.value).toBe(371082000000);
  });

  it("formats text, dates, status, priority, and archive URLs", () => {
    expect(toIsoDate("2026-05-01")).toBe("2026-05-01T00:00:00.000Z");
    expect(formatFactValue(371082000000)).toBe("371,082,000,000");
    expect(nativeStatus(latest)).toBe("10-Q");
    expect(statusFromRecord(latest)).toBe("done");
    expect(priorityFromRecord(records[1]!)).toBe(1);
    expect(titleFromRecord(records[1]!)).toBe("Apple Inc. Assets 2025 FY (10-K)");
    expect(descriptionFromRecord(latest)).toContain("Assets: 371,082,000,000 USD");
    expect(archiveUrl(config, latest)).toBe("https://www.sec.gov/Archives/edgar/data/320193/000032019326000013/");
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(latest)).toEqual([
      "sec",
      "edgar",
      "xbrl",
      "company-concept",
      "cik:0000320193",
      "taxonomy:us-gaap",
      "unit:usd",
      "concept:assets",
      "form:10-q",
      "fiscal-year:2026",
      "fiscal-period:q2",
      "frame:cy2026q1i",
    ]);
    expect(matchesConfiguredFilters({ forms: [], localQuery: "apple" }, latest)).toBe(true);
    expect(matchesConfiguredFilters({ forms: [], localQuery: "liabilities" }, latest)).toBe(false);
    expect(matchesConfiguredFilters({ forms: ["10-K"], localQuery: undefined }, latest)).toBe(false);
    expect(matchesFilters(config, latest, { labels_all: ["sec", "concept:assets"] })).toBe(true);
    expect(matchesFilters(config, latest, { status: ["ready"] })).toBe(false);
  });

  it("sorts facts newest first", () => {
    expect(records.map((record) => record.fact.filed)).toEqual(["2026-05-01", "2025-10-31"]);
  });
});
