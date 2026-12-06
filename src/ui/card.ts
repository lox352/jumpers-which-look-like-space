import type { Design } from "../state";
import type { Snapshot } from "./Stage";
import { YOKES, defaultName, skyWords } from "./words";

/*
 * A design's card: the picture a link to it shows wherever it is posted -
 * the jumper from in front and from behind, side by side on the site's
 * paper, with its name in the corner. Drawn in the browser from the jumper
 * on screen when a link is made, so it is the design itself, whatever its
 * sky and colours. See share.
 */

export const CARD = { width: 1200, height: 630 } as const;

/** What a card's link says under it: the jumper's name, and a line about it. */
export interface CardWords {
  title: string;
  about: string;
}

export const cardWords = (d: Design, chestCm: number): CardWords => {
  const yoke = YOKES.find((one) => one.id === d.construction)!.name.toLowerCase();
  const knitted = d.direction === "up" ? "from the bottom up" : "from the top down";
  return {
    title: defaultName(d, chestCm),
    about: `A ${yoke} jumper with the night sky knitted into it, ${chestCm}cm round the chest, knitted ${knitted}. ${skyWords(d)}.`,
  };
};

const PAPER = "#efece6";
const PAPER_LIGHT = "#f8f6f2";
const INK = "#15151a";
const SOFT = "#8d8981";
const FONT = '"Instrument Sans Variable", "Instrument Sans", system-ui, sans-serif';

/** The site's mark, as the masthead draws it: a night sky with the Milky Way across it, and a star. */
const mark = (pen: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  pen.save();
  pen.beginPath();
  pen.arc(x, y, r, 0, Math.PI * 2);
  pen.clip();
  pen.fillStyle = "#1c2140";
  pen.fillRect(x - r, y - r, 2 * r, 2 * r);
  pen.translate(x, y);
  pen.rotate((-70 * Math.PI) / 180);
  pen.fillStyle = "#e9dfc8";
  pen.fillRect(-2 * r, -0.16 * r, 4 * r, 0.32 * r);
  pen.restore();
  pen.fillStyle = "#ffffff";
  pen.beginPath();
  pen.arc(x + 0.4 * r, y - 0.4 * r, r * 0.14, 0, Math.PI * 2);
  pen.fill();
};

/** The card, as a JPEG: undefined if the jumper is not drawn yet, or the browser cannot make one. */
export const drawCard = async (snapshot: Snapshot | undefined): Promise<Blob | undefined> => {
  if (!snapshot) return undefined;
  const { width, height } = CARD;
  const half = width / 2;
  const front = snapshot(half, height - 40, 0);
  const back = snapshot(half, height - 40, Math.PI);
  if (!front || !back) return undefined;
  await document.fonts.load(`600 28px ${FONT}`).catch(() => undefined);

  const card = document.createElement("canvas");
  card.width = width;
  card.height = height;
  const pen = card.getContext("2d");
  if (!pen) return undefined;
  // The stage's ground: paper, a little lighter behind each side of the jumper.
  pen.fillStyle = PAPER;
  pen.fillRect(0, 0, width, height);
  for (const x of [half / 2, half + half / 2]) {
    const glow = pen.createRadialGradient(x, height * 0.45, 0, x, height * 0.45, height * 0.62);
    glow.addColorStop(0, PAPER_LIGHT);
    glow.addColorStop(1, PAPER);
    pen.fillStyle = glow;
    pen.fillRect(x - half / 2, 0, half, height);
  }
  pen.drawImage(front, 0, 20);
  pen.drawImage(back, half, 20);

  // Which side is which, small, under each.
  pen.font = `600 13px ${FONT}`;
  pen.fillStyle = SOFT;
  pen.textAlign = "center";
  pen.textBaseline = "alphabetic";
  if ("letterSpacing" in pen) pen.letterSpacing = "1.5px";
  pen.fillText("FRONT", half / 2, height - 16);
  pen.fillText("BACK", half + half / 2, height - 16);
  if ("letterSpacing" in pen) pen.letterSpacing = "0px";

  // The site's name, in the corner.
  mark(pen, 44, 44, 15);
  pen.font = `600 25px ${FONT}`;
  pen.fillStyle = INK;
  pen.textAlign = "left";
  pen.textBaseline = "middle";
  pen.fillText("Jumpers which look like space", 70, 45);

  return new Promise((resolve) => card.toBlob((blob) => resolve(blob ?? undefined), "image/jpeg", 0.88));
};
