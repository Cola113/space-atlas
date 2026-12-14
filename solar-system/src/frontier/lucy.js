import * as T from 'three';
import { line } from './scene-kit.js';
import { granular, turbulence } from './volumes.js';
import { physicalDefinitions } from '../physics/definitions.js';

const orbit = physicalDefinitions.bodies.selam.orbit;
const distance = orbit.a.value;
const periodHours = orbit.periodDays * 24;
const turn = Math.PI * 2;

export function buildEncounter(ui) {
  // The camera sweep illustrates the changing line of sight, not motion of
  // the two lobes relative to each other. Only the third view advances an orbit.
  const moon = ui.mesh('selam'), rock = ui.mesh('dinkinesh');
  const field=turbulence(152830), localSun=new T.Vector3(), inverse=new T.Quaternion();
  granular(moon,field,.26,localSun);
  granular(rock,field,.32);
  moon.material.userData.ownedMap=field;
  moon.onBeforeRender=()=>{
    localSun.copy(ui.light.position).normalize().applyQuaternion(moon.getWorldQuaternion(inverse).invert());
  };
  const path = line(ui.scene, Array.from({length:181}, (_,i) =>
    new T.Vector3(distance*Math.cos(turn*i/180),0,distance*Math.sin(turn*i/180))),0xb7d9ff,.33);
  const moonTag = ui.tag(moon,'塞拉姆',24);
  const primaryTag = ui.tag(rock,'丁基内什',38);
  const rim = new T.DirectionalLight(0xacdcff,.79);
  rim.position.set(2,1,-2); ui.scene.add(rim);
  ui.light.position.set(-3.8,2.3,1.16);ui.light.intensity=5.4;
  ui.scene.children.find(o=>o.isHemisphereLight).intensity=.49;
  ui.photos('看露西号实拍',[
    ['selam-first.png','刚飞近：右下角是塞拉姆，另一瓣藏在后面。','NASA/Goddard/SwRI/Johns Hopkins APL/NOIRLab'],
    ['selam-6min.png','约 6 分钟后：右侧两瓣都露了出来。','NASA/Goddard/SwRI/Johns Hopkins APL'],
  ]);
  let first = true;
  return {
    once:true,
    buttons:['刚飞近','6 分钟后','绕行一圈'],
    select(i) {
      const pair=i===2;
      rock.visible=path.visible=pair;
      moonTag.style.display=primaryTag.style.display=pair?'':'none';
      ui.title(pair?'它们怎样一起转？':'塞拉姆的另一瓣在哪儿？');
      ui.note(pair?'绕行约 52.67 小时，中心间距约 3.11 公里。圆轨道和相位示意。'
        :'参考露西号两次拍摄的视角。形状按两瓣尺度重建，颈部实际轮廓未知。');
      ui.checkpoints(pair?[['出发',0],['四分之一',.25],['半圈',.5],['一圈',1]]:[]);
      ui.duration=pair?20:10.5;
      ui.time=i===1?1:0;
      if (!first) ui.play(i!==1 && !matchMedia('(prefers-reduced-motion: reduce)').matches);
      first=false;
      moon.scale.setScalar(pair?.228:1);
      rock.scale.setScalar(.422);
      if(pair)ui.frame([.096,.29,1],3.865,[0,0,0],false);
      else ui.frame([0,.07,1],1.13,[0,0,0],false);
    },
    update(t) {
      if(ui.mode===2){
        moon.position.set(distance*Math.cos(t*turn),0,distance*Math.sin(t*turn));
        moon.rotation.set(0,-t*turn,0);
        rock.rotation.set(.06,-t*turn*periodHours/3.7387,-.21);
        ui.result('塞拉姆绕一圈，丁基内什自己已经转了约 14 圈。',(t*periodHours).toFixed(1)+' 小时');
        return;
      }
      moon.position.set(0,0,0);
      const f=T.MathUtils.smootherstep(t,.05,.96);
      moon.rotation.set(.02,(1-f)*1.54,-.128,'ZYX');
      const facing=new T.Vector3(1,0,0).applyQuaternion(moon.quaternion);
      const overlap=Math.abs(facing.dot(ui.camera.position.clone().normalize()));
      ui.result(overlap>.957?'现在只看到一瓣。拖一拖，看看背后。'
        :overlap>.62?'后面那一瓣正露出来。':'两瓣连在一起，合成一颗卫星。',
        t<.01?'刚飞近':'约 '+(t*6).toFixed(1)+' 分钟');
    }
  };
}
