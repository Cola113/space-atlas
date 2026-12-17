import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { cloudPlugin } from "./solar-system/server/cloud-service.js";
import { scenes } from "./platform/scenes.js";

const localPath = (path) => fileURLToPath(new URL(path, import.meta.url));

// Keep the shape metadata (axes, tier, sources) in the catalogue. The packed
// grids and triangle buffers are only needed for the individual meshes.
// Split the existing source JSON before Vite embeds it in the entry chunk.
const splitBodyShapes = {
  name: 'split-body-shapes',
  apply: 'build',
  enforce: 'pre',
  transform(source, id) {
    if (!/\/solar-system\/src\/physics\/(irregular|expedition|frontier)-shapes\.json$/.test(id)) return;
    const catalogue = JSON.parse(source);
    for (const [name, shape] of Object.entries(catalogue.bodies || catalogue)) {
      const isRadial = Boolean(shape.radiiU16);
      const fields = isRadial ? ['radiiU16'] : ['positionsI16', 'indicesU16', ...(shape.uvU16 ? ['uvU16'] : [])];
      const parts = fields.map(key => Buffer.from(shape[key], 'base64'));
      const header = Buffer.alloc(20);
      header.writeUInt32LE(0x31504853, 0); // "SHP1"
      header.writeUInt32LE(isRadial ? 1 : 2, 4);
      header.writeUInt32LE(parts[0]?.byteLength || 0, 8);
      header.writeUInt32LE(parts[1]?.byteLength || 0, 12);
      header.writeUInt32LE(parts[2]?.byteLength || 0, 16);
      const binary = Buffer.concat([header, ...parts]);
      const hash = createHash('sha256').update(binary).digest('hex').slice(0, 12);
      const fileName = `assets/shape-${name}-${hash}.bin`;
      this.emitFile({ type: 'asset', fileName, source: binary });
      for (const field of fields) delete shape[field];
      shape.dataUrl = '/' + fileName;
    }
    return { code: JSON.stringify(catalogue), map: null };
  },
};

// Emit the maintained sources once at build time, so published citations do
// not point at missing repository-only files or diverging copied documents.
const scientificSources = {
  name: 'scientific-sources',
  async generateBundle() {
    for (const [fileName, sourcePath] of [
      ['solar-system/BODY_MODELS.md', './solar-system/BODY_MODELS.md'],
      ['solar-system/GROUND_AUDIT.md', './solar-system/GROUND_AUDIT.md'],
      ['REALISM_STANDARD.md', './REALISM_STANDARD.md'],
      ['TODO.md', './TODO.md'],
      ['PERFORMANCE_VALIDATION.md', './PERFORMANCE_VALIDATION.md'],
      ['RELEASE_ACCEPTANCE.md', './RELEASE_ACCEPTANCE.md'],
      ['solar-system/physical-definitions.json', './solar-system/src/physics/body-definitions.json'],
    ]) {
      let source = await readFile(localPath(sourcePath),'utf8');
      // Repository Markdown links retain public/; Vite serves that directory
      // from the site root. Rewrite only these local link prefixes on publish.
      if (fileName.endsWith('.md')) source = source.replace(/\]\(((?:\.\.\/)*)(?:public\/)/g, ']($1');
      this.emitFile({type:'asset',fileName,source});
    }
  },
};

export default defineConfig({
  plugins: [cloudPlugin(process.env.CLOUD_CACHE_DIR || localPath("./data/clouds/")), scientificSources, splitBodyShapes],
  server: { watch: { usePolling: process.platform === "win32", interval: 350 } },
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        index: localPath("./index.html"),
        ...Object.fromEntries(scenes.map(scene => [scene.id, localPath(`.${scene.path}index.html`)])),
      },
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three/")) return "three";
          if (id.includes("node_modules/lucide/")) return "icons";
          if (id.includes("node_modules/astronomy-engine/")) return "astronomy";
          if (id.includes("/solar-system/src/physics/body-definitions.json")
            || id.includes("/solar-system/src/physics/iau-coefficients.json")
            || id.includes("/solar-system/src/physics/kepler-anchors.json")
            || id.includes("/solar-system/src/physics/frontier-shapes.json")
            || id.includes("/solar-system/src/physics/irregular-shapes.json")
            || id.includes("/solar-system/src/physics/expedition-shapes.json")) {
            return "physics-data";
          }
          if (id.includes("/solar-system/src/dynamics.js")
            || id.includes("/solar-system/src/solar-corona.js")
            || id.includes("/solar-system/src/planetary-atmosphere.js")
            || id.includes("/solar-system/src/moon-transit-discs.js")
            || id.includes("/solar-system/src/jupiter-weather.js")
            || id.includes("/solar-system/src/saturn-weather.js")
            || id.includes("/solar-system/src/ice-giant-weather.js")
            || id.includes("/solar-system/src/terrestrial-weather.js")
            || id.includes("/solar-system/src/comet-tail.js")) {
            return "solar-dynamics";
          }
          if (id.includes("/solar-system/src/physics/")
            || id.includes("/solar-system/src/body-geometry.js")
            || id.includes("/solar-system/src/body-models.js")
            || id.includes("/solar-system/src/physical-scale.js")
            || id.includes("/solar-system/src/catalog-facts.js")
            || id.includes("/solar-system/src/overview-scale.js")
            || id.includes("/solar-system/src/frontier-bodies.js")
            || id.includes("/solar-system/src/surface/expedition-sites.js")
            || id.includes("/solar-system/src/surface/cryo-plume.js")
            || id.includes("/solar-system/src/landmark-preview.js")
            || id.includes("/solar-system/src/data.js")
            || id.includes("/solar-system/src/additional-bodies.js")
            || id.includes("/solar-system/src/surface/sites.js")
            || id.includes("/solar-system/src/landmarks.js")
            || id.includes("/solar-system/src/celestial-moments.js")
            // Moment cameras import skyRotation. Keep it upstream of solar-dynamics.
            || id.includes("/solar-system/src/sky-coordinates.js")
            || id.includes("/solar-system/src/feature-anchors.js")
            || id.includes("/solar-system/src/ring-overview.js")
            || id.includes("/solar-system/src/ring-optics.js")
            || id.includes("/solar-system/src/moon-transits.js")
            || id.includes("/solar-system/src/volatile-activity.js")
            || id.includes("/solar-system/src/solar-sunspots.js")
            || id.includes("/solar-system/src/titan-glint.js")) {
            return "solar-catalog";
          }
        },
      },
    },
  },
});
