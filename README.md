# Jumpers which look like space

A designer for a two-colour, top-down jumper with the night sky knitted into
it. The Milky Way is worked in the second yarn, and the stars are beads. You
can turn the sky inside the jumper however you like and watch the pattern
follow.

To be served at <https://jumpers.whichlooklike.space>.

## What it does

- **Yoke:** round, fitted (round for the first half, then raglan lines) or
  raglan, in six sizes from an 86 to a 136cm finished chest.
- **Sky:** drag on the jumper, or on the front and back globes, to turn the
  sky; or start from a preset (the galaxy round the chest, Polaris at the
  neck, Orion on the heart and others). The sky is mirrored by default, so
  constellations read as they do overhead.
- **Two ways to cast the sky onto the knitting:**
  - *From the chest:* each stitch shows the sky in its direction from the
    middle of the chest. Where the side of the body lies under a sleeve,
    both take the Milky Way, but only the sleeve takes the stars.
  - *Evenly spread:* the knitting is blown up to a sphere, so that equal
    areas of knitting hold equal areas of sky. This runs in a worker.
- **Milky Way:** a solid band at one of five outlines, or a halftone of all
  five brightnesses.
- **Stars:** every star brighter than a magnitude you choose becomes a bead.
  The bead's size follows the star's brightness (4mm round, 6/0 or 8/0 seed)
  and its tone follows the star's colour (blue-white, white, pale gold or
  copper).
- **Chart:** the yoke as a disc, with the body and sleeves opened out. One
  square is a stitch and a dot is a bead. You can download it as a PNG.
- **Counts:** beads by size and tone, yarn in metres, two-colour rounds and
  floats longer than seven stitches.

A design lives in the address, so a link carries it.

## The jumper on a body

The sky is cast from the stitches where they lie on a body, not as they are
drawn. Each size's jumper is settled offline on a body from
[Anny](https://github.com/naver/anny), standing with its arms hanging 18°
out from its sides, as a jumper is worn:

1. `scripts/bodies.py` makes a body per size, whose chest is the finished
   chest less 10cm of ease. Anny's bodies run to a chest of about 105cm, so
   bigger sizes are the largest body made wider. It writes the mesh and two
   signed distance fields to `bodies/`: one for the whole skin, and one for
   the torso alone, which the jumper's body and hem rest on. A vertex
   belongs to the arm if the arm's bones carry most of its skinning weight.
2. `scripts/settle.ts` draws each jumper with its sleeves aimed at the
   body's wrists, puts it on, tugs the hem and cuffs down and lets it hang.
   This is position-based dynamics: every stitch is a particle, tied to its
   neighbours along the round and to the stitch it was worked into. Each tie
   is slack between bunched and full length. There are 2,000 short steps,
   and the skin pushes the stitches out. The result is a position per
   stitch in `public/shapes/`.
3. `scripts/mannequins.ts` packs the bodies small, so the site can show
   them in `public/bodies/`.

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
node scripts/sky-data.mjs <path to d3-celestial's data>   # src/data/
python -m venv .venv && . .venv/bin/activate
pip install --index-url https://download.pytorch.org/whl/cpu torch
pip install anny trimesh scipy
python scripts/bodies.py                                   # bodies/, a few minutes
npx vite-node scripts/settle.ts [construction] [size]      # public/shapes/, about 3 minutes a shape
npx vite-node scripts/mannequins.ts                        # public/bodies/
```

Several settles can run at once, one construction and size each; they share
`public/shapes/index.json` safely.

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

- Stars and the Milky Way: [d3-celestial](https://github.com/ofrohn/d3-celestial),
  Olaf Frohn, BSD-3-Clause.
- Bodies: [Anny](https://github.com/naver/anny), NAVER Corp.,
  Apache-2.0, in its default topology, built on MakeHuman assets
  (via MPFB2), CC0.
- Type: Instrument Sans, SIL Open Font License.
