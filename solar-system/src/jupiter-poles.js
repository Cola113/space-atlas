// Top-left source pixels, not System III coordinates. The first row is the polar
// cyclone. The others follow PIA24237's numbering or the PJ1+4 figure clockwise.
// Radius, angular rate (rad / activity second), aspect and wisp density are
// display fits. Neither a regular polygon nor a time-specific weather solution.
export const JUPITER_POLES = {
  north: {
    size: 1024, extentDeg: 14.85, innerDeg: 8.7,
    cells: [
      //  x    y    r   rate   aspect  density
      [511, 514, 83, .084, 1.04, 1.16],
      [748, 549, 75, .116, 1.02, 1.08],
      [634, 709, 80, .090, 1.07,  .92],
      [445, 765, 80, .106,  .94, 1.02],
      [310, 645, 82, .112, 1.05,  .89],
      [267, 469, 84, .099, 1.08,  .81],
      [369, 348, 90, .086,  .98, 1.19],
      [553, 252, 87, .103, 1.06,  .96],
      [687, 379, 87, .082,  .93, 1.22],
    ],
  },
  south: {
    size: 720, extentDeg: 18, innerDeg: 9.4,
    cells: [
      [323, 356, 57, .090,  .97, 1.09],
      [299, 235, 61, .071, 1.05, 1.22],
      [411, 262, 62, .078, 1.09, 1.15],
      [447, 400, 66, .073,  .97,  .89],
      [318, 483, 62, .087, 1.04,  .99],
      [212, 391, 65, .082,  .95, 1.18],
    ],
  },
};

// Compile the two small catalogues as constants. No per-frame uniform uploads.
function cellsGLSL({ size, extentDeg, cells }) {
  const scale = 2 * extentDeg / size;
  return cells.map(([x, y, radius, rate, aspect, density]) => {
    const params = [(x - size/2) * scale, (size/2 - y) * scale, radius * scale, rate, aspect, density];
    return 'jupCell(field, p, vec4(' + params.slice(0, 4).map(n => n.toFixed(6)).join(',') +
      '), vec2(' + params.slice(4).map(n => n.toFixed(2)).join(',') + '));';
  }).join('\n      ');
}

