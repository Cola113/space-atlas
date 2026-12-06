import { Vector2, Vector3 } from 'three';
import { bodyModels } from './body-models.js';

// Saturn atmospheric weather with real NASA/JPL Cassini PIA21611 north polar
// hexagon projection maps (June 2013 spring blue-teal & April 2017 summer
// golden haze, pure geometric polar stereographic -> azimuthal equidistant
// reprojection, zero AI-generated pixels), seasonal subsolar transition,
// hexagon-streamline-conforming bounded advection, and periodic northern white
// storm demonstration. See BODY_MODELS.md, “土星大气与白色风暴”.
export const SATURN_STORM_LATITUDE = 35; // approximate planetocentric latitude
export const SATURN_STORM_DURATION = 36;
export const SATURN_POLAR_MAP_URLS = Object.freeze({
  spring: '/solar-system/textures/polar/saturn-north-pole-spring.webp',
  summer: '/solar-system/textures/polar/saturn-north-pole-summer.webp',
});

const polarRatio = bodyModels.saturn.shape[1];
const stormV = .5 + Math.atan(Math.tan(SATURN_STORM_LATITUDE * Math.PI / 180) / polarRatio) / Math.PI;
export function saturnStormUv(elapsed = 0, origin = .2) {
  return [((origin + elapsed * .0012) % 1 + 1) % 1, stormV];
}

// Seasonal photochemical haze blend inside Saturn's north polar hexagon
// grounded in Cassini PIA21611 & PIA21049:
// - 2013 spring (subsolar lat ~19 deg N, sin ~0.327): clear blue-teal interior (0.0)
// - 2017 summer solstice (subsolar lat ~26.7 deg N, sin ~0.449): golden smog haze + blue eye (1.0)
export function saturnNorthSeasonMix(subsolarSinLat = 0.449) {
  const t = Math.max(0, Math.min(1, (subsolarSinLat - 0.325) / (0.435 - 0.325)));
  return t * t * (3 - 2 * t);
}

export function createSaturnWeatherUniforms() {
  return {
    uSaturnTime: { value: 0 },
    uSaturnProgress: { value: -1 },
    uSaturnStorm: { value: new Vector2(...saturnStormUv()) },
    uSaturnSunLocal: { value: new Vector3(0, 0.449, 0.894).normalize() },
    uSaturnNorthSpringMap: { value: null },
    uSaturnNorthSummerMap: { value: null },
    uSaturnNorthSpringReady: { value: 0 },
    uSaturnNorthSummerReady: { value: 0 },
  };
}

