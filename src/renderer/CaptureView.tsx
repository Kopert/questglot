import { useEffect, useMemo, useRef, useState } from "react";
import type { Block, Capture } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import { layoutOverlay, type Measure } from "./overlay-layout.ts";

/** Measures with a hidden element that has the same style as the real ones, so both wrap in the same places. */
const measure: Measure = (text, fontPx, widthPx) => {
  const probe = document.createElement("div");
  probe.className = "overlay probe";
  probe.style.fontSize = `${String(fontPx)}px`;
  probe.style.width = `${String(widthPx)}px`;
  probe.textContent = text;
  document.body.append(probe);
  const { width, height } = probe.getBoundingClientRect();
  probe.remove();
  return { width: Math.ceil(width), height: Math.ceil(height) };
};

function useImage(captureId: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    let created: string | null = null;
    bridge.image(captureId).then((png) => {
      if (!current) return;
      created = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: "image/png" }));
      setUrl(created);
    }, () => { if (current) setUrl(null); });
    return () => {
      current = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [captureId]);
  return url;
}

function Overlay({ blocks, capture, width }: { blocks: readonly Block[]; capture: Capture; width: number }) {
  const placed = useMemo(() => {
    const scale = width / capture.width;
    const shown = blocks.map((block) => ({
      ...block,
      box: block.box && { x1: block.box.x1 * scale, y1: block.box.y1 * scale, x2: block.box.x2 * scale, y2: block.box.y2 * scale },
    }));
    return layoutOverlay(shown, { width, height: capture.height * scale }, measure);
  }, [blocks, capture.width, capture.height, width]);
  return placed.map(({ block, box, fontPx }, i) => (
    <div key={i} className="overlay" style={{ left: box.x1, top: box.y1, width: box.x2 - box.x1, height: box.y2 - box.y1, fontSize: fontPx }}>
      {block.translation}
    </div>
  ));
}

/** The picture, as wide as the window allows while the buttons and some text stay visible. */
export function CaptureView({ capture, overlay }: { capture: Capture; overlay: boolean }) {
  const url = useImage(capture.id);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(() => { setWidth(element.clientWidth); });
    observer.observe(element);
    return () => { observer.disconnect(); };
  }, []);
  const ratio = capture.width / capture.height;
  return (
    <div ref={frame} className="picture" style={{ aspectRatio: String(ratio), width: `min(100%, calc((100vh - 270px) * ${String(ratio)}))` }}>
      {url ? <img src={url} alt="Capture" /> : null}
      {overlay && width > 0 && capture.result ? <Overlay blocks={capture.result.blocks} capture={capture} width={width} /> : null}
    </div>
  );
}
