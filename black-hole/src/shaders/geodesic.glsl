uniform float uAspect;
uniform float uTanHalfFov;
uniform int uSteps;
uniform float uStepSize;
uniform int uPick;
uniform vec2 uPickNdc;
uniform vec2 uPixelNdc;
uniform int uProbeCount;
uniform vec4 uProbe[24];
uniform vec4 uScout;
uniform vec2 uProbeRedshift;


struct RayResult {
  vec3 diskLight;
  vec3 probeLight;
  vec3 escaped;
  float transmittance;
  float structure;
  float radius;
  float angle;
  float critical;
  float captured;
  float obsEnergy;
  int crossings;
};

vec3 probeRedshiftTint(float z1) {
  float g = 1. / max(1., z1);
  return vec3(min(1., pow(g, .85) * (1. + .55 * (1. - g))), min(1., pow(g, 1.85)), min(1., pow(g, 3.1)));
}

/*__SCOUT_FINISH__*/
/*__SCOUT_RAY__*/

RayResult emptyRay() { return RayResult(vec3(0), vec3(0), vec3(0), 1., 0., 0., 0., 0., 0., 1., 0); }

RayResult captureRay(RayResult hit) {
  if (hit.structure < .5) hit.structure = 1.;
  hit.transmittance = 0.;
  hit.captured = 1.;
  return hit;
}

float probeGlow(vec2 point) {
  int last = min(uProbeCount, 24) - 1;
  vec4 head = uProbe[last];
  vec2 offset = point - head.xy;
  float beacon = head.w * exp(-1.5 * dot(offset, offset) / (head.z * head.z));
  float trail = 0.;
  for (int i = 0; i < last; i++) {
    vec4 from = uProbe[i], to = uProbe[i + 1];
    vec2 segment = to.xy - from.xy;
    vec2 local = point - from.xy;
    float t = clamp(dot(local, segment) / max(dot(segment, segment), 1.e-8), 0., 1.);
    vec2 nearest = local - t * segment;
    float distance2 = dot(nearest, nearest) / (from.z * from.z);
    // Join capsules with a maximum so overlapping endpoints don't form beads.
    float strength = mix(from.w, i + 1 == last ? from.w : to.w, t);
    if (distance2 < 10.) trail = max(trail, strength * exp(-1.5 * distance2));
  }
  return beacon + trail;
}

void integrateThickSegment(inout RayResult hit, vec3 p0, vec3 p1, float energy, float lambda, float boost) {
  float r0 = length(p0.xz), r1 = length(p1.xz);
  if (min(r0, r1) > 16.2 || max(r0, r1) < uIsco * .95) return;
  if (min(abs(p0.y), abs(p1.y)) > 5.0 && p0.y * p1.y > 0.) return;
  float segLen = length(p1 - p0);
  if (segLen < 1e-4) return;
  int sub = segLen > .38 ? 3 : 2;
  float ds = segLen / float(sub);
  for (int k = 0; k < sub; k++) {
    vec3 pt = mix(p0, p1, (float(k) + .5) / float(sub));
    float rCyl = length(pt.xz);
    vec4 s = thickDiskSample(rCyl, pt.y, atan(pt.z, pt.x), ds, energy, lambda, boost);
    if (s.a > .0004) {
      if (hit.structure < .5 && s.a > .05) {
        hit.structure = hit.crossings == 0 ? 2. : 3.;
        hit.radius = rCyl;
        hit.angle = atan(pt.z, pt.x);
      }
      hit.diskLight += hit.transmittance * s.rgb;
      hit.transmittance *= 1. - s.a;
      if (hit.transmittance < .015) break;
    }
  }
}

