// Local coordinates in metres. +Y zenith, -Z forward; all dimensions in
// this module are presentation geometry, not assembly plans or telemetry.
import * as T from 'three';
import { installApparatus } from './apparatus.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const tau=2*Math.PI;
const white=0xf1efec, pearl=0xd9dce0, grey=0xb1b6bf, nickel=0x9b9da4,
  coal=0x252933, rubber=0x11161c, brass=0xbf864c, blue=0x1c4672;
const radial=(a,r,z)=>V(Math.sin(a)*r,Math.cos(a)*r,z);
const aroundZ=a=>new T.Quaternion().setFromAxisAngle(V(0,0,1),-a);
const identity=new T.Quaternion();

// Repeating cells, strings, conductors and expansion joints. A small mipmapped
// map keeps their detail in a close pass without moire at wide angles.
function cellMap(){
  const w=512,h=256,a=new Uint8Array(w*h*4);
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
    const u=x%32,v=y%24;
    const n=Math.sin(Math.floor(x/32)*4.12+Math.floor(y/24)*132.7);
    const trace=u===1||v===0||u===30||v===22;
    const gap=u===0||v===23||u===31;
    const corner=(u<3||u>28)&&(v<2||v>20);
    const ribbon=(u===10||u===20);
    const c=gap?[15,21,33]:corner?[192,147,85]:trace?[58,78,130]:
      [23+6*n+9*ribbon,45+7*n+15*ribbon,92+12*n+16*ribbon];
    for(let j=0;j<3;j++)a[i+j]=c[j];
    a[i+3]=255;
  }
  const map=new T.DataTexture(a,w,h);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;map.anisotropy=4;
  return map;
}
function quilt(){
  const size=128,a=new Uint8Array(size*size*4);
  for(let j=0,n=0;j<size;j++)for(let i=0;i<size;i++,n+=4){
    const x=i*tau/size,y=j*tau/size;
    a[n]=128+20*Math.sin(7*x+Math.cos(3*y))+22*Math.sin(16*y+9*x+Math.cos(7*y));
    a[n+1]=128+26*Math.sin(13*y-6*x+Math.sin(17*x))+24*Math.cos(22*x-14*y);
    a[n+2]=252;a[n+3]=255;
  }
  const map=new T.DataTexture(a,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(8,2);
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}
function materials(){
  const paint=(metalness,roughness,extra={})=>new T.MeshStandardMaterial({metalness,roughness,vertexColors:true,...extra});
  const wrinkles=quilt();
  return {
    alloy:paint(.47,.39),
    white:paint(.17,.65,{normalMap:wrinkles,normalScale:new T.Vector2(.24,.24)}),
    black:paint(.19,.63),
    film:paint(.6,.31,{normalMap:wrinkles,normalScale:new T.Vector2(.85,.85)}),
    cell:paint(.39,.34,{map:cellMap(),side:T.DoubleSide}),
    glass:paint(.38,.17,{emissive:0x061522}),
  };
}

function batch(target,mats) {
  const parts=new Map();
  let centre=V(),orientation=identity;
  function frame(p,r=identity){centre=p;orientation=r;}
  function add(g,p,colour,kind='alloy',rotation=identity,variation=0){
    g.applyQuaternion(rotation);
    g.translate(p.x,p.y,p.z);
    g.applyQuaternion(orientation);
    g.translate(centre.x,centre.y,centre.z);
    const c=new T.Color(colour),xyz=g.attributes.position;
    const cols=new Float32Array(xyz.count*3);
    for(let i=0;i<xyz.count;i++){
      const q=1+variation*Math.cos(7*xyz.getX(i)+19*xyz.getY(i)+37*xyz.getZ(i));
      cols[3*i]=q*c.r;cols[3*i+1]=q*c.g;cols[3*i+2]=q*c.b;
    }
    g.setAttribute('color',new T.BufferAttribute(cols,3));
    if(!parts.has(kind))parts.set(kind,[]);
    parts.get(kind).push(g);
  }
  const box=(p,w,h,l,c,q=identity,k='alloy')=>add(new T.BoxGeometry(w,h,l),p,c,k,q);
  function tube(p,end,r,c,k='alloy',n=8){
    const dir=end.clone().sub(p);
    add(new T.CylinderGeometry(r,r,dir.length(),n),p.clone().lerp(end,.5),c,k,
      new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.normalize()));
  }
  function cable(path,r,c=coal,k='black') {
    add(new T.TubeGeometry(new T.CatmullRomCurve3(path),path.length*3,r,5,false),V(),c,k);
  }
  function cyl(a,b,r,c,k='alloy',top=r,n=40){
    add(new T.CylinderGeometry(top,r,b-a,n,1).rotateX(Math.PI/2),V(0,0,(a+b)/2),c,k,identity,k==='white'?.04:0);
  }
  function torus(z,r,th,c,k='alloy',n=40){
    add(new T.TorusGeometry(r,th,5,n),V(0,0,z),c,k);
  }
  function finish(){
    for(const [kind,geos] of parts){
      const g=mergeGeometries(geos,false);
      g.computeBoundingSphere();
      const mesh=new T.Mesh(g,mats[kind]);
      mesh.name=target.name+' / '+kind;
      mesh.castShadow=mesh.receiveShadow=true;
      target.add(mesh);
      for(const geo of geos)geo.dispose();
    }
    parts.clear();
  }
  return {frame,add,box,tube,cable,cyl,torus,finish};
}

