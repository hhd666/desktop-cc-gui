import { useEffect, useState } from "react";
import JSZip from "jszip";
import { EmptyState } from "@/components/base/empty-state";

type PositionedElement = { kind: "text" | "image"; value: string; left: number; top: number; width: number; height: number };
type Slide = { elements: PositionedElement[] };
const EMU_W = 9144000;
const EMU_H = 5143500;

function decodeDataUrl(dataUrl: string) { const i = dataUrl.indexOf(","); if (i < 0) throw new Error("PPTX 数据格式无效"); const s = atob(dataUrl.slice(i + 1)); const b = new Uint8Array(s.length); for (let n = 0; n < s.length; n++) b[n] = s.charCodeAt(n); return b.buffer; }
function attr(node: globalThis.Element | null, name: string) { return Number(node?.getAttribute(name) ?? 0); }
function box(node: globalThis.Element) { const off = node.getElementsByTagNameNS("*", "off")[0]; const ext = node.getElementsByTagNameNS("*", "ext")[0]; return { left: attr(off, "x") / EMU_W * 100, top: attr(off, "y") / EMU_H * 100, width: attr(ext, "cx") / EMU_W * 100, height: attr(ext, "cy") / EMU_H * 100 }; }
function mime(path: string) { const ext = path.split(".").pop()?.toLowerCase(); return ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "png" ? "image/png" : ext === "gif" ? "image/gif" : "image/svg+xml"; }
async function parsePptx(data: ArrayBuffer): Promise<Slide[]> {
  const zip = await JSZip.loadAsync(data); const names = Object.keys(zip.files).filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x)).sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]));
  const slides: Slide[] = [];
  for (const fileName of names) {
    const xml = new DOMParser().parseFromString(await zip.file(fileName)!.async("text"), "application/xml"); const elements: PositionedElement[] = [];
    for (const shape of Array.from(xml.getElementsByTagNameNS("*", "sp"))) { const value = Array.from(shape.getElementsByTagNameNS("*", "t")).map((x) => x.textContent ?? "").join(""); if (value.trim()) elements.push({ kind: "text", value, ...box(shape) }); }
    const relsName = `ppt/slides/_rels/${fileName.split("/").pop()}.rels`; const relsXml = zip.file(relsName) ? new DOMParser().parseFromString(await zip.file(relsName)!.async("text"), "application/xml") : null; const rels = new Map(Array.from(relsXml?.getElementsByTagNameNS("*", "Relationship") ?? []).map((r) => [r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? ""]));
    for (const pic of Array.from(xml.getElementsByTagNameNS("*", "pic"))) { const id = pic.getElementsByTagNameNS("*", "blip")[0]?.getAttribute("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed") ?? pic.getElementsByTagNameNS("*", "blip")[0]?.getAttribute("r:embed"); const target = id ? rels.get(id) : null; if (!target) continue; const path = target.startsWith("../") ? `ppt/${target.replace(/^\.\.\//, "")}` : target.startsWith("/") ? target.slice(1) : `ppt/slides/${target}`; const entry = zip.file(path); if (!entry) continue; const src = `data:${mime(path)};base64,${await entry.async("base64")}`; elements.push({ kind: "image", value: src, ...box(pic) }); }
    slides.push({ elements });
  }
  return slides;
}

export function PresentationFileView({ name, dataUrl }: { name: string; dataUrl: string | null }) {
  const [slides, setSlides] = useState<Slide[]>([]); const [active, setActive] = useState(0); const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!dataUrl) return; let alive = true; setSlides([]); setActive(0); setError(null); void parsePptx(decodeDataUrl(dataUrl)).then((value) => alive && setSlides(value)).catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e))); return () => { alive = false; }; }, [dataUrl]);
  if (!dataUrl) return <EmptyState className="p-6">PPTX 数据不可用</EmptyState>; if (error) return <EmptyState className="p-6 text-text-error-primary">PPTX 预览失败：{error}</EmptyState>; if (!slides.length) return <EmptyState className="p-6">正在加载 PPTX…</EmptyState>;
  const slide = slides[active];
  return <div className="flex min-h-0 flex-1 flex-col bg-background-secondary-default"><div className="flex h-10 shrink-0 items-center gap-2 border-b border-border-button-default bg-background-primary-default px-3"><span className="min-w-0 flex-1 truncate text-body-medium text-text-primary" title={name}>{name}</span><button type="button" disabled={active <= 0} onClick={() => setActive((n) => n - 1)} className="rounded border border-border-button-default px-2 py-0.5 text-caption-1-medium">上一页</button><span className="text-caption-1-regular text-text-tertiary">{active + 1} / {slides.length}</span><button type="button" disabled={active >= slides.length - 1} onClick={() => setActive((n) => n + 1)} className="rounded border border-border-button-default px-2 py-0.5 text-caption-1-medium">下一页</button></div><div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-6"><div className="relative aspect-video w-full max-w-6xl overflow-hidden bg-white shadow-lg">{slide.elements.map((item, i) => item.kind === "image" ? <img key={i} src={item.value} alt="" className="absolute object-contain" style={{ left: `${item.left}%`, top: `${item.top}%`, width: `${item.width}%`, height: `${item.height}%` }} /> : <div key={i} className="absolute overflow-hidden whitespace-pre-wrap text-black" style={{ left: `${item.left}%`, top: `${item.top}%`, width: `${item.width}%`, height: `${item.height}%`, fontSize: "clamp(10px, 1.6vw, 28px)", lineHeight: 1.2 }}>{item.value}</div>)}</div></div></div>;
}
