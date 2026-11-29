import { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { EmptyState } from "@/components/base/empty-state";

type Sheet = { name: string; rows: string[][]; truncated: boolean };

function columnName(index: number) {
  let value = index + 1;
  let result = "";
  while (value > 0) { const remainder = (value - 1) % 26; result = String.fromCharCode(65 + remainder) + result; value = Math.floor((value - 1) / 26); }
  return result;
}

function decodeDataUrl(dataUrl: string): ArrayBuffer {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("Excel 文件数据格式无效");
  const encoded = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) bytes[i] = encoded.charCodeAt(i);
  return bytes.buffer;
}

export function SpreadsheetFileView({ name, dataUrl }: { name: string; dataUrl: string | null }) {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dataUrl) return;
    let alive = true;
    setSheets([]); setActive(0); setError(null);
    try {
      const workbook = XLSX.read(decodeDataUrl(dataUrl), { type: "array", cellDates: true, cellNF: false });
      const parsed = workbook.SheetNames.map((sheetName) => {
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, raw: false, defval: "" });
        const rows = matrix.slice(0, 5000).map((row) => row.slice(0, 100).map((cell) => String(cell ?? "")));
        return { name: sheetName, rows, truncated: matrix.length > 5000 || matrix.some((row) => row.length > 100) };
      });
      if (alive) setSheets(parsed);
    } catch (cause) {
      if (alive) setError(cause instanceof Error ? cause.message : String(cause));
    }
    return () => { alive = false; };
  }, [dataUrl]);

  if (!dataUrl) return <EmptyState className="p-6">Excel 文件数据不可用</EmptyState>;
  if (error) return <EmptyState className="p-6 text-text-error-primary">Excel 预览失败：{error}</EmptyState>;
  if (!sheets.length) return <EmptyState className="p-6">正在加载 Excel 文件…</EmptyState>;
  const sheet = sheets[active] ?? sheets[0];
  const columns = Math.max(1, ...sheet.rows.map((row) => row.length));
  return <div className="flex min-h-0 flex-1 flex-col bg-background-secondary-default">
    <div className="flex min-h-10 shrink-0 items-center gap-2 border-b border-border-button-default bg-background-primary-default px-3">
      <span className="min-w-0 max-w-64 truncate text-body-medium text-text-primary" title={name}>{name}</span>
      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">{sheets.map((item, index) => <button key={item.name} type="button" onClick={() => setActive(index)} className={`shrink-0 rounded px-2 py-1 text-caption-1-medium ${index === active ? "bg-background-tertiary-default text-text-primary" : "text-text-secondary hover:bg-background-tertiary-default"}`}>{item.name}</button>)}</div>
      {sheet.truncated && <span className="shrink-0 text-caption-1-regular text-text-tertiary">已限制显示 5000 行 / 100 列</span>}
    </div>
    <div className="min-h-0 flex-1 overflow-auto p-4"><table className="border-collapse bg-background-primary-default text-left text-caption-1-regular"><thead><tr>{Array.from({ length: columns }, (_, index) => <th key={index} className="sticky top-0 z-10 min-w-24 border border-border-button-default bg-background-tertiary-default px-2 py-1 font-semibold">{columnName(index)}</th>)}</tr></thead><tbody>{sheet.rows.map((row, rowIndex) => <tr key={rowIndex} className="hover:bg-background-tertiary-default">{Array.from({ length: columns }, (_, colIndex) => <td key={colIndex} className="max-w-[28rem] whitespace-pre-wrap border border-border-button-default px-2 py-1 align-top">{row[colIndex] ?? ""}</td>)}</tr>)}</tbody></table></div>
  </div>;
}