function shipyard(builder){
  const {frame,add,box,tube,cable,cyl,torus}=builder;
  const collar=(z,r)=>{
    cyl(z-.105,z+.105,r,coal,'black',r,32);
    for(const d of [-1,1])torus(z+.104*d,r,.038,nickel,'alloy',32);
    for(let k=0;k<12;k++)box(radial(k*tau/12,r+.016,z),.105,.06,.16,k%3?pearl:brass,aroundZ(k*tau/12));
  };
  function radiators(a,b,r,count,panels,phase=0){
    const span=(b-a)/panels;
    // Slightly bowed white thermal blankets bordered by dark seams.
    for(let i=0;i<count;i++){
      const angle=i*tau/count+phase;
      for(let j=0;j<panels;j++){
        const g=new T.CylinderGeometry(r+.013,r+.013,span-.026,5,2,true,
          angle-tau/count*.493,tau/count*.986).rotateX(Math.PI/2);
        add(g,V(0,0,a+span*(j+.5)),[white,0xecebed,0xdcdfe4,0xf8f7f4][(j+i*3)%4],'white');
      }
    }
  }
  function hull(a,b,r,panels=3){
    cyl(a,b,r,0x939294,'white');
    radiators(a+.03,b-.03,r,10,panels);
    torus(a,r,.026,white);torus(b,r,.03,nickel);
    for(let k=0;k<6;k++){
      const angle=k*tau/6+.28;
      const start=a+.15,end=b-.15,h=r+.086;
      tube(radial(angle,h,start),radial(angle,h,end),.028,k%2?white:brass,'alloy',6);
      for(let j=0;j<=panels;j++){
        const z=start+(end-start)*j/panels;
        box(radial(angle,r+.056,z),.075,.113,.066,k%3?pearl:coal,aroundZ(angle));
      }
    }
  }
  function pod(a,r,z,w,l,c=white){
    const q=aroundZ(a);
    box(radial(a,r+.07,z),w+.055,.155,l+.055,0x616571,q);
    box(radial(a,r+.18,z),w,.14,l,c,q,c===brass?'film':'white');
    const pos=radial(a,r+.255,z);
    if(l>.6)for(let i=-2;i<=2;i++){
      const p=pos.clone();p.z+=i*l*.13;
      box(p,w*.67,.018,.022,0x7f8990,q);
    }
  }
  function ports(a,r,z,rad=.21){
    for(const [start,end,size,col,kind] of [
      [-.02,.09,rad,pearl,'alloy'],[.09,.14,rad*.82,coal,'black'],[.14,.148,rad*.65,blue,'glass'],
    ])tube(radial(a,r+start,z),radial(a,r+end,z),size,col,kind,20);
  }
  function umbilical(a,r,z,len,count=3){
    for(let i=0;i<count;i++){
      const angle=a+.06*i;
      cable([radial(angle,r+.08,z),radial(angle-.06,r+.235,z+len*.13),
        radial(angle-.14,r+.27,z+len*.52),radial(angle+.12,r+.19,z+len*.75),
        radial(angle+.13,r+.07,z+len)],.037,i%2?0x8a765c:0x434956);
    }
  }
  function spar(p,q,w,segments){
    const direction=q.clone().sub(p).normalize();
    const side=direction.clone().cross(V(0,1,0)).normalize().multiplyScalar(w);
    for(const s of [-1,1]){
      const offset=side.clone().multiplyScalar(s);
      const a=p.clone().add(offset),b=q.clone().add(offset);
      tube(a,b,.048,pearl);
      for(let j=0;j<segments;j++){
        const k=j/segments;
        tube(a.clone().lerp(b,k),p.clone().lerp(q,(j+1)/segments).sub(offset),.022,grey,'alloy',5);
      }
    }
  }
  // A shallow composite service face reads as a real end surface even
  // against the dark sky, rather than an unlit circular hole at close range.
  function endFace(z,r){
    torus(z+.012,r*.955,.035,grey);
    cyl(z+.006,z+.041,r*.84,0x807f7d,'film',r*.84,24);
    torus(z+.043,r*.65,.025,coal,'black',24);
    cyl(z+.046,z+.065,r*.57,0x535761,'alloy',r*.57,16);
    torus(z+.071,r*.44,.035,0x9d9da1,'alloy',20);
    cyl(z+.068,z+.084,r*.36,0x363b48,'film',r*.36,12);
    for(let i=0;i<12;i++){
      const a=tau*i/12;
      box(radial(a,r*.733,z+.058),.044,r*.32,.052,i%3?nickel:brass,aroundZ(a));
      box(radial(a,r*.931,z+.043),.079,.112,.066,i%3?pearl:grey,aroundZ(a));
    }
    for(let i=0;i<4;i++){
      const a=tau*i/4+.28;
      tube(radial(a,r*.29,z+.069),radial(a,r*.29,z+.095),r*.052,coal,'black',8);
    }
  }
  function lab(side){
    frame(V(),new T.Quaternion().setFromAxisAngle(V(0,1,0),side*Math.PI/2));
    collar(1.71,.96);
    cyl(1.88,2.45,1.18,pearl,'white',2.04);
    hull(2.45,9.58,2.055,4);
    collar(9.64,2.045);
    cyl(9.75,10.75,2.04,pearl,'white',1.59);
    hull(10.74,13.42,1.59,2);
    collar(13.53,1.635);
    hull(13.64,15.23,1.73,1);
    cyl(15.23,16,1.69,grey,'alloy',1.18);
    cyl(16,16.48,1.18,coal,'black',.76);
    for(let i=0;i<6;i++){
      const a=tau*i/6;
      tube(radial(a,1,15.95),radial(a,.61,17.18),.068,0xbcc1c6);
      box(radial(a,1.83,14.54),.36,.21,.93,0xaaa59b,aroundZ(a));
    }
    cyl(16.47,17.23,.41,brass,'film');
    collar(17.35,.65);
    cyl(17.48,18.96,.38,grey);
    cyl(18.06,18.36,.45,rubber,'black');
    cyl(18.89,19.32,.54,white,'white',.45);
    for(let k=0;k<2;k++)spar(V(0,.51*(2*k-1),16.5),V(0,.51*(2*k-1),18.67),.21,4);
    for(let j=0;j<4;j++)pod(-side*.79,2.06,3.46+j*1.54,.64,1.06,j%3?white:brass);
    for(let j=0;j<3;j++)pod(side*1.69,2.06,4.54+j*1.71,.96,1.39,pearl);
    umbilical(.58,2.06,2.89,4.8);
    umbilical(2.25,1.58,10.8,2.36,2);
    ports(.16,2.07,8.95,.28);
    for(const s of [-1,1]){
      const a=s*1.61;
      for(let j=0;j<(side>0?3:5);j++){
        const z=10.15+j*.87;
        pod(a,1.79,z,.64,.62,j%2?grey:white);
        box(radial(a,2.15,z),.43,.42,.32,coal,aroundZ(a),'black');
      }
    }
    if(side>0){
      // Lab airlock end cap and stowed small arm.
      ports(0,1.6,12.19,.69);
    }
  }
  function arm(path,r){
    for(let j=0;j<path.length;j++){
      const n=path[j];
      add(new T.SphereGeometry(r*1.55,12,8),n,0xe2e2e0,'white');
      tube(n.clone().add(V(-r*1.35,0,0)),n.clone().add(V(r*1.35,0,0)),r*1.16,0x656c76,'alloy',12);
      if(j===0)continue;
      const p=path[j-1];
      tube(p,n,r,white,'white',14);
      for(const u of [.11,.85])tube(p.clone().lerp(n,u),p.clone().lerp(n,u+.045),r*1.06,0x60656e);
    }
  }
  // Rounded node, with the small and large cylindrical sections aft.
  add(new T.SphereGeometry(1.645,34,22),V(),pearl,'white');
  cyl(-1.98,-1.21,1.02,nickel);collar(-1.97,.96);
  cyl(1.19,1.86,1.16,nickel);collar(1.82,1.29);
  tube(V(0,-1.2,0),V(0,-1.86,0),1.01,pearl,'white',32);
  tube(V(0,-1.84,0),V(0,-1.94,0),.88,coal,'black',28);
  ports(0,1.53,0,.82);
  hull(1.93,7.17,1.39,3);
  cyl(7.17,8.55,1.4,pearl,'white',2.10);
  hull(8.55,12.62,2.085,3);
  collar(12.68,2.085);
  cyl(12.81,13.49,2.08,pearl,'white',1.70);
  cyl(13.49,14.12,1.70,nickel,'alloy',.91);
  collar(14.24,.98);cyl(14.34,14.58,.86,coal,'black');
  ports(-1.43,1.401,4.73,.28);ports(1.48,1.401,5.48,.26);
  for(let j=0;j<3;j++)ports(Math.PI,1.42,2.87+j*1.37,.21);
  for(const s of [-1,1]){
    tube(V(s*1.09,.03,5.31),V(s*2.94,.03,5.31),.21,pearl,'white',12);
    tube(V(s*1.7,.03,5.31),V(s*2.1,.03,5.31),.31,grey);
    for(let j=0;j<3;j++)pod(s*.69,1.42,2.74+j*1.56,.55,.85);
    pod(s*1.72,2.08,10,.97,1.76);
    pod(s*1.72,2.08,11.87,.93,1.15);
  }
  for(let j=0;j<4;j++)pod(.27,2.1,9.07+.98*j,.74,.8,j%2?pearl:0xe5e7e8);
  umbilical(.05,1.4,2.07,4.96);
  umbilical(-1.2,2.1,8.59,3.72);
  arm([V(-1.01,1.24,.27),V(-1.89,1.47,.71),V(-2.2,2.3,5.77),
    V(-2.19,2.5,10.07),V(-1.73,2.24,10.47),V(-1.12,2.13,10.16)],.21);
  for(const s of [-1,1])lab(s);
  // Visiting vehicles set the external silhouette, as in the 2023
  // Shenzhou-16 photographs. Not an inventory of craft docked in 2026.
  frame(V());
  cyl(14.43,15.5,.83,coal,'black',.95);collar(15.35,1.1);
  cyl(15.51,16.22,1.02,pearl,'white',1.67);
  hull(16.22,21.6,1.667,3);collar(21.68,1.63);
  cyl(21.82,22.45,1.63,grey,'alloy',1.29);
  hull(22.44,24.76,1.29,2);
  cyl(24.76,25.02,1.29,0x434750,'black');
  endFace(25.02,1.29);
  umbilical(1.4,1.68,16.69,4.28,2);
  umbilical(-.89,1.68,16.41,4.94,2);
  for(let i=0;i<3;i++)pod(.03,1.68,17.1+i*1.7,.73,1.12,i===1?grey:pearl);
  for(let k=0;k<6;k++)pod(k*tau/6,1.29,23.03,.47,.72,pearl);
  frame(V(),new T.Quaternion().setFromAxisAngle(V(0,1,0),Math.PI));
  cyl(1.99,2.45,.82,nickel);collar(2.48,.95);
  hull(2.59,4.91,1.11,2);ports(.28,1.1,3.35,.24);
  collar(5.05,1.125);
  cyl(5.14,5.49,.86,0x6b747f,'alloy',.98);
  cyl(5.49,6.67,.98,0xa6a9b1,'alloy',1.25);
  cyl(6.67,7.2,1.25,0x838b91,'alloy',1.09);
  collar(7.3,1.14);
  hull(7.4,9.5,1.25,2);
  cyl(9.5,10.04,1.29,pearl,'white',1.41);
  cyl(10.04,10.25,1.41,0x343a47,'black');torus(10.245,1.32,.06,nickel);
  endFace(10.25,1.41);
  for(let j=0;j<8;j++)box(radial(tau*j/8,1.28,8.93),.18,.14,.88,j%2?brass:grey,aroundZ(j*tau/8));
}

