import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-sec-company-concepts";
const VERSION = "0.1.0";
const SUBJECT_KIND = "sec.company_concept_fact";
const DEFAULT_API_URL = "https://data.sec.gov/api/xbrl/companyconcept";
const DEFAULT_ARCHIVE_BASE_URL = "https://www.sec.gov/Archives/edgar/data";
const DEFAULT_CIK = "0000320193";
const DEFAULT_TAXONOMY = "us-gaap";
const DEFAULT_CONCEPT = "Assets";
const DEFAULT_UNIT = "USD";
const DEFAULT_USER_AGENT = `${NAME}/${VERSION} opensource@launchapp.dev`;

interface Config {
  apiUrl: string;
  archiveBaseUrl: string;
  cik: string;
  taxonomy: string;
  concept: string;
  unit: string;
  forms: string[];
  localQuery?: string;
  limit: number;
  userAgent: string;
}

interface SecCompanyConceptResponse {
  cik?: string | number;
  entityName?: string;
  taxonomy?: string;
  tag?: string;
  label?: string;
  description?: string;
  units?: Record<string, SecCompanyConceptFact[]>;
}

interface SecCompanyConceptFact {
  start?: string;
  end?: string;
  val?: string | number;
  accn?: string;
  fy?: number;
  fp?: string;
  form?: string;
  filed?: string;
  frame?: string;
}

interface CompanyConceptFactRecord {
  response: SecCompanyConceptResponse;
  cik: string;
  taxonomy: string;
  concept: string;
  unit: string;
  fact: SecCompanyConceptFact;
}

interface FactIdentity {
  cik: string;
  taxonomy: string;
  concept: string;
  unit: string;
  accn: string;
  end: string;
  fy: string;
  fp: string;
  filed: string;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function normalizeCik(raw: string | number | undefined): string {
  const digits = String(raw ?? DEFAULT_CIK).replace(/\D/g, "");
  return digits.padStart(10, "0").slice(-10);
}

function readForms(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw.split(",").map((form) => form.trim().toUpperCase()).filter(Boolean);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("SEC_COMPANY_CONCEPTS_API_URL"), DEFAULT_API_URL),
    archiveBaseUrl: normalizeBaseUrl(optionalEnv("SEC_COMPANY_CONCEPTS_ARCHIVE_BASE_URL"), DEFAULT_ARCHIVE_BASE_URL),
    cik: normalizeCik(optionalEnv("SEC_COMPANY_CONCEPTS_CIK")),
    taxonomy: optionalEnv("SEC_COMPANY_CONCEPTS_TAXONOMY") ?? DEFAULT_TAXONOMY,
    concept: optionalEnv("SEC_COMPANY_CONCEPTS_CONCEPT") ?? DEFAULT_CONCEPT,
    unit: optionalEnv("SEC_COMPANY_CONCEPTS_UNIT") ?? DEFAULT_UNIT,
    forms: readForms(optionalEnv("SEC_COMPANY_CONCEPTS_FORMS")),
    localQuery: optionalEnv("SEC_COMPANY_CONCEPTS_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("SEC_COMPANY_CONCEPTS_LIMIT"), 50, 1000),
    userAgent: optionalEnv("SEC_COMPANY_CONCEPTS_USER_AGENT") ?? DEFAULT_USER_AGENT,
  };
}

