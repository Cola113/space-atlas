import * as THREE from 'three';
import { bindPhysicalSun } from '../physical-lighting.js';
import { surfaceFrame, surfaceSunDirection, angularDiameter, horizonAngles } from './geometry.js';
import { physicalData } from '../physical-scale.js';
import { AU_KM, physicalDefinitions } from '../physics/definitions.js';
import { physicalState } from '../physics/state.js';
import { createStarfield } from '../starfield.js';
import { SurfaceExposure } from './SurfaceExposure.js';
import { bindSkyDepth, skyDepthParameters } from './sky-depth.js';
import { createBodyGeometry } from '../body-geometry.js';
import { bodyModels, loadBodyShape, shapeDataUrl } from '../body-models.js';
import { bodyTexturePath } from '../body-textures.js';
import { createRingSystemGeometry, ringSystemFor } from '../ring-systems.js';
import { createRingScatteringTexture, SCATTERING_ROW_BASE, shippedScatteringTable } from '../ring-multiple-scattering.js';
import { createRingSurfaceMaterial } from '../ring-photometry.js';
import { patchEarthNightMaterial } from '../earth-night.js';
import { createSaturnWeatherUniforms, patchSaturnWeather, SATURN_POLAR_MAP_URLS } from '../saturn-weather.js';
import { createSaturnRingShadowUniforms, patchSaturnRingShadow } from '../saturn-ring-shadow.js';
import { createVenusWeatherUniforms, patchVenusWeather } from '../venus-weather.js';
import { createNeptuneWeatherUniforms, patchNeptuneWeather } from '../neptune-weather.js';
import { createJupiterWeatherUniforms, patchJupiterWeather, JUPITER_POLAR_MAP_URLS } from '../jupiter-weather.js';
import { createUranusWeatherUniforms, patchUranusWeather } from '../uranus-weather.js';
import { createMarsPolarUniforms, updateMarsPolarUniforms, patchMarsPolar } from '../mars-polar.js';
import {
  createMarsAtmosphereUniforms,
  updateMarsAtmosphereSeasonUniforms,
  patchMarsSurfaceAtmosphere,
  createMarsAtmosphereShell,
} from '../mars-atmosphere.js';
import {
  hasPlanetaryAtmosphere,
  createPlanetaryAtmosphereShell,
  createSurfaceAerialUniforms,
  patchPlanetarySurfaceAtmosphere,
} from '../planetary-atmosphere.js';
import { patchSurfaceSunMaterial } from '../solar-optics.js';
import { earthAtmosphereGLSL, earthCloudFragment } from './earth-atmosphere.js';
import { marsAtmosphereGLSL } from './mars-atmosphere.js';
import { titanAtmosphereGLSL } from './titan-atmosphere.js';
import { venusAtmosphereGLSL } from './venus-atmosphere.js';
import { cryoAtmosphereGLSL } from './cryo-atmosphere.js';
import { createSurfaceCryoPlumes } from './cryo-plume.js';
import { createGanymedeSurfaceAurora } from './ganymede-surface-aurora.js';
import { createEarthSurfaceAurora } from './earth-surface-aurora.js';
import { createHaumeaSurfaceRing } from './haumea-surface-ring.js';
import { createPanEnckeRings } from './pan-encke-rings.js';
import {
  isSongbird2077Active,
  computeEarthMoonL1,
  computeTychoEchoOnMoon,
  createCrystalPalaceMesh,
  createEarthMoonEchoPoint,
} from '../easter-eggs/songbird-2077.js';

const { smoothstep, clamp, degToRad } = THREE.MathUtils;
const HOURS = 3600000;
const WIND_CYCLE_HOURS = 72;

// Terrain stays at 100 units, compact celestial meshes at 300–1200, starfield
// at infinity. Celestial fragment depth uses physical distances (see sky-depth.js).
export const surfaceCameraRange = Object.freeze({near:10, far:3000});

// Bound mesh coordinates inside the camera clip planes; physical fragment
// depth, rather than these compressed sphere centers, determines occlusion.
export const surfaceSkyDistance = distanceKm => 300 + 900 * distanceKm / (distanceKm + AU_KM);

// Two bounded flow phases crossfade; a phase is invisible when it wraps.
// This keeps weather textures intact even decades after the landing-site epoch.
export function surfaceWindCycle(hours) {
  const phase=THREE.MathUtils.euclideanModulo(hours/WIND_CYCLE_HOURS,1);
  return [phase*WIND_CYCLE_HOURS, ((phase+.5)%1)*WIND_CYCLE_HOURS,
    smoothstep(Math.abs(phase*2-1),0,1)];
}

function visibleDiskFraction(r,R,d) {
  if (d >= r + R) return 1;
  if (d <= Math.abs(R-r)) return R >= r ? 0 : 1-R*R/(r*r);
  const overlap = r*r*Math.acos(clamp((d*d+r*r-R*R)/(2*d*r),-1,1))
    + R*R*Math.acos(clamp((d*d+R*R-r*r)/(2*d*R),-1,1))
    - .5*Math.sqrt(Math.max(0,(-d+r+R)*(d+r-R)*(d-r+R)*(d+r+R)));
  return clamp(1-overlap/(Math.PI*r*r),0,1);
}