void equator(inout RayResult hit, float r, float phi, float normal, float energy, float lambda, float travelTime, float boost) {
  int order=hit.crossings;
  hit.crossings++;
  if (r < uRadii.x || r > 16. || uPick == 2) return;
  if (uDiskThick > .5 && uPick == 0) {
    if (uProbeCount > 0) {
      vec2 point = r * vec2(cos(phi), sin(phi));
      vec3 beaconColor = uProbeRedshift.x > .5 ? probeRedshiftTint(uProbeRedshift.y) * vec3(1.15, .82, .95) : vec3(.015,.62,1.);
      vec3 glow = beaconColor * probeGlow(point);
      hit.probeLight += hit.transmittance * glow;
    }
    if (uSector.x > 0. && r >= uIsco && r < 16.) {
      vec2 d = vec2((r - uSector.x) / (.16 + .041 * r), sin(.5 * (phi - uSector.y)) / .095);
      float spot = exp(-dot(d, d));
      if (spot > .02) {
        float echoBoost = 1.;
        if (uEcho.x > .5) {
          float wave = fract((uEcho.y - travelTime) / 14.);
          float flash = exp(-18. * wave * wave) + exp(-18. * (1. - wave) * (1. - wave));
          echoBoost = .42 + 1.45 * flash;
        }
        float sm = smoothstep(.02, .66, spot);
        vec3 mark = uObsMode > .5 ? vec3(.55 * echoBoost, 0., 0.) : vec3(.006, 1., .95) * .95 * echoBoost;
        hit.diskLight += hit.transmittance * mark * sm * .65;
      }
    }
    return;
  }
  vec4 disk = diskEmission(r, phi, normal, energy, lambda, travelTime, boost);
  // Trail and beacon are equatorial emitters. The same bent ray tests
  // their intersection and all foreground extinction/capture in depth order.
  if (uPick == 0 && uProbeCount > 0) {
    vec2 point = r * vec2(cos(phi), sin(phi));
    vec3 beaconColor = uProbeRedshift.x > .5 ? probeRedshiftTint(uProbeRedshift.y) * vec3(1.15, .82, .95) : vec3(.015,.62,1.);
    vec3 glow = beaconColor * probeGlow(point);
    hit.probeLight += hit.transmittance * (1. - disk.a * .53) * glow;
  }
  if (disk.a <= .001) return;
  if (hit.structure < .5 && disk.a > .12) {
    hit.structure = order == 0 ? 2. : 3.;
    hit.radius = r;
    hit.angle = atan(sin(phi), cos(phi));
  }
  hit.diskLight += hit.transmittance * disk.rgb;
  hit.transmittance *= 1. - disk.a;
}

vec2 schRate(vec2 uv) { return vec2(uv.y, 1.5*uv.x*uv.x - uv.x); }
vec2 schStep(vec2 uv, float h) {
  vec2 k1=schRate(uv), k2=schRate(uv+.5*h*k1);
  vec2 k3=schRate(uv+.5*h*k2), k4=schRate(uv+h*k3);
  return uv + (h/6.)*(k1+2.*k2+2.*k3+k4);
}