// Generate one double-sided pair in its hinge's own coordinates. Its rotation
// is driven by the local solar vector, never by a repeating animation timer.
function makeArray(mats,{large=false,length,width,root,paired=true,bays=12,name}){
  const pivot=new T.Group();pivot.name=name;
  const {frame,box,tube,add,finish}=batch(pivot,mats);
  const columns=paired?2:1,rail=.10;
  const strip=paired?(width-.57)/2:width-.12;
  const gap=paired?.26:0;
  for(const s of [-1,1]){
    // Canonical array extends along +Z from the hub. Smaller arrays extend
    // along X; the X-axis bearing must keep their roots on the rigid booms.
    frame(V(),new T.Quaternion().setFromAxisAngle(V(0,1,0),large?(s>0?0:Math.PI):s*Math.PI/2));
    const a=root,b=root+length;
    box(V(0,0,(a+.1)/2),.25,.24,a+.23,grey);
    box(V(0,0,a),width+.25,.28,.18,pearl);
    box(V(0,0,b),width+.05,.135,.106,brass);
    for(const sign of [-1,1]){
      tube(V(sign*.08,0,Math.max(.06,a*.33)),V(sign*width*.46,0,a),.058,grey);
      box(V(sign*width*.5,0,(a+b)/2),.075,.095,length,brass);
      tube(V(sign*.18,.057,a),V(sign*.18,.057,b),.036,pearl,'alloy',5);
      for(let j=0;j<bays;j+=3){
        const z=a+length/bays*(j+.45);
        box(V(sign*width*.505,.02,z),.094,.18,.45,coal);
      }
    }
    for(let i=0;i<columns;i++){
      const x=(i-(columns-1)/2)*(strip+2*gap);
      const plane=new T.PlaneGeometry(strip,length-.12).rotateX(-Math.PI/2);
      const uv=plane.attributes.uv;
      for(let j=0;j<uv.count;j++){
        uv.setXY(j,uv.getX(j)*(large?1.8:1),uv.getY(j)*(large?9:paired?5:3));
      }
      add(plane,V(x,0,(a+b)/2),0xffffff,'cell');
      for(const z of [a+.14,b-.11]){
        box(V(x,.012,z),strip,.058,rail,0xb16442);
      }
      for(let k=1;k<bays;k++){
        const z=a+length*k/bays;
        box(V(x,0,z),strip+.036,.047,k%4===0?.069:.026,k%4===0?0xa77d68:0x7c5b52);
      }
      for(const edge of [-1,1])box(V(x+edge*(strip*.5-.012),0,(a+b)/2),.037,.051,length,0xa26243);
    }
    if(paired){
      box(V(0,0,(a+b)/2),.16,.15,length,0x564e4a);
      for(let j=0;j<bays;j++){
        const z=a+j*length/bays;
        tube(V(j%2?.19:-.19,.038,z),V(j%2?-.19:.19,.038,z+length/bays),.025,nickel,'alloy',5);
      }
    }
  }
  finish();
  return pivot;
}

