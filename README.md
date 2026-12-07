# Jumpers which look like space

A designer for a two-colour jumper with the night sky knitted into it, from
the top down or from the bottom up. The Milky Way is worked in the second
yarn, and the stars are beads. You can turn the sky inside the jumper
however you like and watch the pattern follow.

To be served at <https://jumpers.whichlooklike.space>.

## What it does

- **Yoke:** round, fitted or raglan, in eight sizes from a 76 to a 146cm
  finished chest. A raglan's four lines are two stitches wide, a marker
  between each line's two and an increase either side.
- **Fitted, shaped by the body,** as Sweat Shop shapes a yoke
  (`garment/shaper.ts`): every other round grows by as much as the body
  grows round there, and puts its increases where the body has the room for
  them, the same either side of the middle of the back and front, so that
  the fabric lies without stretching or bunching. Where the room is was
  measured once on each size's body (`scripts/yoke-room.py`, written to
  `src/data/yoke-room.json`): the body filled in as a 5cm ball rolled over it
  would leave it, a ring as long as the neck laid on it, and lines run
  straight down from it as a yoke's columns run, the room the width between
  them, in 48 sectors every half centimetre. Laid on its body, a fitted yoke
  is about five times as even as a round one increased evenly.
- **From the top down or the bottom up:** from the top down, the neck is
  cast on and the yoke knitted down to where it divides, then the body to
  the hem, and each sleeve picked up round its armhole and knitted to the
  cuff. From the bottom up (`bottomUp` in `src/garment/garment.ts`), each
  sleeve is knitted from its cuff and the body from its hem, the three are
  joined in the yoke's widest round, and the yoke is knitted up to the neck;
  the underarms wait on hold and are grafted at the end. It is the same
  jumper either way, stitch for stitch: each stitch from the bottom up is
  the twin of one from the top down, in the same place and the same colour,
  and knitted into the stitch that was knitted into its twin. So where one
  increases the other decreases, leaning the same way (an M1R is taken in by
  a k2tog, an M1L by an ssk, and a raglan line decreases "ssk, k1, slip the
  marker, k1, k2tog"), and a sleeve's decreases become increases. The yoke's
  first round from the top down increases straight out of the neck, and from
  the bottom up there is no round left to decrease in, so its last round
  decreases straight to the neck's count, as a bottom-up pattern's does,
  and closes up over the few make-ones never made. The short rows are turned
  the other way across the back of the neck, and raise it just as much. The
  sky is laid on the jumper from the top down, the one settled on a body,
  and carried over stitch by stitch (`src/sky/twins.ts`), so a design looks
  the same either way. Only its stitches are drawn the other way up: a
  knitted stitch's V points where it was knitted from, each loop drawn up
  through the one under it, so from the top down they point up to the neck,
  and from the bottom up down to the hem and cuffs.
- **Markers:** the start of the round, placed at the middle of the back as
  the neck is joined, runs up the chart's edge on the yoke and the body, and
  each sleeve has its own; a raglan's four run up their lines. Each is drawn
  as Sweat Shop draws one: dashed ahead, heavy in the round it is reached in
  next, grey behind.
- **Tension:** 28 stitches and 32 rounds to 10cm as standard, or any from
  16 to 36 stitches, with at least as many rounds. The jumper is knitted
  afresh at that tension: its counts, its shaping and, on a fitted yoke,
  where each round's increases go, worked out from the body in centimetres
  and counted in that tension's stitches and rounds. The shape settled on a body at the standard
  one is carried over to its stitches in the page (`garment/transfer.ts`):
  each stitch takes its place from the settled stitches at the same place
  in the same piece, the same way down it and the same way round. The way
  round is read by lineage, as the earth site does: a stitch is as far round
  as the one it is worked into, coming back to its even share over a twelfth
  of its piece, so its column runs straight down at any tension and a fitted
  yoke's gathered increases don't open slits. Nothing
  has to be settled again, so no server is needed. A wool and needles are
  named to start from for that tension.
- **Sky:** drag on the jumper to turn the sky any way, or two fingers on a
  touch screen (their twist and their moving together), as does dragging
  the front and back globes. Shift-drag looks round instead, and the right or middle
  button, or two fingers in "the view", moves the jumper across the view;
  Front, Side and Back turn the view there and put the jumper back in the
  middle of it. Or start from a preset (the galaxy round the chest, Polaris at the
  neck, Orion on the heart and others). Or take the sky over a place at a
  time, as the hat site does: find the place by name (sixty thousand towns
  from Wikidata, loaded when first searched), type its coordinates or use
  where you are; give the clock time there, and its time zone is worked out
  from the OpenStreetMap boundaries, fetched only when needed. Standing, the
  sky overhead goes at the neck and the horizon you faced on the chest;
  lying on your back, overhead goes on the chest and your head towards the
  horizon. The sky is mirrored by default, so constellations read as they
  do overhead.
- **Test sphere:** for seeing how the sky is laid on the jumper, a sphere
  in its place: hue for right ascension, lightness for declination (white
  north pole, black south), a dark grid every 2h and 30°, the equator and
  0h in white and 6h dashed. It turns as the sky does, on the jumper, the
  globes and the chart. The chart keeps the sky.
- **Which constellation:** tap or click a stitch, on the jumper or the
  chart, to see which constellation it looks out at and where in the sky, by
  the IAU boundaries, and where it is in the knitting, its round named as
  the chart names it.
- **Three ways to cast the sky onto the knitting:**
  - *From the chest:* each stitch shows the sky in its direction from the
    middle of the chest. The side of the body under a sleeve looks out the
    same way as the sleeve over it.
  - *Evenly spread:* equal areas of knitting, as it hangs, hold equal areas
    of sky, as nearly as they can while each patch keeps its shape
    (`src/sky/even.ts`). The yoke and body hold the whole sky; each sleeve
    the sky beside it, as for Conformal below. It starts from the knitting
    alone, each round a line of latitude spaced so every stitch holds the
    same sky, in Lambert's equal-area plane. Then it is fitted to the
    settled jumper as-rigid-as-possible (Liu and others, 2008) at the even
    scale: each triangle of the knitting pulled towards its own shape and
    its even share of the sky. Every stitch holds within about a quarter of
    the even share. It is solved at a coarse tension in a worker, two or
    three seconds.
  - *Conformal:* each stitch is given a longitude and a latitude that keep
    the shapes of the jumper as it hangs, so a constellation keeps its shape
    wherever it falls, only larger or smaller (`src/sky/conformal.ts`). No
    map onto a long, narrow tube like a sleeve can show each star once, keep
    shapes and spread the sky evenly (a tube's conformal map is a Mercator
    chart, its sky crowded into the middle), so a sleeve shows the sky beside
    it instead, and a star near the side of the body can be on the jumper
    twice (Evenly spread does the same). It starts from the knitting alone, as the hat site does: each
    round of the yoke and body a line of latitude, spaced as a Mercator chart
    spaces them, and each sleeve copying the side of the body under it at
    the same scale, cut down the underarm. Then every stitch is moved, all at
    once, to where the settled shape's angles are kept best: a least-squares
    conformal map (Lévy and others, 2002) over the knitting's triangles as
    they hang, with gentler pulls back towards the knitting's own layout
    (which keeps each sleeve its share of the sky) and towards level rounds
    (so the sleeves meet the yoke they are knitted from). The body is cut at
    the back marker and each sleeve joined only at the shoulder. It is
    solved at a coarse 16 by 16 tension and carried back to yours, a second
    or two in a worker.
- **Under the sleeves, a fold or a seam:** a sleeve showing only the band of sky
  beside it would have to cut that band somewhere. Evenly spread and
  Conformal fold it instead (`src/sky/fold.ts`): round the outer half of
  the sleeve the sky runs across the band, and round the inner half it
  runs back, a mirror image at full size. Nothing is squeezed, and the
  only marks are two creases at the front and back of the arm where the
  sky turns back. Under the arm the fold starts as wide as the stitches
  picked up there and widens to half the sleeve over 8cm, so the sleeve
  still meets the yoke as before. Or, under "Under the sleeves", keep the
  seam: the cut left where it is, down the inside of the arm where the
  rounds begin, so each sleeve's sky runs once round, all of it different,
  and jumps there. It is folded or not on the page, so changing it is
  instant.
- **Stars under the arms:** the side of the body under each arm looks out
  at the same sky as the sleeve over it, and with the sky folded, the two
  halves of a sleeve look out at the same sky too, so a star can fall in
  more than one place. By default it is beaded in each, so it shows
  wherever the arm is. Or each star is beaded once: on the place farthest
  from the jumper's upright axis, as it hangs usually the outside of the
  sleeve. The embroidery follows the same rule.
- **Milky Way:** a solid band at one of five outlines, or a halftone of all
  five brightnesses.
- **Stars:** every star brighter than a magnitude you choose becomes a bead.
  The bead's size follows the star's brightness (4mm round, 6/0 or 8/0 seed)
  and its tone follows the star's colour (blue-white, white, pale gold or
  copper).
