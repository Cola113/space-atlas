// One display shell, scaled from Earth's ellipsoid. This is also the shell
// intersected by the shadow ray, not a measurement of local cloud height.
export const EARTH_CLOUD_SCALE = 1.0025;
export const EARTH_STORM_UV = [0.773, 0.45];

// Shared by the cloud material and the ground below it. Longitude increases
// eastward, latitude northward. All animation runs on the activity clock.
export const EARTH_CLOUD_GLSL = /* glsl */ `
  uniform vec3 uSurfaceSun;
  uniform mat3 uSurfaceToCloud;
  uniform float uBodyPolarRatio;
  uniform sampler2D uCloudTexture;
  uniform sampler2D uObservedCloudPrevious;
  uniform sampler2D uObservedCloudNext;
  uniform float uObservedClouds;
  uniform float uObservedCloudAvailable;
  uniform float uObservedCloudBlend;
  uniform float uCloudAvailable;
  uniform float uCloudVisible;
  uniform float uShadowEnabled;

  vec2 directionUv(vec3 p) {
    p = normalize(p);
    return vec2(fract(atan(p.z,-p.x) / 6.2831853 + 1.0), .5 + asin(clamp(p.y,-1.0,1.0)) / 3.14159265);
  }

  // Undo the polar flattening before intersecting two concentric unit-space
  // spheres. The resulting direction uses the same UVs as the cloud geometry.
  vec3 earthCloudRay(vec3 ground, vec3 sun) {
    vec3 stretch = vec3(1.0, 1.0 / uBodyPolarRatio, 1.0);
    vec3 p = normalize(ground * stretch);
    vec3 s = normalize(sun * stretch);
    float mu = dot(p, s);
    float travel = sqrt(mu * mu + ${(EARTH_CLOUD_SCALE ** 2 - 1).toFixed(9)}) - mu;
    return normalize(uSurfaceToCloud * (p + s * travel));
  }

  vec2 earthStormDelta(vec2 uv) {
    vec2 d = uv - vec2(${EARTH_STORM_UV.join(', ')});
    d.x = (fract(d.x + .5) - .5) * 2.0;
    return d;
  }

  float stormCloud(vec2 q, float time) {
    float r = length(q);
    if (r >= 1.42 || r < .004) return 0.0;
    // Backtrace a clockwise spiral around the southern Indian Ocean anchor.
    float bend = -3.5 * exp(-r * .95) - time * .20;
    vec2 flow = mat2(cos(bend), -sin(bend), sin(bend), cos(bend)) * q;
    float billow = weatherNoise(vec3(flow * 3.0 + vec2(17.0,9.0), time * .035));
    float fine = snoise(vec3(flow * 11.0 + vec2(3.0,4.0), time * .06));
    float arms = .5 + .5 * sin(atan(q.y,q.x) * 2.0 - r * 7.0 + time * .4 + billow);
    float edge = 1.0 - smoothstep(.46, 1.22, r + billow * .18);
    float wall = 1.0 - smoothstep(.1, .38, r);
    float eye = smoothstep(.021, .068, r + .014 * billow + .008 * fine);
    return smoothstep(-.26, .68, arms * .44 + wall * .52 + billow * .48 + fine * .23) * edge * eye;
  }

  // Broad circulation only. Smooth the transitions near 30 and 60 degrees
  // and taper the meridional displacement before reaching either pole.
  vec2 earthWind(float latitude, float eddy) {
    float lat = abs(latitude);
    float temperate = smoothstep(22.0, 38.0, lat);
    float polar = smoothstep(52.0, 68.0, lat);
    float zonal = mix(mix(-.00058, .00092, temperate), -.00036, polar);
    float meridional = (.22 * (2.0 * smoothstep(-12.0, 12.0, latitude) - 1.0) + .28 * eddy) * zonal;
    return vec2(zonal, meridional) * (1.0 - smoothstep(72.0, 90.0, lat));
  }

  // Restrict increasingly small features by angular pixel size, including
  // at the oblique limb. No high-frequency noise in the distant overview.
  float cloudBillows(vec3 p, float footprint) {
    if (footprint >= .007) return 0.0;
    float large = snoise(p);
    float detail = .085 * large * (1.0 - smoothstep(.003, .007, footprint));
    if (footprint >= .003) return detail;
    p = p * 2.73 + large * .16;
    float wisps = snoise(p);
    detail += .083 * wisps * (1.0 - smoothstep(.0011, .003, footprint));
    if (footprint >= .0014) return detail;
    p = p * 2.45 + wisps * .14;
    detail += .067 * snoise(p) * (1.0 - smoothstep(.0005, .0014, footprint));
    detail += .044 * snoise(p * 2.17) * (1.0 - smoothstep(.0002, .00065, footprint));
    return detail;
  }

  float earthCloudDensity(vec2 uv, vec3 direction) {
    if (uObservedClouds > .5) {
      if (uObservedCloudAvailable < .5) return 0.0;
      vec4 previous = sampleGlobe(uObservedCloudPrevious, uv);
      vec4 next = sampleGlobe(uObservedCloudNext, uv);
      float blend = smoothstep(0.0, 1.0, uObservedCloudBlend);
      return mix(previous.g * previous.a, next.g * next.a, blend);
    }

    float activity = uActivityEnabled * uActivityDetail;
    vec3 weather = uWeatherOffset * activity;
    float eddy = snoise(direction * 8.0 + weather);
    float growth = snoise(direction * 23.0 - weather * 1.4);
    if (uCloudAvailable < .5) return smoothstep(.10, .65, .65 * eddy + .35 * growth) * .48;

    // Stagger the two advection samples geographically. At each reset the
    // corresponding sample has zero weight. The phase is continuous at 180°.
    float latitude = (uv.y - .5) * 180.0;
    vec3 cycle = flowCycle(dot(direction, vec3(.43, .54, -.37)));
    vec2 wind = earthWind(latitude, eddy) * activity;
    float poleFade = max(0.0, 1.0 - direction.y * direction.y);
    vec2 base = uv + vec2(eddy, growth) * vec2(.0018, .0012) * activity * poleFade;
    float a = sampleGlobe(uCloudTexture, base - wind * cycle.x).g;
    float b = sampleGlobe(uCloudTexture, base - wind * cycle.y).g;
    float cover = mix(b, a, cycle.z);

    if (uActivityEvent > 0.0 && activity > 0.0) {
      float storm = stormCloud(earthStormDelta(uv) / .042, uActivityTime);
      cover = max(cover, storm * .78 * activity * uActivityEvent);
    }

    // Backtrace the small-scale structure with the same two winds. Tangent
    // displacements stay short because of the bounded advection interval.
    float footprint = max(length(dFdx(direction)), length(dFdy(direction)));
    vec3 east = vec3(direction.z, 0.0, -direction.x);
    vec3 north = cross(direction, east) * inversesqrt(max(poleFade, .0001));
    vec3 velocity = (east * (2.0 * wind.x) + north * wind.y) * (3.14159265 * 93.0);
    vec3 p = direction * 93.0 + weather + vec3(eddy, growth, eddy - growth) * .42;
    float detail = mix(cloudBillows(p - velocity * cycle.y, footprint),
                       cloudBillows(p - velocity * cycle.x, footprint), cycle.z);
    float fringe = 4.0 * cover * (1.0 - cover);
    float textureStrength = mix(.38, 1.0, smoothstep(.01, .45, poleFade));
    cover += fringe * (.083 * growth + detail * textureStrength) * activity;
    return smoothstep(.025, .855, cover);
  }
`;
