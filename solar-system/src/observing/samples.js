import { samples } from '../mars-samples/mission.js';
import { frame, portraits } from '../mars-samples/frames.js';
import { assetRoot } from '../mars-samples/map.js';
import { center, ease, image, mix, surface } from './optics.js';

export async function observation({canvas,signal}) {
  const tubes=[4,6,3].map(n=>samples[n-1]);
  const files=['depot',...tubes.flatMap(s=>['watson-'+s.number,'cache-'+s.number])];
  const photos=await Promise.all(files.map(name=>image(assetRoot+name+'.webp',signal)));
  return {
    kicker:'PERSEVERANCE  /  THREE FORKS',tools:'十支样管',
    initial:0,steps:['河口','落管','管内'],switches:['空气','岩芯','沙粒'],duration:12500,
    note:'NASA / JPL-Caltech · 实拍剪辑 · 竖屏旋转落管影像',
    draw(p,i,w,h,dpr) {
      const tube=tubes[i],part=portraits[tube.name],c=surface(canvas,w,h,dpr);
      const stage=Math.round(p), cy=center(w,h);
      function expose(stage,alpha) {
        c.save();
        c.globalAlpha=alpha;
        const plate=photos[stage===0?0:2*i+stage];
        // The panorama is in registered Mastcam-Z image coordinates. Cut to
        // WATSON and CacheCam as distinct photographs, never interpolate poses.
        if(stage===0) {
          const u=(part.x-frame.left)/frame.width, v=(part.y-frame.top)/frame.height;
          const zoom=ease(p*2), k=Math.max(w/plate.width,h/plate.height)*mix(1,2.6,zoom);
          const x=Math.min(0,Math.max(w-plate.width*k,w/2-mix(.52,u,zoom)*plate.width*k));
          const y=Math.min(0,Math.max(h-plate.height*k,cy-mix(.29,v,zoom)*plate.height*k));
          c.drawImage(plate,x,y,plate.width*k,plate.height*k);
        } else {
          c.translate(w/2,cy);
          if (stage===1) {
            // Turn the original rectangular print in a portrait viewport to
            // keep both ends of the sample tube in the frame.
            if(w<h) c.rotate(Math.PI/2);
            const k=Math.max(Math.max(w,h)/plate.width,Math.min(w,h)/plate.height)*(1+.074*ease(p-.5));
            c.drawImage(plate,-plate.width*k/2,-plate.height*k/2,plate.width*k,plate.height*k);
          } else {
            const k=Math.min(w*1.38,h*1.12)*(.9+.22*ease((p-1.5)*2));
            c.beginPath();c.arc(0,0,k*.49,0,2*Math.PI);c.clip();
            c.drawImage(plate,-k/2,-k/2,k,k);
            const edge=c.createRadialGradient(0,0,k*.30,0,0,k*.49);
            edge.addColorStop(0,'#01020400');edge.addColorStop(.79,'#01020486');edge.addColorStop(1,'#010204ff');
            c.fillStyle=edge;c.fillRect(-k/2,-k/2,k,k);
          }
        }
        c.restore();
      }
      const first=Math.floor(p),blend=ease((p-first-.436)/.128);
      if(blend<1) expose(first,1);
      if(blend>0) {
        if(first===1) {c.fillStyle='rgba(1,2,4,'+blend+')';c.fillRect(0,0,w,h);}
        expose(first+1,blend);
      }
      const shade=c.createRadialGradient(w*.5,cy,.1*Math.min(w,h),w*.5,cy,Math.hypot(w,h)*.54);
      shade.addColorStop(0,'#11080200');shade.addColorStop(.65,'#160c0429');shade.addColorStop(1,'#020305c9');
      c.fillStyle=shade;c.fillRect(0,0,w,h);

      return {reading:'SOL '+tube.sol,head:['三岔口 · '+tube.name,tube.name+' 落地',part.title][stage],
        detail:['沿着车辙看向远处，十支密封管分散在这里。拖动画面，靠近其中一支。',
          '毅力号用腕部相机检查落地的样管。再往前拖，看封管前装了什么。',
          ['金色圆面是管底。钻取的岩石碎了，管里只收到了空气。','这一次，毅力号成功采到一整段火星岩芯。','放大管口，能看到风吹来的沙粒和细碎石屑。'][i]][stage]};
    },
  };
}
