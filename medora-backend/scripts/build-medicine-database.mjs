#!/usr/bin/env node
/**
 * Builds data/processed/{medicine-index,medicine-names,medicine-tokens}.json
 * from the raw Indian medicine CSV, downloading it first if needed.
 *
 * This runs automatically via `npm install` (see the "postinstall"
 * script in package.json) specifically so the app works immediately
 * after install with no manual steps — nothing needs to be committed
 * or shipped separately.
 *
 * Pure Node.js, no dependencies (no requirement on Python being
 * installed), so it works in any environment that can run `npm install`.
 *
 * The normalization logic here MUST stay in sync with
 * src/lib/ocr/normalizeOCRText.ts, since both sides need to produce
 * the same key for the same medicine name. This file is the single
 * canonical build script — there is intentionally no second
 * (e.g. Python) implementation, to avoid the two drifting apart.
 */

import fs from "node:fs";
import path from "node:path";
import https from "node:https";

const ROOT = path.resolve(new URL(".", import.meta.url).pathname, "..");
const RAW_DIR = path.join(ROOT, "data", "raw");
const PROCESSED_DIR = path.join(ROOT, "data", "processed");
const RAW_CSV_PATH = path.join(RAW_DIR, "indian_medicine_data.csv");
const CSV_URL =
  "https://raw.githubusercontent.com/junioralive/Indian-Medicine-Dataset/main/DATA/indian_medicine_data.csv";

const MAX_IDS_PER_TOKEN = 300;

const STOP_TOKENS = new Set([
  "tablet", "tablets", "capsule", "capsules", "syrup", "injection",
  "cream", "gel", "ointment", "drops", "solution", "suspension",
  "strip", "bottle", "of", "and", "the", "for", "mg", "ml",
]);

// --- normalization, mirrors src/lib/ocr/normalizeOCRText.ts exactly ---

const PUNCT_CHARS = "|/\\-_.,:;()";

function normalize(text) {
  let output = (text || "").toLowerCase();
  for (const ch of PUNCT_CHARS) output = output.split(ch).join(" ");
  output = output.replace(/([a-z])(\d)/gi, "$1 $2");
  output = output.replace(/(\d)([a-z])/gi, "$1 $2");
  output = output.replace(/\s+/g, " ");
  output = output.replace(/\b(\d+)\s*(mg|ml|mcg|g|iu)\b/g, "$1");
  return output.trim();
}

function tokenize(normalized) {
  return normalized
    .split(" ")
    .filter((t) => t.length >= 3 && !STOP_TOKENS.has(t) && !/^\d+$/.test(t));
}

function parseComposition(raw) {
  if (!raw) return [null, null];
  const trimmed = raw.trim();
  if (!trimmed) return [null, null];
  const match = trimmed.match(/^(.*?)\(([^)]*)\)\s*$/);
  if (match) {
    const name = match[1].trim();
    const strength = match[2].trim();
    return [name || null, strength || null];
  }
  return [trimmed, null];
}

// --- minimal quote-aware CSV line parser (a plain split(",") corrupts
// the small number of rows that have a quoted field containing a comma) ---

function parseCSVLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      fields.push(current);
      current = "";
    } else {
      current += char;
    }
  }

  fields.push(current);
  return fields;
}

function download(url, destPath) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(destPath);

    https
      .get(url, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          file.close();
          fs.unlinkSync(destPath);
          download(res.headers.location, destPath).then(resolve, reject);
          return;
        }

        if (res.statusCode !== 200) {
          file.close();
          fs.unlinkSync(destPath);
          reject(new Error(`Download failed with status ${res.statusCode}`));
          return;
        }

        res.pipe(file);
        file.on("finish", () => file.close(resolve));
      })
      .on("error", (err) => {
        file.close();
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        reject(err);
      });
  });
}

function alreadyBuilt() {
  const files = [
    "medicine-index.json",
    "medicine-names.json",
    "medicine-tokens.json",
  ];
  return files.every((f) => {
    const p = path.join(PROCESSED_DIR, f);
    return fs.existsSync(p) && fs.statSync(p).size > 0;
  });
}