- **Embroidery:** optionally, the constellations' stick figures in chain
  stitch over the knitting, straight from bead to bead. Each line is
  followed along its great circle only to find where it lies on the
  knitting and where it leaves it, at the neck, a hem, a cuff or under an
  arm; the thread goes straight between the ends, and starts again where
  the line comes back.
- **Chart:** Sweat Shop's own chart, its code brought over whole
  (`src/sweatshop`, from the sweat-shop repository) and fed this jumper's
  stitches by `src/pattern/sweatshop.ts`. That writes the jumper out as
  Sweat Shop writes a sweater: every stitch and every step, in the order it
  is worked. The neck is cast on and joined in the round, with a marker for
  its start. After the rib, the back of the neck is raised by German short
  rows, as Sweat Shop raises it: three pairs, worked across the back from
  the marker, a sixth of the neck first and a twentieth more each pair,
  turned with a double stitch at each end. A neck sits higher at the back
  than the front, and without them the jumper rides up behind. They are
  knitted plain, so the stars start above them. Jumpers started before short
  rows came keep a level neck. Raglan markers are placed, and taken off in
  the dividing round. Needles change between the rib and the colourwork. In
  the dividing round each sleeve's stitches go on hold, and the underarm is
  cast on in their place. Each sleeve begins by taking its held stitches up
  again and picking up the underarm. The hem and cuffs are bound off. The
  chart has Sweat Shop's views, as tabs over it: from the neck, the body,
  and each sleeve. Held stitches wait under a bracket, and what is to be
  knitted from them is crosshatched till they are taken up again. Every
  stitch stands over the stitch it was knitted into, so a column of the
  chart is a column of the knitting. It is read from the foot up and from
  right to left. Knitted from the bottom up, the jumper is written as a
  bottom-up pattern writes it. Each sleeve, then the body, is cast on with
  the rib's needles in a round of its own, joined in the round and marked at
  its start. At the top of each sleeve its underarm goes on hold, either
  side of where its rounds begin, and its top on a holder of its own. The
  joining round is knitted on from the body: across the back to the
  underarm, the body's underarm put on hold, the sleeve's top joined and
  knitted across, and so round the front and the other sleeve. A raglan's
  markers are placed in it. The yoke decreases to the neck, the back is
  raised, and the neckband is bound off in rib. Last, each underarm is
  grafted in Kitchener stitch, the body's held stitches to the sleeve's. Its
  views come from what is on the needles each time they change, as the
  top-down jumper's do: the stitches on them, everything they were knitted
  out of and everything to be knitted out of them, and nothing else. A
  piece's view opens at its cast-on, a sleeve's going on up into the yoke
  above it. As a sleeve's stitches go on hold, a lot at a time, each lot
  leaves its chart. The body's view has no sleeve in it, and the joining
  round's takes each sleeve in only as it is joined. Then the yoke's view
  is the whole jumper but its underarms. Under each arm the sleeve's top
  stands next to the body's stitches before it, so the chart goes across as
  the joining round does. Each underarm has a view of its own while it is
  grafted, its two sides head to head: the body from the hem up to its held
  stitches, and over them the sleeve turned round, its held stitches down on
  the body's and its cuff at the top, so each stitch stands over the one it
  is grafted to. Each side keeps its own rounds' numbers, counting up the
  body and down the sleeve, and both rounds grafted together are numbered
  where they meet. Stitches on hold wait under a bracket in the
  other tabs, and what is to be knitted from them is crosshatched; the chart
  you knit from never shows them, but for a fitted yoke's few decreases that
  take one stitch from the body and one from a sleeve still on hold. An
  underarm held to be grafted has nothing knitted from it: the graft
  fastens it off. Each piece's rounds are counted from its cast-on, and the
  yoke's go on from the body's. Read from the foot up, it is the jumper the
  right way up.
  It is painted on tiles as they come into view, so it scrolls smoothly on a
  phone. Pinch, ctrl-scroll or the + and − keys zoom it. It closes up the
  columns and rows that nothing in view has a stitch in, so the stitches on
  the needles stand side by side. Tap a stitch to see what it is, its
  constellation and any bead, and to knit up to it. Laid over Sweat Shop's
  chart are the jumper's own beads, its embroidery from star to star, and
  the test sphere's colours. You can download the whole chart as a PNG.
