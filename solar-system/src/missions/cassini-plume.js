import * as THREE from 'three';
import { JETS, jetBasis } from './cassini-geometry.js';

// Screen compositing (1 − Π(1 − contribution)) keeps bright overlapping
// wisps below white, yet depth testing still masks ice behind the orbiter.
const layers={
  transparent:true,depthWrite:false,toneMapped:false,
  blending:THREE.CustomBlending,blendSrc:THREE.OneMinusDstColorFactor,
  blendDst:THREE.OneFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
};
const illumination=`
  uniform float time, aid;
  uniform vec3 sun, radii;
  vec3 scatter(vec3 world){
    vec3 u=world/radii, ray=normalize(sun/radii);
    float clearance=length(u-ray*min(0.,dot(u,ray)));
    float direct=smoothstep(.998,1.015,clearance);
    float phase=max(dot(normalize(world-cameraPosition),sun),0.);
    float lift=mix(.025+.46*aid,.63+.4*pow(phase,4.),direct);
    return lift*mix(vec3(.51,.77,1.),vec3(.72,.9,1.),direct);
  }`;

// Five slices through each cone, perpendicular to the projected line of
// sight. These are not images: every slice has its own 3D depth and Sun
// visibility. Thin filaments and the broader envelope share one vent.
function vapour(bases,uniforms) {
  const xyz=[],axes=[],params=[],indices=[];
  for(const [i,{origin,axis}] of bases.entries()) {
    for(let j=-2;j<=2;j++) {
      let n=xyz.length/3;
      for(const h of [0,2,6,14,25,40,62,93,131,185,260]) {
        for(const side of [-1,1]) {
          xyz.push(...origin.toArray());
          axes.push(...axis.toArray());
          params.push(side,j*.19,h,i);
        }
        if(h>0)indices.push(n-2,n-1,n,n-1,n+1,n);
        n+=2;
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('axis',new THREE.Float32BufferAttribute(axes,3));
  geometry.setAttribute('params',new THREE.Float32BufferAttribute(params,4));
  geometry.setIndex(indices);
  const material=new THREE.ShaderMaterial({
    ...layers,uniforms,side:THREE.DoubleSide,
    vertexShader:`
      attribute vec3 axis;
      attribute vec4 params;
      varying vec3 world;
      varying vec4 sampleAt;
      void main(){
        vec3 side=cross(axis,cameraPosition-position);
        if(length(side)<.001)side=cross(axis,vec3(1.,0.,0.));
        side=normalize(side);
        vec3 deep=cross(side,axis);
        float h=params.z;
        float w=(h+4.)*.51*params.x;
        world=position+h*axis+w*side+params.y*(h+4.)*deep;
        sampleAt=vec4(w,params.y,h,params.w);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 world;
      varying vec4 sampleAt;
      ${illumination}
      void main(){
        float h=sampleAt.z;
        float s=sampleAt.x/(h+4.);
        float d=sampleAt.y;
        float q=s*s+d*d;
        float fade=pow(max(0.,1.-h/260.),2.65);
        float w=sampleAt.w*7.+d*19.;
        float stream=sin(s*58.+w+sin(s*36.+w)*.71);
        float ripple=sin(.21*h-time*.14+stream+w);
        float core=exp(-q*135.)*(.65+.09*stream);
        float halo=exp(-q*16.)*(.169+.034*stream+.012*ripple);
        float amount=(core+halo)*fade*smoothstep(-.1,.53,h)*(1.+.92*exp(-h*.13));
        vec3 colour=scatter(world)*amount;
        gl_FragColor=vec4(colour,1.);
      }`,
  });
  material.forceSinglePass=true;
  const mist=new THREE.Mesh(geometry,material);
  mist.frustumCulled=false;
  mist.renderOrder=2;
  return mist;
}

// Deterministic phases: pausing and dragging back restores the same grains.
// Neither the distribution nor particle size/brightness derives from INMS.
export function createIceCurtains(radii, compact) {
  let seed=462015;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const bases=JETS.map(source=>jetBasis(radii,source));
  const uniforms={
    sun:{value:new THREE.Vector3()},time:{value:0},aid:{value:1},pixels:{value:1},
    radii:{value:new THREE.Vector3(radii[0],radii[2],radii[1])},
    motion:{value:new THREE.Vector3()},
  };
  const xyz=[],rays=[],attributes=[];
  for(const {origin,axis,across,along} of bases) {
    for(let i=0;i<(compact?1750:3300);i++) {
      const grain=random()<.80;
      const phi=2*Math.PI*random();
      const spread=Math.sqrt(-Math.log(.001+random()*.999))*(grain?.33:.25);
      const direction=axis.clone().addScaledVector(across,spread*Math.cos(phi))
        .addScaledVector(along,spread*Math.sin(phi)).normalize();
      xyz.push(...origin.toArray());
      rays.push(...direction.toArray());
      attributes.push(random(),.0011+random()*.0027,grain?random():-1,
        (.25+random()*.75)*(compact?1.2:1));
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('direction',new THREE.Float32BufferAttribute(rays,3));
  geometry.setAttribute('aSeed',new THREE.Float32BufferAttribute(attributes,4));
  const material=new THREE.ShaderMaterial({
    ...layers,uniforms,
    vertexShader:`
      attribute vec3 direction;
      attribute vec4 aSeed;
      uniform float pixels;
      uniform vec3 motion;
      varying vec3 colour;
      varying vec2 streak;
      ${illumination}
      void main(){
        float p=fract(aSeed.x+time*aSeed.y);
        float h=p*260.;
        vec3 world=position+direction*h;
        vec4 eye=modelViewMatrix*vec4(world,1.);
        gl_Position=projectionMatrix*eye;
        float fade=smoothstep(0.,.025,p)*pow(1.-p,2.3);
        float scale=pixels*projectionMatrix[1][1]*.5/max(-eye.z,1.);
        bool grain=aSeed.z>=0.;
        float glint=pow(max(aSeed.z,0.),31.);
        float size=.22+pow(max(aSeed.z,0.),6.)*.78+glint*1.45;
        float diameter=grain?clamp(size*scale,1.15,24.):clamp((5.+.29*h)*scale,2.,90.);
        gl_PointSize=diameter;
        vec3 velocity=mat3(viewMatrix)*(direction*aSeed.y*260.-motion);
        vec2 dir=velocity.xy-velocity.z*eye.xy/min(eye.z,-1.);
        streak=grain?vec2(dir.x,-dir.y)/max(.01,length(dir))*smoothstep(1.,8.,diameter):vec2(0.);
        float weight=grain?mix(.77,2.16,aSeed.z)+1.4*glint:.025;
        colour=scatter(world)*fade*weight*aSeed.w;
      }`,
    fragmentShader:`
      varying vec3 colour;
      varying vec2 streak;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        float across=dot(d,vec2(-streak.y,streak.x));
        float r2=dot(d,d)+across*across*6.;
        if(r2>1.)discard;
        gl_FragColor=vec4(colour*(1.-r2)*exp(-2.9*r2),1.);
      }`,
  });
  const points=new THREE.Points(geometry,material);
  points.frustumCulled=false;
  points.renderOrder=3;
  const mist=vapour(bases,uniforms);
  points.add(mist);
  return points;
}