function encodePart(value: string | number | undefined): string {
  return encodeURIComponent(String(value ?? ""));
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalized(value: string | number | undefined, maxLength = 64): string | undefined {
  const trimmed = value === undefined ? undefined : String(value).trim();
  if (!trimmed) return undefined;
  const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.slice(0, maxLength).replace(/-+$/g, "") || undefined;
}

function conceptName(response: SecCompanyConceptResponse, fallback: string): string {
  return response.tag?.trim() || fallback;
}

function taxonomyName(response: SecCompanyConceptResponse, fallback: string): string {
  return response.taxonomy?.trim() || fallback;
}

function factKey(record: CompanyConceptFactRecord): FactIdentity {
  const accn = record.fact.accn?.trim();
  const end = record.fact.end?.trim();
  const filed = record.fact.filed?.trim();
  if (!accn || !end || !filed) throw new Error("SEC company concept fact is missing accn, end, or filed");
  return {
    cik: normalizeCik(record.cik),
    taxonomy: taxonomyName(record.response, record.taxonomy),
    concept: conceptName(record.response, record.concept),
    unit: record.unit,
    accn,
    end,
    fy: record.fact.fy === undefined ? "" : String(record.fact.fy),
    fp: record.fact.fp ?? "",
    filed,
  };
}

function factSubjectId(record: CompanyConceptFactRecord): string {
  const key = factKey(record);
  return [
    SUBJECT_KIND,
    encodePart(key.cik),
    encodePart(key.taxonomy),
    encodePart(key.concept),
    encodePart(key.unit),
    encodePart(key.accn),
    encodePart(key.end),
    encodePart(key.fy),
    encodePart(key.fp),
    encodePart(key.filed),
  ].join(":");
}

function parseFactSubjectId(id: string): FactIdentity {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const parts = raw.split(":").map(decodePart);
  if (parts.length !== 9) throw new Error(`expected id '${SUBJECT_KIND}:<cik>:<taxonomy>:<concept>:<unit>:<accn>:<end>:<fy>:<fp>:<filed>', got '${id}'`);
  const cik = parts[0] ?? "";
  const taxonomy = parts[1] ?? "";
  const concept = parts[2] ?? "";
  const unit = parts[3] ?? "";
  const accn = parts[4] ?? "";
  const end = parts[5] ?? "";
  const fy = parts[6] ?? "";
  const fp = parts[7] ?? "";
  const filed = parts[8] ?? "";
  if (!cik || !taxonomy || !concept || !unit || !accn || !end || !filed) throw new Error(`expected complete SEC company concept fact id, got '${id}'`);
  return { cik: normalizeCik(cik), taxonomy, concept, unit, accn, end, fy, fp, filed };
}

function toIsoDate(value: string | undefined, fallback = new Date().toISOString()): string {
  if (!value) return fallback;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : fallback;
}

function archiveUrl(config: Pick<Config, "archiveBaseUrl">, record: CompanyConceptFactRecord): string | undefined {
  if (!record.fact.accn) return undefined;
  const cik = normalizeCik(record.cik).replace(/^0+/, "");
  const accession = record.fact.accn.replace(/-/g, "");
  return `${config.archiveBaseUrl}/${cik}/${accession}/`;
}

function nativeStatus(record: CompanyConceptFactRecord): string {
  return record.fact.form ?? "fact";
}

function statusFromRecord(_record: CompanyConceptFactRecord): SubjectStatus {
  return "done";
}

function priorityFromRecord(record: CompanyConceptFactRecord): number {
  const form = record.fact.form?.toUpperCase();
  if (form && ["10-K", "20-F", "40-F"].includes(form)) return 1;
  if (form && ["10-Q", "6-K", "8-K"].includes(form)) return 2;
  return 3;
}

function formatFactValue(value: string | number | undefined): string {
  if (typeof value === "number" && Number.isFinite(value)) return new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(value);
  if (value !== undefined && String(value).trim()) return String(value).trim();
  return "unknown value";
}

function titleFromRecord(record: CompanyConceptFactRecord): string {
  const concept = record.response.label ?? conceptName(record.response, record.concept);
  const entity = record.response.entityName ?? normalizeCik(record.cik);
  const period = [record.fact.fy, record.fact.fp].filter((value) => value !== undefined && value !== "").join(" ");
  return `${entity} ${concept} ${period || (record.fact.end ?? "period")} (${record.fact.form ?? "fact"})`;
}

function descriptionFromRecord(record: CompanyConceptFactRecord): string {
  const concept = record.response.label ?? conceptName(record.response, record.concept);
  const parts = [
    `${concept}: ${formatFactValue(record.fact.val)} ${record.unit}`,
    record.fact.end ? `Period ended ${record.fact.end}` : undefined,
    record.fact.filed ? `Filed ${record.fact.filed}` : undefined,
    record.fact.accn ? `Accession ${record.fact.accn}` : undefined,
    record.response.description,
  ].filter((value): value is string => Boolean(value && value.trim()));
  return parts.join(". ");
}

function labelsFromRecord(record: CompanyConceptFactRecord): string[] {
  const key = factKey(record);
  const labels = new Set<string>(["sec", "edgar", "xbrl", "company-concept", `cik:${key.cik}`, `taxonomy:${key.taxonomy}`, `unit:${normalized(key.unit, 32) ?? key.unit}`]);
  const values: Array<[string, string | number | undefined]> = [
    ["concept", key.concept],
    ["form", record.fact.form],
    ["fiscal-year", record.fact.fy],
    ["fiscal-period", record.fact.fp],
    ["frame", record.fact.frame],
  ];
  for (const [prefix, value] of values) {
    const slug = normalized(value, 56);
    if (slug) labels.add(`${prefix}:${slug}`);
  }
  return [...labels];
}

function rawFromRecord(record: CompanyConceptFactRecord): Record<string, unknown> {
  const { units: _units, ...response } = record.response;
  return { ...record.fact, unit: record.unit, response };
}

function subjectFromRecord(config: Pick<Config, "archiveBaseUrl">, record: CompanyConceptFactRecord, fetchedAt = new Date().toISOString()): Subject {
  const endedAt = toIsoDate(record.fact.end, fetchedAt);
  const filedAt = toIsoDate(record.fact.filed, endedAt);
  return {
    id: factSubjectId(record),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: descriptionFromRecord(record),
    status: statusFromRecord(record),
    created_at: endedAt,
    updated_at: filedAt,
    labels: labelsFromRecord(record),
    assignee: record.response.entityName,
    url: archiveUrl(config, record),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      cik: normalizeCik(record.cik),
      entity_name: record.response.entityName,
      taxonomy: taxonomyName(record.response, record.taxonomy),
      concept: conceptName(record.response, record.concept),
      label: record.response.label,
      unit: record.unit,
      value: record.fact.val,
      start: record.fact.start,
      end: record.fact.end,
      accession_number: record.fact.accn,
      fiscal_year: record.fact.fy,
      fiscal_period: record.fact.fp,
      form: record.fact.form,
      filed: record.fact.filed,
      frame: record.fact.frame,
      archive_url: archiveUrl(config, record),
      raw: rawFromRecord(record),
    },
  };
}

