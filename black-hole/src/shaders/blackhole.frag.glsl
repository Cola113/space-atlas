in vec2 vUv;
out vec4 outColor;
uniform float uDiskFill;
uniform vec2 uFilmShift;

/*__DISK__*/
/*__STARS__*/
/*__GEODESIC__*/

vec3 cameraRay(vec2 ndc) {
  ndc += uFilmShift;
  return normalize(uCameraBasis*vec3(ndc.x*uAspect*uTanHalfFov,ndc.y*uTanHalfFov,-1.));
}
vec3 radiance(RayResult ray, float footprint) {
  // Lift the dim disk and roll off its hot spot after physical light transport.
  // One luminance scale acts on all channels and leaves the probe and sky alone.
  float adaptation=smoothstep(.15,.98,uSpin);
  float luminance=dot(ray.diskLight,vec3(.2126,.7152,.0722));
  float lift=1.+uDiskFill*adaptation/(1.+1.2*uDiskFill*luminance);
  vec3 light=ray.probeLight+ray.diskLight*(lift/(1.+.60*adaptation*luminance*lift));
  if(dot(ray.escaped,ray.escaped) < .5) return light;
  return light+ray.transmittance*starBackground(ray.escaped,footprint);
}

void main() {
  vec2 ndc=uPick>0?uPickNdc:vUv*2.-1.;
  vec3 rgb=vec3(0.);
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
    RayResult ray=traceRay(cameraRay(ndc+uPixelNdc*offset),fineEdge);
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
      float diskLevel=dot(ray.diskLight,vec3(.2126,.7152,.0722));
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
        outColor=vec4(radiance(ray,lod),1.);
        return;
      }
      if(fineEdge){
        passes=9;
        rgb=radiance(ray,lod)/9.;
      }else{
        passes=5;
        offset=vec2(-.375,-.125);
      }
    }else{
      rgb+=radiance(ray,lod)*(fineEdge?1./9.:.25);
      offset=vec2(-offset.y,offset.x);
    }
  }
  outColor=vec4(rgb,1.);
}
