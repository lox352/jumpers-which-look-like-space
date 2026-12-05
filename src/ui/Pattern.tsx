import { Garment, Piece } from "../garment/garment";
import { PIECE_NAMES, STITCH_WORDS, describeRounds, pieceWords, yarnFor } from "../pattern/instructions";
import { BEAD_SIZES, BEAD_TONES, Bead, FloatReport } from "../sky/chart";
import { Embroidery, threadMetres } from "../sky/embroidery";
import { Matrix, describe } from "../sky/rotation";
import { ballWords, beadTally } from "./Makings";

/*
 * The pattern as a document: what to buy, the tension, and the knitting in
 * words, piece by piece, with the chart for the colours and the beads.
 * Printable.
 */

interface Props {
  garment: Garment;
  beads: Bead[];
  yarnMetres: [number, number];
  floats: FloatReport;
  embroidery?: Embroidery;
  rotation: Matrix;
  night: string;
  milky: string;
  thread: string;
  onChart: () => void;
}

const YOKE_NAMES = { round: "round-yoke", fitted: "fitted-yoke", raglan: "raglan" } as const;

const at = ({ raHours, decDegrees }: { raHours: number; decDegrees: number }) => {
  const h = Math.floor(raHours), m = Math.floor((raHours - h) * 60);
  return `${h}h ${String(m).padStart(2, "0")}m, ${decDegrees >= 0 ? "+" : "−"}${Math.abs(Math.round(decDegrees))}°`;
};

