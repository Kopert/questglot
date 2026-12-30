import { useEffect, useRef, useState } from "react";
import { cropArea } from "../core/crop.ts";
import type { Size } from "../core/image-size.ts";
import type { Profile } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import { drawPreview } from "./stream.ts";

const SIDES = [["top", "Top"], ["right", "Right"], ["bottom", "Bottom"], ["left", "Left"]] as const;
const REFRESH_MS = 200;
const percent = (part: number, whole: number): string => `${String((100 * part) / whole)}%`;

export function CropSettings({ profile, streaming }: { profile: Profile; streaming: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  useEffect(() => {
    if (!streaming) return undefined;
    const draw = (): void => {
      const drawn = canvas.current && drawPreview(canvas.current);
      if (drawn) setSize((old) => (old?.width === drawn.width && old.height === drawn.height ? old : drawn));
    };
    const timer = setInterval(draw, REFRESH_MS);
    draw();
    return () => { clearInterval(timer); };
  }, [streaming]);
  const area = size && cropArea(size, profile.crop);
  return (
    <section>
      <h3>Crop</h3>
      <p className="quiet">Pixels to cut off, such as a title bar. New captures use it.</p>
      {streaming ? (
        <div className="preview">
          <canvas ref={canvas} />
          {size && area ? (
            <div className="kept" style={{ left: percent(area.x, size.width), top: percent(area.y, size.height), width: percent(area.width, size.width), height: percent(area.height, size.height) }} />
          ) : null}
        </div>
      ) : <p>Choose the game window to see the crop.</p>}
      <div className="sides">
        {SIDES.map(([side, name]) => (
          <label key={side} className="field">
            <span>{name}</span>
            <input type="number" min={0} max={9999} value={profile.crop[side]} onChange={(event) => {
              const value = Math.min(Math.max(Math.round(event.target.valueAsNumber) || 0, 0), 9999);
              void bridge.command({ type: "change-profile", crop: { ...profile.crop, [side]: value } });
            }} />
          </label>
        ))}
      </div>
    </section>
  );
}
