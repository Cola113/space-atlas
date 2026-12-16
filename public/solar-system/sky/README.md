# Sky assets

## Bright stars

`hyg-v41-mag65.json` is adapted from **HYG v4.1**, by **David Nash / Astronexus**, incorporating the Hipparcos, Yale Bright Star and Gliese catalogues.

- Source: https://github.com/astronexus/HYG-Database/tree/c7f7f883fe678cc7680169a50ccd7dcc49b060ce/hyg
- Current upstream home: https://codeberg.org/astronexus/hyg
- Original data and this derived catalogue: **Creative Commons Attribution-ShareAlike 4.0 International**, https://creativecommons.org/licenses/by-sa/4.0/
- Changes by Space Atlas: exclude the Sun; retain apparent visual magnitude <= 6.5; select HYG ID, J2000 right ascension and declination, V magnitude and B-V colour index; round angles to 8 decimal places; sort by magnitude. The bundled 96-star fallback is a subset of the same data under the same licence.
- These files contain 8,920 stars. Null B-V is displayed neutrally. Positions retain catalogue epoch J2000.0; runtime transforms them to the simulation date's true ecliptic orientation. Stellar proper motion, annual parallax and variations in stellar brightness are not simulated. Solar-system distances, sizes and orbit inclinations still use the app's illustrative scaling.

The magnitude-to-display-brightness curve compresses dynamic range. Point sizes and B-V colours are display approximations, not resolved stellar diameters or calibrated photometry. Stars have no artificial twinkling. Bright foreground objects gradually reduce background display brightness; this is a presentation adjustment, not a physical camera or eye model.

## Illustrated Milky Way

The default diffuse light and dust are an artistic reconstruction. RouteK's Nano Banana 3 generated one image from the [text prompt](milky-way-prompt.txt) alone. The request used the 8K image size with HIGH thinking. The original JPEG is 11520 × 5760. The [export manifest](milky-way.json) records the source hash, dimensions and output hashes. No Gaia pixels or other reference images were used to generate the artwork.

The map covers 360 × 180 degrees. North is up, longitude increases to the left and the centre corresponds to Galactic longitude and latitude zero. The renderer uses Astronomy Engine's Galactic/J2000 transform. The dust is illustrative. Local shapes and residual bright specks cannot be used to locate individual objects. Stars are drawn separately from HYG.

The offline export reduces grain and attenuates isolated bright peaks using a feathered mask. It lifts midtones for the existing display curve, closes the longitudinal seam and converges polar rows. Foreground illumination attenuates the diffuse sky more strongly than the catalogue points. On the ground, the observer's local horizon, daylight, eclipses and atmosphere determine visibility. Venus and Titan omit both layers.

The page preloads a 1024 × 512 preview without blocking first paint. All higher tiers have the same projection and framing. Compact, touch and memory-constrained devices use 2048 × 1024. Other landings and small drawing buffers use up to 4096 × 2048. Desktop orbit views with a drawing buffer at least 800 pixels tall can use 8192 × 4096 if supported. Failed loads fall back to smaller maps. A visible preview takes precedence over the last-resort Gaia map of the same resolution.

To reproduce these four files from the reviewed JPEG, run `node scripts/build-milky-way.mjs <original.jpg>`. The script verifies the input and runs offline. The original service response is private.

## Observation-based emergency fallback

The emergency map is adapted from **The colour of the sky from Gaia's Early Data Release 3**, equirectangular projection, 3 December 2020.

- Credit: **ESA/Gaia/DPAC; acknowledgement: A. Moitinho.**
- Source and original image: https://www.esa.int/ESA_Multimedia/Images/2020/12/The_colour_of_the_sky_from_Gaia_s_Early_Data_Release_32
- Original image and this adaptation: **Creative Commons Attribution-ShareAlike 3.0 IGO**, https://creativecommons.org/licenses/by-sa/3.0/igo/
- The 1024 × 512 fallback `gaia-edr3-diffuse.webp` uses only the observation, with a median filter, blur, reduced saturation and WebP compression.

