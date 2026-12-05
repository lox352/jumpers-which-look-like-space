import React from "react";
import { type ChartLayout, rowName } from "../../reading/layout";
import type { Hold, Join, NeedleChange, Turn } from "./chart-marks";
import type { HoldRegion } from "../../reading/holds";
import type { MarkerLine } from "../../reading/view";
import type { Break } from "./breaks";

/**
 * What the chart marks besides its stitches, in words: where the knitting is
 * joined, where the needles change, where sleeves go on hold, where a short
 * row turns, what is on hold now, which rows are hatched and where the
 * chart is torn apart.
 *
 * A chart drawn on canvases has nothing in it for a screen reader to find, as
 * the vectors' titles were, so it is said here instead, beside the chart and
 * unseen. Each item carries what it is in `data-note`.
 */
const ChartNotes: React.FC<{
  layout: ChartLayout;
  join?: Join;
  turns: Turn[];
  holds: Hold[];
  needles: NeedleChange[];
  onHold: HoldRegion[];
  hatch: [number, number][];
  /** What each round is called: "Body, round 76". */
  names?: string[];
  /** The sweater's pieces, to name what is on hold. */
  pieces?: { id: string; label: string }[];
  /** The stitch markers on the needles, each a line up the chart. */
  markers?: MarkerLine[];
  /** Where the chart is torn, what is between two stitches side by side left out. */
  breaks?: Break[];
}> = ({ layout, join, turns, holds, needles, onHold, hatch, names, pieces, markers = [], breaks = [] }) => {
  const roundName = (id: number) => {
    const round = layout.cells.get(id)?.round;
    return round === undefined ? "" : names?.[round - 1] ?? `round ${round}`;
  };
  // A row as the margin numbers it: see rowName.
  const row = (at: number) => rowName(layout, at);
  // What is crosshatched on this chart, once a holder: a block held a part at a time is more than one region.
  const shown = (region: HoldRegion) => {
    for (const id of region.toKnit) if (layout.cells.has(id)) return true;
    return false;
  };
  const onHoldHere = onHold.filter((region, k) => onHold.findIndex((one) => one.holder === region.holder && shown(one)) === k);
  return (
    <ul className="chart-notes visually-hidden" aria-label="Marked on the chart">
      {join && <li data-note="join">Joined in the round after {names?.[join.after - 1] ?? `round ${join.after}`}.</li>}
      {needles.map((change, at) => (
        <li key={`needles-${at}`} data-note="needles">
          The needles are changed to {change.to}mm{change.where ? ` after ${change.where}` : ""}.
        </li>
      ))}
      {holds.map((hold) => (
        <li key={`hold-${hold.before}`} data-note="hold">
          {`${hold.count} stitches go on hold for the ${hold.label.toLowerCase()} in ${roundName(hold.before)}.`}
        </li>
      ))}
      {turns.map((turn) => (
        <li key={`turn-${turn.last}`} data-note="turn">
          A short row turns at the end of {roundName(turn.last)}.
        </li>
      ))}
      {onHoldHere.map((region) => (
        <li key={`on-hold-${region.heldAt}`} data-note="on-hold">
          {`Crosshatched: everything to be knitted from the stitches held for the ${(pieces?.find((piece) => piece.id === region.holder)?.label ?? region.holder).toLowerCase()}.`}
        </li>
      ))}
      {markers.map((line) => (
        <li key={`marker-${line.marker}-${line.from}`} data-note="marker">
          {`A marker for ${line.marker} runs up the chart from row ${row(line.from)} to row ${row(line.to)}.`}
        </li>
      ))}
      {breaks.map((one) => (
        <li key={`break-${one.right}-${one.from}`} data-note="break">
          {(() => {
            // Named by their rounds, which count down where the chart turns round over a graft.
            const [from, to] = [row(one.from), row(one.to)].sort((a, b) => a - b);
            return `Torn apart ${from === to ? `in row ${from}` : `from row ${from} to row ${to}`}: the ${one.between} stitches knitted between the stitches either side are not on this chart.`;
          })()}
        </li>
      ))}
      {hatch.map(([from, to]) => (
        <li key={`hatch-${from}`} data-note="hatch">
          {from === to ? `Row ${row(from)} is hatched` : `Rows ${row(from)} to ${row(to)} are hatched`}: worked with the other side towards you.
        </li>
      ))}
    </ul>
  );
};

export default ChartNotes;
