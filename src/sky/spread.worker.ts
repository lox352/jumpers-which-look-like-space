import { BackNeck, Construction, knit } from "../garment/garment";
import { Gauge, sizeById } from "../garment/sizes";
import { conformal } from "./conformal";
import { even } from "./even";

/*
 * The projections that are worked out, not read off - the even one and the
 * conformal one - take a second or more: worked out away from the page, so
 * the page keeps moving while they are.
 */

export type SpreadKind = "even" | "conformal";

export interface SpreadRequest {
  id: number;
  kind: SpreadKind;
  construction: Construction;
  size: string;
  gauge: Gauge;
  wrist?: [number, number];
  backNeck: BackNeck;
  positions: Float32Array;
}

export type SpreadReply = { id: number; progress: number } | { id: number; directions: Float32Array };

/** The tension both maps are worked out at, and carried back from: see conformal's `coarse`. */
const COARSE: Gauge = { stitches: 16, rows: 16 };

// The page's types know a window, not a worker: only the two things a worker does here.
const scope = self as unknown as {
  onmessage: (e: MessageEvent<SpreadRequest>) => void;
  postMessage: (message: SpreadReply, transfer?: Transferable[]) => void;
};

scope.onmessage = (e: MessageEvent<SpreadRequest>) => {
  const { id, kind, construction, size, gauge, wrist, backNeck, positions } = e.data;
  const garment = knit(construction, sizeById(size), gauge, { wrist, backNeck });
  const onProgress = (progress: number) => scope.postMessage({ id, progress });
  const coarse = gauge.stitches > COARSE.stitches + 4 ? knit(construction, sizeById(size), COARSE, { wrist, backNeck }) : undefined;
  // Each sleeve cut down its underarm: folded there, or not, on the page (see fold.ts), which takes no time.
  const directions = kind === "conformal"
    ? conformal(garment, { positions, onProgress, coarse }).directions
    : even(garment, { positions, onProgress, coarse });
  scope.postMessage({ id, directions }, [directions.buffer]);
};
