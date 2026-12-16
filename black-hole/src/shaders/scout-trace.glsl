// Traversal of the same indexed model as the interactive close-up.
// No billboards, unconstrained screen projections or copied frame images.
uniform highp sampler2D uScoutTree;
uniform vec3 uScoutCentre;
uniform vec2 uScoutBand;

vec4 scoutData(int index) {
  return texelFetch(uScoutTree,ivec2(index & 511,index >> 9),0);
}
vec3 localScout(vec3 v) {
  vec3 q = (v - uScoutCentre) / uScout.z;
  return vec3(dot(q.xz,uScout.xy), q.y, dot(q.xz,vec2(-uScout.y,uScout.x)));
}

// Bounds in inverse radius (Rs units). Avoid extra trig away from the craft.
bool scoutBand(float a, float b) {
  return uPick==0 && uProbeCount>0 && uScout.z>.02 &&
    max(a,b)>=uScoutBand.x && min(a,b)<=uScoutBand.y;
}

// Return the first surface and its fractional distance along this RK chord.
// The bounds' escape index skips an entire subtree on a missed box.
vec4 intersectScout(vec3 start, vec3 end) {
  vec3 a = localScout(start), d = localScout(end)-a;
  vec3 closest = a + d*clamp(-dot(a,d)/max(dot(d,d),1.e-14),0.,1.);
  if (dot(closest,closest)>1.61) return vec4(0.);
  vec3 inv = 1./mix(d,vec3(1.e-10),lessThan(abs(d),vec3(1.e-10)));
  float nearest = 1.00001;
  vec2 bary = vec2(0.);
  int face = 0, index = 0, last = int(scoutData(0).w);
  while (index < last) {
    vec4 lower = scoutData(index), upper = scoutData(index+1);
    vec3 l = (lower.xyz-a)*inv, h = (upper.xyz-a)*inv;
    vec3 lo = min(l,h), hi = max(l,h);
    float tn=max(max(lo.x,lo.y),max(lo.z,0.)), tf=min(min(hi.x,hi.y),min(hi.z,nearest));
    int children = int(upper.w);
    if (tn>tf) {index=int(lower.w);continue;}
    index+=2;
    for (int j=0;j<children;j++,index+=6) {
      vec3 ba=scoutData(index+1).xyz, ca=scoutData(index+2).xyz;
      vec3 p=cross(d,ca);
      float det=dot(ba,p);
      if(abs(det)<1.e-12) continue;
      vec3 t=a-scoutData(index).xyz;
      float u=dot(t,p)/det;
      if(u<-.00001 || u>1.00001)continue;
      vec3 q=cross(t,ba);
      float v=dot(d,q)/det;
      if(v<-.00001 || u+v>1.00001)continue;
      float distance=dot(ca,q)/det;
      if(distance>0. && distance<nearest){nearest=distance;bary=vec2(u,v);face=index;}
    }
  }
  if(face==0) return vec4(0.);
  vec3 normal=scoutData(face+3).xyz*(1.-bary.x-bary.y)
     +scoutData(face+4).xyz*bary.x+scoutData(face+5).xyz*bary.y;
  vec3 color=scoutFinish(a+nearest*d,normal,normalize(-d),int(scoutData(face).w));
  if (uProbeRedshift.x > .5) {
    color *= probeRedshiftTint(uProbeRedshift.y);
  }
  return vec4(color*.74*uScout.w,nearest);
}

void shadeScout(inout RayResult hit, vec4 surface) {
  hit.probeLight += hit.transmittance * surface.rgb;
  hit.transmittance=0.;
}
