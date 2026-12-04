/*
 * Which of the chart's columns take room, for the rows in view: Sweat Shop's
 * column window (src/ui/chart/column-window.ts there), brought over.
 *
 * A chart laid out stitch over stitch has empty columns wherever a stitch is
 * yet to be made or has been taken in: under every make-one, all the way down
 * the yoke, and over every decrease, all the way up a sleeve. They are true to
 * the knitting, but only where the rows that make them are in view. Scrolled
 * to the neck, the rib is a hundred-odd stitches spread across the width of
 * the yoke, and what a knitter wants to see is those stitches side by side,
 * as they are on the needles. So a column takes room only while a row in
 * view has a stitch in it, and scrolling a make-one's row into view parts the
 * columns either side of it.
 *
 * But only to bring together stitches that touch in the knitted work: a
 * column closes while, in some row in view, it stands between two stitches
 * worked one straight after the other. Where nothing beyond it is a
 * neighbour of what is before it - the body's columns between the two
 * sleeves' cuffs, past the hem - it stays as the paper it is.
 *
 * Kept up as the view moves rather than counted afresh: a row coming into
 * view costs a step per stitch in it, and the columns' places are worked out
 * again only when the set of columns showing changes.
 */

export interface ColumnMap {
  /** How many columns take room. */
  showing: number;
  /** For each column, how many columns taking room stand to its left: those with a higher number. */
  leftOf: Int32Array;
  /** The columns taking room, left to right. */
  order: Int32Array;
}

export const everyColumn = (columns: number): ColumnMap => mapOf(columns, () => true);

const mapOf = (columns: number, shows: (column: number) => boolean): ColumnMap => {
  const leftOf = new Int32Array(columns + 2);
  const order: number[] = [];
  let showing = 0;
  for (let c = columns + 1; c >= 0; c--) {
    leftOf[c] = showing;
    if (c >= 1 && c <= columns && shows(c)) {
      showing++;
      order.push(c);
    }
  }
  return { showing, leftOf, order: Int32Array.from(order) };
};

export class ColumnWindow {
  /** How many rows in view have a stitch in each column. */
  private readonly count: Int32Array;
  /** Summed from column 1, how many rows in view have two touching stitches either side of a column. */
  private readonly spans: Int32Array;
  private readonly shows: Uint8Array;
  /** Each row's stitches' columns, in order, and whether each touches the next along the row. */
  private readonly cols: Int32Array[];
  private readonly joins: Uint8Array[];
  first = 1;
  last = 0;
  map: ColumnMap;

  constructor(
    rows: Int32Array[],
    column: Float32Array,
    readonly columns: number,
    /** Whether two stitches next to each other along a row of the chart touch in the knitting. */
    joined: (a: number, b: number) => boolean,
  ) {
    this.count = new Int32Array(columns + 2);
    this.spans = new Int32Array(columns + 2);
    this.shows = new Uint8Array(columns + 2);
    this.shows.fill(1, 1, columns + 1);
    this.cols = rows.map((row) => Int32Array.from(row, (s) => Math.round(column[s])));
    this.joins = rows.map((row, r) => {
      const out = new Uint8Array(row.length);
      for (let k = 0; k + 1 < row.length; k++) {
        if (this.cols[r][k + 1] > this.cols[r][k] + 1 && joined(row[k], row[k + 1])) out[k] = 1;
      }
      return out;
    });
    this.map = everyColumn(columns);
  }

  /** Brings the rows in view to these, and says whether that changed which columns take room. */
  moveTo(first: number, last: number): boolean {
    const rows = this.cols.length - 1;
    first = Math.max(1, first);
    last = Math.min(rows, last);
    if (first === this.first && last === this.last) return false;
    // Rows coming into view are counted in before those leaving are counted out.
    for (let r = first; r <= last; r++) if (r < this.first || r > this.last) this.add(r, 1);
    for (let r = this.first; r <= this.last; r++) if (r < first || r > last) this.add(r, -1);
    this.first = first;
    this.last = last;
    let changed = false, between = 0;
    for (let c = 1; c <= this.columns; c++) {
      between += this.spans[c];
      const now = this.count[c] > 0 || between <= 0 ? 1 : 0;
      if (now !== this.shows[c]) { this.shows[c] = now; changed = true; }
    }
    if (changed) this.map = mapOf(this.columns, (c) => !!this.shows[c]);
    return changed;
  }

  private add(r: number, by: 1 | -1) {
    const cols = this.cols[r], joins = this.joins[r];
    for (let k = 0; k < cols.length; k++) {
      this.count[cols[k]] += by;
      if (joins[k]) {
        this.spans[cols[k] + 1] += by;
        this.spans[cols[k + 1]] -= by;
      }
    }
  }
}
