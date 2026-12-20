export interface ParsedServiceRow {
  name: string;
  category: string;
  price: number;
  tax_rate: number;
  duration_minutes: number;
  description: string;
  is_combo: boolean;
}

export interface ServiceImportResult {
  rows: ParsedServiceRow[];
  skipped: number;
  error?: string;
}

export const SAMPLE_SERVICES_CSV = [
  "name,category,price,duration_minutes,tax_rate,is_combo,description",
  "Classic Haircut,Hair,350,30,18,false,Precision cut and styling",
  "Hair Spa,Hair,1200,60,18,false,Deep conditioning treatment",
  "Glow Facial,Skin,1500,45,18,false,Cleanse, scrub and hydrating mask",
  "Manicure,Nails,600,40,18,false,Nail shaping and polish",
  "Haircut + Spa Combo,Combos,1399,90,18,true,Bundle discount package",
].join("\n");

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function toNumber(raw: unknown, fallback: number): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const cleaned = String(raw ?? "").replace(/[^\d.-]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function toBoolean(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  const v = String(raw ?? "").trim().toLowerCase();
  return v === "true" || v === "yes" || v === "1" || v === "combo";
}

function mapObjectRow(obj: Record<string, unknown>, defaultTaxRate: number): ParsedServiceRow | null {
  const normalized: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    normalized[normalizeHeader(key)] = val;
  }

  const name = String(
    normalized.name ??
      normalized.service ??
      normalized.service_name ??
      normalized.title ??
      normalized.item ??
      normalized.item_name ??
      "",
  ).trim();

  if (name.length < 2) return null;

  const category = String(
    normalized.category ?? normalized.category_name ?? normalized.group ?? normalized.type ?? "",
  ).trim();

  const price = Math.max(
    0,
    toNumber(normalized.price ?? normalized.rate ?? normalized.amount ?? normalized.cost, 0),
  );
  const tax_rate = Math.min(
    100,
    Math.max(0, toNumber(normalized.tax_rate ?? normalized.tax ?? normalized.gst, defaultTaxRate)),
  );
  const duration_minutes = Math.min(
    600,
    Math.max(
      5,
      Math.round(
        toNumber(
          normalized.duration_minutes ?? normalized.duration ?? normalized.minutes ?? normalized.mins,
          30,
        ),
      ),
    ),
  );
  const description = String(normalized.description ?? normalized.notes ?? "").trim();
  const is_combo = toBoolean(normalized.is_combo ?? normalized.combo);

  return { name, category, price, tax_rate, duration_minutes, description, is_combo };
}

export function parseServicesFileContent(
  content: string,
  defaultTaxRate = 18,
): ServiceImportResult {
  const trimmed = content.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    return { rows: [], skipped: 0, error: "File is empty." };
  }

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { services?: unknown }).services)
          ? ((parsed as { services: unknown[] }).services)
          : null;
      if (!list) {
        return { rows: [], skipped: 0, error: "JSON must be an array of services or { services: [...] }." };
      }
      const rows: ParsedServiceRow[] = [];
      let skipped = 0;
      for (const item of list) {
        if (!item || typeof item !== "object") {
          skipped += 1;
          continue;
        }
        const row = mapObjectRow(item as Record<string, unknown>, defaultTaxRate);
        if (row) rows.push(row);
        else skipped += 1;
      }
      return { rows, skipped };
    } catch {
      return { rows: [], skipped: 0, error: "Could not parse JSON file." };
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return {
      rows: [],
      skipped: 0,
      error: "Include a header row and at least one service row (e.g. name,category,price).",
    };
  }

  const headerLine = lines[0]!;
  const delimiter = headerLine.includes("\t") ? "\t" : ",";
  const headers = splitDelimitedLine(headerLine, delimiter).map(normalizeHeader);

  const rows: ParsedServiceRow[] = [];
  let skipped = 0;
  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitDelimitedLine(lines[i]!, delimiter);
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = cells[idx] ?? "";
    });
    const row = mapObjectRow(obj, defaultTaxRate);
    if (row) rows.push(row);
    else skipped += 1;
  }

  if (rows.length === 0) {
    return {
      rows: [],
      skipped,
      error: "No valid service rows found. Expected columns like name, category, price.",
    };
  }

  return { rows, skipped };
}