export function Pattern(p: Props) {
  const { garment: g, beads, floats } = p;
  const { size, counts, gauge } = g;
  const yarn = yarnFor(gauge);
  const NEEDLES = { main: yarn.main, rib: yarn.rib };
  const tally = beadTally(beads);
  const { neck, chest } = describe(p.rotation);
  const section = (piece: number) => (
    <ol className="rounds">
      {pieceWords(g, piece).map((w) => (
        <li key={w.from}>
          <span className="round-name">{describeRounds(g, w)}</span>
          <span className="round-text">{w.text}.</span>
          <span className="round-count">{w.stitches} sts</span>
        </li>
      ))}
    </ol>
  );
  const plainRounds = (piece: number) => g.rounds.filter((r) => r.piece === piece && !r.open).length;

  return (
    <article className="pattern">
      <header className="pattern-head">
        <p className="kicker">Jumpers which look like space</p>
        <h1>A {YOKE_NAMES[g.construction]} jumper, chest {size.chestCm}cm</h1>
        <p className="lede">
          Knitted from the top down in the round, in two colours: Night, and the Milky Way. The stars are beads, knitted in as they come; the
          sky is turned so that the neck looks out at {at(neck)} and the chest at {at(chest)}.
        </p>
        <div className="pattern-actions">
          <button className="button" onClick={() => window.print()}>Print</button>
          <button className="button ghost" onClick={p.onChart}>Open the chart</button>
        </div>
      </header>

      <section>
        <h2>Size</h2>
        <dl className="measures">
          <div><dt>Chest</dt><dd>{size.chestCm}cm</dd></div>
          <div><dt>Neck</dt><dd>{size.neckCm}cm</dd></div>
          <div><dt>Yoke depth</dt><dd>{size.yokeDepthCm}cm</dd></div>
          <div><dt>Body, underarm to hem</dt><dd>{size.bodyLengthCm}cm</dd></div>
          <div><dt>Sleeve, underarm to cuff</dt><dd>{size.sleeveLengthCm}cm</dd></div>
          <div><dt>Upper arm</dt><dd>{size.upperArmCm}cm</dd></div>
          <div><dt>Wrist</dt><dd>{size.wristCm}cm</dd></div>
        </dl>
        <p>Finished measurements, to be worn with about 10cm of ease at the chest.</p>
      </section>

      <section>
        <h2>Materials</h2>
        <ul className="materials">
          <li><span className="swatch big" style={{ background: p.night }} /><strong>Night</strong>: {yarn.weight} wool, about {ballWords(p.yarnMetres[0], yarn.metresPer25g)}.</li>
          <li><span className="swatch big" style={{ background: p.milky }} /><strong>Milky Way</strong>: the same wool, about {ballWords(p.yarnMetres[1], yarn.metresPer25g)}.</li>
          <li>{NEEDLES.rib} and {NEEDLES.main} circular needles, 40cm and 80cm long, and double-pointed needles or a long circular for the sleeves.</li>
          <li>Stitch markers, waste yarn, a tapestry needle, and a 0.6–0.75mm crochet hook to place the beads.</li>
          <li>
            {beads.length} beads, with holes big enough to take a doubled strand of the wool:
            <table className="tally">
              <thead>
                <tr><th scope="col" />{BEAD_TONES.map((t) => <th scope="col" key={t.name}><span className="swatch" style={{ background: t.colour }} />{t.name}</th>)}</tr>
              </thead>
              <tbody>
                {BEAD_SIZES.map((s, i) => (
                  <tr key={s.name}><th scope="row">{s.name}<small> {s.note}</small></th>{tally[i].map((n, j) => <td key={j}>{n || "·"}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </li>
          {p.embroidery && (
            <li>
              <span className="swatch big" style={{ background: p.thread }} /><strong>Embroidery thread</strong>: a fine wool or six-stranded cotton, about {threadMetres(p.embroidery)}m, and a
              sharp embroidery needle.
            </li>
          )}
        </ul>
      </section>

      <section>
        <h2>Tension</h2>
        <p>{gauge.stitches} stitches and {gauge.rows} rounds to 10cm over the stranded colourwork, on {NEEDLES.main} needles, after blocking. Knit a swatch in the round, and change needles until it is right: every count in this pattern follows from it. The needles and wool named here are where to start for that tension, not a rule.</p>
      </section>

      <section>
        <h2>Reading the chart</h2>
        <p>
          The chart is the whole jumper, every stitch over the stitch it was knitted into, so a column of the chart is a column of the knitting.
          It reads from the foot up, as it is knitted, and each row from right to left: the round begins on the right, at the middle of the back. A grey
          cell is no stitch at all: under a make-one, nothing was there yet. Above the yoke, each row holds a round of the body and a round of each
          sleeve, side by side; the body, each sleeve and the yoke each have a chart of their own as well.
        </p>
        <p>
          {floats.longest > 7
            ? `Some floats are long: the longest is ${floats.longest} stitches. Catch the yarn not in use behind the work every 5 to 7 stitches, about ${floats.catches} times in all.`
            : "No float is longer than seven stitches."}{" "}
          {floats.twoColourRounds} of the {floats.fabricRounds} rounds use both colours; the rest are one alone.
        </p>
        <p>
          A dot on the chart is a bead. Knit to the stitch, take it off the left needle with the crochet hook, slide the bead down the hook onto it,
          put it back and knit it. Larger beads are the brighter stars.
        </p>
        <h3>Abbreviations</h3>
        <dl className="abbreviations">
          {Object.values(STITCH_WORDS).map((w) => (
            <div key={w.short}><dt>{w.short}</dt><dd>{w.long}.</dd></div>
          ))}
        </dl>
      </section>

      <section>
        <h2>{PIECE_NAMES[Piece.Neck]}</h2>
        <p>With {NEEDLES.rib} needles and Night, cast on {counts.neck} stitches. Join in the round without twisting, and place a marker for the start of the round: the middle of the back.</p>
        {section(Piece.Neck)}
      </section>

      <section>
        <h2>{PIECE_NAMES[Piece.Yoke]}</h2>
        {g.backNeck === "raised" && (
          <p>
            Change to {NEEDLES.main} needles. First raise the back of the neck with German short rows, in Night alone: worked back and forth across
            the back, each pair turning further out, they make the back of the neck {g.rounds.filter((r) => r.open).length - 1} rows higher than the front,
            as a neck is. To turn, turn the work and make a double stitch (DS): with the yarn in front, slip the first stitch purlwise, then pull the
            yarn up over the needle so that the stitch's two legs sit on it. When a later row comes to a double stitch, work its two legs together
            as one stitch.
          </p>
        )}
        <p>
          {g.backNeck === "raised" ? "Then work from the chart" : `Change to ${NEEDLES.main} needles and work from the chart`}, joining the Milky Way yarn where it first appears.
          {g.construction !== "round" && " Where the raglan lines begin, place a marker either side of each sleeve's stitches, and make each line's increases beside its marker, leaning away from it."}
          {" "}The yoke grows from {counts.neck} to {counts.yoke} stitches in {plainRounds(Piece.Yoke)} rounds.
        </p>
        {section(Piece.Yoke)}
      </section>

      <section>
        <h2>{PIECE_NAMES[Piece.Body]}</h2>
        <p>
          The first round divides the yoke: each sleeve's {counts.sleeveTop} stitches go onto waste yarn, and {counts.underarm} stitches are cast on under each
          arm in their place. The body is then {counts.body} stitches, knitted down to the hem.
        </p>
        {section(Piece.Body)}
        <h3>{PIECE_NAMES[Piece.Hem]}</h3>
        <p>Change to {NEEDLES.rib} needles and Night, and break the Milky Way yarn.</p>
        {section(Piece.Hem)}
        <p>Bind off loosely in rib.</p>
      </section>

      <section>
        <h2>Sleeves</h2>
        <p>
          The right sleeve first. Put its {counts.sleeveTop} held stitches back on {NEEDLES.main} needles. Begin at the middle of the underarm's cast-on: pick up
          and knit {counts.underarm / 2} out of it towards the back, knit the held stitches, and pick up and knit {counts.underarm / 2} out of it from the front
          back to the middle: {counts.sleeve} stitches. Place a marker for the start of the round.
        </p>
        {section(Piece.SleeveRight)}
        <h3>Cuff</h3>
        <p>Change to {NEEDLES.rib} needles and Night, and break the Milky Way yarn.</p>
        {section(Piece.CuffRight)}
        <p>Bind off loosely in rib. Knit the left sleeve the same way, from its own chart: the sky on it is its own.</p>
      </section>

      {p.embroidery && (
        <section>
          <h2>Embroidery</h2>
          <p>
            Once the jumper is blocked and dry, embroider the constellations' figures in chain stitch, from bead to bead, along the lines the chart
            draws. Each goes straight from one bead to the next. They pass through {p.embroidery.figures} constellations, in {p.embroidery.stretches.length} straight lines, about {Math.round(p.embroidery.lengthCm)}cm
            of them in all. Mark each line's ends, work from one to the other in chain stitch about as long as a knitted stitch is wide,
            and keep the tension easy so the knitting still stretches under it; a figure's lines can run on from one into the next at a star. Where a line meets the neck, a hem, a cuff or the turn under an arm,
            fasten off, and start again where it comes back.
          </p>
        </section>
      )}

      <section>
        <h2>Finishing</h2>
        <p>Close any holes at the underarms with the tails. Weave in the ends on the inside, along the floats of their own colour. Soak, and block flat to the measurements above.</p>
      </section>
    </article>
  );
}
