// Procedural illustrations, not resolved surfaces or climate predictions.
// One reusable GL context bakes disks and the fixed 1e landscape. Orbital
// positions, angular sizes, transits and labels are drawn separately.
const fragment = `#version 300 es
precision highp float;
uniform int body;
uniform vec2 size, rotation;
uniform vec3 sun;
uniform sampler2D atlas;
uniform bool mapped;
out vec4 pixel;
float hash(vec3 p){
  p=fract(p*.1031);p+=dot(p,p.zyx+31.32);
  return fract((p.x+p.y)*p.z);
}
float noise(vec3 p){
  vec3 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
    mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
    mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z);
}
float fbm(vec3 p){
  float a=.5, v=0.;
  for(int i=0;i<8;i++){
    v+=a*noise(p);
    p=vec3(p.y+p.z*.19,p.z-p.x*.21,p.x+p.y*.27)*2.06+3.7;
    a*=.52;
  }
  return v;
}
mat2 spin(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
vec3 world(vec3 n) {
  vec3 p=n;
  p.yz=spin(rotation.y)*p.yz;
  p.xz=spin(rotation.x)*p.xz;
  vec3 q=p*3.5+float(body)*8.1;
  float warp=fbm(q);
  float crust=fbm(q*2.7+warp*3.);
  float dust=fbm(q*16.);
  float vein=abs(fract(crust*3.+warp*.5)-.5);
  float ridge=smoothstep(.24,.71,crust*.75+dust*.25);
  vec3 rock=mix(vec3(.14,.077,.063),vec3(.94,.73,.55),ridge);
  vec3 water=vec3(.024,.124,.235)+vec3(.062,.19,.20)*ridge;
  vec3 ice=mix(vec3(.22,.34,.44),vec3(.95,.94,.89),ridge);
  float ocean=0., air=0.;
  vec3 emission=vec3(0.);
  vec3 c=rock;
  if(body==0){
    c=rock*vec3(.72,.54,.48);
    emission=vec3(1.7,.29,.025)*(1.-smoothstep(.0,.035,vein))*smoothstep(.56,.68,warp);
  } else if(body==1){
    c=mix(rock*.87,vec3(.98,.65,.38),smoothstep(.42,.72,warp));
    c*=.73+.35*noise(q*72.);
  } else if(body==2){
    c=mix(rock*vec3(1.,.76,.7),vec3(.9,.75,.67),smoothstep(.44,.73,warp));
    c=mix(c,ice,smoothstep(.82,.94,abs(p.y)+.2*crust));
    air=.32;
  } else if(body==3 || body==4 || body==7){
    air=1.;
    float land=smoothstep(.515,.555,warp*.66+.34*crust);
    ocean=1.-land;
    c=mix(water,rock*vec3(.70,.87,.78),land);
    c=mix(c,ice,smoothstep(.73,.89,abs(p.y)+.48*(crust-.5)+(body==4?.42:0.)));
    vec3 cloudPoint=p;
    cloudPoint.xz=spin(1.7*p.y+.55*warp)*cloudPoint.xz;
    float bands=fbm(cloudPoint*vec3(7.,16.,7.)+2.3*crust+3.*warp);
    c=mix(c, vec3(.92,.94,.99),smoothstep(.49,.72,bands)*.93);
  } else if(body==5 || body==6){
    c=mix(rock*.6,ice,smoothstep(.24,.57,warp+(body==6?.21:0.)));
    c*=1.-.3*(1.-smoothstep(0.,.039,vein));
    air=.19;
  } else if(body==8) c=vec3(.26+.55*ridge);
  if(mapped){
    vec2 uv=vec2(atan(p.x,p.z)/6.283185+.5,.5-asin(p.y)/3.141593);
    c=texture(atlas,uv).rgb;
    if(body==7) c+=vec3(.19)*smoothstep(.53,.69,fbm(q*3.+warp*4.));
  }
  if(body==9){
    float cells=.39*crust+.35*dust+.26*noise(q*100.);
    return mix(vec3(.65,.084,.018),vec3(1.5,1.,.54),smoothstep(.3,.76,cells))*(.65+.46*sqrt(n.z));
  }
  float grain=(dust-.5)*.35+(noise(q*210.)-.5)*.07;
  float lit=dot(n,normalize(vec3(-.82,.36,.47)));
  float daylight=pow(max(0.,lit+grain*(1.-ocean)*.45),.56);
  float rim=pow(1.-n.z,2.8);
  vec3 scatter=vec3(.26,.56,.94)*air*rim*smoothstep(-.24,.48,lit);
  vec3 glint=vec3(.85,.68,.49)*ocean*pow(max(0.,dot(n,normalize(vec3(-.82,.36,1.47)))),72.);
  vec3 fill=vec3(.016,.022,.044)+.035*c;
  return fill + c*(.88+grain)*daylight*vec3(1.39,1.2,1.08)+scatter+glint+emission;
}

vec3 shore(vec2 uv) {
  // uv runs from top to bottom. sun contains normalized centre and apparent
  // radius. Bake scattered light, leaving the actual disk to the sky renderer.
  vec2 offset=(uv-sun.xy)*size/sun.z;
  float r=length(offset);
  float x=(uv.x-.5)*size.x/size.y;
  float y=uv.y;
  float horizon=.67;
  vec3 low=vec3(1.,.46,.22), high=vec3(.055,.065,.15);
  vec3 c=mix(high,low,pow(clamp(y/horizon,0.,1.),1.42));
  float vapor=fbm(vec3(x*3.,y*12.,1.87));
  float cloud=fbm(vec3(x*4.,y*24.,2.) + vapor*3.1);
  c+=vec3(.33,.17,.13)*(vapor-.48);
  c=mix(c,vec3(.14,.064,.102)+vec3(.57,.25,.18)*cloud*y,smoothstep(.48,.71,cloud)*.84);
  c+=vec3(1.,.54,.18)*(.76*exp(-r*.45)+.32*exp(-abs(offset.y)*1.4 - abs(offset.x)*.26));
  c+=vec3(.7,.46,.34)*pow(hash(vec3(floor(uv*size*.6),3.)),490.)*(1.-smoothstep(.0,.36,y));
  if(y>horizon) {
    float depth=(y-horizon)/.33;
    float u=x/(.12+depth);
    vec3 wave=vec3(u*3.,11./(.32+depth),77.);
    float ripple=fbm(wave*3.);
    float rough=noise(wave*17.)+.4*noise(wave*29.);
    float light=exp(-abs(u+(ripple-.5)*.34)*10.);
    c=mix(vec3(.85,.37,.18),vec3(.021,.027,.063),pow(depth,.24));
    c+=(ripple-.43)*vec3(.25,.17,.15);
    c+=vec3(1.,.51,.2)*light*(.34+2.8*smoothstep(.63,.98,rough))*exp(-depth*1.35);
    c*=.73+.36*rough;
  }
  for(int i=0;i<5;i++){
    float k=float(i);
    float line=.674+k*k*.016;
    float slope=fbm(vec3(x*(4.+k),9.+k*3.71,4.));
    float height=(.05+.045*k)*smoothstep(.045+.057*k,.44+.05*k,abs(x))*(slope*1.8-.25);
    float edge=line-height;
    if(y>edge && (i==4 || y<line)){
      float stone=fbm(vec3(x*24.,y*7.+slope,8.*k));
      float shine=max(.0,slope-stone)*smoothstep(0.,.1,height);
      vec3 rock=mix(vec3(.57,.236,.13),vec3(.015,.014,.034),sqrt(k*.25));
      c=rock*(.42+stone)+vec3(.43,.18,.09)*shine+vec3(.33,.119,.05)*exp(-abs(x)*9.);
    }
  }
  return c + (hash(gl_FragCoord.xyz)-.5)*.014;
}
void main(){
  vec2 uv=gl_FragCoord.xy/size;
  uv.y=1.-uv.y;
  if(body==10){pixel=vec4(shore(uv),1.);return;}
  vec2 xy=(uv*2.-1.)*vec2(1.,-1.);
  float r=dot(xy,xy);
  if(r>1.){pixel=vec4(0.);return;}
  pixel=vec4(world(vec3(xy,sqrt(1.-r))),1.);
}`;

