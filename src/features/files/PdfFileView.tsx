import { useEffect, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerSrc from "pdfjs-dist/build/pdf.worker.mjs?url";
import { EmptyState } from "@/components/base/empty-state";

GlobalWorkerOptions.workerSrc = workerSrc;
type OutlineNode = { title: string; page: number | null; items: OutlineNode[] };

function ensureResolvers() {
  const P = Promise as typeof Promise & { withResolvers?: unknown };
  if (Object.prototype.hasOwnProperty.call(P, "withResolvers")) return;
  Object.defineProperty(P, "withResolvers", { configurable: true, value: <T,>() => {
    let resolve!: (v: T | PromiseLike<T>) => void; let reject!: (e?: unknown) => void;
    const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
    return { promise, resolve, reject };
  }});
}
function decode(data: string) {
  const i = data.indexOf(","); if (i < 0) throw new Error("PDF 数据格式无效");
  const s = atob(data.slice(i + 1)); const out = new Uint8Array(s.length);
  for (let n = 0; n < s.length; n++) out[n] = s.charCodeAt(n); return out;
}
async function destPage(pdf: PDFDocumentProxy, dest: unknown) {
  try { const d = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(d)) return null;
    return typeof d[0] === "number" ? d[0] + 1 : d[0] ? (await pdf.getPageIndex(d[0] as never)) + 1 : null;
  } catch { return null; }
}
async function readOutline(pdf: PDFDocumentProxy, rows: unknown[]): Promise<OutlineNode[]> {
  return Promise.all((rows ?? []).map(async (raw) => {
    const x = raw as { title?: string; dest?: unknown; items?: unknown[] };
    return { title: x.title || "未命名书签", page: await destPage(pdf, x.dest), items: await readOutline(pdf, x.items ?? []) };
  }));
}

function PdfPage({ pdf, page, scale }: { pdf: PDFDocumentProxy; page: number; scale: number }) {
  const canvas = useRef<HTMLCanvasElement>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true; let renderTask: { cancel: () => void; promise: Promise<unknown> } | null = null;
    void pdf.getPage(page).then(async (p) => {
      if (!alive || !canvas.current) return;
      const viewport = p.getViewport({ scale }); const c = canvas.current; const ctx = c.getContext("2d");
      if (!ctx) throw new Error("无法创建 PDF 画布");
      c.width = Math.ceil(viewport.width); c.height = Math.ceil(viewport.height);
      c.style.width = `${Math.ceil(viewport.width / devicePixelRatio)}px`; c.style.height = `${Math.ceil(viewport.height / devicePixelRatio)}px`;
      renderTask = p.render({ canvasContext: ctx, viewport }); await renderTask.promise;
    }).catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : String(e)); });
    return () => { alive = false; renderTask?.cancel(); };
  }, [pdf, page, scale]);
  return <div className="relative flex items-center justify-center rounded-sm bg-white p-2 shadow-lg" data-pdf-page={page}>
    {error ? <span className="p-6 text-caption-1-regular text-text-error-primary">第 {page} 页渲染失败：{error}</span> : <canvas ref={canvas} className="block max-w-none" aria-hidden="true" />}
  </div>;
}
function OutlineTree({ rows, select, depth = 0 }: { rows: OutlineNode[]; select: (page: number) => void; depth?: number }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return <>{rows.map((x, i) => { const key = `${depth}-${i}-${x.title}`; const expanded = open[key] ?? depth < 1; return <div key={key}>
    <div className="flex items-center gap-1">{x.items.length > 0 && <button type="button" className="size-5" onClick={() => setOpen((s) => ({ ...s, [key]: !expanded }))}>{expanded ? "▾" : "▸"}</button>}
      <button type="button" disabled={x.page === null} onClick={() => x.page && select(x.page)} className="min-w-0 flex-1 truncate rounded px-1 py-1 text-left text-caption-1-regular text-text-secondary hover:bg-background-tertiary-default" style={{ paddingLeft: x.items.length ? undefined : 24 }}>{x.title}</button>
    </div>{expanded && x.items.length > 0 && <div className="border-l border-border-button-default pl-2"><OutlineTree rows={x.items} select={select} depth={depth + 1} /></div>}</div>; })}</>;
}