function recordsFromResponse(response: SecCompanyConceptResponse, cik: string, taxonomy: string, concept: string, unit: string): CompanyConceptFactRecord[] {
  const units = response.units ?? {};
  const selectedFacts = units[unit] ?? [];
  return selectedFacts
    .map((fact) => ({ response, cik: normalizeCik(response.cik ?? cik), taxonomy, concept, unit, fact }))
    .filter((record) => Boolean(record.fact.accn && record.fact.end && record.fact.filed))
    .sort((left, right) => {
      const filed = (right.fact.filed ?? "").localeCompare(left.fact.filed ?? "");
      return filed !== 0 ? filed : (right.fact.end ?? "").localeCompare(left.fact.end ?? "");
    });
}

function matchesConfiguredForms(config: Pick<Config, "forms">, record: CompanyConceptFactRecord): boolean {
  return config.forms.length === 0 || (record.fact.form !== undefined && config.forms.includes(record.fact.form.toUpperCase()));
}

function matchesConfiguredFilters(config: Pick<Config, "forms" | "localQuery">, record: CompanyConceptFactRecord): boolean {
  if (!matchesConfiguredForms(config, record)) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    record.response.entityName,
    record.response.label,
    record.response.description,
    record.response.taxonomy,
    record.response.tag,
    record.unit,
    record.fact.val,
    record.fact.accn,
    record.fact.form,
    record.fact.fy,
    record.fact.fp,
    record.fact.frame,
    record.fact.start,
    record.fact.end,
    record.fact.filed,
  ].filter((value): value is string | number => value !== undefined).join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: CompanyConceptFactRecord, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class SecCompanyConceptsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(identity: Pick<FactIdentity, "cik" | "taxonomy" | "concept">): Promise<T> {
    const url = new URL(`${this.config.apiUrl}/CIK${normalizeCik(identity.cik)}/${encodeURIComponent(identity.taxonomy)}/${encodeURIComponent(identity.concept)}.json`);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": this.config.userAgent,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`SEC company concept API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(): Promise<CompanyConceptFactRecord[]> {
    const response = await this.requestJson<SecCompanyConceptResponse>(this.config);
    return recordsFromResponse(response, this.config.cik, this.config.taxonomy, this.config.concept, this.config.unit)
      .filter((record) => matchesConfiguredForms(this.config, record))
      .slice(0, this.config.limit);
  }

  async get(identity: FactIdentity): Promise<CompanyConceptFactRecord> {
    const response = await this.requestJson<SecCompanyConceptResponse>(identity);
    const record = recordsFromResponse(response, identity.cik, identity.taxonomy, identity.concept, identity.unit).find((candidate) => {
      const key = factKey(candidate);
      return key.accn === identity.accn && key.end === identity.end && key.fy === identity.fy && key.fp === identity.fp && key.filed === identity.filed;
    });
    if (!record) throw new Error(`SEC company concept fact not found: ${identity.accn} ${identity.concept} ${identity.end}`);
    return record;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: SecCompanyConceptsClient; config: Config } | null = null;
  const runtime = (): { client: SecCompanyConceptsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new SecCompanyConceptsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseFactSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["10-K", "10-Q", "20-F", "40-F", "6-K", "8-K", "fact"],
        status_dispatch_hints: [{ native_status: "10-K", status: "done" }],
        custom_fields: ["cik", "entity_name", "taxonomy", "concept", "label", "unit", "value", "start", "end", "accession_number", "fiscal_year", "fiscal_period", "form", "filed", "frame", "archive_url", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  SecCompanyConceptsClient,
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
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "SEC EDGAR XBRL company concept facts subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "SEC_COMPANY_CONCEPTS_CIK", description: `Optional CIK. Defaults to ${DEFAULT_CIK}.`, required: false },
    { name: "SEC_COMPANY_CONCEPTS_TAXONOMY", description: `Optional XBRL taxonomy. Defaults to ${DEFAULT_TAXONOMY}.`, required: false },
    { name: "SEC_COMPANY_CONCEPTS_CONCEPT", description: `Optional XBRL concept tag. Defaults to ${DEFAULT_CONCEPT}.`, required: false },
    { name: "SEC_COMPANY_CONCEPTS_UNIT", description: `Optional XBRL unit. Defaults to ${DEFAULT_UNIT}.`, required: false },
    { name: "SEC_COMPANY_CONCEPTS_FORMS", description: "Optional comma-separated form filter, such as 10-K,10-Q,20-F.", required: false },
    { name: "SEC_COMPANY_CONCEPTS_API_URL", description: `Optional SEC companyconcept API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "SEC_COMPANY_CONCEPTS_ARCHIVE_BASE_URL", description: `Optional SEC archive base URL. Defaults to ${DEFAULT_ARCHIVE_BASE_URL}.`, required: false },
    { name: "SEC_COMPANY_CONCEPTS_LOCAL_QUERY", description: "Optional local text query applied to facts after fetch.", required: false },
    { name: "SEC_COMPANY_CONCEPTS_LIMIT", description: "Optional maximum fact count from 1 to 1000. Defaults to 50.", required: false },
    { name: "SEC_COMPANY_CONCEPTS_USER_AGENT", description: "Optional SEC-compliant User-Agent string with contact information.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
