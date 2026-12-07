/**
 * Parses RFC-4180 CSV text (supporting quoted multiline fields and escaped quotes)
 * into a 2D array of strings.
 */
export function parseCsv(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentField += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (char === '\r' && nextChar === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (char === '\n' || char === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

/**
 * Extracts the Google Spreadsheet ID from a Google Sheets URL or returns the ID if passed directly.
 */
export function extractSpreadsheetId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Converts a cell reference like "D8" into 0-based { row, col } indices.
 */
function parseCellAddress(cell: string): { row: number; col: number } | null {
  const match = cell.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!match) return null;

  const colLetters = match[1];
  const rowNumber = parseInt(match[2], 10);
  if (rowNumber < 1) return null;

  let col = 0;
  for (let i = 0; i < colLetters.length; i++) {
    col = col * 26 + (colLetters.charCodeAt(i) - 64);
  }

  return { row: rowNumber - 1, col: col - 1 };
}

/**
 * Fetches a single cell value (e.g. D8) from a public Google Sheet ("링크가 있는 모든 사용자 보기 가능")
 * on every page load/refresh without caching.
 */
export async function fetchGoogleSheetCell(
  spreadsheetUrlOrId: string,
  sheetName: string,
  cell: string
): Promise<string | null> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetUrlOrId);
  if (!spreadsheetId) return null;

  const gvizUrl =
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq` +
    `?tqx=out:csv` +
    `&sheet=${encodeURIComponent(sheetName)}` +
    `&range=${encodeURIComponent(cell)}:${encodeURIComponent(cell)}` +
    `&headers=0` +
    `&t=${Date.now()}`;

  try {
    const response = await fetch(gvizUrl, { cache: 'no-store' });
    if (response.ok) {
      const csvText = await response.text();
      const rows = parseCsv(csvText);
      const value = rows[0]?.[0]?.trim();
      if (value) return value;
    }
  } catch {
    // Fall through to CSV export endpoint
  }

  const coords = parseCellAddress(cell);
  if (!coords) return null;

  const gidMatch = spreadsheetUrlOrId.match(/[?&#]gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : '0';
  const exportUrl =
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export` +
    `?format=csv&gid=${gid}&t=${Date.now()}`;

  const exportResponse = await fetch(exportUrl, { cache: 'no-store' });
  if (!exportResponse.ok) {
    throw new Error(`Failed to fetch Google Sheet: ${exportResponse.status}`);
  }

  const exportCsv = await exportResponse.text();
  const exportRows = parseCsv(exportCsv);
  const fallbackValue = exportRows[coords.row]?.[coords.col]?.trim();

  return fallbackValue ? fallbackValue : null;
}
