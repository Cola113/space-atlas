import { venusAt, dayNumber, dayUTC } from '../sky-lab/planets.js';
import { bodyOrientation } from '../physics/orientation.js';
import { arc, center, date, surface, ease } from './optics.js';
import { discs } from './disc.js';

export async function observation({canvas,signal}) {
  const sphere=await discs(['venus'],signal);
  const dates=[['2024-10-15','2025-01-10','2025-03-12'],['2025-05-31','2025-04-23','2025-03-30']]
    .map(series=>series.map(dayNumber));
  return {
    kicker:'VENUS  /  地球视角',tools:'轨道对照',initial:1.49,
    steps:['远处','靠近','细弧'],switches:['昏星','晨星'],
    note:'固定角比例 · 晨星段逆时播放 · 云层纹理为示意',
    draw(p,i,w,h,dpr) {
      const t=arc(p,...dates[i]),sample=venusAt(t),when=dayUTC(t);
      const {east,north,line,light,diameter,fraction}=sample;
      const axis=bodyOrientation('venus',when);
      const matrix=[axis.prime,axis.east,axis.north].flatMap(v=>[-v.dot(east),-v.dot(north),-v.dot(line)]);
      const r=diameter*Math.min(w,h)*.0129;
      const pan=ease((diameter-27)/31)*.74*r/Math.hypot(light.x,light.y);
      const c=surface(canvas,w,h,dpr);
      sphere.draw(c,'venus',w/2-light.x*pan,center(w,h)-light.y*pan,r,light.toArray(),0,matrix);
      return {reading:diameter.toFixed(1)+'″',head:(i?'晨星':'昏星')+' · 亮面 '+(fraction*100).toFixed(0)+'%',
        detail:date(when)+'　越靠近地球，金星看起来越大，朝向我们的亮面却越小。'};
    },
    dispose:sphere.dispose,
  };
}
