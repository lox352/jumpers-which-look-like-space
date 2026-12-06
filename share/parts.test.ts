import { describe, expect, it } from "vitest";
import { CARD, LINK, escape, jpegSize, linkId, linkPage, plainWords } from "./src/parts";
import { isDesign } from "./src/designs";

/** The start of a JPEG of this size: its start, a table segment to step over, then its frame's header. */
const jpegStart = (width: number, height: number, frame = 0xc0) =>
  Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x06, 0x4a, 0x46, 0x49, 0x46,
    0xff, 0xdb, 0x00, 0x04, 0x00, 0x00,
    0xff, frame, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 0x01, 0x22, 0x00,
  ]);

describe("the link maker", () => {
  it("reads a card's size from its JPEG header, of either kind of frame", () => {
    expect(jpegSize(jpegStart(CARD.width, CARD.height))).toEqual({ width: 1200, height: 630 });
    expect(jpegSize(jpegStart(640, 480, 0xc2))).toEqual({ width: 640, height: 480 });
    // Not a JPEG at all: a PNG's start.
    expect(jpegSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBeUndefined();
    // A huffman table's marker is not a frame's.
    expect(jpegSize(jpegStart(1200, 630, 0xc4))).toBeUndefined();
  });

  it("names a link by all it holds: the same card the same, anything else not", async () => {
    const card = jpegStart(1200, 630);
    const id = await linkId(["yoke=raglan&size=96", "Raglan yoke, 96cm", "A raglan jumper."], card);
    expect(id).toMatch(LINK);
    expect(await linkId(["yoke=raglan&size=96", "Raglan yoke, 96cm", "A raglan jumper."], card)).toBe(id);
    expect(await linkId(["yoke=raglan&size=106", "Raglan yoke, 96cm", "A raglan jumper."], card)).not.toBe(id);
    const other = card.slice();
    other[other.length - 1] ^= 1;
    expect(await linkId(["yoke=raglan&size=96", "Raglan yoke, 96cm", "A raglan jumper."], other)).not.toBe(id);
  });

  it("keeps the words under a link to one plain line, and no longer than it may be", () => {
    expect(plainWords("  Raglan yoke,\n96cm \u202e ", 90)).toBe("Raglan yoke, 96cm");
    expect(plainWords("", 90)).toBeUndefined();
    expect(plainWords("x".repeat(91), 90)).toBeUndefined();
    expect(plainWords(42, 90)).toBeUndefined();
  });

  it("takes only the designer's own addresses for designs", () => {
    expect(isDesign("yoke=raglan&size=96&neck=raised&cast=conformal&sky=1.0000%2C0.0000&night=1c2140")).toBe(true);
    expect(isDesign("yoke=round&size=106")).toBe(true);
    expect(isDesign("yoke=cardigan&size=96")).toBe(false);
    expect(isDesign("size=96")).toBe(false);
    expect(isDesign("yoke=raglan&size=96\"><script>")).toBe(false);
    expect(isDesign(`yoke=raglan&size=96&x=${"a".repeat(1500)}`)).toBe(false);
  });

  it("gives a preview the design's name, its line and its card, and sends a person on to the design", () => {
    const html = linkPage(
      { id: "abcdefghijkl", design: "yoke=raglan&size=96", title: "The sky over \"Here\" & <there>", about: "A raglan jumper." },
      { site: "https://jumpers.whichlooklike.space", name: "Jumpers which look like space", here: "https://share.whichlooklike.space" },
    );
    expect(html).toContain('<meta property="og:title" content="The sky over &quot;Here&quot; &amp; &lt;there&gt;">');
    expect(html).toContain('<meta property="og:image" content="https://share.whichlooklike.space/abcdefghijkl.jpg">');
    expect(html).toContain('<meta property="og:url" content="https://share.whichlooklike.space/abcdefghijkl">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).toContain('content="0; url=https://jumpers.whichlooklike.space/#yoke=raglan&amp;size=96"');
    expect(html).toContain('location.replace("https://jumpers.whichlooklike.space/#yoke=raglan&size=96")');
    expect(html).not.toContain("<there>");
    expect(escape(`<a href='x'>&</a>`)).toBe("&lt;a href=&#39;x&#39;&gt;&amp;&lt;/a&gt;");
  });
});
