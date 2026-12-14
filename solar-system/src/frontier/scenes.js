import { random, glow, points, stars, line, sun } from './scene-kit.js';
import * as T from 'three';
import { day, atUTC, cometGeometry, conjunctions, eclipticView, moonPair, relativeToEarth } from './events.js';
import { meteors } from './meteors.js';
import { granular, turbulence } from './volumes.js';
import { cometMagnifier } from './comet-coma.js';
import { blueWorld } from './neptune-clouds.js';
import { icyBand } from './ring-frost.js';
import { lightEarth } from './flyby-earth.js';
import { AU_KM } from '../physics/definitions.js';

const tau = 2 * Math.PI;
const vec = (x,y,z) => new T.Vector3(x,y,z);
const iso = ms => new Date(ms).toISOString().slice(0,10);
function sculptures(ui) {
  const snow = ui.id === 'arrokoth', mesh = ui.mesh(ui.id);
  ui.selfShadow(mesh);
  if (snow) {
    // Strengthen only the measured variations. The masked region keeps a
    // constant albedo; its shading, like the neck shadow, follows geometry.
    mesh.material.onBeforeCompile=s=>{
      s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.rgb=max(vec3(.009),vec3(.42,.16,.091)+(diffuseColor.rgb-vec3(.42,.16,.091))*1.52);');
    };
    ui.photos('看新视野号实拍',[
      ['arrokoth.png','2019 年 1 月 1 日 · 两瓣之间有一道明亮的细颈。','NASA / Johns Hopkins APL / Southwest Research Institute']
    ]);
  } else {
    const grain=turbulence(433);
    granular(mesh,grain,.17);mesh.material.userData.ownedMap=grain;
    ui.photos('看探测器实拍',[
      ['eros.jpg','2000 年 12 月 3 日 · 中央上方的凹地叫希梅罗斯。','NEAR Shoemaker · NASA / JPL / JHUAPL · PIA03137']
    ]);
  }
  ui.scene.children.find(o=>o.isHemisphereLight).intensity=.31;
  ui.light.intensity=4.3;
  // Himeros: IAU gazetteer 2508 (planetographic 21.2 N, 282.3 W).
  // A viewing bearing, not an exact triangulated point on a nonspherical body.
  const saddle = [.20,.36,-.91];
  const front = snow ? [.04,-1,.20] : [.22,.56,-1];
  const side = snow ? [.03,-.05,1] : [.05,.1,1];
  mesh.rotation.order = 'ZYX';
  ui.duration = 27;
  ui.note(snow ? '新视野号测绘模型 · 转到背面，均匀底色代表缺少实测明暗。'
    : 'NEAR 实测外形 · 地表配色和接近镜头为示意，不是着陆轨迹。');
  const key = new T.DirectionalLight(0xf4ddcb,.75);
  key.position.set(1,-2,snow ? -2 : 2); ui.scene.add(key);
  ui.light.position.set(-2.4, snow ? -1.26 : 2.3, snow ? 2.7 : -1.59);
  return {
    buttons: snow ? ['看双瓣', '侧过来看', '靠近颈部'] : ['看全貌', '换一面', '飞近马鞍'],
    select(i) {
      ui.time = 0;
      if (i===2) {
        ui.play(false);
        ui.frame(snow ? [-.25,-1,.18] : saddle, snow ? .54 : .65, snow ? [-.22,-.09,0] : [.05,.10,-.16]);
      } else ui.frame(i===0 ? front : side,1.14);
    },
    update(t) {
      mesh.rotation.y=t*tau;
      const labels = snow
        ? ['一大一小两瓣，轻轻贴在一起。','并不是两个圆球。侧面看，较大的一瓣更扁。','两瓣交界处有一圈浅色的“围巾”。']
        : ['这块弯弯的石头，长约 34 公里。','另一面也布满凹坑，光线会显出高低。','腰间的马鞍形凹地，名叫希梅罗斯。'];
      ui.result(labels[ui.mode], '转过 ' + Math.round(t*360) + '°');
    },
  };
}

