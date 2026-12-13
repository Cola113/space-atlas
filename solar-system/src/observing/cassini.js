import { Vector3 } from 'three';
import { loadCassiniE21, cassiniStateAt } from '../missions/cassini-e21.js';
import { createEncounter } from '../missions/cassini-scene.js';
import { toView } from '../missions/cassini-geometry.js';
import { arc, lens, center } from './optics.js';

export async function observation({canvas,signal,refresh}) {
  const data=await loadCassiniE21(signal);
  signal.throwIfAborted();
  let maps=0, width, height;
  const view=createEncounter(canvas,data,refresh,value=>{ maps=value; refresh(); },signal);
  return {
    kicker:'CASSINI  /  E-21     2015.10.28',tools:'自由飞行',
    steps:['南极','穿越','最近点'],duration:19000,
    note:'SPICE 轨迹 · 飞船放大、喷流与暗面曝光为示意',
    draw(p,_,w,h) {
      if (width!==w || height!==h) {
        width=w; height=h;
        view.resize(w,h,w/2,center(w,h));
      }
      const time=data.closestMs+Math.round(arc(p,-21000,-5100,0));
      const state=cassiniStateAt(data,time);
      const az=lens(p,.24,.52,.83), el=lens(p,-.34,-.15,-.32);
      const axis=new Vector3(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el));
      const right=new Vector3(-Math.cos(az),0,Math.sin(az));
      const up=axis.clone().cross(right);
      const range=lens(p,610,224,76)*Math.max(1,h/(1.4*w));
      const target=toView(state.position).addScaledVector(right,lens(p,.13,.06,0)*range);
      target.addScaledVector(up,lens(p,-.05,-.035,-.072)*range);
      const camera={eye:target.clone().addScaledVector(axis,range),center:target,up,
        mode:'follow',detail:true,craftScale:lens(p,.45,.41,.55)};
      const craft=view.draw(state,camera,true,true,false);
      if (maps<0 || view.craftFailed) throw Error('E-21 assets');
      return {ready:!!maps&&craft.hasModel,reading:state.altitudeKm.toFixed(1)+' km',
        head:p<.52?'南极裂缝喷出冰粒':p<1.62?'飞进土卫二的冰泉':'掠过冰面上空',
        detail:p<1.62?'卡西尼号穿过喷流，直接采集来自地下海洋的物质。':'飞船飞到最低处。高度从土卫二参考椭球表面算起。'};
    },
    dispose:view.dispose,
  };
}
