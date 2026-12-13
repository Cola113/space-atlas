import { createJupiterScope } from '../experiences/jupiter-scope.js';
import { HST_START } from '../experiences/jupiter-geometry.js';
import { arc, lens, stamp } from './optics.js';

export function observation({canvas,signal,refresh}) {
  let maps=false, error=false, drawing=false, width, height;
  const scope=createJupiterScope(canvas,signal,()=>{ if(!drawing) refresh(); },failed=>{
    maps=true; error=failed; refresh();
  });
  return {
    kicker:'JUPITER  /  2015.01.24  UTC',tools:'光影对照',
    steps:['三重影','相随','云顶'],switches:['木卫一','木卫四'],
    note:'地心接收时 · 正交投影模拟 · 云图不对应当天天气',
    draw(p,i,w,h) {
      if(error) throw Error('Jovian maps');
      drawing=true;
      if (width!==w || height!==h) { width=w; height=h; scope.resize(0); }
      const t=HST_START+Math.round(arc(p,0,180000,360000));
      const closeZoom=Math.min(8.3, Math.max(5.35,w/h*5.5));
      const moon=i?'木卫四':'木卫一';
      scope.draw(t,performance.now(),{ id:i?'callisto':'io',focus:lens(p,0,1,1),
        shadow:lens(p,0,.5,i?1:.5),zoom:lens(p,.86,i?2.8:4.35,i?8.3:closeZoom) });
      drawing=false;
      return {ready:maps,reading:stamp(t),head:p<.45?'三道黑影同时过境':i&&p>1.5?'木卫四的影子':moon+'与它的投影',
        detail:p<.45?'三颗卫星挡住了阳光，影子落在木星的云带上。':i?'木卫四的影子落在云顶。从地球看，它和卫星的位置错开了。':
          p>1.5?'左边是木卫一，右边是它投在木星云层上的影子。':'木卫一的影子在右边，紧挨它的黑影其实属于木卫四。'};
    },
  };
}
