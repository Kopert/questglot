import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Block, Capture } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import type { Shot } from "./shot.ts";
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

const sizes = (width: number, height: number) => ({ aspectRatio: String(width / height), width: `min(100%, calc((100vh - 270px) * ${String(width / height)}))` });

/** A picture that was just taken, before it is saved. */
export function ShotView({ picture }: { picture: OffscreenCanvas }) {
  return <div className="picture" style={sizes(picture.width, picture.height)}><ShotPicture picture={picture} /></div>;
}

function ShotPicture({ picture }: { picture: OffscreenCanvas }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => { canvas.current?.getContext("2d")?.drawImage(picture, 0, 0); }, [picture]);
  return <canvas key={`${String(picture.width)}x${String(picture.height)}`} ref={canvas} width={picture.width} height={picture.height} />;
}

/** The picture, as wide as the window allows while the buttons and some text stay visible. `shot` is what the page itself still has of it. */
export function CaptureView({ capture, overlay, shot = null }: { capture: Capture; overlay: boolean; shot?: Shot | null }) {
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
  return (
    <div ref={frame} className="picture" style={sizes(capture.width, capture.height)}>
      {shot?.hash === capture.hash ? <ShotPicture picture={shot.picture} /> : null}
      {url ? <img src={url} alt="Capture" /> : null}
      {overlay && width > 0 && capture.result ? <Overlay blocks={capture.result.blocks} capture={capture} width={width} /> : null}
    </div>
  );
}
