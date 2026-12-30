import type { Crop, WindowFrame } from "../shared/types.ts";
import type { Size } from "./image-size.ts";

export interface Area extends Size {
  x: number;
  y: number;
}

/** The part of a picture that is kept. A crop that would leave nothing, such as after a window shrank, is ignored. */
export function cropArea(picture: Size, crop: Crop): Area {
  const width = picture.width - crop.left - crop.right;
  const height = picture.height - crop.top - crop.bottom;
  if (width < 1 || height < 1) return { x: 0, y: 0, width: picture.width, height: picture.height };
  return { x: crop.left, y: crop.top, width, height };
}

const SIZE_TOLERANCE = 2;

/** The crop set by hand plus the measured frame, if that was measured for a picture of this size. */
export function totalCrop(crop: Crop, frame: WindowFrame | null, picture: Size): Crop {
  if (!frame || Math.abs(frame.size.width - picture.width) > SIZE_TOLERANCE || Math.abs(frame.size.height - picture.height) > SIZE_TOLERANCE) return crop;
  return { top: crop.top + frame.crop.top, right: crop.right + frame.crop.right, bottom: crop.bottom + frame.crop.bottom, left: crop.left + frame.crop.left };
}