function ringWaves(ui) {
  const moon = ui.mesh('daphnis');
  moon.rotation.y = -.28;
  const field=turbulence(635);
  granular(moon,field,.19);
  moon.material.userData.ownedMap=field;
  ui.fullBleed(true,'#e3edfd');
  ui.photos('看卡西尼实拍',[
    ['daphnis.jpg','2017 年 1 月 16 日 · 缝边卷起的冰浪。','NASA / JPL-Caltech / Space Science Institute · PIA21056']
  ]);
  const rng = random(635);
  const amber = new T.Color('#bca78d');
  const pieces = [];
  const length = 84;
  const pad = 8;
  // 1 scene unit = the adopted long semi-axis (4.6 km). The gap and the
  // kilometre-scale crests are comparable; wavelengths are foreshortened.
  const edge = (x,s) => {
    const d = x*s;
    const k = T.MathUtils.smoothstep(d,-1.8,2.4) * Math.exp(-Math.max(0,d)*.035);
    const phase = d*1.21 + .18*Math.sin(d*.39);
    return [s * (21/4.6 - 1.17*k*Math.sin(phase)), .31*k*Math.sin(phase+.7)];
  };
  for (const s of [-1,1]) {
    const pos=[], color=[], idx=[];
    const n=416, columns=48;
    for (let i=0; i<=n; i++) {
      const apron=Math.max(0,pad-Math.min(i,n-i))/pad;
      const x=length*(i/n-.5)+Math.sign(i-n/2)*apron**3*290;
      const [z,h]=edge(x,s);
      for (let j=0; j<=columns; j++) {
        const r=30*(j/columns)**1.6+280*(Math.max(0,j/columns-.78)/.22)**4;
        pos.push(x,h*Math.exp(-r/2),z+s*r);
        const k=(.76+.07*Math.sin(5*r)+.085*Math.sin(18*r)+.13*Math.cos(2*r)) *
          (1+.31*Math.exp(-r*.75))*(1-.53*Math.max(0,h*3)*Math.exp(-r*.3));
        color.push(amber.r*k,amber.g*k,amber.b*k);
        if (i<n && j<columns) {
          const v=i*(columns+1)+j, w=v+columns+1;
          idx.push(v,w,w+1,v,w+1,v+1);
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(color,3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const seeds=[], cols=[];
    for (let i=0;i<39000;i++) {
      const r=26*rng()**2;
      seeds.push(rng()*length,r, (rng()-.5)*(.15+.03*Math.exp(-r)));
      const k=.22+rng()*.88;
      cols.push(k,k*.89,k*.76);
    }
    pieces.push(icyBand(ui.scene,geo,seeds,cols,s,field));
  }
  ui.light.position.set(-7,1.9,1);ui.light.intensity=5.1;
  ui.scene.children.find(o=>o.isHemisphereLight).intensity=.28;
  ui.duration = 24;
  ui.title('小卫星，掀起冰浪');
  ui.note('基勒缝宽约 42 公里 · 环粒运动、波长与光照为示意，波形没有逐帧实测。');
  return {
    buttons: ['沿缝飞行', '从上方看', '贴近环面'],
    select(i) {
      const p = [[-.155,.353,1],[.01,1,.01],[1,.085,.11]][i];
      ui.frame(p, [4.71,8.35,3.9][i]);
    },
    update(t) {
      for (const advance of pieces)advance(t);
      ui.result(['它的引力让缝边的冰粒排成一列列波浪。','两边的冰粒速度不同，波浪拖向相反的方向。','冰粒还会离开环面，隆起一公里多高。'][ui.mode], '波浪示意');
    },
  };
}

function neptuneDance(ui) {
  const dates = conjunctions(ui.vector);
  const outer = ui.mesh('thalassa',.49), inner = ui.mesh('naiad',.36);
  outer.rotation.set(.4,.5,-.3); inner.rotation.set(.15,1,.5);
  ui.tag(outer,'海卫四',24); ui.tag(inner,'海卫三',20);
  const clouds=blueWorld(ui,inner,outer);
  ui.fullBleed(true,'#b7dcff');
  ui.scene.children.find(o=>o.isHemisphereLight).intensity=.46;
  ui.light.position.set(-4,3,2);
  const trail = line(ui.scene,Array.from({length:121},()=>new T.Vector3()),0xa0ddff,.65);
  trail.frustumCulled=false;
  const grid=line(ui.scene,[vec(-9,0,0),vec(9,0,0)],0xdbe4f0,.37);
  grid.position.z=.1;
  ui.title('两次在上，两次在下');
  ui.duration=5.8;
  ui.note('跟着海卫四看 · NEP098 星历 / UTC。卫星放大约 12 倍，横线标出轨道面，海王星云层示意。');
  return {
    buttons: ['第 1 次','第 2 次','第 3 次','第 4 次'],
    select(i) {
      ui.time=.325;
      ui.frame([.306,.238,1],5.97,[0,-.56,-.9],i===0);
      const p=trail.geometry.attributes.position;
      for(let k=0;k<p.count;k++) {
        const point=moonPair(ui.vector,dates[i].ms+(k/120-.5)*6e6).local;
        p.setXYZ(k,point.x/1000,point.y/1000,point.z/1000);
      }
      p.needsUpdate=true;
    },
    update(t) {
      clouds(t);
      const encounter=dates[ui.mode], p=moonPair(ui.vector,encounter.ms+(t-.5)*6e6);
      inner.position.copy(p.local).multiplyScalar(.001);
      const side=encounter.above>0 ? '上方' : '下方';
      ui.result('交会时，海卫三从轨道面' + side + '约 ' + Math.round(Math.abs(encounter.above)).toLocaleString('en-US') + ' 公里处经过。', iso(encounter.ms));
    },
  };
}

function visitor(ui) {
  const isKamo = ui.id === 'kamo', ms0 = atUTC('2026-01-01');
  const event = Date.parse('2026-12-14T14:00:00Z');
  const rock = ui.mesh(ui.id, .066), earth = ui.mesh('earth',.086);
  const grain=turbulence(isKamo?469219:3200);
  granular(rock,grain,.23);
  rock.material.userData.ownedMap=grain;
  const illuminate=lightEarth(ui,earth,ms0,ms0+365*day);
  const star = sun(ui);
  const scale = isKamo ? 1.26 : 1.38;
  const earthAt = ms => ui.vector('earth',ms);
  const bodyAt = ms => ui.vector(ui.id,ms);
  const transform = v => eclipticView(v).multiplyScalar(1/AU_KM);
  const earthPath = line(ui.scene,Array.from({length:366},(_,i)=>transform(earthAt(ms0+i*day))),0x6ca9ed,.62);
  const track = line(ui.scene,Array.from({length:366},(_,i)=>transform(bodyAt(ms0+i*day))),0xecc397,.82);
  const local = isKamo ? line(ui.scene,Array.from({length:366},(_,i)=>relativeToEarth(bodyAt(ms0+i*day),earthAt(ms0+i*day)).multiplyScalar(4.7/AU_KM)),0xf0c48d,.85) : null;
  const earthName=ui.tag(earth,'地球',22); const rockName=ui.tag(rock,isKamo?'2016 HO₃':'法厄同',-36);
  ui.tag(star,'太阳',21);
  ui.duration=18;
  const sky = !isKamo ? meteors(ui.area,ui.refresh) : null;
  const distanceAtPeak = (bodyAt(event).distanceTo(earthAt(event))/1e8).toFixed(1);
  ui.title(isKamo ? '它到底绕着谁转？' : '流星来了，母体在哪？');
  return {
    redraw: () => !isKamo && !ui.mode && sky.active(),
    buttons: isKamo ? ['跟着地球看', '从太阳上方看'] : ['仰望流星雨','飞到太空看'],
    select(i) {
      if (sky) { sky.canvas.hidden=Boolean(i); ui.sky(!i); }
      const relative = isKamo && !i;
      earthPath.visible=track.visible=star.visible=!relative;
      if (local) local.visible=relative;
      ui.time = isKamo ? (ui.time || .245) : i ? (event-ms0)/(365*day) : 0;
      earth.scale.setScalar(relative?.285:.098);
      rock.scale.setScalar(relative?.123:.074);
      earthName.style.display=rockName.style.display=relative?'none':'';
      ui.checkpoints(relative?[['年初',0],['四月',.279],['年中',.498],['年尾',.99]]:[]);
      if (!isKamo) ui.play(!i && !matchMedia('(prefers-reduced-motion: reduce)').matches);
      ui.frame(relative?[-.48,1,.24]:[.24,1,.31],relative?1.406:scale,isKamo?[0,0,.24]:[.46,0,-.45],false);
      ui.note(isKamo ? '2026 年日心星历 · 天体放大，自转减速示意。两种视角各自缩放，保留真实轨迹方向。'
        : !i ? '轻点夜空，再划过一颗流星。银河、山景与辐射点为示意，不是实况或流量预报。'
        : '2026 年 · 轨迹取自星历，星体放大。流星来自碎屑，不是法厄同本身。');
    },
    update(t) {
      if (!isKamo && !ui.mode) {
        sky.draw(t);
        ui.result('地球穿过碎屑流，碎屑冲进大气，亮了起来。','双子座');
        return;
      }
      const ms=ms0+t*365*day, r=bodyAt(ms), e=earthAt(ms);
      const relative=isKamo && !ui.mode;
      earth.position.copy(relative ? vec(0,0,0) : transform(e));
      rock.position.copy(relative ? relativeToEarth(r,e).multiplyScalar(4.7/AU_KM) : transform(r));
      rock.rotation.y=t*tau*8;
      earth.rotation.y=t*tau*4;
      illuminate(t,null,relative?vec(-1,0,0):transform(e).negate());
      const distance = (r.distanceTo(e)/1e4);
      const label = relative ? '它看似在绕地球兜圈，两者相距约 '+Math.round(distance).toLocaleString('en-US')+' 万公里。'
        : isKamo ? '换个视角才看清，它和地球都在绕太阳公转。'
        : Math.abs(ms-event)<day ? '流星雨当晚，法厄同还在约 '+distanceAtPeak+' 亿公里外。'
        : '法厄同和地球走的是两条不同的轨道。';
      ui.result(label,iso(ms));
    },
  };
}

function comet(ui) {
  const years = [1986,2061];
  const dates = [atUTC('1986-02-09'),atUTC('2061-07-28')];
  const nucleus = ui.mesh('halley',.051);
  const star=sun(ui); ui.tag(star,'太阳',22);
  ui.tag(nucleus,'哈雷彗星',-33);
  const coma=glow(ui.scene,0xafffea,.29,.8);
  const tail = new T.Group();
  ui.scene.add(tail);
  const rng=random(1986);
  const particleSets=[];
  for (let k=0;k<2;k++) {
    const a=[],colors=[],seed=[];
    for(let i=0;i<4600;i++){
      const light=rng()*.8+.2;
      seed.push(rng(), (rng()+rng()-1), (rng()+rng()-1));
      colors.push(...(k ? [light,light*.76,light*.48] : [light*.37,light*.72,light]));
      a.push(0,0,0);
    }
    const dots=points(tail,a,colors,k?1.6:1.3,k?.41:.55);
    dots.frustumCulled=false;
    particleSets.push({dots,seed});
  }
  const orbit=line(ui.scene,Array.from({length:181},()=>new T.Vector3()),0xffdeb0,.45);
  orbit.frustumCulled=false;
  const normalize=v=>eclipticView(v).multiplyScalar(1/AU_KM);
  const inspect=cometMagnifier(ui);
  let yearIndex=0;
  ui.duration=22;
  return {
    buttons:['追着彗核飞',...years.map(y=>y + (y===1986 ? ' 年回归' : ' 年预报'))],
    select(i){
      ui.time=.38;
      if(i>0)yearIndex=i-1;
      star.visible=orbit.visible=tail.visible=coma.visible=nucleus.visible=i>0;
      ui.title(i?'彗尾总在身后吗？':'哈雷彗星的两条尾巴');
      ui.checkpoints(i?[]:[['靠近',.11],['最近太阳',.5],['离开',.91]]);
      ui.note(i?'蓝色离子尾大致背向太阳，金色尘埃尾弯曲。轨迹取自星历，彗核和尾巴放大示意。':
        '日期取自 JPL 星历。镜头跟随彗核，喷流、尘埃与离子尾的形态和颜色均为示意。');
      if(!i){
        ui.frame([-.16,.12,1],1.145,[ui.aspect<1?.22:.50,.103,0],false);
        return;
      }
      ui.light.intensity=3.8;
      ui.frame([-.1,1,.24],1.56,[0,0,0],false);
      const pos=orbit.geometry.attributes.position;
      for(let j=0;j<=180;j++){
        const p=normalize(cometGeometry(ui.vector,dates[yearIndex]+(j-90)*day).r);
        pos.setXYZ(j,p.x,p.y,p.z);
      }
      pos.needsUpdate=true;
    },
    update(t){
      const ms=dates[yearIndex]+(t-.5)*126*day;
      const {r,outbound,backwards,distanceAU,departing}=cometGeometry(ui.vector,ms);
      inspect(ui.mode===0?2:0,t,distanceAU);
      if(!ui.mode){
        ui.result('蓝色的离子尾较直，金色的尘埃尾弯向一侧。',iso(ms));
        return;
      }
      nucleus.position.copy(normalize(r)); nucleus.rotation.z=t*tau*8;
      coma.position.copy(nucleus.position); tail.position.copy(nucleus.position);
      ui.light.position.copy(nucleus.position).negate().normalize();
      const radial=eclipticView(outbound), transverse=eclipticView(backwards), up=vec().crossVectors(radial,transverse);
      const length=.49/Math.max(.38,distanceAU**1.5);
      for(let k=0;k<2;k++){
        const {dots,seed}=particleSets[k], buffer=dots.geometry.attributes.position;
        for(let j=0;j<seed.length;j+=3){
          const f=(seed[j]+t*8)%1, q=f*f;
          const d=q*length*(k?.77:1), w=(.005+q*(k?.15:.049));
          const a=seed[j+1]*w+(k?.34*length*q*q:0), b=seed[j+2]*w;
          buffer.setXYZ(j/3,d*radial.x+a*transverse.x+b*up.x,d*radial.y+a*transverse.y+b*up.y,d*radial.z+a*transverse.z+b*up.z);
        }
        buffer.needsUpdate=true;
      }
      ui.result((departing?'正在远离太阳，尾巴也会朝前。':'正在靠近太阳，彗尾逐渐舒展开。'),iso(ms));
    },
  };
}

export function buildScene(ui) {
  stars(ui.scene);
  if (ui.encounter) return ui.encounter(ui);
  switch(ui.id) {
    case 'daphnis': return ringWaves(ui);
    case 'arrokoth': case 'eros': return sculptures(ui);
    case 'naiad': case 'thalassa': return neptuneDance(ui);
    case 'kamo': case 'phaethon': return visitor(ui);
    case 'halley': return comet(ui);
    default: throw new RangeError('No close view for ' + ui.id);
  }
}