// Uniform-brightness circular disks in the angular sky plane; no limb
// darkening, atmospheric refraction or ellipsoidal limb. The local moons of a
// planetary landing can transit too. A body farther than the Sun cannot eclipse
// it. This affects ground illumination, not the target's own lighting direction.
export function solarVisibility(frame,parentRadiusKm,parentName) {
  const sun=frame.targets.Sun,r=angularDiameter(physicalData.sun.radiusKm,sun.distanceKm)/2;
  const blockers=[];
  for(const [name,target] of Object.entries(frame.targets)) {
    if(name==='Sun'||target.distanceKm>=sun.distanceKm)continue;
    const radius=target.radiusKm||(name===parentName?parentRadiusKm:0);
    if(!(radius>0))continue;
    const R=angularDiameter(radius,target.distanceKm)/2,d=sun.direction.angleTo(target.direction);
    if(d>=r+R)continue;
    const visible=visibleDiskFraction(r,R,d);
    if(visible===0)return 0;
    blockers.push({target,R,d,visible});
  }
  if(!blockers.length)return 1;
  if(blockers.length===1)return blockers[0].visible;
  // Integrate the union of disk intervals, so overlapping foreground moons
  // cannot dim the same solar area twice. Only multiple simultaneous transits
  // use this bounded quadrature; the common single-body case is analytical.
  const axis=new THREE.Vector3(Math.abs(sun.direction.y)>.9?1:0,Math.abs(sun.direction.y)>.9?0:1,0);
  const x=axis.cross(sun.direction).normalize(),y=sun.direction.clone().cross(x);
  const circles=blockers.map(({target,R,d})=>{
    const k=d>1e-12?d/Math.sin(d)/r:0;
    return {x:target.direction.dot(x)*k,y:target.direction.dot(y)*k,r:R/r};
  });
  let covered=0;
  const slices=1024,step=2/slices;
  for(let row=0;row<slices;row++) {
    const v=-1+(row+.5)*step,half=Math.sqrt(1-v*v),intervals=[];
    for(const c of circles) {
      const square=c.r*c.r-(v-c.y)**2;
      if(square<=0)continue;
      const dx=Math.sqrt(square),left=Math.max(-half,c.x-dx),right=Math.min(half,c.x+dx);
      if(right>left)intervals.push([left,right]);
    }
    intervals.sort((a,b)=>a[0]-b[0]);
    let end=-half;
    for(const [left,right] of intervals){covered+=Math.max(0,right-Math.max(end,left))*step;end=Math.max(end,right);}
  }
  return clamp(1-covered/Math.PI,0,1);
}

const opaqueSky = site => site.atmosphere === 'titan' || site.atmosphere === 'venus';

export function surfaceLight(frame, site, referenceAltitude, visibility) {
  const altitude = horizonAngles(frame.targets.Sun.direction).altitude;
  let direct = smoothstep(altitude,-.3,3) * Math.max(0,Math.sin(degToRad(altitude)));
  let reference = Math.max(.05,Math.sin(degToRad(referenceAltitude)));
  if (site.lowSunExposure) {
    const solarRadius = frame.targets.Sun.angularDiameter / 2;
    // Integrate the illuminating portion of the solar disk above the ideal local horizon.
    // The terrain silhouette still determines what the viewer sees in the rendered scene.
    let area = 0;
    direct = 0;
    for (let slice = 0; slice < 32; slice++) {
      const y = (slice + .5) / 16 - 1;
      const width = Math.sqrt(1 - y * y);
      area += width;
      direct += width * Math.max(0, Math.sin(degToRad(altitude) + y * solarRadius));
    }
    direct /= area;
    reference = Math.sin(degToRad(site.lowSunExposure));
  }
  const eclipse = visibility ?? solarVisibility(frame,site.parentRadiusKm,site.parent);
  // Moonlight is a display term, not photometry: where the Moon is a resolvable
  // neighbour (the Earth viewer), a full moon high in the sky lifts the ground
  // well above the night floor, while a new moon or a lunar-set night stays
  // dark. Sites opt in through a numeric gain; every other site is unchanged.
  const moon = site.moonlight ? frame.targets.Moon : null;
  let moonlight = 0;
  if (moon) {
    const moonAltitude = horizonAngles(moon.direction).altitude;
    const up = smoothstep(moonAltitude,-.3,2) * Math.max(0,Math.sin(degToRad(moonAltitude)));
    const phase = (1 - Math.cos(moon.direction.angleTo(frame.targets.Sun.direction))) / 2;
    moonlight = up * phase * site.moonlight;
  }
  return { altitude, eclipse,
    brightness: clamp((site.nightFloor??.008) + moonlight + clamp(direct/reference,0,1.5)*eclipse
      + (site.atmosphere==='earth'?.09*smoothstep(altitude,-9,0)*(1-smoothstep(altitude,0,10))*eclipse:0)
      + (site.atmosphere==='mars'?.065*smoothstep(altitude,-11.5,-.5)*(1-smoothstep(altitude,0,12))*eclipse:0)
      + (site.atmosphere==='titan'?.085*smoothstep(altitude,-15,-.5)*(1-smoothstep(altitude,0,14))*eclipse:0)
      + (site.atmosphere==='venus'?.08*smoothstep(altitude,-12,-.5)*(1-smoothstep(altitude,0,14))*eclipse:0), 0, 1.5),
    stars:opaqueSky(site) ? 0 : THREE.MathUtils.lerp(1.25,.35,smoothstep(direct*eclipse+moonlight,0,.15)) };
}

// The globe outline for a body, from the same model the solar-system view builds its mesh
// from. Exported so a test can hold the landing sky to that model instead of a screenshot.
export function skyGlobeGeometry(id, detailed, closeUp = false) {
  // A close-up puts thousands of pixels across the Martian limb. More
  // subdivisions avoid false first light through the coarse polygon chords.
  const sphere = closeUp ? new THREE.SphereGeometry(1, 360, 240)
    : new THREE.SphereGeometry(1, detailed ? 72 : 24, detailed ? 48 : 32);
  return createBodyGeometry(bodyModels[id] || {}, sphere);
}