// Spherical symmetry gives a faster orbit-plane integrator in public Rs units.
// The local static tetrad is the zero-spin limit of the Kerr ZAMO tetrad.
RayResult traceSchwarzschild(vec3 ray, float boost) {
  RayResult result=emptyRay();
  float r0=length(uEye), energy=sqrt(max(1e-6, 1.-1./r0));
  result.obsEnergy=energy;
  vec3 er=uEye/r0;
  float cosine=clamp(dot(ray,er),-1.,1.);
  vec3 tangent=ray-cosine*er;
  float sine=length(tangent);
  if(sine<.00001) {
    if(cosine<0.) return captureRay(result);
    result.escaped=ray;
    return result;
  }
  vec3 et=tangent/sine;
  float impact=r0*sine/energy;
  float lambda=2.*impact*cross(er,et).y;
  vec2 state=vec2(1./r0,-cosine/impact);
  float phi=0., nextCross=mod(atan(-er.y,et.y),3.14159265359);
  float travel=0.;
  if(nextCross<.00001)nextCross+=3.14159265359;
  result.critical=1.-smoothstep(.01,.11,abs(impact-2.598076211));
  bool grazing=abs(er.y)+abs(et.y)<.035;
  bool slabSampled=false;
  for(int i=0,count=min(uSteps,640);i<count;i++){
    float h=min(uStepSize,nextCross-phi);
    if(result.critical>.1 && state.x>.45) h*=.65;
    h=min(max(h,.000001),.09/max(abs(state.y),.01));
    vec2 prev=state;
    state=schStep(state,h);
    phi+=h;
    if(uEcho.x>.5){
      float uMid=clamp(.5*(prev.x+state.x),.002,.99);
      travel+=h/(max(impact,.05)*uMid*uMid*(1.-uMid));
    }
    vec4 ship = vec4(0.);
    vec3 s0 = vec3(0.), s1 = vec3(0.);
    bool needSeg = (uDiskThick > .5 && uPick == 0) || scoutBand(prev.x,state.x);
    if (needSeg) {
      s0 = (er*cos(phi-h)+et*sin(phi-h))/max(prev.x,1.e-6);
      s1 = (er*cos(phi)+et*sin(phi))/max(state.x,1.e-6);
      if (scoutBand(prev.x,state.x)) ship = intersectScout(s0,s1);
    }
    if (uDiskThick > .5 && uPick == 0 && result.transmittance > .015) {
      integrateThickSegment(result, s0, ship.w > 0. ? mix(s0, s1, ship.w) : s1, energy, lambda, boost);
    }
    // The Schwarzschild step already stops at the equatorial crossing,
    // so any nearer solid surface precedes the next disk interaction.
    if (ship.w > 0.) {shadeScout(result,ship);return result;}
    if (result.transmittance < .015) return result;
    if(state.x>=1.)return captureRay(result);
    if(state.x<=0.){
      float p=phi-h+h*prev.x/max(prev.x-state.x,.00000001);
      result.escaped=er*cos(p)+et*sin(p);
      return result;
    }
    if(phi>=nextCross-.000001){
      float r=1./state.x;
      vec3 p=er*cos(nextCross)+et*sin(nextCross);
      float normal=abs((-er*sin(phi)+et*cos(phi)).y)*impact*sqrt(max(0.,1.-1./r))/r;
      equator(result,r,atan(p.z,p.x),normal,energy,lambda,travel,boost);
      if(result.transmittance<.015)return result;
      nextCross+=3.14159265359;
    } else if (grazing && !slabSampled && uDiskThick < .5 && state.x>1./12. && state.x<1./uIsco) {
      vec3 p=er*cos(phi)+et*sin(phi);
      equator(result,1./state.x,atan(p.z,p.x),.04,energy,lambda,travel,boost);
      slabSampled=true;
    }
    if(phi>15.7)break;
  }
  return captureRay(result);
}

// Kerr Mino parameter. Position is (M/r, n), with n on the unit sphere.
// Its azimuth excludes the radial frame-dragging term, integrated separately.
struct KerrRay { float energy; float lambda; float eta; float k; };
vec4 kerrAcceleration(vec4 position, KerrRay ray) {
  float x=position.x, mu=position.z, a2=uSpin*uSpin;
  float b=a2-uSpin*ray.lambda;
  float radial=2.*b*x*(1.+b*x*x)-ray.k*x*(1.-3.*x+2.*a2*x*x);
  // |n'|² = eta + lambda² + a² n_y². The tangential acceleration
  // is the sphere gradient of a² n_y² / 2. There is no division at a pole.
  vec3 angular=-(ray.eta+ray.lambda*ray.lambda+2.*a2*mu*mu)*position.yzw;
  angular.y+=a2*mu;
  return vec4(radial,angular);
}

float dragRate(float x, KerrRay ray) {
  float delta=max(.00001,1.+x*(-2.+uSpin*uSpin*x));
  return -uSpin*(2.*x-uSpin*ray.lambda*x*x)/delta;
}

