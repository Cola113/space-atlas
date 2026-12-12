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
