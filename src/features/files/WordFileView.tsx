import { useEffect, useRef, useState } from "react";
import { renderAsync } from "docx-preview";
import { EmptyState } from "@/components/base/empty-state";
import "./docx-preview.css";

function decodeDataUrl(dataUrl: string): ArrayBuffer {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("Word 文档数据格式无效");
  const encoded = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) bytes[i] = encoded.charCodeAt(i);
  return bytes.buffer;
}

export function WordFileView({ name, dataUrl }: { name: string; dataUrl: string | null }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const styleRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dataUrl || !bodyRef.current || !styleRef.current) return;
    let alive = true;
    bodyRef.current.replaceChildren();
    styleRef.current.replaceChildren();
    setReady(false); setError(null);
    void renderAsync(decodeDataUrl(dataUrl), bodyRef.current, styleRef.current, {
      inWrapper: true, breakPages: true, renderHeaders: true, renderFooters: true,
      renderFootnotes: true, renderEndnotes: true, useBase64URL: true,
      ignoreWidth: false, ignoreHeight: false, ignoreLastRenderedPageBreak: false,
      className: "ccgui-docx",
      renderChanges: false, renderComments: false,
    }).then(() => { if (alive) setReady(true); }).catch((cause: unknown) => {
      if (alive) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => { alive = false; bodyRef.current?.replaceChildren(); styleRef.current?.replaceChildren(); };
  }, [dataUrl]);

  if (!dataUrl) return <EmptyState className="p-6">Word 文档数据不可用</EmptyState>;
  if (error) return <EmptyState className="p-6 text-text-error-primary">Word 预览失败：{error}</EmptyState>;
  return <div className="flex min-h-0 flex-1 flex-col bg-background-secondary-default">
    <div className="flex h-10 shrink-0 items-center border-b border-border-button-default bg-background-primary-default px-3"><span className="truncate text-body-medium text-text-primary" title={name}>{name}</span></div>
    {!ready && <div className="absolute inset-0 flex items-center justify-center text-body-medium text-text-tertiary">正在加载 Word 文档…</div>}
    <div className="min-h-0 flex-1 overflow-auto p-6"><div ref={styleRef} aria-hidden="true" /><div ref={bodyRef} className="docx-preview-host mx-auto" /></div>
  </div>;
}
