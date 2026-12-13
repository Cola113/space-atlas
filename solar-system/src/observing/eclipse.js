import { eclipseAt, localSky } from '../eclipse-2027/local-sky.js';
import { createSkyRenderer } from '../eclipse-2027/sky-render.js';
import { initialIndex, samples } from '../eclipse-2027/model.js';
import { center, ease, lens, stamp } from './optics.js';

export function observation({canvas,refresh}) {
  const sites=[initialIndex,...['08:40','11:40'].map(t=>samples.findIndex(s=>s.time===t))].map(i=>eclipseAt(i));
  const renderer=createSkyRenderer(canvas,document.createElement('canvas'),refresh);
  const regions=['北非','大西洋','印度洋'];
  return {
    kicker:'TOTALITY  /  2027.08.02  UTC',tools:'影带地图',
    steps:['偏食','食甚','生光'],switches:regions,duration:21000,
    note:'NASA 2024 实拍纹理 · 2027 遮挡模拟 · 请勿裸眼直视太阳',
    draw(p,i,w,h) {
      const position=p<.75 ? 217+(400-217)*p/.75 : p<1 ? 400+(p-.75)*400
        : p<1.62 ? 500+(p-1)*100/.62 : 600+(p-1.62)*9/.38;
      const sky=localSky(sites[i],position);
      const r=lens(p,.167,.283,.66)*Math.min(w,h);
      // Approach the emergent arc only after mid-totality. A station's
      // contact position is determined by its own topocentric lunar limb.
      const offset=r*.77*ease((p-1.26)/.74);
      renderer.draw(sky,{r,x:w/2+offset*Math.cos(sky.angle),y:center(w,h)+offset*Math.sin(sky.angle)});
      if(canvas.dataset.plates==='fallback') throw Error('Eclipse plates');
      const total=sky.phase==='total';
      return {ready:canvas.dataset.plates==='ready',reading:stamp(sky.time),
        head:regions[i]+' · '+(total?'日冕显现':sky.phase==='cover'?'月球移入':'第一缕阳光'),
        detail:total?'月球遮住了整个日面，留下向外延伸的日冕。':
          sky.phase==='cover'?'黑色的月面正在遮住太阳，亮弧越来越窄。':'全食刚结束，阳光从月球边缘的一小段透出来。'};
    },
    dispose:renderer.dispose,
  };
}