async function main() {
  if (alreadyBuilt()) {
    console.log("Medicine database already built, skipping.");
    return;
  }

  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(PROCESSED_DIR, { recursive: true });

  if (!fs.existsSync(RAW_CSV_PATH)) {
    console.log("Downloading Indian medicine dataset (~30MB, one-time)...");
    try {
      await download(CSV_URL, RAW_CSV_PATH);
    } catch (err) {
      console.error("\nFailed to download the medicine dataset:", err.message);
      console.error(
        "\nThis app needs the dataset to match prescriptions against real medicines."
      );
      console.error("To fix this manually:");
      console.error(`  1. Download: ${CSV_URL}`);
      console.error(`  2. Save it to: ${RAW_CSV_PATH}`);
      console.error("  3. Re-run: node scripts/build-medicine-database.mjs");
      process.exit(1);
    }
  }

  console.log("Building medicine index (this takes a few seconds)...");

  const raw = fs.readFileSync(RAW_CSV_PATH, "utf-8");
  const lines = raw.split("\n");
  const header = parseCSVLine(lines[0]).map((h) => h.trim());

  const col = {};
  header.forEach((name, i) => (col[name] = i));

  const required = [
    "id", "name", "manufacturer_name", "pack_size_label",
    "short_composition1", "short_composition2", "Is_discontinued",
  ];
  for (const field of required) {
    if (!(field in col)) {
      console.error(`Unexpected CSV format: missing column "${field}"`);
      process.exit(1);
    }
  }

  const index = {};
  const names = {};
  const tokens = {};

  let total = 0;
  let skipped = 0;

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    total++;

    const fields = parseCSVLine(line);
    const name = (fields[col.name] || "").trim();
    if (!name) {
      skipped++;
      continue;
    }

    const manufacturer = (fields[col.manufacturer_name] || "").trim();
    const packSize = (fields[col.pack_size_label] || "").trim();
    const discontinued = (fields[col.Is_discontinued] || "").trim().toUpperCase() === "TRUE";

    const [gen1, str1] = parseComposition(fields[col.short_composition1]);
    const [gen2, str2] = parseComposition(fields[col.short_composition2]);

    const generic = [gen1, gen2].filter(Boolean);
    const strengths = [str1, str2].filter(Boolean);

    const nameKey = normalize(name);
    if (!nameKey) {
      skipped++;
      continue;
    }

    const medicineId = fields[col.id] || String(total);

    index[medicineId] = {
      id: medicineId,
      name,
      manufacturer: manufacturer || "Unknown manufacturer",
      packSize,
      generic,
      strengths,
      discontinued,
    };

    (names[nameKey] ??= []).push(medicineId);

    const tokenSources = [nameKey, ...generic.map(normalize)];
    const seenTokens = new Set();
    for (const source of tokenSources) {
      for (const token of tokenize(source)) seenTokens.add(token);
    }

    for (const token of seenTokens) {
      const bucket = (tokens[token] ??= []);
      if (bucket.length < MAX_IDS_PER_TOKEN) bucket.push(medicineId);
    }
  }

  fs.writeFileSync(
    path.join(PROCESSED_DIR, "medicine-index.json"),
    JSON.stringify(index)
  );
  fs.writeFileSync(
    path.join(PROCESSED_DIR, "medicine-names.json"),
    JSON.stringify(names)
  );
  fs.writeFileSync(
    path.join(PROCESSED_DIR, "medicine-tokens.json"),
    JSON.stringify(tokens)
  );

  console.log(`Read ${total} rows, skipped ${skipped}`);
  console.log(`Wrote ${Object.keys(index).length} medicine records -> medicine-index.json`);
  console.log(`Wrote ${Object.keys(names).length} name keys -> medicine-names.json`);
  console.log(`Wrote ${Object.keys(tokens).length} search tokens -> medicine-tokens.json`);
}

main().catch((err) => {
  console.error("Failed to build medicine database:", err.message);
  process.exit(1);
});
