# Observed sky assets

## Bright stars

`hyg-v41-mag65.json` is adapted from **HYG v4.1**, by **David Nash / Astronexus**, incorporating the Hipparcos, Yale Bright Star and Gliese catalogues.

- Source: https://github.com/astronexus/HYG-Database/tree/c7f7f883fe678cc7680169a50ccd7dcc49b060ce/hyg
- Current upstream home: https://codeberg.org/astronexus/hyg
- Original data and this derived catalogue: **Creative Commons Attribution-ShareAlike 4.0 International**, https://creativecommons.org/licenses/by-sa/4.0/
- Changes by Space Atlas: exclude the Sun; retain apparent visual magnitude <= 6.5; select HYG ID, J2000 right ascension and declination, V magnitude and B-V colour index; round angles to 8 decimal places; sort by magnitude. The bundled 96-star fallback is a subset of the same data under the same licence.
- These files contain 8,920 stars. Null B-V is displayed neutrally. Positions retain catalogue epoch J2000.0; runtime transforms them to the simulation date's true ecliptic orientation. Stellar proper motion, annual parallax and variations in stellar brightness are not simulated. Solar-system distances, sizes and orbit inclinations still use the app's illustrative scaling.

The magnitude-to-display-brightness curve compresses dynamic range. Point sizes and B-V colours are display approximations, not resolved stellar diameters or calibrated photometry. Stars have no artificial twinkling. Bright foreground objects gradually reduce background display brightness; this is a presentation adjustment, not a physical camera or eye model.

## Diffuse Galactic background

The Galactic maps are adapted from **The colour of the sky from Gaia's Early Data Release 3**, equirectangular projection, 3 December 2020.

- Credit: **ESA/Gaia/DPAC; acknowledgement: A. Moitinho.**
- Source and original image: https://www.esa.int/ESA_Multimedia/Images/2020/12/The_colour_of_the_sky_from_Gaia_s_Early_Data_Release_32
- Original image and this adaptation: **Creative Commons Attribution-ShareAlike 3.0 IGO**, https://creativecommons.org/licenses/by-sa/3.0/igo/
- The 1024 × 512 fallback `gaia-edr3-diffuse.webp` uses only the observation, with a median filter, blur, reduced saturation and WebP compression.
- Galactic longitude increases to the left, latitude increases upward; image centre is l=0, b=0. Runtime uses Astronomy Engine's Galactic/J2000 transform to align it with the star catalogue.

The Gaia image is a processed observation map, not a photograph reproducing unaided human vision. The separate HYG points and filtered Gaia layer are a visual composite and are not a calibrated flux sum.

## High-resolution display maps

The only input to Nano Banana 3 was the original 4000 × 2000 ESA PNG. Direct upsampling used `task=UPSCALE` and `imageSize=8K` without text or an aspect-ratio override. The service returned a 11520 × 5760 JPEG. These are AI-enriched samples, not additional measurements.

Space Atlas filters the original Gaia observation to supply the colour and structure of the entire map. A band-pass filter suppresses regularly spaced dots in the upscale. Only its local luminance variations enter the composite, limited to ±7 levels per 8-bit channel before rounding and wrap correction. The poles converge to a common colour. The renderer reduces saturation, gently cools faint regions and attenuates the diffuse layer more strongly than the point stars under bright foreground lighting.

The orbit and landing views transform the same Galactic map and HYG points together. The landing view uses the observer's local horizon and accounts for the site's daylight and atmospheric visibility. Venus and Titan omit both layers. Compact, touch and memory-constrained devices start at 2048 × 1024. Other landings and small drawing buffers use up to 4096 × 2048. A desktop orbit view with a drawing buffer at least 800 pixels tall can use 8192 × 4096 if supported. Failed loads fall back to smaller local maps.

`gaia-edr3-source.json`, `gaia-refinement.json` and the catalogue metadata record the sources, dimensions, changes and SHA-256 hashes. Run `node scripts/build-solar-sky.mjs` for the catalogue and fallback. To reproduce the reviewed higher tiers, run `node scripts/build-gaia-sky.mjs <original-gaia.png> <saved-upscale.jpg>` with the two matching local files. The script does not contact an image service. The private service response is excluded from the site.
