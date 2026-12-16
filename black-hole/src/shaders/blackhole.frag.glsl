in vec2 vUv;
out vec4 outColor;
uniform mat3 uCameraBasis;
uniform float uDiskFill;
uniform vec2 uFilmShift;
uniform vec4 uObserverBeta;

/*__DISK__*/
/*__STARS__*/
/*__GEODESIC__*/

vec3 cameraRay(vec2 ndc) {
  ndc += uFilmShift;
  return normalize(uCameraBasis*vec3(ndc.x*uAspect*uTanHalfFov,ndc.y*uTanHalfFov,-1.));
}

// Local special-relativistic aberration from cockpit frame d' back to local static/ZAMO frame d.
// Inverse of cos(theta') = (cos(theta) + beta) / (1 + beta * cos(theta)).
vec3 aberrateRay(vec3 dPrime, out float boost) {
  if (uObserverBeta.w < .5) {
    boost = 1.;
    return dPrime;
  }
  vec3 bv = uObserverBeta.xyz;
  float b2 = dot(bv, bv);
  if (b2 < 1e-10) {
    boost = 1.;
    return dPrime;
  }
  float b = sqrt(b2);
  float invGamma = sqrt(max(1e-6, 1. - b2));
  vec3 vHat = bv / b;
  float cosPrime = clamp(dot(dPrime, vHat), -1., 1.);
  vec3 dPerp = dPrime - cosPrime * vHat;
  float denom = max(1e-5, 1. - b * cosPrime);
  boost = invGamma / denom;
  return normalize(((cosPrime - b) * vHat + invGamma * dPerp) / denom);
}

vec4 radianceSample(RayResult ray, float footprint, float boost) {
  if (uObsMode > .5) {
    float probeLum = dot(ray.probeLight, vec3(.2126, .7152, .0722));
    return vec4(ray.diskLight, probeLum);
  }
  // Lift the dim disk and roll off its hot spot after physical light transport.
  // One luminance scale acts on all channels and leaves the probe and sky alone.
  float adaptation=smoothstep(.15,.98,uSpin);
  float luminance=dot(ray.diskLight,vec3(.2126,.7152,.0722));
  float lift=1.+uDiskFill*adaptation/(1.+1.2*uDiskFill*luminance);
  vec3 light=ray.probeLight+ray.diskLight*(lift/(1.+.60*adaptation*luminance*lift));
  if(dot(ray.escaped,ray.escaped) < .5) return vec4(light,1.);
  vec3 sky=starBackground(ray.escaped,footprint);
  if(uObserverBeta.w > .5) {
    float gSky=clamp(boost / max(.06, ray.obsEnergy), .18, 6.5);
    vec3 shiftTint = gSky >= 1.
      ? mix(vec3(1.), vec3(.58, .82, 1.48), smoothstep(1., 2.6, gSky))
      : mix(vec3(1.38, .50, .16), vec3(1.), smoothstep(.35, 1., gSky));
    sky *= shiftTint * clamp(pow(gSky, 1.75), .06, 9.5);
  }
  return vec4(light+ray.transmittance*sky,1.);
}

vec4 finalizePixel(vec4 accum) {
  if (uObsMode > .5) {
    float I = max(0., accum.x);
    float invI = I > 1e-5 ? 1. / I : 0.;
    return vec4(I, .5 + .5 * clamp(accum.y * invI, -1., 1.), .5 + .5 * clamp(accum.z * invI, -1., 1.), clamp(accum.w, 0., 4.));
  }
  return vec4(accum.rgb, 1.);
}

void main() {
  vec2 ndc=uPick>0?uPickNdc:vUv*2.-1.;
  vec4 acc=vec4(0.);
  vec2 offset=vec2(0.);
  float lod=0.;
  int passes=1;
  bool fineEdge=false;
  // One trace call site keeps native GPU shader compilation bounded.
  for(int i=0;i<passes;i++) {
    if(fineEdge){
      int sampleIndex=i-1+(i>4?1:0);
      offset=vec2(float(sampleIndex%3-1),float(sampleIndex/3-1))/3.;
    }
    float boost=1.;
    vec3 rayDir=aberrateRay(cameraRay(ndc+uPixelNdc*offset), boost);
    RayResult ray=traceRay(rayDir,fineEdge,boost);
    if(i==0){
      if(uPick>0){
        outColor=vec4(ray.structure/255.,ray.radius/16.,ray.angle/6.2831853+.5,1.);
        return;
      }
      // Neighboring deflections estimate the beam's angular area. Cartesian
      // differences avoid the texture seam at longitude ±pi.
      float beam=max(length(dFdx(ray.escaped)),length(dFdy(ray.escaped)));
      lod=log2(max(1.,beam*650.));
      if(beam>.8 && ray.critical<.05)lod=0.;
      // Capture can follow a visible disk hit. Also catch large disk-light
      // jumps close to a turning ray, including lensed arcs on that boundary.
      float diskLevel=uObsMode>.5 ? ray.diskLight.x : dot(ray.diskLight,vec3(.2126,.7152,.0722));
      float diskJump=fwidth(diskLevel);
      fineEdge=fwidth(ray.captured)>.5 || (ray.critical>.08 && diskJump>.045+.30*diskLevel);
      // Resolve subpixel edges of the moving mesh without supersampling
      // the entire view (or changing the idle disk when no flight is open).
      float shipDelta=fwidth(dot(ray.probeLight,vec3(.2,.48,.32)));
      bool edge=fineEdge || (uProbeCount>0 && shipDelta>.080);
#if RING_AA
      edge=edge || ray.critical>.14 || ray.crossings>=2 || ray.structure>2.5;
#endif
      if(!edge){
        outColor=finalizePixel(radianceSample(ray,lod,boost));
        return;
      }
      if(fineEdge){
        passes=9;
        acc=radianceSample(ray,lod,boost)/9.;
      }else{
        passes=5;
        offset=vec2(-.375,-.125);
      }
    }else{
      acc+=radianceSample(ray,lod,boost)*(fineEdge?1./9.:.25);
      offset=vec2(-offset.y,offset.x);
    }
  }
  outColor=finalizePixel(acc);
}