void kerrStep(inout vec4 p, inout vec4 v, float h, KerrRay ray, out float dDrag) {
  vec4 a1=kerrAcceleration(p,ray);
  vec4 p2=p+.5*h*v, v2=v+.5*h*a1;
  vec4 a2=kerrAcceleration(p2,ray);
  vec4 p3=p+.5*h*v2, v3=v+.5*h*a2;
  vec4 a3=kerrAcceleration(p3,ray);
  vec4 p4=p+h*v3, v4=v+h*a3;
  vec4 a4=kerrAcceleration(p4,ray);
  dDrag=h/6.*(dragRate(p.x,ray)+2.*dragRate(p2.x,ray)+2.*dragRate(p3.x,ray)+dragRate(p4.x,ray));
  p+=h/6.*(v+2.*v2+2.*v3+v4);
  v+=h/6.*(a1+2.*a2+2.*a3+a4);
}

vec4 crossPosition(vec4 before, vec4 after, vec4 startVelocity, vec4 endVelocity, float h, float t) {
  vec4 cubic=h*((1.-t)*startVelocity-t*endVelocity)-(after-before)*(1.-2.*t);
  return mix(before,after,t)+t*(1.-t)*cubic;
}

vec3 kerrPoint(vec4 p,float angle) {
  float c=cos(angle),s=sin(angle);
  return .5*vec3(c*p.y-s*p.w,p.z,s*p.y+c*p.w)/max(p.x,1.e-6);
}

