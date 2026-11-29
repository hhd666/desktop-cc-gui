import { useEffect, useState } from "react";
import DOMPurify from "dompurify";
import mammoth from "mammoth";
import { EmptyState } from "@/components/base/empty-state";

function decodeDataUrl(dataUrl: string): ArrayBuffer {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("Word 文档数据格式无效");
  const encoded = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) bytes[i] = encoded.charCodeAt(i);
  return bytes.buffer;
}

export function WordFileView({ name, dataUrl }: { name: string; dataUrl: string | null }) {
  const [html, setHtml] = useState<string | null>(null);
  const [warnings, setWarnings] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dataUrl) return;
    let alive = true;
    setHtml(null);
    setWarnings(0);
    setError(null);
    void mammoth.convertToHtml({ arrayBuffer: decodeDataUrl(dataUrl) })
      .then((result) => {
        if (!alive) return;
        setHtml(DOMPurify.sanitize(result.value, { USE_PROFILES: { html: true } }));
        setWarnings(result.messages.length);
      })
      .catch((cause: unknown) => {
        if (alive) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => { alive = false; };
  }, [dataUrl]);

  if (!dataUrl) return <EmptyState className="p-6">Word 文档数据不可用</EmptyState>;
  if (error) return <EmptyState className="p-6 text-text-error-primary">Word 预览失败：{error}</EmptyState>;
  if (html === null) return <EmptyState className="p-6">正在加载 Word 文档…</EmptyState>;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background-secondary-default">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border-button-default bg-background-primary-default px-3">
        <span className="min-w-0 flex-1 truncate text-body-medium text-text-primary" title={name}>{name}</span>
        {warnings > 0 && <span className="text-caption-1-regular text-text-tertiary">部分格式可能未完全还原</span>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-6">
        <article className="mx-auto min-h-full max-w-4xl bg-white px-12 py-10 text-[15px] leading-7 text-black shadow-sm [&_h1]:mb-5 [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mb-4 [&_h2]:mt-8 [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mb-3 [&_h3]:mt-6 [&_h3]:text-xl [&_h3]:font-semibold [&_p]:mb-4 [&_table]:my-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-gray-300 [&_td]:p-2 [&_th]:border [&_th]:border-gray-300 [&_th]:bg-gray-100 [&_th]:p-2 [&_img]:max-w-full" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