- **Your jumpers:** starting a jumper (the designer's step 6, or the chart)
  names it and writes its knitting down: the yarn of every stitch, every
  bead and its star, the embroidery's lines, and the constellation each
  stitch looks out at (`src/jumpers/pack.ts`). From then on it is knitted
  from its own pages, away from the designer: Knit, which is the chart and
  nothing else, and The jumper. That shows it on a body, with what is
  knitted in colour and the rest pale. Beside it are the parts of a pattern
  the chart can't say: what it's made of (yarn in balls, needles, tension,
  beads by size and tone, measurements) and the finishing and embroidery.
  Nothing changed in the designer, and nothing the site later changes about
  how the sky is laid on, moves a stitch of it. Only what moves no stitch
  can change there: its yarns' colours as shown, and whether its
  constellations are embroidered, and in what. Anything else is "Make a copy
  to change", which opens the designer on it as a new jumper. The stitches
  themselves are made again from the yoke, size, tension and the way it is
  knitted, and checked against a fingerprint kept with the jumper; a test
  pins every yoke and size's fingerprint, so a change to how stitches are
  made can't slip by.
- **Opening:** with nothing after the # in the address, the site opens
  on the designer as a first visit sees it, with Your jumpers a button
  away: a 96cm raglan knitted from the bottom up, Polaris at the neck, the
  sky laid on conformally with a seam under each sleeve, every star to
  magnitude 5 beaded and the constellations embroidered. Only jumpers are
  kept in the browser; a design is kept in its address, and Reset to
  defaults starts it again. An address leaves out only what it always has
  (knitted from the top, at the standard tension, the sky folded under the
  sleeves, nothing embroidered), so a link, or a jumper kept, from before
  the defaults changed still means what it did.
- **Keeping them safe:** jumpers are kept in the browser, which is asked
  to keep the site's storage. Each jumper's link holds all of it, chart
  and progress, and opening it anywhere offers to keep it there. On an
  iPhone or iPad in Safari, the site suggests adding it to the Home
  Screen (it has a manifest and icons), where Safari doesn't clear it.
  Knitting followed before jumpers were kept as jumpers is taken in once,
  as a jumper of its own, if the design this browser last kept is the one
  it was for: the site opens on that design once, to take it in.
- **Knitting along:** Sweat Shop's chart page and knitting panel. A jumper
  opens on its knitting, or tap any stitch and knit up to it. On a phone,
  knitting takes the whole screen: the chart above, the panel below. The
  panel says where you are and what to do next: how many stitches of that
  colour come before a change, where to catch a long float, and each bead
  and how to put it on (a bead's stitch is a run of its own). It stops at
  every step that is not a stitch: join in the round, place or take off a
  marker, change needles, turn a short row, put a sleeve's stitches on hold,
  begin a sleeve; from the bottom up, put stitches on hold, join a sleeve to
  the body and graft an underarm, in the site's own words where Sweat Shop's
  are for a sweater from the top. Each step is a tap of its own, and Undo
  takes any of them back. The chart follows you, veils what is done, and
  moves to the view you are knitting in. Stop knitting, and a bar under the
  chart says where you are, with the key. Progress is kept as Sweat Shop
  counts it, steps and all; a jumper kept before the steps were counted
  carries on from the same stitch.
- **Counts:** beads by size and tone, yarn in metres, two-colour rounds and
  floats longer than seven stitches.

A design lives in the address, so a link carries it.

## The jumper on a body

The sky is cast from the stitches where they lie on a body, not as they are
drawn. Each size's jumper is settled offline on a body from
[Anny](https://github.com/naver/anny), standing with its arms hanging 18°
out from its sides, as a jumper is worn:

1. `scripts/bodies.py` makes a body per size, whose chest is the finished
   chest less 10cm of ease, measured as a tape measures it: round the torso
   under the arms, the arms down. Each is Anny's nearest body, searched
   along gender, weight and build at a middling age, height and muscle, then
   made to measure exactly. Anny's bodies run to a chest of about 98cm that
   way, a heavy man, so the four biggest sizes are his torso made 8, 18, 28
   and 39% wider and deeper up to the shoulders, his neck as it is and his arms
   moved out with his shoulders; the smallest, a 66cm chest, is her lightest
   body made 12% narrower the same way. (Her most muscular men reach further, but
   their shoulders stand far out beyond any jumper's yoke.) (Bodies used to be chosen by a hull round
   the chest with the arms raised, which took in the arms and came out 10%
   over a tape on the big sizes: those jumpers stood off the body.) It writes the mesh and two
   signed distance fields to `bodies/`: one for the whole skin, and one for
   the torso alone, which the jumper's body and hem rest on. A vertex
   belongs to the arm if the arm's bones carry most of its skinning weight.
2. `scripts/settle.ts` draws each jumper with its sleeves aimed at the
   body's wrists, puts it on, tugs the hem and cuffs down and lets it hang.
   This is position-based dynamics: every stitch is a particle, tied to its
   neighbours along the round and to the stitch it was worked into. Each tie
   is slack between bunched and full length. Each round is bent back a
   little towards its curve as knitted, as the earth site's settle does, so
   it takes up spare room by bunching and not in pleats down the back.
   There are 2,000 short steps,
   and the skin pushes the stitches out. The result is a position per
   stitch in `public/shapes/`: `<construction>-<size>.bin` raised at the
   back of the neck, and `-level.bin` for the jumpers started before.
3. `scripts/mannequins.ts` packs the bodies small, so the site can show
   them in `public/bodies/`.

A jumper knitted from the bottom up is not settled again: each stitch takes
the place its twin from the top down settled to.

A settled shape fits only the knitting it was made from. If the garment
generator changes, settle again; the tests check that every shape still
fits.

## Working on it

```sh
npm install
npm run dev        # the site
npm test           # the knitting, the sky, the shapes
npm run lint
npm run build
```

Making the data again (none of it is needed to work on the site):

```sh
node scripts/sky-data.mjs <d3-celestial data> [<folder with constellations.bounds.json and constellations.json>]   # src/data/
python -m venv .venv && . .venv/bin/activate
pip install --index-url https://download.pytorch.org/whl/cpu torch
pip install anny trimesh scipy
python scripts/bodies.py [size ...]                        # bodies/, a few minutes
npx vite-node scripts/settle.ts [construction] [size]      # public/shapes/, about 3 minutes a shape
NECK=level npx vite-node scripts/settle.ts ...             # the same, with a level neck
npx vite-node scripts/mannequins.ts                        # public/bodies/
SHAPES=<folder> npx vite-node scripts/settle.ts ...        # a trial, kept out of the site
[NECK=level] npx vite-node scripts/judge.ts [construction] [size] [folder ...]   # scores settles side by side
```

`scripts/judge.ts` scores a settle by numbers, as the earth site does: how
creased the back is, how far round the neck, hem and cuffs hang, the neck's
height at the front and back, the hem's in four quarters (a lean), stitches
facing in, and how far each stitch is from the one it is worked into, here
and carried to a loose and a fine tension.

Several settles can run at once, one construction and size each; they share
`public/shapes/index.json` safely.

## Links, and notes from those who use it

A link to the site, posted in a chat or a feed, shows `public/card.jpg`
(the tags in `index.html`): the default design, from the front and the
back. The site draws it itself: with `npm run dev`, `window.__card()` on
the design page gives the card of the design on screen, as a data URL.

A link to a design shows that design. The site keeps a design after the
`#` in its address, which nothing reading a link for its preview ever
sees, so Copy link draws the design's card (`src/ui/card.ts`, with the
stage's own renderer: the jumper without the body, from the front and the
back) and sends it, with the design and a line about it, to the link
maker in `share/`, at `share.whichlooklike.space`. That keeps them and
answers with a link of its own, whose page has the design's name, its line
and its card for the preview, and sends a person straight on to the
design (`src/ui/share.ts`). If the link maker can't be reached in a few
seconds, Copy link gives the site's own link, as it always did.

The link maker is a Cloudflare Worker (`share/src/worker.ts`) keeping the
cards in a D1 database (`share/schema.sql`). It takes a card only from the
site's own pages (by their `Origin`, or from `localhost` while the site is
worked on), only a 1200 × 630 JPEG under 400 KB, with a design in the
site's own address format and plain words of a set length, and no more
than 12 a minute from one visitor. A link is named by a hash of all it
holds, so nothing sent changes a link already made. All the same, a
script made to look like the site can have it keep a picture of its own:
to take one down, delete its row (below); the edge keeps its page up to an
hour longer.

```sh
cd share
npx wrangler dev --var HERE:http://127.0.0.1:8787 --var SITE:http://localhost:5173   # and VITE_SHARE=http://127.0.0.1:8787 npm run dev
npx wrangler deploy                                        # with a Cloudflare API token
npx wrangler d1 execute jumpers-share-space --remote --command "DELETE FROM cards WHERE id = 'abcdefghijkl'"
```

The first time, `npx wrangler d1 create jumpers-share-space` gave the
`database_id` in `share/wrangler.toml`, and `npx wrangler d1 execute
jumpers-share-space --remote --file schema.sql` made its table. `wrangler
deploy` sets up `share.whichlooklike.space` itself, the domain being on
Cloudflare.

"Send a note", on the designer and a jumper's page, opens a short form
(`src/ui/SendNote.tsx`) whose note Web3Forms sends on by email to the
address its access key was made for, with the link to the design if the
box is left ticked. From a jumper's page that is its design's link, and
how far it has got: its own link holds all its chart, too long for an
email. The address is never in the site, only the key (`src/ui/note.ts`),
which is no secret: it sends to that one inbox and nowhere else. It is the
same key as Jumpers which look like Earth's, so both sites' notes come to
one inbox, each with its site's name in its subject ("A note about
Jumpers which look like space"), and share the number of notes Web3Forms
sends in a month. While the site is worked on, `VITE_NOTE_KEY` sends its
notes with another key instead; with no key at all there is no form.

## Deploying

`.github/workflows/deploy.yml` tests, builds and publishes to GitHub Pages
on every push to the default branch (or `main`), once Pages is set to deploy
from GitHub Actions in the repository's settings. The build uses relative
paths, so it serves at `lox352.github.io/jumpers-which-look-like-space/` as
well as at the root of its own domain. For the domain, add
`jumpers.whichlooklike.space` under Settings → Pages → Custom domain (as
`public/CNAME` says), with a DNS CNAME record from `jumpers` to
`lox352.github.io`.

## Credits

- Stars, the Milky Way, constellation figures and boundaries:
  [d3-celestial](https://github.com/ofrohn/d3-celestial), Olaf Frohn,
  BSD-3-Clause.
- Places: [Wikidata](https://www.wikidata.org), CC0, as gathered for the hat
  site. Time-zone boundaries:
  [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder),
  © OpenStreetMap contributors, ODbL, via geo-tz and browser-geo-tz; they
  are split into pieces under `public/timezones` by
  `scripts/prepare-timezones.mjs` before each build.
- Bodies: [Anny](https://github.com/naver/anny), NAVER Corp.,
  Apache-2.0, in its default topology, built on MakeHuman assets
  (via MPFB2), CC0.
- Type: Instrument Sans, SIL Open Font License.