export function PdfFileView({ name, dataUrl }: { name: string; dataUrl: string | null }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null); const [outline, setOutline] = useState<OutlineNode[]>([]);
  const [page, setPage] = useState(1); const [input, setInput] = useState("1"); const [scale, setScale] = useState(1.15);
  const [spread, setSpread] = useState(false); const [sidebar, setSidebar] = useState(false); const [error, setError] = useState<string | null>(null);
  const [rendered, setRendered] = useState<Set<number>>(() => new Set<number>()); const renderedRef = useRef<Set<number>>(new Set<number>()); const [dimensions, setDimensions] = useState<Record<number, { width: number; height: number }>>({});
  const scroll = useRef<HTMLDivElement>(null); const refs = useRef<Map<number, HTMLDivElement>>(new Map<number, HTMLDivElement>());
  useEffect(() => {
    if (!dataUrl) return; let alive = true; ensureResolvers(); setPdf(null); setOutline([]); setDimensions({}); setError(null); setPage(1); setInput("1");
    let task: ReturnType<typeof getDocument> | null = null;
    try { task = getDocument({ data: decode(dataUrl), isEvalSupported: false, useWorkerFetch: false, isOffscreenCanvasSupported: false });
      void task.promise.then(async (loaded) => { if (!alive) return void loaded.destroy(); setPdf(loaded); setOutline(await readOutline(loaded, await loaded.getOutline() ?? [])); const sizes = await Promise.all(Array.from({ length: loaded.numPages }, async (_, i) => { const p = await loaded.getPage(i + 1); const v = p.getViewport({ scale: 1 }); return [i + 1, { width: v.width, height: v.height }] as const; })); if (alive) setDimensions(Object.fromEntries(sizes)); })
        .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    return () => { alive = false; void task?.destroy(); };
  }, [dataUrl]);
  const priority = (current: number, count: number) => { const next = new Set<number>(); for (let n = Math.max(1, current - 3); n <= Math.min(count, current + 3); n += 1) next.add(n); return next; };
  const promote = (current: number) => { if (!pdf) return; const next = new Set(renderedRef.current); for (const n of priority(current, pdf.numPages)) next.add(n); renderedRef.current = next; setRendered(next); };
  const onScroll = () => { const el = scroll.current; if (!el || !pdf) return; const top = el.getBoundingClientRect().top; let current = page; let distance = Infinity; for (const [n, node] of refs.current) { const d = Math.abs(node.getBoundingClientRect().top - top - 16); if (d < distance) { distance = d; current = n; } } setPage(current); setInput(String(current)); promote(current); };
  useEffect(() => { const el = scroll.current; if (!el) return; el.addEventListener("scroll", onScroll, { passive: true }); return () => el.removeEventListener("scroll", onScroll); });
  useEffect(() => { if (!pdf) return; renderedRef.current = new Set(); setRendered(new Set()); promote(page); }, [pdf]);
  useEffect(() => { if (pdf) promote(page); }, [page]);
  useEffect(() => { if (pdf) { renderedRef.current = new Set(); setRendered(new Set()); promote(page); } }, [scale]);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === "PageDown") { e.preventDefault(); jump(Math.min(pdf?.numPages ?? 1, page + 1)); } if (e.key === "PageUp") { e.preventDefault(); jump(Math.max(1, page - 1)); } if (e.ctrlKey && (e.key === "+" || e.key === "=")) { e.preventDefault(); setScale((n) => Math.min(3, n + .1)); } if (e.ctrlKey && e.key === "-") { e.preventDefault(); setScale((n) => Math.max(.5, n - .1)); } if (e.ctrlKey && e.key === "0") { e.preventDefault(); setScale(1.15); } }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); });
  function jump(n: number) { refs.current.get(n)?.scrollIntoView({ block: "start" }); setPage(n); setInput(String(n)); promote(n); }
  function wheel(e: React.WheelEvent<HTMLDivElement>) { if (e.ctrlKey) { e.preventDefault(); setScale((n) => Math.max(.5, Math.min(3, n + (e.deltaY < 0 ? .1 : -.1)))); } }
  if (!dataUrl) return <EmptyState className="p-6">PDF 数据不可用</EmptyState>; if (error) return <EmptyState className="p-6 text-text-error-primary">PDF 预览失败：{error}</EmptyState>; if (!pdf) return <EmptyState className="p-6">正在加载 PDF…</EmptyState>;
  return <div className="flex min-h-0 flex-1 flex-col"><div className="flex h-10 shrink-0 items-center gap-2 border-b border-border-button-default px-3">
    <button type="button" className="rounded-lg border border-border-button-default px-2 py-0.5 text-caption-1-medium" onClick={() => setSidebar((v) => !v)}>{sidebar ? "隐藏目录" : "目录"}</button>
    <span className="min-w-0 flex-1 truncate text-body-medium text-text-primary" title={name}>{name}</span>
    <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); jump(Math.max(1, Math.min(pdf.numPages, Number.parseInt(input, 10) || 1))); }}><input aria-label="页码" value={input} onChange={(e) => setInput(e.target.value)} className="w-12 rounded border border-border-button-default bg-transparent px-1 text-center text-caption-1-regular" /><span className="text-caption-1-regular text-text-tertiary">/ {pdf.numPages}</span></form>
    <button type="button" disabled={page <= 1} onClick={() => jump(page - 1)} className="rounded-lg border border-border-button-default px-2 py-0.5 text-caption-1-medium">上一页</button><button type="button" disabled={page >= pdf.numPages} onClick={() => jump(page + 1)} className="rounded-lg border border-border-button-default px-2 py-0.5 text-caption-1-medium">下一页</button>
    <button type="button" onClick={() => setScale((n) => Math.max(.5, n - .1))} className="rounded-lg border border-border-button-default px-2 py-0.5">−</button><span className="w-10 text-center text-caption-1-regular text-text-tertiary">{Math.round(scale * 100)}%</span><button type="button" onClick={() => setScale((n) => Math.min(3, n + .1))} className="rounded-lg border border-border-button-default px-2 py-0.5">+</button><button type="button" onClick={() => setScale(1.15)} className="rounded-lg border border-border-button-default px-2 py-0.5 text-caption-1-medium">适合宽度</button><button type="button" onClick={() => setSpread((v) => !v)} className="rounded-lg border border-border-button-default px-2 py-0.5 text-caption-1-medium">{spread ? "单页" : "双页"}</button></div>
    <div className="flex min-h-0 flex-1">{sidebar && <aside className="w-64 shrink-0 overflow-auto border-r border-border-button-default p-2"><div className="mb-2 px-1 text-caption-1-medium text-text-secondary">书签目录</div>{outline.length ? <OutlineTree rows={outline} select={jump} /> : <p className="p-2 text-caption-1-regular text-text-tertiary">此文档没有书签目录</p>}</aside>}
      <div ref={scroll} onWheel={wheel} className={`min-h-0 flex-1 overflow-auto bg-background-secondary-default p-4 ${spread ? "grid auto-rows-max grid-cols-2 items-start justify-items-center gap-4" : "flex flex-col items-center gap-4"}`}>{Array.from({ length: pdf.numPages }, (_, i) => { const n = i + 1; const base = dimensions[n]?.height ?? 792; return <div key={n} ref={(x) => { if (x) refs.current.set(n, x); else refs.current.delete(n); }} className={spread && n === 1 ? "col-span-2" : "w-full flex justify-center"} style={{ height: base * scale + 16 }}>{rendered.has(n) && <PdfPage pdf={pdf} page={n} scale={scale} />}</div>; })}</div></div></div>;
}