const weather = /* glsl */ `
  uniform float uSaturnTime;
  uniform float uSaturnProgress;
  uniform vec2 uSaturnStorm;
  uniform vec3 uSaturnSunLocal;
  uniform sampler2D uSaturnNorthSpringMap;
  uniform sampler2D uSaturnNorthSummerMap;
  uniform float uSaturnNorthSpringReady;
  uniform float uSaturnNorthSummerReady;
  varying vec3 vSaturnView;
  varying vec3 vSaturnNormal;
  float saturnHash(vec3 p) {
    p = fract(p * .1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float saturnNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(mix(saturnHash(i), saturnHash(i+vec3(1,0,0)), f.x),
      mix(saturnHash(i+vec3(0,1,0)), saturnHash(i+vec3(1,1,0)), f.x), f.y),
      mix(mix(saturnHash(i+vec3(0,0,1)), saturnHash(i+vec3(1,0,1)), f.x),
      mix(saturnHash(i+vec3(0,1,1)), saturnHash(i+vec3(1,1,1)), f.x), f.y), f.z) * 2.0 - 1.0;
  }
  float saturnCloud(vec3 p) {
    // Drop unresolved octaves instead of making them sparkle on small screens.
    float footprint = max(length(dFdx(p)), length(dFdy(p)));
    return .66*saturnNoise(p) + .24*saturnNoise(p*2.07+8.3)*(1.0-smoothstep(.25,1.0,footprint*2.07))
      + .10*saturnNoise(p*4.13-4.1)*(1.0-smoothstep(.25,1.0,footprint*4.13));
  }
  vec3 saturnSphere(vec2 uv) {
    float longitude = uv.x*6.2831853, latitude = (uv.y-.5)*3.14159265;
    return vec3(-cos(longitude)*cos(latitude), sin(latitude), sin(longitude)*cos(latitude));
  }
  vec4 saturnMap(sampler2D image, vec2 uv) {
    uv.y=clamp(uv.y,.002,.998);
    vec2 dx=dFdx(uv), dy=dFdy(uv);
    dx.x-=floor(dx.x+.5); dy.x-=floor(dy.x+.5);
    return textureGrad(image,uv,dx,dy);
  }
  // Advect a normalized polar-cap point counter-clockwise along the real 6-fold
  // hexagonal jet streamlines so clouds flow around the stationary 6-sided wave
  // while the central polar hurricane spins cleanly. Zero displacement at age=0.
  vec2 saturnHexAdvectUv(vec2 pUnit, float age) {
    float rF = length(pUnit);
    if (rF < 1e-5) return vec2(0.5);
    float ang = atan(pUnit.y, pUnit.x);
    float hexWeight = smoothstep(0.18, 0.52, rF) * (1.0 - smoothstep(0.88, 0.99, rF));
    float h0 = 1.0 + 0.043 * hexWeight * cos(6.0 * ang);
    float omega = (0.009 + 0.024 * exp(-rF * rF / 0.011)) * (1.0 - smoothstep(0.84, 0.99, rF));
    float angAdv = ang - age * omega;
    float h1 = 1.0 + 0.043 * hexWeight * cos(6.0 * angAdv);
    float rAdv = clamp(rF * (h1 / h0), 0.0, 0.994);
    return clamp(vec2(0.5) + vec2(cos(angAdv), sin(angAdv)) * (rAdv * 0.5), 0.003, 0.997);
  }
  vec3 saturnSamplePolarCap(vec2 pUnit, vec2 pAges, float pBlend, float summerMix) {
    vec2 uvA = saturnHexAdvectUv(pUnit, pAges.x);
    vec2 uvB = saturnHexAdvectUv(pUnit, pAges.y);
    bool hasSpring = uSaturnNorthSpringReady > 0.5;
    bool hasSummer = uSaturnNorthSummerReady > 0.5;
    vec3 springCol = vec3(0.0);
    vec3 summerCol = vec3(0.0);
    if (hasSpring) {
      springCol = mix(
        texture2D(uSaturnNorthSpringMap, uvB).rgb,
        texture2D(uSaturnNorthSpringMap, uvA).rgb,
        pBlend
      );
    }
    if (hasSummer) {
      summerCol = mix(
        texture2D(uSaturnNorthSummerMap, uvB).rgb,
        texture2D(uSaturnNorthSummerMap, uvA).rgb,
        pBlend
      );
    }
    if (hasSpring && hasSummer) return mix(springCol, summerCol, summerMix);
    return hasSummer ? summerCol : springCol;
  }
  vec3 saturnAtmosphere(sampler2D image, vec2 uv) {
    float time=uSaturnTime;
    vec3 sphere=saturnSphere(uv);
    vec3 physical=normalize(sphere*vec3(1.0,${polarRatio.toFixed(9)},1.0));
    float lat=asin(clamp(physical.y,-1.0,1.0));
    float lowLat=1.0-smoothstep(1.1,1.4,abs(lat));
    // Strong eastward equatorial flow, alternating weaker jets away from it.
    float jet=.0014*exp(-pow(lat/.30,2.0))+.00065*sin(lat*26.0)+.00025*sin(lat*51.0);
    float phase=fract(time/32.0);
    vec2 ages=(vec2(phase,fract(phase+.5))-.5)*32.0;
    float blend=.5-.5*cos(phase*6.2831853);
    vec2 advected=uv-vec2(jet*time*lowLat,0);
    vec3 air=saturnSphere(advected);
    float eddy=saturnCloud(air*vec3(16,85,16));
    vec2 warp=vec2(0,eddy*.0018*lowLat);
    vec3 colour=mix(saturnMap(image,uv+warp-vec2(jet*ages.y*lowLat,0)).rgb,
      saturnMap(image,uv+warp-vec2(jet*ages.x*lowLat,0)).rgb,blend);
    float filaments=saturnCloud(air*vec3(52,210,52)+eddy*1.3);
    colour *= 1.0+lowLat*(eddy*.055+filaments*.032);

    // North Polar Hexagon (~78 N planetographic / ~75.6 N planetocentric):
    // Primary path: real NASA/JPL Cassini PIA21611 azimuthal polar projection
    // maps (June 2013 spring blue-teal & April 2017 summer golden haze, zero AI
    // pixels) blended by live subsolar latitude, with streamline-conforming
    // bounded advection along the 6-sided jet and spinning central vortex eye.
    if (physical.y > 0.935) {
      float colatDeg = degrees(acos(clamp(physical.y, 0.0, 1.0)));
      if ((uSaturnNorthSpringReady > 0.5 || uSaturnNorthSummerReady > 0.5) && colatDeg < 19.0) {
        float rXZ = length(physical.xz);
        vec2 dirXZ = vec2(physical.x, physical.z) / max(rXZ, 1e-6);
        float rFrac = colatDeg / 19.0;
        // Right-handed top-down orientation (+X right, -Z top -> preserves real CCW swirl).
        vec2 pUnit = vec2(dirXZ.x, -dirXZ.y) * rFrac;
        float summerMix = smoothstep(0.325, 0.435, clamp(uSaturnSunLocal.y, -1.0, 1.0));
        vec3 realPolar = saturnSamplePolarCap(pUnit, ages, blend, summerMix);
        // Gentle linear-space luminance harmonization strictly along outer collar
        // (outside the 6-sided hexagon wall) so the real Cassini polar cap melts
        // invisibly into 8k_saturn.jpg near 71-73 deg N while keeping all 6 jet walls crisp.
        float baseLuma = max(dot(colour, vec3(0.2126, 0.7152, 0.0722)), 0.04);
        float poleLuma = max(dot(realPolar, vec3(0.2126, 0.7152, 0.0722)), 0.04);
        float rimMatch = smoothstep(0.86, 0.985, rFrac);
        realPolar *= mix(1.0, clamp(baseLuma / poleLuma, 0.84, 1.22), rimMatch * 0.78);
        // Keep all 6 outer golden jet-stream lanes intact out to ~16.8 deg colat (~73.2 N),
        // then smoothly feather into Saturn's global 8K cloud bands across 71.1-73.2 N.
        float feather = 1.0 - smoothstep(16.8, 18.9, colatDeg);
        colour = mix(colour, realPolar, feather);
      } else if (uSaturnNorthSpringReady < 0.5 && uSaturnNorthSummerReady < 0.5) {
        // Procedural fallback engaged only before real Cassini WebPs finish loading.
        float r=length(physical.xz);
        float angle=atan(physical.z,-physical.x+.0000001);
        float sector=mod(angle+.5235988,1.0471976)-.5235988;
        float boundary=.199/cos(sector);
        float north=smoothstep(.94,.965,physical.y);
        float edgeDistance=r-boundary;
        float interior=(1.0-smoothstep(-.006,.008,edgeDistance))*north;
        float orbitalAngle=angle-time*(.055+.14*exp(-r*r/.003));
        vec2 polarFlow=vec2(cos(orbitalAngle),sin(orbitalAngle))*r;
        float polarCloud=saturnCloud(vec3(polarFlow*95.0,r*48.0));
        float jetCloud=saturnCloud(vec3(cos(angle-time*.13)*24.0,sin(angle-time*.13)*24.0,edgeDistance*180.0));
        float edge=exp(-pow((edgeDistance+jetCloud*.0013)/.0045,2.0))*north;
        vec3 polarBase=saturnMap(image,uv-vec2(time*(.008+.02*exp(-r*r/.003)),0)).rgb;
        vec3 polarColour=polarBase*vec3(.92,.96,.93)*(1.0+polarCloud*.105);
        colour=mix(colour,polarColour,interior*.85);
        colour*=1.0-edge*(.12+.05*jetCloud);
        float eye=exp(-pow(r/.0145,2.0))*north;
        float eyewall=exp(-pow((r-.023)/.007,2.0))*north;
        float spiral=sin(angle*3.0+r*240.0-time*.7)*smoothstep(.005,.018,r);
        colour*=1.0-eye*.53+eyewall*(.14+.065*spiral);
      }
    }

    // A local convective head develops into a sheared, turbulent wake. The wrapped
    // delta is continuous at the texture seam; the wake never reaches the antipode.
    if(uSaturnProgress>=0.0 && uSaturnProgress<1.0) {
      float progress=uSaturnProgress;
      float grow=smoothstep(0.0,.5,progress);
      float life=smoothstep(0.0,.10,progress)*(1.0-smoothstep(.70,1.0,progress));
      vec2 delta=uv-uSaturnStorm;
      delta.x-=floor(delta.x+.5);
      vec2 size=mix(vec2(.004,.004),vec2(.035,.026),grow);
      vec2 q=delta/size;
      float radius=length(q);
      float turn=2.6*exp(-radius*.8)-time*.16;
      vec2 rolled=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*q;
      float billow=saturnCloud(vec3(rolled*3.8,progress*2.0));
      float head=(1.0-smoothstep(.6,1.45,radius+billow*.22));
      float wakeLength=mix(.012,.28,grow);
      float wakeX=-delta.x;
      float wakeY=delta.y-.008*sin(wakeX*55.0-time*.18)*smoothstep(0.0,.03,wakeX);
      float wakeWidth=mix(.005,.017,grow)*(1.0-.6*clamp(wakeX/wakeLength,0.0,1.0));
      float curls=saturnCloud(vec3(wakeX*95.0,wakeY*240.0,time*.045));
      float wake=smoothstep(-.005,.015,wakeX)*(1.0-smoothstep(wakeLength*.65,wakeLength,wakeX))
        *exp(-pow(wakeY/wakeWidth+curls*.42,2.0));
      float cloud=max(head*(.72+.24*billow),wake*(.50+.24*curls));
      colour=mix(colour,vec3(.84,.81,.71)*(1.0+billow*.09),cloud*life*.80);
    }
    // A slant-path haze approximation at the cloud tops. It remains in the albedo
    // path so real sunlight and ring shadows darken ALL layers, including the limb.
    // No emissive rim, inflated spherical shell, or view-dependent night-side glow.
    float mu=abs(dot(normalize(vSaturnNormal),normalize(vSaturnView)));
    float haze=1.0-exp(-.035/max(mu,.09));
    float luminance=dot(colour,vec3(.2126,.7152,.0722));
    return mix(colour,vec3(1.04,1.00,.89)*luminance,haze);
  }
`;

// Compose with existing illumination, ring occlusion, and landing-sky depth hooks.
export function patchSaturnWeather(material, uniforms) {
  const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer) {
    previous.call(this,shader,renderer);
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 vSaturnView; varying vec3 vSaturnNormal;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vSaturnView=-(modelViewMatrix*vec4(position,1.0)).xyz;
      vSaturnNormal=normalMatrix*normal;`);
    shader.fragmentShader=weather+'\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
        diffuseColor.rgb *= saturnAtmosphere(map,vMapUv);
      #endif`);
  };
  material.customProgramCacheKey=()=>key+'-saturn-weather-v2';
  material.needsUpdate=true;
}