RayResult traceKerr(vec3 direction, bool refineEdge, float boost) {
  RayResult result=emptyRay();
  float r=2.*length(uEye), r2=r*r, a2=uSpin*uSpin;
  vec3 er=normalize(uEye);
  float mu=er.y, sinTheta=sqrt(max(.000001,1.-mu*mu));
  float phi=atan(er.z,er.x);
  vec3 ephi=vec3(-sin(phi),0.,cos(phi));
  vec3 etheta=vec3(mu*cos(phi),-sinTheta,mu*sin(phi));
  float sigma=r2+a2*mu*mu, delta=max(1e-6,r2-2.*r+a2);
  float A=(r2+a2)*(r2+a2)-a2*delta*sinTheta*sinTheta;
  float lapse=sqrt(sigma*delta/A), omega=2.*uSpin*r/A;
  float L=-dot(direction,ephi)*sqrt(A/sigma)*sinTheta;
  float energy=lapse+omega*L;
  if(energy<=1e-4) return captureRay(result);
  result.obsEnergy=energy;
  float lambda=L/energy, pTheta=-dot(direction,etheta)*sqrt(sigma)/energy;
  float eta=pTheta*pTheta+mu*mu*(lambda*lambda/(sinTheta*sinTheta)-a2);
  KerrRay ray=KerrRay(energy,lambda,eta,eta+(lambda-uSpin)*(lambda-uSpin));
  vec4 p=vec4(1./r,er);
  // The constants describe the future photon; the ray travels into the past.
  vec4 v=vec4(-dot(direction,er)*sqrt(delta*sigma)/(r2*energy),-etheta*pTheta-ephi*(lambda/sinTheta));
  float drag=0.;
  float travel=0.;
  float xHorizon=1./(2.*uRadii.x);
  float xPro=1./(2.*uRadii.y), xRetro=1./(2.*uRadii.z);
  bool grazing=abs(mu)+abs(v.z)/max(1.,sqrt(max(0.,eta+lambda*lambda)))<.035;
  bool slabSampled=false;
  for(int i=0,count=min(uSteps+(refineEdge?64:0),640);i<count;i++){
    float photonBand=step(xRetro*.92,p.x)*step(p.x,xPro*1.06);
    float critical=photonBand*(1.-smoothstep(.015,.18,abs(v.x)));
    result.critical=max(result.critical,critical);
    float h=uStepSize/(max(1.7,sqrt(abs(ray.k))*.86+abs(ray.lambda)*.22));
    h*=mix(1.,.57,critical);
    if(refineEdge && photonBand>.5)h*=.62;
    h=min(h,.14/max(1.,abs(dragRate(p.x,ray))));
    h=min(h,.22*max(.003,xHorizon-p.x)/max(.03,v.x));
    if(abs(p.z)<.15 && p.x>.030 && p.x<.5)h=min(h,.032/max(abs(v.z),.25));
    vec4 before=p, startVelocity=v;
    float dDrag;
    kerrStep(p,v,h,ray,dDrag);
    float dTravel=0.;
    if(uEcho.x>.5){
      float xMid=clamp(.5*(before.x+p.x),.001,xHorizon-.002);
      float muMid=.5*(before.z+p.z);
      float del=max(.001,1.-2.*xMid+a2*xMid*xMid);
      float dtM=((1.+a2*xMid*xMid)*(1.+a2*xMid*xMid)-2.*uSpin*ray.lambda*xMid*xMid*xMid)/(xMid*xMid*del)-a2*(1.-muMid*muMid);
      dTravel=.5*dtM*h;
    }
    vec4 ship=vec4(0.);
    vec3 k0=vec3(0.), k1=vec3(0.);
    bool needSeg=(uDiskThick>.5 && uPick==0) || scoutBand(2.*before.x,2.*p.x);
    if(needSeg) {
      k0=kerrPoint(before,drag);
      k1=kerrPoint(p,drag+dDrag);
      if(scoutBand(2.*before.x,2.*p.x)) ship=intersectScout(k0,k1);
    }
    if(uDiskThick>.5 && uPick==0 && result.transmittance>.015) {
      integrateThickSegment(result, k0, ship.w>0. ? mix(k0,k1,ship.w) : k1, energy, lambda, boost);
    }
    if(ship.w>0. && before.z*p.z>=0.) {shadeScout(result,ship);return result;}
    if(result.transmittance<.015) return result;
    if(p.x>=xHorizon-.0004) return captureRay(result);
    if(p.x<=0.){
      float t=before.x/max(.000001,before.x-p.x);
      vec3 n=normalize(crossPosition(before,p,startVelocity,v,h,t).yzw);
      float angle=drag+dDrag*t, c=cos(angle), s=sin(angle);
      result.escaped=vec3(c*n.x-s*n.z,n.y,s*n.x+c*n.z);
      return result;
    }
    if(before.z*p.z<0.){
      float t=clamp(before.z/(before.z-p.z),0.,1.);
      // Dense cubic interpolation refines the equatorial intersection within
      // this RK4 step without integrating the entire segment again.
      vec4 hit=crossPosition(before,p,startVelocity,v,h,t);
      t=clamp(t-hit.z/(p.z-before.z),0.,1.);
      hit=crossPosition(before,p,startVelocity,v,h,t);
      if(ship.w>0. && ship.w<=t) {shadeScout(result,ship);return result;}
      float rHit=.5/hit.x;
      float normal=abs(mix(startVelocity.z,v.z,t))*energy/(2.*rHit);
      equator(result,rHit,atan(hit.w,hit.y)+drag+t*dDrag,normal,energy,lambda,travel+t*dTravel,boost);
      if(ship.w>0.) {shadeScout(result,ship);return result;}
      if(result.transmittance<.015)return result;
    } else if(grazing && !slabSampled && uDiskThick<.5 && abs(p.z)<.035 && abs(v.z*p.x*energy)<.07 &&
        p.x>1./24. && p.x<.5/uIsco) {
      equator(result,.5/p.x,atan(p.w,p.y)+drag+dDrag,.04,energy,lambda,travel+dTravel,boost);
      slabSampled=true;
    }
    drag+=dDrag;
    travel+=dTravel;
  }
  return captureRay(result);
}

RayResult traceRay(vec3 ray, bool refineEdge, float boost) {
#if KERR_RAY
  return traceKerr(ray,refineEdge,boost);
#else
  return traceSchwarzschild(ray,boost);
#endif
}
