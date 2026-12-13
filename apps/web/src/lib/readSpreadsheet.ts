import Papa from "papaparse";
import readXlsxFile from "read-excel-file/browser";

// Read a .csv or .xlsx file into rows of cells (first row = headings).
export async function readRows(file: File): Promise<unknown[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) {
    const result = Papa.parse<string[]>(await file.text(), { skipEmptyLines: true });
    return result.data;
  }
  if (name.endsWith(".xlsx")) {
    return firstSheetRows(await readXlsxFile(file));
  }
  throw new Error("Please upload a .csv or .xlsx file (older .xls files: save as .xlsx first)");
}

// Some versions return rows directly, newer ones return a list of sheets.
// Either way, take the rows of the first sheet.
function firstSheetRows(result: unknown): unknown[][] {
  if (Array.isArray(result) && result.length > 0) {
    const first = result[0];
    if (first && typeof first === "object" && !Array.isArray(first) && "data" in first) {
      return (first as { data: unknown[][] }).data;
    }
  }
  return result as unknown[][];
}