export function buildTiangong(){
  const model=new T.Group(),hull=new T.Group(),mats=materials();
  model.name='Tiangong / educational reconstruction';
  hull.name='Tianhe · Wentian · Mengtian';
  const build=batch(hull,mats);
  shipyard(build);build.finish();model.add(hull);
  const present=installApparatus(model,mats,batch);
  const wings=[];
  function attach(x,z,options){
    const wing=makeArray(mats,options);
    wing.position.set(x,0,z);
    wings.push(wing);
    model.add(wing);
  }
  for(const x of [-19.22,19.22]){
    attach(x,0,{large:true,length:23.02,width:5.94,root:4.16,bays:24,name:x>0?'Wentian solar arrays':'Mengtian solar arrays'});
  }
  attach(0,5.31,{length:10.73,width:5.47,root:3.04,bays:13,name:'Tianhe solar arrays'});
  attach(0,23.42,{length:5.37,width:3.18,root:1.67,bays:5,paired:false,name:'Cargo craft arrays'});
  attach(0,-8.56,{length:5.76,width:2.06,root:1.68,bays:5,paired:false,name:'Crew craft arrays'});
  let triangles=0,draws=0;
  model.traverse(o=>{if(o.isMesh){triangles+=o.geometry.index.count/3;draws++;}});
  function follow(sun){
    // The lab wings use two bearings. Spin the carrier about the laboratory's
    // X axis, then roll the pair around its own local Z spar. Three's XYZ order
    // gives Rx(pitch) Rz(roll) on column vectors. The remaining three assemblies
    // retain their separate, approximate one-axis boom motion.
    const pitch=Math.atan2(sun.z,sun.y);
    const roll=Math.atan2(-sun.x,Math.hypot(sun.y,sun.z));
    for(const [i,wing] of wings.entries())wing.rotation.set(pitch,0,i<2?roll:0,'XYZ');
  }
  function dispose(){
    model.traverse(o=>o.geometry?.dispose());
    const maps=new Set();
    for(const m of Object.values(mats)){
      if(m.map)maps.add(m.map);
      if(m.normalMap)maps.add(m.normalMap);
      m.dispose();
    }
    for(const m of maps)m.dispose();
  }
  return {model,hull,wings,follow,present,dispose,triangles,draws};
}
