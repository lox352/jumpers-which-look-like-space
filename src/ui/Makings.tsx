import { Garment } from "../garment/garment";
import { yarnFor } from "../pattern/instructions";
import { BEAD_SIZES, BEAD_TONES, Bead, FloatReport } from "../sky/chart";
import { Embroidery, threadMetres } from "../sky/embroidery";

/*
 * What a jumper is made of, and what is left to do once its last stitch is
 * knitted: the parts of a pattern its chart can't say. Shown beside the
 * jumper itself, on its page's second tab, never over the knitting.
 */

/** Metres, a tenth more for swatching and luck, and how many 25g balls of the wool that makes. */
export const balls = (metres: number, per25g: number) => {
  const want = Math.ceil((metres * 1.1) / 10) * 10;
  return { metres: want, balls: Math.ceil(want / per25g) };
};

export const ballWords = (metres: number, per25g: number) => {
  const b = balls(metres, per25g);
  return `${b.metres}m, ${b.balls} balls of 25g`;
};

/** How many beads of each size and tone. */
export const beadTally = (beads: Bead[]) => BEAD_SIZES.map((_, i) => BEAD_TONES.map((_, j) => beads.filter((b) => b.size === i && b.tone === j).length));

interface Props {
  garment: Garment;
  beads: Bead[];
  yarnMetres: [number, number];
  floats: FloatReport;
  embroidery?: Embroidery;
  night: string;
  milky: string;
  thread: string;
}

export function MadeOf({ garment: g, beads, yarnMetres, floats, embroidery, night, milky, thread }: Props) {
  const yarn = yarnFor(g.gauge);
  const { size, gauge } = g;
  const tally = beadTally(beads);
  const yarnRow = (name: string, hex: string, metres: number) => {
    const b = balls(metres, yarn.metresPer25g);
    return (
      <div><dt><span className="swatch big" style={{ background: hex }} />{name}</dt><dd>{b.balls} balls · {b.metres}m</dd></div>
    );
  };
  return (
    <>
      <section className="block">
        <h2>What it's made of</h2>
        <dl className="facts">
          {yarnRow("Night", night, yarnMetres[0])}
          {yarnRow("Milky Way", milky, yarnMetres[1])}
          {embroidery && <div><dt><span className="swatch big" style={{ background: thread }} />Embroidery thread</dt><dd>{threadMetres(embroidery)}m</dd></div>}
          <div><dt>Needles</dt><dd>{yarn.rib} rib · {yarn.main}</dd></div>
          <div><dt>Tension, after blocking</dt><dd>{gauge.stitches} × {gauge.rows} to 10cm</dd></div>
          <div><dt>Chest, about 10cm ease</dt><dd>{size.chestCm}cm</dd></div>
        </dl>
        <p className="note">
          Both {yarn.weight} wool, in balls of 25g at {yarn.metresPer25g}m, with a tenth over for the swatch. Circular needles 40cm and 80cm long, and double-pointed or a long circular for
          the sleeves; stitch markers, waste yarn, a tapestry needle{embroidery ? ", a sharp embroidery needle" : ""}, and a 0.6–0.75mm crochet hook for the beads.
        </p>
        <details className="more">
          <summary>Swatching, and the measurements</summary>
          <p className="note">
            Knit a swatch in the round, in the colourwork, on {yarn.main} needles, and block it. Change needles until it is {gauge.stitches} stitches and {gauge.rows} rounds
            to 10cm: every count in the chart follows from it. The wool and needles here are where to start, not a rule.
          </p>
          <dl className="facts">
            <div><dt>Chest</dt><dd>{size.chestCm}cm</dd></div>
            <div><dt>Neck</dt><dd>{size.neckCm}cm</dd></div>
            <div><dt>Yoke depth</dt><dd>{size.yokeDepthCm}cm</dd></div>
            <div><dt>Body, underarm to hem</dt><dd>{size.bodyLengthCm}cm</dd></div>
            <div><dt>Sleeve, underarm to cuff</dt><dd>{size.sleeveLengthCm}cm</dd></div>
            <div><dt>Upper arm</dt><dd>{size.upperArmCm}cm</dd></div>
            <div><dt>Wrist</dt><dd>{size.wristCm}cm</dd></div>
          </dl>
        </details>
      </section>

      <section className="block">
        <h2>{beads.length} beads</h2>
        <p className="note first">With holes big enough to take a doubled strand of the wool.</p>
        <table className="tally">
          <thead>
            <tr><th scope="col" />{BEAD_TONES.map((t) => <th scope="col" key={t.name}><span className="swatch" style={{ background: t.colour }} />{t.name}</th>)}</tr>
          </thead>
          <tbody>
            {BEAD_SIZES.map((s, i) => (
              <tr key={s.name}><th scope="row">{s.name}</th>{tally[i].map((n, j) => <td key={j}>{n || "·"}</td>)}</tr>
            ))}
          </tbody>
        </table>
        <p className="note">
          {floats.longest > 7
            ? `The longest float is ${floats.longest} stitches: catch the yarn not in use behind the work every 5 to 7 stitches, about ${floats.catches.toLocaleString()} times in all.`
            : "No float is longer than seven stitches."}
        </p>
      </section>
    </>
  );
}

export function Finishing({ embroidery, done }: { embroidery?: Embroidery; done: boolean }) {
  return (
    <section className="block">
      <h2>{done ? "Now, to finish it" : "Once the last stitch is knitted"}</h2>
      <ol className="finishing">
        <li>Close any holes at the underarms with the tails. Weave in the ends on the inside, along the floats of their own colour.</li>
        <li>Soak it, and block it flat to its measurements.</li>
        {embroidery && (
          <li>
            Once it is dry, embroider the constellations: {embroidery.figures} figures in {embroidery.stretches.length} straight lines, in chain stitch from bead to bead.
            <details className="more">
              <summary>How</summary>
              <p className="note">
                The chart draws the lines, about {Math.round(embroidery.lengthCm)}cm of them in all. Mark each line's ends, and work from one to the other in chain stitch
                about as long as a knitted stitch is wide; keep the tension easy, so the knitting still stretches under it. A figure's lines can run on from one into the
                next at a star. Where a line meets the neck, a hem, a cuff or the turn under an arm, fasten off, and start again where it comes back.
              </p>
            </details>
          </li>
        )}
      </ol>
    </section>
  );
}
