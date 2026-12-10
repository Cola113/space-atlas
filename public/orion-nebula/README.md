# Orion Nebula Image Assets

Source: https://esahubble.org/images/heic0601a/

NASA, ESA, M. Robberto (Space Telescope Science Institute/ESA) and the Hubble Space Telescope Orion Treasury Project Team

License: CC BY 4.0. Terms: https://esahubble.org/copyright/

The visible image uses the 4000 × 4000 publication JPEG. The Z / J / Ks near-infrared composite uses the 12640 × 15546 ESO large JPEG at 0.88, 1.25 and 2.15 μm. It was remapped to the visible image grid using 72 stellar matches over all four quadrants. The inlier RMS is 1.37 pixels on the 2048-square display grid. That figure describes relative registration of published composites. Absolute astrometric uncertainty would require an external calibration.

The near-infrared image was published as [VISTA eso1006a](https://www.eso.org/public/images/eso1006a/).

ESO/J. Emerson/VISTA. Acknowledgment: Cambridge Astronomical Survey Unit

[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [ESO usage terms](https://www.eso.org/public/outreach/copyright/)

| Original JPEG | Composite bands | SHA-256 |
| --- | --- | --- |
| [ESA/Hubble heic0601a](https://cdn.esahubble.org/archives/images/publicationjpg/heic0601a.jpg) | B, V, Hα, I, Z, plus ground-based observations | `db35758ed21509a16974d0ad36383ee0dd515c88c806f83fd1a4ad5ad5ae1477` |
| [ESO/VISTA eso1006a](https://cdn.eso.org/images/large/eso1006a.jpg) | Z, J, Ks | `d028fd9757559b205ddfb40626004327d446619824408b4b2ec1efbacf2f30d1` |

The manifest records the exact download URLs and SHA-256 values, the affine matrix, matched star positions and residuals. Both observation files are 2048-square WebPs. The two guide files retain the diffuse image away from the connected stellar masks. Compact cores are repaired by local ring-neighbour interpolation. The visible and infrared catalogs use brightness-weighted centroids. Infrared candidates are peaks without a compact optical match within 4 pixels. A calibrated catalog is needed to determine membership and dust extinction for individual sources.

For offline reproduction, keep the two exact JPEG variants named in `source.json` under the ignored `work/` directory. Install numpy, scipy, Pillow and opencv-python in the local Python environment, then run the Node entry from the repository root.

    node scripts/build-orion-assets.mjs work/heic0601a.jpg work/eso1006a.jpg work/orion-assets

The entry runs the Python registration, recreates the seven derived assets and writes `source.json` with the source hashes, both credits and registration measurements. The final argument sets the output directory. The default is `public/orion-nebula/`. Stdout reports the registration residual and candidate counts. The scene loads the local derived assets at runtime.

Spatial depth, attenuation coefficients, generated background stars and illumination are illustrative. No image generation was used. See the [scene model](../../orion-nebula/README.md) for the rendering boundaries.
