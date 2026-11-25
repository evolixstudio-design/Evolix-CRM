/**
 * Zero-dependency Reusable Spreadsheet Parser for Evolix CRM Import Wizard
 * Supports: .xlsx (OOXML ZIP binary), .csv / .tsv (RFC-4180), and .json
 * Guarantees phone numbers remain strings with zero floating-point conversion.
 */

import zlib from "zlib";

export interface ParsedSheet {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
}

export interface ParsedSpreadsheetResult {
  format: "xlsx" | "csv" | "json";
  sheets: ParsedSheet[];
  rawJsonBundle?: Record<string, unknown>;
}

/**
 * Decodes minimal XML entities back to characters.
 */
function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Minimal OOXML ZIP archive extractor using Node native zlib.
 * Reads End-of-Central-Directory (EOCD) & Central Directory so streaming/data descriptors work cleanly.
 */
function extractZipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();

  // Locate EOCD signature 0x06054b50 from end of buffer
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Invalid XLSX file: ZIP End-of-Central-Directory not found.");
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  let ptr = centralDirOffset;
  for (let idx = 0; idx < totalEntries && ptr + 46 <= buffer.length; idx++) {
    if (buffer.readUInt32LE(ptr) !== 0x02014b50) break;

    const method = buffer.readUInt16LE(ptr + 10);
    const compressedSize = buffer.readUInt32LE(ptr + 20);
    const fileNameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = buffer.readUInt32LE(ptr + 42);

    const fileName = buffer.toString("utf8", ptr + 46, ptr + 46 + fileNameLen);
    ptr += 46 + fileNameLen + extraLen + commentLen;

    if (fileName.endsWith("/") || localHeaderOffset + 30 > buffer.length) continue;
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const slice = buffer.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      entries.set(fileName, slice);
    } else if (method === 8) {
      entries.set(fileName, zlib.inflateRawSync(slice));
    }
  }

  return entries;
}

function colLettersToIndex(letters: string): number {
  let num = 0;
  for (let i = 0; i < letters.length; i++) {
    num = num * 26 + (letters.charCodeAt(i) - 64);
  }
  return num - 1;
}

/**
 * Parses .xlsx Buffer or base64 data into sheets of string-valued records.
 */
export function parseXlsxBuffer(buffer: Buffer): ParsedSheet[] {
  const files = extractZipEntries(buffer);

  const sharedStrings: string[] = [];
  const ssBuf = files.get("xl/sharedStrings.xml");
  if (ssBuf) {
    const ssXml = ssBuf.toString("utf8");
    const siMatches = ssXml.match(/<(?:[a-zA-Z0-9_]+:)?si\b[^>]*>[\s\S]*?<\/(?:[a-zA-Z0-9_]+:)?si>/g) || [];
    for (const si of siMatches) {
      const tMatches = Array.from(si.matchAll(/<(?:[a-zA-Z0-9_]+:)?t(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?t>/g));
      sharedStrings.push(tMatches.map((m) => decodeXmlEntities(m[1])).join(""));
    }
  }

  const wbXml = files.get("xl/workbook.xml")?.toString("utf8");
  const relsXml = files.get("xl/_rels/workbook.xml.rels")?.toString("utf8");
  if (!wbXml || !relsXml) {
    throw new Error("Invalid XLSX workbook structure.");
  }

  const relMap = new Map<string, string>();
  for (const m of Array.from(relsXml.matchAll(/<(?:[a-zA-Z0-9_]+:)?Relationship\s+([^>]+?)\/?>/g))) {
    const attrs = m[1];
    const idMatch = attrs.match(/Id="([^"]+)"/);
    const targetMatch = attrs.match(/Target="([^"]+)"/);
    if (idMatch && targetMatch) {
      let target = targetMatch[1].replace(/^\/+/, "");
      if (!target.startsWith("xl/")) target = `xl/${target}`;
      relMap.set(idMatch[1], target);
    }
  }

  const sheets: ParsedSheet[] = [];
  for (const m of Array.from(wbXml.matchAll(/<(?:[a-zA-Z0-9_]+:)?sheet\s+([^>]+?)\/?>/g))) {
    const attrs = m[1];
    const nameMatch = attrs.match(/name="([^"]+)"/);
    const ridMatch = attrs.match(/(?:[a-zA-Z0-9_]+:)?id="([^"]+)"/);
    if (!nameMatch || !ridMatch) continue;

    const sheetName = decodeXmlEntities(nameMatch[1]);
    const targetPath = relMap.get(ridMatch[1]);
    if (!targetPath) continue;

    const sheetBuf = files.get(targetPath);
    if (!sheetBuf) continue;

    const sheetXml = sheetBuf.toString("utf8");
    const rowGrid: string[][] = [];

    for (const rm of Array.from(sheetXml.matchAll(/<(?:[a-zA-Z0-9_]+:)?row\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?row>/g))) {
      const rowBody = rm[1];
      const cells: string[] = [];

      for (const cm of Array.from(rowBody.matchAll(/<(?:[a-zA-Z0-9_]+:)?c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?c>)/g))) {
        const cAttrs = cm[1];
        const cBody = cm[2] || "";
        const refMatch = cAttrs.match(/r="([A-Z]+)\d+"/);
        const typeMatch = cAttrs.match(/t="([^"]+)"/);
        const colIdx = refMatch ? colLettersToIndex(refMatch[1]) : cells.length;
        const cellType = typeMatch ? typeMatch[1] : "";

        let value = "";
        if (cellType === "inlineStr") {
          const tMatches = Array.from(cBody.matchAll(/<(?:[a-zA-Z0-9_]+:)?t(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?t>/g));
          value = tMatches.map((tm) => decodeXmlEntities(tm[1])).join("");
        } else {
          const vMatch = cBody.match(/<(?:[a-zA-Z0-9_]+:)?v(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?v>/);
          if (vMatch) {
            const rawV = decodeXmlEntities(vMatch[1]).trim();
            if (cellType === "s") {
              value = sharedStrings[parseInt(rawV, 10)] ?? "";
            } else if (cellType === "b") {
              value = rawV === "1" ? "TRUE" : "FALSE";
            } else {
              // Keep numeric strings intact (prevent scientific notation coercion where possible)
              value = rawV;
            }
          }
        }

        while (cells.length <= colIdx) cells.push("");
        cells[colIdx] = value.trim();
      }

      if (cells.some((c) => c.length > 0)) {
        rowGrid.push(cells);
      }
    }

    if (rowGrid.length === 0) {
      sheets.push({ name: sheetName, headers: [], rows: [] });
      continue;
    }

    const headers = rowGrid[0].map((h, i) => (h ? h : `Column_${i + 1}`));
    const rows: Record<string, string>[] = [];
    for (let r = 1; r < rowGrid.length; r++) {
      const rowObj: Record<string, string> = {};
      let hasData = false;
      headers.forEach((h, cIdx) => {
        const val = rowGrid[r][cIdx] ?? "";
        if (val) hasData = true;
        rowObj[h] = val;
      });
      if (hasData) rows.push(rowObj);
    }

    sheets.push({ name: sheetName, headers, rows });
  }

  return sheets;
}