export class TrappistArt {
  private canvas = document.createElement('canvas');
  private gl = this.canvas.getContext('webgl2',{alpha:true, antialias:false});
  private cache = new Map<number,HTMLCanvasElement>();
  private refs = new Map<number,HTMLImageElement>();
  private program?: WebGLProgram;
  private texture?: WebGLTexture;
  constructor(private wake:()=>void) {
    const gl=this.gl;
    if(!gl) return;
    const program=gl.createProgram()!;
    for(const [type,source] of [[gl.VERTEX_SHADER,`#version 300 es
    void main(){gl_Position=vec4(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.,0.,1.);}`],
      [gl.FRAGMENT_SHADER,fragment]] as const){
      const shader=gl.createShader(type)!;
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
      console.warn(gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return;
    }
    this.program=program;
    this.texture=gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  }

  private draw(id:number,w:number,h:number,x=0,y=0,sun?:number[]) {
    const gl=this.gl, pg=this.program;
    if(!gl || !pg || gl.isContextLost()) return null;
    if(this.canvas.width!==w || this.canvas.height!==h){
      this.canvas.width=w; this.canvas.height=h;
    }
    gl.viewport(0,0,w,h);
    gl.useProgram(pg);
    const uniform=(name:string)=>gl.getUniformLocation(pg,name);
    gl.uniform1i(uniform('body'),id);
    gl.uniform2f(uniform('size'),w,h);
    gl.uniform2f(uniform('rotation'),x,y);
    gl.uniform3fv(uniform('sun'),sun ?? [0,0,1]);
    const map=this.refs.get(id);
    gl.uniform1i(uniform('mapped'),Number(!!map?.naturalWidth));
    if(map?.naturalWidth) gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,map);
    gl.drawArrays(gl.TRIANGLES,0,3);
    return this.canvas;
  }

  disk(id:number) {
    if(!this.cache.has(id)) {
      if((id===7 || id===8) && !this.refs.has(id)){
        const img=new Image();
        this.refs.set(id,img);
        img.src='/solar-system/textures/'+(id===7?'2k_earth_daymap.jpg':'2k_moon.jpg');
        img.onload=()=>{this.cache.delete(id);this.wake();};
      }
      const source=this.draw(id,384,384);
      if(!source) return null;
      const result=document.createElement('canvas');
      result.width=result.height=384;
      result.getContext('2d')!.drawImage(source,0,0);
      this.cache.set(id,result);
    }
    return this.cache.get(id)!;
  }
  portrait(id:number,diameter:number,longitude:number,latitude:number){
    return this.draw(id,diameter,diameter,longitude,latitude);
  }
  coast(w:number,h:number,sun:number[]){ return this.draw(10,w,h,0,0,sun); }
  dispose(){
    this.gl?.deleteTexture(this.texture ?? null);
    this.gl?.deleteProgram(this.program ?? null);
    this.cache.clear();
  }
}
