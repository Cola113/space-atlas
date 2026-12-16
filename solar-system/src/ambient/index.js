import { createDustArcs } from './dust-arcs.js';
import { createEclipses } from './eclipses.js';
import { createMeteors } from './meteors.js';
import { createOccultation } from './occultation.js';
import { createWake } from './ring-wake.js';
import { createComets } from './comets.js';

// Shared visibility, direction and clock. No secondary renderer, modal, date
// changes or forced camera targets. Effects attach directly to the existing
// scene graph and are disposed by the orbit renderer's normal traversal.
export function createAmbientEvents(objects,sky,boundsOf) {
  const eclipses=createEclipses(objects);
  const meteors=createMeteors(objects.get('earth'));
  const comets=createComets(objects);
  const occultation=createOccultation(objects.get('saturn'),sky);
  const wake=createWake(objects.get('saturn'),objects.get('daphnis'));
  const dustArcs=createDustArcs(objects);
  const cache=new Map();
  let label='';
  const ctx={
    time:0,ringTime:0,
    bounds(body) {
      if(!cache.has(body.id))cache.set(body.id,boundsOf(body,this.camera));
      return cache.get(body.id);
    },
    seen(body,minPixels){
      if(!body?.physicalAvailable || !body.root.visible)return false;
      const {x,y,radius,depth}=this.bounds(body);
      return depth>body.radius&&radius>=minPixels&&x+radius>0&&y+radius>0&&x-radius<this.width&&y-radius<this.height;
    }
  };
  return {
    update({state,camera,frame,width,height,mobile,moving,dt,observed}) {
      cache.clear();
      const enabled=state.dynamics;
      const step=enabled&&moving?dt*state.activityRate:0;
      Object.assign(ctx,{enabled,observed,width,height,mobile,selected:state.selected,
        date:state.date,camera,frame,rotation:sky.equatorialFrame,step,time:ctx.time+step,
        ringTime:ctx.ringTime+step*(state.direction===-1?-1:1)});
      const eclipse=eclipses.update(ctx);
      const meteor=meteors.update(ctx);
      const comet=comets.update(ctx);
      const wave=wake.update(ctx);
      const star=occultation.update(ctx);
      const dust=dustArcs(ctx);
      label=eclipse||meteor||comet||wave||dust||star;
    },
    get label(){return label},
    snapshot:()=>({eclipses:eclipses.snapshot(),meteors:meteors.snapshot(),comets:comets.snapshot(),wake:wake.snapshot(),stars:occultation.snapshot(),label})
  };
}