/**
 * RFC-4180 compliant CSV / TSV parser supporting quoted fields, embedded commas,
 * escaped quotes (""), and multi-line values. Never casts phone strings to numbers.
 */
export function parseCsvToSheet(csvText: string): ParsedSheet {
  const cleanText = csvText.replace(/^\uFEFF/, "").trim();
  if (!cleanText) return { name: "CSV", headers: [], rows: [] };

  const firstLine = cleanText.split(/\r?\n/)[0] || "";
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount > commaCount ? "\t" : semiCount > commaCount ? ";" : ",";

  const matrix: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(current.trim());
        current = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(current.trim());
        if (row.some((c) => c.length > 0)) matrix.push(row);
        row = [];
        current = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(current.trim());
        if (row.some((c) => c.length > 0)) matrix.push(row);
        row = [];
        current = "";
      } else {
        current += ch;
      }
    }
  }
  row.push(current.trim());
  if (row.some((c) => c.length > 0)) matrix.push(row);

  if (matrix.length === 0) return { name: "CSV", headers: [], rows: [] };

  const headers = matrix[0].map((h, i) => (h ? h : `Column_${i + 1}`));
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const obj: Record<string, string> = {};
    let hasData = false;
    headers.forEach((h, cIdx) => {
      const v = matrix[r][cIdx] ?? "";
      if (v) hasData = true;
      obj[h] = v;
    });
    if (hasData) rows.push(obj);
  }

  return { name: "CSV", headers, rows };
}

/**
 * Unified entry point parsing .xlsx (base64), .csv, or .json uploads.
 */
export function parseUploadedSpreadsheet(params: {
  fileName: string;
  fileBase64?: string;
  textContent?: string;
  jsonContent?: unknown;
}): ParsedSpreadsheetResult {
  const lowerName = params.fileName.toLowerCase();

  if (lowerName.endsWith(".xlsx") || params.fileBase64) {
    const rawBase64 = (params.fileBase64 || "").replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(rawBase64, "base64");
    const sheets = parseXlsxBuffer(buffer);
    return { format: "xlsx", sheets };
  }

  if (lowerName.endsWith(".json") || params.jsonContent !== undefined) {
    const parsed =
      typeof params.jsonContent === "string"
        ? JSON.parse(params.jsonContent)
        : params.jsonContent !== undefined
        ? params.jsonContent
        : JSON.parse(params.textContent || "[]");

    if (parsed && !Array.isArray(parsed) && typeof parsed === "object" && Array.isArray((parsed as any).leads)) {
      const leadList = (parsed as any).leads as Record<string, unknown>[];
      const headers = Array.from(new Set(leadList.flatMap((item) => Object.keys(item))));
      const rows = leadList.map((item) => {
        const rec: Record<string, string> = {};
        for (const key of headers) {
          const v = item[key];
          rec[key] = v === undefined || v === null ? "" : typeof v === "string" ? v : JSON.stringify(v);
        }
        return rec;
      });
      return {
        format: "json",
        sheets: [{ name: "leads", headers, rows }],
        rawJsonBundle: parsed as Record<string, unknown>,
      };
    }

    const arr = Array.isArray(parsed) ? parsed : [];
    const headers = Array.from(
      new Set(arr.flatMap((item) => (item && typeof item === "object" ? Object.keys(item) : [])))
    );
    const rows = arr.map((item: any) => {
      const rec: Record<string, string> = {};
      for (const h of headers) {
        const v = item?.[h];
        rec[h] = v === undefined || v === null ? "" : typeof v === "string" ? v : JSON.stringify(v);
      }
      return rec;
    });

    return { format: "json", sheets: [{ name: "JSON", headers, rows }] };
  }

  const csvSheet = parseCsvToSheet(params.textContent || "");
  return { format: "csv", sheets: [csvSheet] };
}