export function createSurfaceSky({scene,renderer,site,parentMap,cloudMap,cloudLayerMap,groundMaterial,onCatalogueError,onCatalogueReady,onShapeError,signal,provider=physicalState,initialFrame,createProminences,phobosEclipse}) {
  const epoch=Date.parse(site.date), objects=new Map();
  let frame=initialFrame || surfaceFrame(site,new Date(site.date),provider), clouds, cloudLayer;
  const referenceAltitude=site.referenceSolarAltitude??horizonAngles(frame.targets.Sun.direction).altitude;
  const exposure=new SurfaceExposure();
  let illumination;
  const windCycle={value:new THREE.Vector3()};
  const depthRange={value:new THREE.Vector2()};
  const ambient=new THREE.AmbientLight('#d4dbed',.018);
  const light=new THREE.DirectionalLight('#ffffff',2.2);
  scene.add(ambient,light);

  function windMaterial(material, strength) {
    material.onBeforeCompile=shader=>{
      shader.uniforms.surfaceWindCycle=windCycle;
      shader.fragmentShader=`uniform vec3 surfaceWindCycle;
        vec4 sampleSurfaceWind(sampler2D cloudMap, vec2 cloudUv, float hours) {
          cloudUv.x += hours * ${strength.toFixed(6)} * (.65 + .35*cos(cloudUv.y*18.84956));
          cloudUv.y += .0015*sin(cloudUv.x*25.1327 + hours*.12)*sin(cloudUv.y*3.14159);
          return texture2D(cloudMap,cloudUv);
        }
        `+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        #ifdef USE_MAP
          vec4 sampledDiffuseColor=mix(sampleSurfaceWind(map,vMapUv,surfaceWindCycle.x),
            sampleSurfaceWind(map,vMapUv,surfaceWindCycle.y),surfaceWindCycle.z);
          diffuseColor *= sampledDiffuseColor;
        #endif`);
    };
    material.customProgramCacheKey=()=>`surface-wind-cycle-${strength}`;
  }
  // The shape comes from the same body model the solar-system view uses, so a flattened
  // world is flattened here too: shading these as spheres made Jupiter and Saturn round
  // discs from their own moons while the overview drew them oblate.
  const earthNight=[];  // {globe, uniforms} for every globe that shows the night side
  const textureLoader=new THREE.TextureLoader();
  const ownedTextures=new Set();
  const retryTimers=new Set();
  signal?.addEventListener('abort',()=>{
    for(const timer of retryTimers)clearTimeout(timer);
    retryTimers.clear();
    for(const tex of ownedTextures)tex.dispose();
    ownedTextures.clear();
  },{once:true});
  function loadSkyTexture(url,onLoad,{attempts=2,delayMs=800}={}){
    let attempt=0;
    const run=()=>{
      if(signal.aborted)return;
      attempt++;
      textureLoader.load(url,tex=>{
        if(signal.aborted){tex.dispose();return;}
        ownedTextures.add(tex);
        onLoad(tex);
      },undefined,()=>{
        if(signal.aborted||attempt>=attempts)return;
        const timer=setTimeout(()=>{retryTimers.delete(timer);run();},delayMs*attempt);
        retryTimers.add(timer);
      });
    };
    run();
  }
  function addGlobe(id,name,radiusKm,map,emissive=false,detailed=Boolean(map)) {
    const isSun = id === 'sun';
    const material=emissive
      ? new THREE.MeshBasicMaterial({map,color:map?'#ffffff':'#fff8e8',...(isSun?{toneMapped:false}:{})})
      : new THREE.MeshLambertMaterial({map,color:map?'#ffffff':'#bbbcb6'});
    const pendingShape = shapeDataUrl(bodyModels[id]);
    const geometry = () => skyGlobeGeometry(id, detailed || isSun, id === 'mars' && Boolean(phobosEclipse));
    const globe=new THREE.Mesh(pendingShape ? new THREE.BufferGeometry() : geometry(),material);
    if (pendingShape) {
      loadBodyShape(bodyModels[id], 85).then(() => {
        if (signal.aborted) return;
        globe.geometry.dispose();
        globe.geometry = geometry();
        onCatalogueReady?.();
      }).catch(() => { if (!signal.aborted) onShapeError?.(); });
    }
    globe.name=`surface-${name}`;
    // The same haze, solar limb darkening and polar morphology as the overview. Surface
    // skies show the representative baseline; demonstration weather events belong to the overview.
    if(isSun)patchSurfaceSunMaterial(material);
    let jupWeather=null;
    if(id==='jupiter'){
      jupWeather=createJupiterWeatherUniforms();
      jupWeather.uJupiterEnabled.value=0;
      jupWeather.uJupiterLightningEnabled.value=0;
      patchJupiterWeather(material,jupWeather);
      const loadPole=(url,mapUniform,readyUniform)=>loadSkyTexture(url,tex=>{
        tex.colorSpace=THREE.SRGBColorSpace;
        tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping;
        mapUniform.value=tex;
        readyUniform.value=1;
        onCatalogueReady?.();
      });
      loadPole(JUPITER_POLAR_MAP_URLS.north,jupWeather.uJupiterNorthPoleMap,jupWeather.uJupiterNorthPoleReady);
      loadPole(JUPITER_POLAR_MAP_URLS.south,jupWeather.uJupiterSouthPoleMap,jupWeather.uJupiterSouthPoleReady);
    }
    let saturnWeather=null;
    if(id==='saturn'){
      patchSaturnRingShadow(material,createSaturnRingShadowUniforms());
      saturnWeather=createSaturnWeatherUniforms();
      patchSaturnWeather(material,saturnWeather);
      const loadSatPole=(url,mapUniform,readyUniform)=>loadSkyTexture(url,tex=>{
        tex.colorSpace=THREE.SRGBColorSpace;
        tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping;
        mapUniform.value=tex;
        readyUniform.value=1;
        onCatalogueReady?.();
      });
      loadSatPole(SATURN_POLAR_MAP_URLS.spring,saturnWeather.uSaturnNorthSpringMap,saturnWeather.uSaturnNorthSpringReady);
      loadSatPole(SATURN_POLAR_MAP_URLS.summer,saturnWeather.uSaturnNorthSummerMap,saturnWeather.uSaturnNorthSummerReady);
    }
    if(id==='venus')patchVenusWeather(material,createVenusWeatherUniforms());
    let uranusWeather=null;
    if(id==='uranus'){
      uranusWeather=createUranusWeatherUniforms();
      uranusWeather.uUranusEnabled.value=0;
      patchUranusWeather(material,uranusWeather);
    }
    if(id==='neptune')patchNeptuneWeather(material,createNeptuneWeatherUniforms());
    let marsPolar=null;
    let marsAtmo=null;
    let surfaceAerial=null;
    if(id==='mars'){
      marsPolar=createMarsPolarUniforms();
      updateMarsPolarUniforms(marsPolar,frame.date);
      patchMarsPolar(material,marsPolar);
      marsAtmo=createMarsAtmosphereUniforms();
      marsAtmo.uMarsAtmoEnabled.value=0;
      if (phobosEclipse) marsAtmo.uMarsAtmoStrength.value = phobosEclipse.hazeExposure;
      updateMarsAtmosphereSeasonUniforms(marsAtmo,frame.date);
      patchMarsSurfaceAtmosphere(material,marsAtmo);
    }
    if(id==='earth'||id==='titan'){
      surfaceAerial=createSurfaceAerialUniforms(id);
      patchPlanetarySurfaceAtmosphere(material,surfaceAerial,id);
    }
    const sunlight=new THREE.Vector3();
    bindPhysicalSun(material,sunlight);
    const physicalScale={value:1};
    bindSkyDepth(material,physicalScale,depthRange);
    if(id==='mars' && marsAtmo){
      // Share the same oblate limb-scattering atmosphere shell as the overview so Mars seen
      // from Phobos (~42 deg across) carries its two-tone haze and backlit eclipse ring.
      const marsLimb=createMarsAtmosphereShell({
        uniforms:marsAtmo,
        configureMaterial:shellMaterial=>bindSkyDepth(shellMaterial,physicalScale,depthRange),
      });
      phobosEclipse?.gradeLimb(marsLimb.mesh.material);
      globe.add(marsLimb.mesh);
    } else if(hasPlanetaryAtmosphere(id)){
      // Share the same oblate limb-scattering shell (and backlit eclipse ring, e.g. Earth's
      // lunar-eclipse crimson ring from the Moon, Pluto's icy-blue haze from Charon, or
      // Jupiter/Saturn/Uranus/Neptune limb scattering from their moons).
      const limb=createPlanetaryAtmosphereShell({
        bodyId:id,
        sunWorld:sunlight,
        detailed:Boolean(detailed),
        configureMaterial:shellMaterial=>bindSkyDepth(shellMaterial,physicalScale,depthRange),
      });
      globe.add(limb.mesh);
    }
    const scaleRadiusKm = bodyModels[id]?.shape
      ? (physicalDefinitions.bodies[id]?.radius?.semiAxesKm?.[0] || radiusKm)
      : radiusKm;
    objects.set(name,{id,globe,radiusKm,scaleRadiusKm,textureRequested:Boolean(map),sunlight,physicalScale,marsPolar,marsAtmo,surfaceAerial,jupWeather,saturnWeather,uranusWeather});scene.add(globe);return globe;
  }
  // A neighbour is only worth a texture once it is more than a dot: the same key the
  // overview starts from is used, loaded here because this view owns its own sky.
  function loadNeighbourTexture(globe,id) {
    const url=bodyTexturePath(id);
    if(!url)return;
    loadSkyTexture(url,texture=>{
      texture.colorSpace=THREE.SRGBColorSpace;
      setGlobeMap(globe, texture);
    });
  }
  if(parentMap)parentMap.wrapS=THREE.RepeatWrapping;
  const globe=addGlobe(site.parent.toLowerCase(),site.parent,site.parentRadiusKm,parentMap,site.parent==='Sun',true);
  function setGlobeMap(mesh, texture) {
    texture.wrapS=THREE.RepeatWrapping;
    mesh.material.map=texture;
    mesh.material.color.set('#ffffff');
    mesh.material.needsUpdate=true;
    if(mesh.name==='surface-Earth')enableEarthNight(mesh);
    onCatalogueReady?.();
  }
  // The rings are the measured system, not a textured band: the same 401 regions, the same
  // span and the same slab photometry the overview uses. A Lambert annulus receives nothing
  // at grazing incidence, which is exactly how the rings look from inside the ring plane.
  // For embedded ring moons (Pan inside the Encke Gap), an analytical ray-plane renderer
  // shares the exact 401-region photometry without near-plane clipping 162 km from the wall.
  let ring=null, ringOuterKm=0, panEnckeRings=null, haumeaRing=null;
  if(site.parent==='Saturn' && site.id==='pan'){
    panEnckeRings=createPanEnckeRings({scene,depthRange});
    signal?.addEventListener('abort',()=>panEnckeRings.dispose(),{once:true});
  } else if(site.parent==='Saturn'){
    const system=ringSystemFor('saturn');
    ringOuterKm=system.regions.reduce((hi,[, ,outerKm])=>Math.max(hi,outerKm),0);
    const scatteringRows=Object.values(shippedScatteringTable().systems).reduce((total,entry)=>total+2*entry.regions.length,0);
    const material=createRingSurfaceMaterial({
      scattering:createRingScatteringTexture().texture, rowBase:SCATTERING_ROW_BASE.saturn??0,
      rows:scatteringRows, phaseG:system.phaseG, lightIntensity:2.2, bodyId:'saturn',
    });
    bindSkyDepth(material,objects.get(site.parent).physicalScale,depthRange);
    ring=new THREE.Mesh(createRingSystemGeometry(system),material);
    ring.rotation.x=-Math.PI/2;
    ring.renderOrder=3;
    globe.add(ring);
  }
  if(site.id==='haumea'){
    haumeaRing=createHaumeaSurfaceRing({site,scene,depthRange});
  }
  function setParentClouds(cloudMap){
    cloudMap.wrapS=THREE.RepeatWrapping;
    const material=new THREE.MeshLambertMaterial({map:cloudMap,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.8});
    windMaterial(material,.0009);
    bindPhysicalSun(material,objects.get(site.parent).sunlight);
    bindSkyDepth(material,objects.get(site.parent).physicalScale,depthRange);
    clouds=new THREE.Mesh(globe.geometry,material);clouds.scale.setScalar(1.003);globe.add(clouds);
  }
  if(cloudMap)setParentClouds(cloudMap);
  function setCloudLayer(cloudLayerMap){
    cloudLayerMap.wrapS=THREE.RepeatWrapping;
    cloudLayerMap.wrapT=THREE.ClampToEdgeWrapping;
    const material=new THREE.ShaderMaterial({
      uniforms:{panorama:{value:cloudLayerMap},center:{value:degToRad(site.panoramaCenter??0)},wind:windCycle,daylight:{value:1},
        sun:{value:frame.targets.Sun.direction.clone()},sunAlt:{value:0}},
      vertexShader:'varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:earthCloudFragment,
      side:THREE.BackSide,transparent:true,depthWrite:false,depthTest:false,
    });
    cloudLayer=new THREE.Mesh(new THREE.SphereGeometry(100,128,64),material);
    cloudLayer.name='surface-cloud-sea';
    cloudLayer.renderOrder=15;scene.add(cloudLayer);
  }
  if(cloudLayerMap)setCloudLayer(cloudLayerMap);
  const resolvable=target=>target&&target.angularDiameter>THREE.MathUtils.degToRad(.08);
  for(const name of ['Mercury','Venus','Earth','Mars','Jupiter','Saturn','Uranus','Neptune'])
    if(name!==site.parent&&frame.targets[name]){
      const neighbour=addGlobe(name.toLowerCase(),name,frame.targets[name].radiusKm,null);
      if(resolvable(frame.targets[name])){
        objects.get(name).textureRequested=true;
        loadNeighbourTexture(neighbour,name.toLowerCase());
      }
    }
  for(const [name,target] of Object.entries(frame.targets)) {
    const physicalBody=frame.physical.bodies.get(target.id);
    if(!objects.has(name)&&[site.id,site.parent.toLowerCase()].includes(physicalBody.parent)){
      const neighbour=addGlobe(target.id,name,target.radiusKm,null);
      if(resolvable(target)){
        objects.get(name).textureRequested=true;
        loadNeighbourTexture(neighbour,target.id);
      }
    }
  }
  if(site.parent!=='Sun'){
    const sunGlobe=addGlobe('sun','Sun',physicalData.sun.radiusKm,null,true,true);
    objects.get('Sun').textureRequested=true;
    loadNeighbourTexture(sunGlobe,'sun');
  }
  // Earth's night side is lit by its own cities in the overview; without the same term the
  // landing sky drew it black, which is the one body where the two views showed different
  // worlds for a reason the user can see.
  // Only a globe that already carries its day map can take the night patch: the term is
  // sampled with the map's own coordinates, and without a map that varying does not exist.
  function syncEarthNightEntry(entry){
    if(!frame?.targets?.Sun)return;
    entry.globe.updateWorldMatrix(true,false);
    entry.uniforms.uSurfaceSun.value.copy(frame.targets.Sun.direction)
      .applyMatrix3(new THREE.Matrix3().setFromMatrix4(entry.globe.matrixWorld).invert()).normalize();
  }
  function enableEarthNight(globe){
    if(!globe||!globe.material.map||globe.userData.earthNight)return;
    globe.userData.earthNight=true;
    loadSkyTexture('/solar-system/textures/earth_night_2016.jpg',nightMap=>{
      nightMap.colorSpace=THREE.SRGBColorSpace;
      const uniforms=patchEarthNightMaterial(globe.material,nightMap);
      const entry={globe,uniforms};
      syncEarthNightEntry(entry);
      earthNight.push(entry);
      onCatalogueReady?.();
    });
  }
  if(objects.get('Earth')?.globe.material.map)enableEarthNight(objects.get('Earth').globe);

  const atmosphere=site.atmosphere?new THREE.Mesh(new THREE.SphereGeometry(1800,48,32),new THREE.ShaderMaterial({
    uniforms:{sun:{value:frame.targets.Sun.direction.clone()},day:{value:1},
      kind:{value:{mars:1,titan:2,pluto:3,venus:4,earth:5,triton:6}[site.atmosphere]||0},
      sunAlt:{value:horizonAngles(frame.targets.Sun.direction).altitude},eclipse:{value:1},wind:windCycle},
    vertexShader:'varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 direction;uniform vec3 sun;uniform float day;uniform float kind;uniform float sunAlt;uniform float eclipse;uniform vec3 wind;
      ${earthAtmosphereGLSL}
      ${marsAtmosphereGLSL}
      ${titanAtmosphereGLSL}
      ${venusAtmosphereGLSL}
      ${cryoAtmosphereGLSL}
      void main(){vec3 d=normalize(direction);
        vec3 colour;float opacity=1.;
        if(kind<1.5){
          // Mars: butterscotch dust dome, blue sunrise/sunset Mie cone, and high twilight clouds.
          colour=marsSkyColour(d,sun,sunAlt,eclipse,wind);
        }
        else if(kind<2.5){
          // Titan: opaque 1.45-bar Huygens orange tholin haze with diffused solar glow & methane streaks.
          colour=titanSkyColour(d,sun,sunAlt,eclipse,wind);
        }
        else if(kind<3.5){
          // Pluto: ultra-tenuous ~10 ubar New Horizons layered icy-blue horizon haze (additive).
          colour=cryoSkyColour(d,sun,sunAlt,eclipse,0.);
        }
        else if(kind<4.5){
          // Venus: always-opaque 92-bar Venera saffron-ochre overcast sulfuric-acid sky.
          colour=venusSkyColour(d,sun,sunAlt,eclipse,wind);
        }
        else if(kind<5.5){
          // Earth: Mauna Kea alpine Rayleigh dome & Belt of Venus twilight keyed to solar altitude.
          colour=earthSkyColour(d,sun,sunAlt);
        }
        else{
          // Triton: ultra-tenuous ~14 ubar pale silvery-cyan nitrogen horizon mist (additive).
          colour=cryoSkyColour(d,sun,sunAlt,eclipse,1.);
        }
        gl_FragColor=vec4(colour,opacity);
        #include <colorspace_fragment>
      }`,side:THREE.BackSide,transparent:true,depthWrite:false,depthTest:false,
      // Thin & cryogenic atmospheres add scattered light while keeping the Sun, companions,
      // and stars crisp. Opaque Titan (1.45 bar) and Venus (92 bar) skies keep NormalBlending.
      blending:['earth','mars','pluto','triton'].includes(site.atmosphere)?THREE.AdditiveBlending:THREE.NormalBlending,
  })):null;
  if(atmosphere){atmosphere.renderOrder=10;scene.add(atmosphere);}
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cryoPlumes = site.activity === 'ice' ? createSurfaceCryoPlumes({ site, scene, reducedMotion }) : null;
  const ganymedeAurora = site.id === 'ganymede' ? createGanymedeSurfaceAurora({ scene, reducedMotion }) : null;
  const earthAurora = site.activity === 'earth-aurora' ? createEarthSurfaceAurora({ scene, reducedMotion }) : null;

  // Use a camera-facing disc with a soft exposure halo + delicate totality corona ring.
  const halo=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({
    uniforms:{visibility:{value:1},sunAlt:{value:10},solarLimb:{value:1/7},marsSky:{value:site.atmosphere==='mars'?1:0}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;vec3 transformed=position;\n#include <project_vertex>\n}',
    fragmentShader:`varying vec2 vUv;uniform float visibility;uniform float sunAlt;uniform float solarLimb;uniform float marsSky;void main(){
      #include <logdepthbuf_fragment>
      vec2 p=vUv-.5;
      float r=length(p)*2.;
      if(r>=1.)discard;
      float outerCut=1.-smoothstep(.58,1.,r);
      float dayGlow=(exp(-r*6.8)*.26+exp(-r*2.8)*.045)*outerCut*visibility;
      // During total or near-total solar eclipses, reveal a delicate pearly K-corona ring
      // outside the solar limb (foreground blockers still occlude inner rays via sky-depth).
      float totality=(1.-smoothstep(.0,.14,visibility))*smoothstep(-1.5,.5,sunAlt);
      float ang=atan(p.y,p.x);
      float rays=.72+.28*sin(ang*2.+.4)*cos(ang*5.-.8);
      float ring=smoothstep(solarLimb*.78,solarLimb*1.12,r)*exp(-max(r-solarLimb,0.)*6.8)*outerCut;
      float coronaAlpha=ring*rays*.42*totality;
      float marsBlueSun=marsSky*smoothstep(-3.,1.,sunAlt)*(1.-smoothstep(5.,18.,sunAlt));
      vec3 sunGlowCol=mix(vec3(1.,.86,.60),mix(vec3(.96,.98,1.),vec3(.62,.84,1.),smoothstep(solarLimb*.9,solarLimb*3.2,r)),marsBlueSun*.82);
      vec3 col=mix(sunGlowCol,vec3(.93,.96,1.),clamp(coronaAlpha/(dayGlow+coronaAlpha+1e-4),0.,1.));
      float a=clamp(dayGlow+coronaAlpha,0.,.9);
      if(a<=.001)discard;
      gl_FragColor=vec4(col,a);
      #include <colorspace_fragment>
    }`,
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
  halo.renderOrder=2;scene.add(halo);
  if (phobosEclipse) halo.visible = false; // No illustrative corona over the measured sliver.
  const solarGlobe = objects.get('Sun');
  bindSkyDepth(halo.material,solarGlobe.physicalScale,depthRange);

  const prominenceTime = { value: 0 };
  if (createProminences) {
    const { group } = createProminences({
      activityTime: prominenceTime,
      activityEvent: { value: 0 },
      configureMaterial: material => bindSkyDepth(material, solarGlobe.physicalScale, depthRange),
    });
    // Order the meshes within the sky pass. A group renderOrder would sort
    // every prominence after the foreground panorama's transparent pass.
    for (const plume of group.children) plume.renderOrder = 3;
    solarGlobe.globe.add(group);
  }

  const crystalPalacePhysicalScale = { value: 1 };
  const crystalPalaceSunDir = new THREE.Vector3(1, 0, 0);
  const crystalPalaceSky = site.id === 'moon' && site.siteId !== 'moon-farside'
    ? createCrystalPalaceMesh({
        scale: 1,
        includeHalo: true,
        withLighting: material => bindPhysicalSun(material, crystalPalaceSunDir),
        withSkyDepth: material => bindSkyDepth(material, crystalPalacePhysicalScale, depthRange),
      })
    : null;
  if (crystalPalaceSky) {
    crystalPalaceSky.group.visible = false;
    crystalPalaceSky.group.renderOrder = 4;
    scene.add(crystalPalaceSky.group);
  }
  const tychoEchoPhysicalScale = { value: 1 };
  const tychoEcho = site.id === 'earth'
    ? createEarthMoonEchoPoint(material => bindSkyDepth(material, tychoEchoPhysicalScale, depthRange))
    : null;
  if (tychoEcho) scene.add(tychoEcho.sprite);
  let easterTargets = { active: false, crystalPalace: null, tychoEcho: null };

  // The horizon frame already transforms J2000 equatorial vectors into the
  // observer's basis. Applying the overview's ecliptic rotation here would
  // rotate both the star catalogue and the Galactic plane twice.
  const sky = opaqueSky(site) ? null :
    createStarfield(renderer, { surface:true, onReady:onCatalogueReady, onCatalogueError });
  if (sky) {
    scene.add(sky.group);
    signal.addEventListener('abort', () => sky.dispose(), { once:true });
  }

  function update(time,camera,{resetExposure=false,elapsedSeconds=0,observer=site}={}) {
    frame=surfaceFrame(observer,new Date(time),provider);
    const active2077 = isSongbird2077Active(frame.date);
    const l1 = active2077 && crystalPalaceSky ? computeEarthMoonL1(frame, { halo: true }) : null;
    const depthTargets = [...objects.keys()].map(name=>frame.targets[name]).filter(Boolean);
    if (ring && ringOuterKm > 0 && frame.targets[site.parent]) {
      const parentTarget = frame.targets[site.parent];
      depthTargets.push({ distanceKm: parentTarget.distanceKm, radiusKm: Math.min(parentTarget.distanceKm * 0.99, ringOuterKm) });
    }
    if (l1) depthTargets.push({ distanceKm: l1.distanceKm, radiusKm: 150 });
    if (panEnckeRings) depthTargets.push({ distanceKm: 162, radiusKm: 0 });
    if (haumeaRing) depthTargets.push({ distanceKm: 1600, radiusKm: 0 });
    depthRange.value.fromArray(skyDepthParameters(depthTargets));
    for(const [name,entry] of objects){
      const {id,globe,scaleRadiusKm,sunlight,physicalScale,marsPolar,marsAtmo,surfaceAerial,jupWeather,saturnWeather,uranusWeather}=entry;
      const target=frame.targets[name];
      if(!target){globe.visible=false;continue;}
      globe.visible=true;
      if(!entry.textureRequested && name!==site.parent && resolvable(target)){
        entry.textureRequested=true;
        loadNeighbourTexture(globe,id);
      }
      sunlight.copy(surfaceSunDirection(frame,target));
      const distance=surfaceSkyDistance(target.distanceKm);
      physicalScale.value=target.distanceKm/distance;
      globe.position.copy(target.direction).multiplyScalar(distance);
      globe.scale.setScalar(distance*scaleRadiusKm/target.distanceKm);
      if(target.orientation){
        const basis=target.orientation;
        globe.setRotationFromMatrix(new THREE.Matrix4().makeBasis(frame.local(basis.prime),frame.local(basis.north),frame.local(basis.east).negate()));
      }
      if(marsPolar||marsAtmo||surfaceAerial||jupWeather||saturnWeather||uranusWeather){
        globe.updateMatrixWorld(true);
        const invMat=new THREE.Matrix3().setFromMatrix4(globe.matrixWorld).invert();
        if(marsPolar){
          updateMarsPolarUniforms(marsPolar,frame.date);
          marsPolar.uMarsSunLocal.value.copy(sunlight).applyMatrix3(invMat).normalize();
        }
        if(marsAtmo){
          updateMarsAtmosphereSeasonUniforms(marsAtmo,frame.date);
          marsAtmo.uMarsAtmoSunLocal.value.copy(sunlight).applyMatrix3(invMat).normalize();
          marsAtmo.uMarsAtmoTime.value=((time-epoch)/HOURS)%1440;
        }
        if(surfaceAerial){
          surfaceAerial.uSurfAtmoSunLocal.value.copy(sunlight).applyMatrix3(invMat).normalize();
        }
        if(jupWeather){
          jupWeather.uJupiterSunLocal.value.copy(sunlight).applyMatrix3(invMat).normalize();
        }
        if(saturnWeather){
          saturnWeather.uSaturnSunLocal.value.copy(sunlight).applyMatrix3(invMat).normalize();
        }
        if(uranusWeather){
          uranusWeather.uUranusSunLocal.value.copy(sunlight).applyMatrix3(invMat).normalize();
        }
      }
    }
    easterTargets = { active: active2077, crystalPalace: null, tychoEcho: null };
    if (crystalPalaceSky) {
      const visible = Boolean(active2077 && l1 && horizonAngles(l1.direction).altitude > -1);
      crystalPalaceSky.group.visible = visible;
      if (visible && l1) {
        const distance = surfaceSkyDistance(l1.distanceKm);
        crystalPalacePhysicalScale.value = l1.distanceKm / distance;
        crystalPalaceSunDir.copy(frame.targets.Sun.direction).normalize();
        crystalPalaceSky.group.position.copy(l1.direction).multiplyScalar(distance);
        // Subtle star-like specular glint at 1x, crisp sunlit twin-ring architecture under 4x/8x telescope
        const zoom = camera?.zoom || 1;
        const displayRadius = zoom >= 8 ? 0.00182 : zoom >= 4 ? 0.00168 : zoom >= 2 ? 0.00125 : 0.0009;
        const glowStrength = zoom >= 8 ? 0.03 : zoom >= 4 ? 0.08 : zoom >= 2 ? 0.24 : 0.56;
        crystalPalaceSky.group.scale.setScalar(distance * displayRadius);
        crystalPalaceSky.group.lookAt(0, 0, 0);
        crystalPalaceSky.group.rotateX(0.58);
        crystalPalaceSky.group.rotateZ(0.24);
        const spinTime = reducedMotion ? 0 : ((time - epoch) / 1000) * 0.0012;
        crystalPalaceSky.step(spinTime, glowStrength);
        easterTargets.crystalPalace = {
          direction: l1.direction.clone(),
          distanceKm: l1.distanceKm,
          moonDistanceKm: l1.moonDistanceKm,
          visible: true,
        };
      }
    }
    if (tychoEcho) {
      const zoom = camera?.zoom || 1;
      const echo = active2077 && zoom >= 4 ? computeTychoEchoOnMoon(frame) : null;
      const visible = Boolean(echo && horizonAngles(echo.direction).altitude > 0);
      tychoEcho.sprite.visible = visible;
      if (visible && echo) {
        const distance = surfaceSkyDistance(echo.distanceKm) * 0.996;
        tychoEchoPhysicalScale.value = echo.distanceKm / distance;
        tychoEcho.sprite.position.copy(echo.direction).multiplyScalar(distance);
        const sunAlt = horizonAngles(frame.targets.Sun.direction).altitude;
        const nightBoost = smoothstep(-sunAlt, -2, 8);
        const pulse = reducedMotion ? 0.9 : 0.72 + 0.26 * Math.sin(((time - epoch) / 1000) * 0.004);
        tychoEcho.sprite.scale.setScalar(distance * (zoom >= 8 ? 0.00095 : 0.00135));
        tychoEcho.material.opacity = pulse * (0.55 + 0.45 * nightBoost);
        easterTargets.tychoEcho = {
          direction: echo.direction.clone(),
          distanceKm: echo.distanceKm,
          visible: true,
        };
      }
    }
    windCycle.value.fromArray(surfaceWindCycle((time-epoch)/HOURS));
    light.position.copy(frame.targets.Sun.direction).multiplyScalar(1e6);
    for(const entry of earthNight){
      entry.globe.updateWorldMatrix(true,false);
      entry.uniforms.uSurfaceSun.value.copy(frame.targets.Sun.direction)
        .applyMatrix3(new THREE.Matrix3().setFromMatrix4(entry.globe.matrixWorld).invert()).normalize();
    }
    if(ring){
      // The slab model wants both in the ring's own frame, in equatorial radii: the
      // vertex positions are built that way, so the shading cannot disagree with geometry.
      ring.updateWorldMatrix(true,false);
      ring.material.uniforms.uRingCamera.value.copy(ring.worldToLocal(camera.position.clone()));
      ring.material.uniforms.uRingSun.value.copy(objects.get(site.parent).sunlight)
        .applyMatrix3(new THREE.Matrix3().setFromMatrix4(ring.matrixWorld).invert()).normalize();
    }
    if(panEnckeRings) panEnckeRings.update(frame);
    if(haumeaRing) haumeaRing.update(frame);
    illumination=surfaceLight(frame,observer,referenceAltitude,phobosEclipse?.visibility(frame));
    if(atmosphere){atmosphere.material.uniforms.sun.value.copy(frame.targets.Sun.direction);
      atmosphere.material.uniforms.sunAlt.value=illumination.altitude;
      atmosphere.material.uniforms.eclipse.value=illumination.eclipse;}
    if(cloudLayer){cloudLayer.material.uniforms.sun.value.copy(frame.targets.Sun.direction);
      cloudLayer.material.uniforms.sunAlt.value=illumination.altitude;}
    if(groundMaterial.uniforms.sunAlt)groundMaterial.uniforms.sunAlt.value=illumination.altitude;
    if(groundMaterial.uniforms.sun)groundMaterial.uniforms.sun.value.copy(frame.targets.Sun.direction);
    if(groundMaterial.uniforms.eclipse)groundMaterial.uniforms.eclipse.value=illumination.eclipse;
    if(groundMaterial.uniforms.wind)groundMaterial.uniforms.wind.value.copy(windCycle.value);
    if(resetExposure||!exposure.value)exposure.reset(illumination);
    advanceExposure(elapsedSeconds);
    const sun=frame.targets.Sun;
    // The shared arches follow the dated solar orientation. Their turbulence is illustrative.
    if (createProminences && !reducedMotion)
      prominenceTime.value = THREE.MathUtils.euclideanModulo((time - epoch) / HOURS, 1440);
    const haloDistance=surfaceSkyDistance(sun.distanceKm)*.999;
    const sunAngDiam=angularDiameter(physicalData.sun.radiusKm,sun.distanceKm);
    const haloDiameter=Math.max(.012,sunAngDiam*7);
    halo.position.copy(sun.direction).multiplyScalar(haloDistance);
    halo.scale.setScalar(haloDistance*haloDiameter);
    halo.quaternion.copy(camera.quaternion);
    halo.material.uniforms.visibility.value=illumination.eclipse;
    halo.material.uniforms.sunAlt.value=illumination.altitude;
    halo.material.uniforms.solarLimb.value=clamp(sunAngDiam/haloDiameter,.04,.35);
    return frame;
  }
  let lastStarVisibility = 0;
  function advanceExposure(elapsedSeconds) {
    if(!illumination)return;
    const display=exposure.update(illumination,elapsedSeconds);
    groundMaterial.uniforms.daylight.value=display.brightness;
    let visibility=display.stars;
    if(site.atmosphere==='mars')visibility*=1-smoothstep(illumination.altitude,-11.5,2.5);
    if(site.atmosphere==='earth')visibility*=1-smoothstep(illumination.altitude,-8,2);
    lastStarVisibility = opaqueSky(site) ? 0 : visibility;
    sky?.updateSurface(frame.rotation,visibility);
    if(atmosphere)atmosphere.material.uniforms.day.value=smoothstep(display.brightness,0,1);
    if(cloudLayer)cloudLayer.material.uniforms.daylight.value=display.brightness;
    if(cryoPlumes){
      cryoPlumes.update({
        hours:((frame.date.getTime()-epoch)/3600000)%72,
        light:clamp(display.brightness,.04,1.25),
        sunDir:frame.targets.Sun.direction,
        eclipse:illumination.eclipse,
        pixelRatio:renderer.getPixelRatio(),
      });
    }
    if(ganymedeAurora){
      ganymedeAurora.update({
        date:frame.date,
        hours:((frame.date.getTime()-epoch)/3600000)%1440,
        sunAlt:illumination.altitude,
        eclipse:illumination.eclipse,
      });
    }
    if(earthAurora){
      earthAurora.update({
        hours:((frame.date.getTime()-epoch)/3600000)%1440,
        sunAlt:illumination.altitude,
        eclipse:illumination.eclipse,
      });
    }
    if(groundMaterial.uniforms.activityTime)groundMaterial.uniforms.activityTime.value=THREE.MathUtils.euclideanModulo((frame.date.getTime()-epoch)/1000,86400);
  }
  return {
    update,
    setParentMap: map=>setGlobeMap(globe,map), setParentClouds, setCloudLayer,
    hasTarget: name=>objects.has(name),
    advanceExposure,
    faceCamera:camera=>halo.quaternion.copy(camera.quaternion),
    getEasterEggTargets:()=>easterTargets,
    starfieldSnapshot:()=>sky?.snapshot() ?? null,
    starVisibility:()=>lastStarVisibility,
    isOpaqueSky:()=>opaqueSky(site),
  };
}