Run `node scripts/build-solar-sky.mjs` to rebuild the catalogue and the Gaia fallback. See [Gaia metadata](gaia-edr3-source.json) for the original file and processing record.

## Galaxy explorer

`hyg-neighborhood.json` is a second, distance-bearing derivative of the same pinned HYG v4.1 catalogue by David Nash / Astronexus. This subset is distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Run `node scripts/build-galaxy-catalog.mjs` to reproduce it. The builder checks the original CSV hash against the bright-star manifest, keeps 5,602 entries with positive distances through 25 pc or apparent V ≤ 5.5 through 600 pc, rounds J2000 RA/Dec to eight decimal radians, and retains identifiers, distances, absolute magnitudes and B−V where available. This is a magnitude-biased sample. Entries can include separate components with the same catalogue distance. Close-pair separations are particularly uncertain.

The explorer rotates J2000 equatorial unit vectors with Astronomy Engine EQJ → GAL and scales them by heliocentric distance (1 pc ≈ 3.26156 ly). Three.js X points to l=0°, Y to Galactic north and −Z to l=90°. No proper motion, orbital propagation or travel-time correction is applied. The simulated Solar System clock stays separate. Display sizes and luminosities are compressed. The star colours use a B−V ramp. Missing indices use a neutral tone.

- Sgr A* uses the deep-sky portal direction and [GRAVITY Collaboration 2019](https://doi.org/10.1051/0004-6361/201935656), 8,178 pc. TRAPPIST-1 uses the portal direction and the [seven-planet scene](https://exoplanetarchive.ipac.caltech.edu/overview/TRAPPIST-1) distance of 40.66 ly.
- Approximate Messier centre directions come from the shared sky catalogue. The adopted distances in ly are M42 1,350, M16 6,500, M8 4,100, M44 577 and [M45 445](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-45/). Only catalogue anchors can be measured.
- The [NASA/JPL-Caltech spiral diagram](https://science.nasa.gov/resource/the-milky-way-galaxy/) informs the relative placement of two major arms, two minor arms and the local spur. The [Gaia-based ESA reconstruction](https://www.esa.int/media/the-best-milky-way-map-by-gaia-labelled) informs the weaker arm contrast, bright inner disk and asymmetric structure. Random points, light distribution, pitch, bar geometry and disk edge are illustrative. The [Local Bubble](https://arxiv.org/abs/2504.00093) guide is a 150 pc reference sphere within the published approximate 100–200 pc scale. Its true boundary is irregular.

### Visual references and reconstruction

The view from outside the Milky Way is a model. The following real observations were inspected for visual guidance only. No image pixels are embedded in the disk, and the observations of other galaxies provide no Milky Way positions.

- [ESO / S. Brunier, Milky Way panorama](https://www.eso.org/public/images/eso0932a/) and the [ESA/Gaia/DPAC EDR3 integrated stellar map](https://www.esa.int/media/the-colour-of-the-sky-from-gaia-s-early-data-release-3) show the dark, irregular band through the bright Galactic plane as seen from within.
- [Hubble NGC 1300](https://esahubble.org/images/opo0501a/) provides a cross-check on the warm elongated bar, dark lanes and interrupted concentrations of blue stars. [Hubble NGC 6744](https://esahubble.org/images/potw1830a/) illustrates small blue associations and pink regions of star formation among the dust.

The mild outer warp and the warm bulge in side views reference the [ESA edge-on reconstruction](https://www.esa.int/media/the-best-milky-way-map-by-gaia-edge-on). The phase and amount of bending are display parameters, independent of measured star positions.

The GPU builds a procedural distribution of old starlight, young stars, dust and ionised gas at up to 4096² texels on desktop and 2048² on small viewports. These are computational grids, not observed resolution. Along each sightline the renderer integrates approximate vertical density profiles with wavelength-dependent extinction, adds a Gaussian bulge and bar, and attenuates the separate star-association particles. It uses fewer samples during flights and a separate contrast curve near the Sun. All scale heights, colour coefficients, star-forming knots and local features are illustrative. HYG coordinates and measured endpoint separations are independent of that field. The clean view hides overlays and leaves one restore control.