export const jupiterPoleShader = /* glsl */ `
  // Tangent plane in planetocentric degrees. TextureLoader flips file rows.
  // From outside either pole +X points right, north up is -Z, south up is +Z.
  vec2 jupPlane(vec3 physical, float signY) {
    vec2 xz = vec2(physical.x, -signY * physical.z);
    float r = length(xz);
    return xz * (degrees(atan(r, abs(physical.y))) / max(r, 1e-7));
  }

  // Bounded displacements from a travelling stream function. The two maps
  // share this field, including where their albedos cross-fade. No UV seam.
  vec2 jupMargin(vec2 p, float time, float signY) {
    vec2 a = p * .60 + vec2(signY * 2.4, time * .15);
    vec2 b = mat2(.8, .6, -.6, .8) * p * 1.46 + vec2(time * .19, -time * .12);
    vec2 curl = vec2(sin(a.x) * cos(a.y), -cos(a.x) * sin(a.y));
    curl += .32 * mat2(.8, -.6, .6, .8) * vec2(sin(b.x)*cos(b.y), -cos(b.x)*sin(b.y));
    return .28 * curl * (1.0 - smoothstep(24.0, 36.0, length(p)));
  }

  struct JupField {
    vec4 cell;
    vec2 shape;
    float dist2;
    float second2;
    vec2 shear;
  };

  void jupCell(inout JupField field, vec2 p, vec4 cell, vec2 shape) {
    vec2 d = (p - cell.xy) / cell.z;
    vec2 q = d / vec2(shape.x, 1.0 / shape.x);
    float d2 = dot(q,q);
    if (d2 < field.dist2) {
      field.second2 = field.dist2;
      field.cell = cell;
      field.shape = shape;
      field.dist2 = d2;
    } else {
      field.second2 = min(field.second2, d2);
    }
    // Neighbouring tails add even where no single eye dominates.
    field.shear += vec2(d.y, -d.x) * cell.z * exp(-1.26 * d2);
  }

  JupField jupField(vec2 p, bool north) {
    JupField field = JupField(vec4(0.,0.,1.,0.), vec2(1.), 1e4, 1e4, vec2(0.));
    if (north) {
      ${cellsGLSL(JUPITER_POLES.north)}
    } else {
      ${cellsGLSL(JUPITER_POLES.south)}
    }
    return field;
  }

  // One sharp JunoCam sample at the eye or in the ambient flow. Only the
  // narrow shoulder needs a second, diffuse background sample. Explicit
  // footprints keep the change of nearest vortex out of the mip selection.
  vec3 jupCloudDeck(sampler2D photo, vec2 ambient, vec2 core, float weight, vec2 dx, vec2 dy) {
    vec2 uv = weight > 0.0 ? core : ambient;
    vec3 cloud = textureGrad(photo, uv, dx, dy).rgb;
    if (weight > 0.0 && weight < 1.0) {
      vec3 outside = textureGrad(photo, ambient, dx * 1.4, dy * 1.4).rgb;
      cloud = mix(outside, cloud, weight);
    }
    return cloud;
  }

  vec3 jupPolarRegion(vec3 baseCol, vec3 physical, vec2 p, vec2 margin,
                      vec2 dx, vec2 dy, float time, float detail, float activity) {
    bool north = physical.y >= 0.0;
    float spin = north ? 1.0 : -1.0;
    float extent = north ? ${JUPITER_POLES.north.extentDeg.toFixed(3)} : ${JUPITER_POLES.south.extentDeg.toFixed(3)};
    float inner = north ? ${JUPITER_POLES.north.innerDeg.toFixed(3)} : ${JUPITER_POLES.south.innerDeg.toFixed(3)};
    float r = length(p);
    // Match the global deck's hue over a broader region than the photographic
    // footprint. Otherwise enhanced JunoCam colour draws a visible blue disc.
    vec2 air = p + margin;
    float plume = jupFbm(vec3(air * .24, spin * 2.8));
    float edge = jupNoise(vec3(air * .59 + plume, spin * 2.8));
    float haze = 1.0 - smoothstep(10., 31., r + 3.4*plume + edge);
    float luma = dot(baseCol,vec3(.2126,.7152,.0722));
    vec3 cool = luma * (north ? vec3(.65,.99,1.12) : vec3(.54,.97,1.24));
    baseCol = mix(baseCol, cool, .81 * haze);
    float wisps = jupFbm(vec3(air*vec2(1.6,2.4) + 2.8*edge, plume + spin));
    baseCol *= 1.0 + (.20*plume + .14*edge + .17*wisps) * haze;
    if (r >= extent) return baseCol;
    float cover = 1.0 - smoothstep(inner, extent - .6, r + (1.1*plume + edge)*smoothstep(7.,10.,r));
    cover *= 1.0 - smoothstep(extent - 1.4, extent - .48, r);
    if (cover <= 0.0) return baseCol;

    float enabled = uJupiterEnabled;
    JupField f = jupField(p, north);
    float d = sqrt(f.dist2);
    vec2 axes = f.cell.z * vec2(f.shape.x, 1.0/f.shape.x);
    vec2 q = (p - f.cell.xy) / axes;
    float phase = time * f.cell.w;
    float seed = dot(f.cell.xy, vec2(1.31, 2.19));
    // Finite strain in a rotating frame: never multiply time by a spatial
    // falloff. The core stays centred, even across many hundreds of turns.
    float twist = .38 * sin(phase * 1.42 + seed + d * 3.5) + .19 * sin(phase * 2.1 - d * 3.8);
    vec2 eye = jupRotate(q, spin * (phase + enabled * twist));
    // At a shared boundary the gap flow is unique whichever eye is nearest.
    float isolation = smoothstep(0., .57, f.second2 - f.dist2);
    float wall = isolation * (1.0 - smoothstep(.57, 1.08, d + .055 * edge));
    float gap = smoothstep(.50, 1.24, d);
    vec2 offset = margin * gap + spin * f.shear * (.33 * sin(.41*time + .59*edge)) * enabled;
    vec2 ambient = p + offset;
    vec2 core = f.cell.xy + axes * eye + offset * .28;
    float scale = .5 / extent;
    vec2 mapUV = .5 + ambient * scale;
    vec2 eyeUV = .5 + core * scale;
    bool ready = (north ? uJupiterNorthPoleReady : uJupiterSouthPoleReady) > .5;
    vec3 col;
    if (ready) {
      vec3 raw = north
        ? jupCloudDeck(uJupiterNorthPoleMap, mapUV, eyeUV, wall, dx*scale, dy*scale)
        : jupCloudDeck(uJupiterSouthPoleMap, mapUV, eyeUV, wall, dx*scale, dy*scale);
      col = pow(max(raw, vec3(.0001)), vec3(north ? .78 : .80)) * vec3(1.24,1.22,1.19);
      // Lift grazing polar albedo, retaining the slate colours of the archive.
      col *= 1.0 + (north ? .26 : .13) * (1.0 - smoothstep(0., inner, r));
      float grey = dot(col, vec3(.2126,.7152,.0722));
      col = max(mix(vec3(grey), col, north ? 1.12 : .91), vec3(0.));
    } else {
      // With delayed maps the same 15 centres, rotations and masks still apply.
      float arms = jupFbm(vec3(jupRotate(eye, spin * d * 2.9) * vec2(3.,6.), seed));
      vec3 bg = vec3(.24,.32,.39) * (1.0 + .23*edge);
      col = mix(bg, vec3(.74,.70,.62) * (.74 + .45*arms), wall);
      col *= 1.0 - .58 * exp(-f.dist2 * 14.0);
    }

    // Differential upper clouds. Two short, staggered streamlines only
    // regenerate noise, never a pair of displaced photographic cyclones.
    if (enabled > .5 && detail > .25) {
      float innerFlow = isolation * (1.0 - smoothstep(.68, 1.54, d));
      float a = fract(time / 12.0);
      vec2 age = (vec2(a, fract(a+.5)) - .5) * 12.0;
      float omega = spin * f.cell.w * 1.65 * exp(-1.14*f.dist2);
      vec2 spiral = jupRotate(q, spin * 2.55 * d) * f.shape.y;
      vec2 A = jupRotate(spiral, omega * age.x);
      vec2 B = jupRotate(spiral, omega * age.y);
      vec2 slip = spin * f.shear * .22;
      float blend = .5 - .5*cos(6.2831853*a);
      float fa = mix(jupNoise(vec3((ambient + slip*age.x)*2.9,1.6)),
                     jupFbm(vec3(A*vec2(5.,10.), seed)), innerFlow);
      float fb = mix(jupNoise(vec3((ambient + slip*age.y)*2.9,1.6)),
                     jupFbm(vec3(B*vec2(5.,10.), seed)), innerFlow);
      float wisp = mix(fb, fa, blend);
      float fine = 1.0 - smoothstep(.08, .42, max(length(dx),length(dy)));
      // Slight directional relief from cloud contrast, never an emissive term.
      vec2 sunlight = vec2(uJupiterSunLocal.x, -spin * uJupiterSunLocal.z);
      float relief = jupNoise(vec3(ambient*2.9 + .22*sunlight, 1.6))
                   - jupNoise(vec3(ambient*2.9 - .22*sunlight, 1.6));
      col *= 1.0 + fine * ((.135 + .065*activity)*wisp + .065*relief);
    }
    float rim = smoothstep(inner - 2.0, extent - .6, r);
    float gain = clamp(dot(baseCol,vec3(.2126,.7152,.0722)) /
                       max(.045,dot(col,vec3(.2126,.7152,.0722))), .71, 1.57);
    return mix(baseCol, col * mix(1.,gain,.80*rim), cover);
  }
`;
