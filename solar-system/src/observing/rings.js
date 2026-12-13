import { createRingView } from '../missions/rings-view.js';
import { readStar } from '../missions/rings-experiment.js';
import { lens, center } from './optics.js';

export function observation({canvas,signal,refresh}) {
  const view=createRingView(canvas,refresh,signal);
  if (!view) throw Error('WebGL 2');
  return {
    kicker:'SATURN  /  环面掩星',tools:'透光曲线',
    steps:['B 环','卡西尼缝','恩克缝'],switches:['仰角 18°','仰角 7°','仰角 32°'],
    note:'卡西尼光深剖面 · 背景星、视角和曝光为模拟',
    draw(p,i,w,h,dpr) {
      const elevation=[18,7,32][i];
      const point=readStar(lens(p,106055,119000,133600),elevation);
      const scale=Math.min(w,h)/Math.exp(lens(p,Math.log(216000),Math.log(89000),Math.log(6800)));
      const axis={startX:w*lens(p,.77,.59,.5),yAt:()=>center(w,h),scale,slope:lens(p,-.22,-.34,-.46)};
      if(!view.draw({left:point.radius,elevation,emitter:point.transmission},axis,w,h,dpr)) throw Error('Ring view');
      return {ready:view.hasMap(),head:point.name+' · 透光 '+(point.transmission*100).toFixed(1)+'%',
        detail:(point.transmission<.01?'这段环几乎挡住了全部星光，向右拖动寻找缝隙。':'亮点是从环后透过来的星光。')+'仰角 '+elevation+'°。',reading:point.radius+' km'};
    },
    dispose:view.dispose,
  };
}
