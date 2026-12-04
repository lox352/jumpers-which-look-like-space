import { knit, Construction } from "../garment/garment";
import { Gauge, sizeById } from "../garment/sizes";
import { even } from "./projection";

/*
 * The even projection takes a second or two: worked out away from the page,
 * so the page keeps moving while it is.
 */

export interface EvenRequest {
  id: number;
  construction: Construction;
  size: string;
  gauge: Gauge;
  wrist?: [number, number];
  positions: Float32Array;
}

export type EvenReply = { id: number; progress: number } | { id: number; directions: Float32Array };

// The page's types know a window, not a worker: only the two things a worker does here.
const scope = self as unknown as {
  onmessage: (e: MessageEvent<EvenRequest>) => void;
  postMessage: (message: EvenReply, transfer?: Transferable[]) => void;
};

scope.onmessage = (e: MessageEvent<EvenRequest>) => {
  const { id, construction, size, gauge, wrist, positions } = e.data;
  const garment = knit(construction, sizeById(size), gauge, { wrist });
  const directions = even(garment, { positions, onProgress: (progress) => scope.postMessage({ id, progress }) });
  scope.postMessage({ id, directions }, [directions.buffer]);
};
