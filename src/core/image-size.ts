export interface Size {
  width: number;
  height: number;
}

// Claude reads pictures in 28-pixel squares and shrinks anything over these limits, which would shift the text boxes.
const SQUARE = 28;
const LONGEST_SIDE = 2576;
const MOST_SQUARES = 4784;

function fits({ width, height }: Size): boolean {
  const across = Math.ceil(width / SQUARE);
  const down = Math.ceil(height / SQUARE);
  return Math.max(across, down) * SQUARE <= LONGEST_SIDE && across * down <= MOST_SQUARES;
}

/** The largest size with the same shape that Claude reads without scaling it. */
export function fitForClaude(width: number, height: number): Size {
  if (fits({ width, height })) return { width, height };
  const aspect = Math.max(width, height) / Math.min(width, height);
  const withLongSide = (long: number): Size => {
    const short = Math.max(Math.round(long / aspect), 1);
    return width >= height ? { width: long, height: short } : { width: short, height: long };
  };
  let low = 1;
  let high = Math.max(width, height);
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (fits(withLongSide(middle))) low = middle;
    else high = middle;
  }
  return withLongSide(low);
}
