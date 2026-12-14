// A schematic zenith-facing view. All streaks extrapolate back toward the same
// small patch of sky, not toward the instantaneous direction of Phaethon.
export function meteors(area,refresh) {
  const canvas = document.createElement('canvas');
  canvas.className = 'wl-meteors';
  canvas.setAttribute('aria-label', '双子座流星雨示意，轻点夜空发出流星');
  const ctx = canvas.getContext('2d');
  const backdrop = document.createElement('canvas');
  const bg = backdrop.getContext('2d');
  area.append(canvas);
  let seed = 3200;
  const rng = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const trails = Array.from({length:62}, () => [rng(), rng()*Math.PI*2, rng(), rng()]);
  let w=0,h=0,r=0,cx=0,cy=0;
  const galaxy=new Image();
  galaxy.onload=()=>{if(canvas.isConnected){w=0;refresh();}};
  // Reuse the atlas' acknowledged artistic Milky Way, not a sky survey.
  galaxy.src='/solar-system/sky/milky-way-2k.webp';
  function background() {
    seed=2026;
    const ratio=Math.min(window.devicePixelRatio||1,2);
    w=area.clientWidth; h=area.clientHeight;
    r=Math.min(w,h); cx=w*.53; cy=h*.345;
    canvas.width=backdrop.width=Math.round(w*ratio);
    canvas.height=backdrop.height=Math.round(h*ratio);
    ctx.scale(ratio,ratio); bg.scale(ratio,ratio);
    const sky=bg.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#030913'); sky.addColorStop(.6,'#122341');
    sky.addColorStop(.82,'#294564'); sky.addColorStop(1,'#aa7161');
    bg.fillStyle=sky; bg.fillRect(0,0,w,h);
    if(galaxy.naturalWidth){
      bg.save();
      bg.globalCompositeOperation='screen';
      bg.translate(w*.52,h*.396);
      bg.rotate(-.36);
      bg.globalAlpha=.42;
      const span=Math.max(w*1.36,h*2.2);
      bg.drawImage(galaxy,-span*.5,-span*.25,span,span*.5);
      bg.restore();
    }
    for(let k=0;k<(galaxy.naturalWidth?34:165);k++) {
      const x=rng()*w,y=h*(.75-.56*x/w+(rng()-.5)*.34),s=rng()*r*.31;
      const haze=bg.createRadialGradient(x,y,0,x,y,s);
      haze.addColorStop(0, k%3?'#91aef60d':'#d7b8ef17'); haze.addColorStop(1,'#7d86c600');
      bg.fillStyle=haze; bg.fillRect(x-s,y-s,2*s,2*s);
    }
    for(let i=0;i<Math.max(830,w*h/158);i++) {
      const x=rng()*w, y=rng()*h*.93;
      const luminance = rng()**4;
      bg.fillStyle = 'rgba(210,226,255,'+(.16+luminance*.8)+')';
      bg.beginPath();bg.arc(x,y,.23+luminance*.73,0,Math.PI*2);bg.fill();
      if(luminance>.963) {
        const halo=bg.createRadialGradient(x,y,0,x,y,5);
        halo.addColorStop(0,'#c6edff79');halo.addColorStop(1,'#71aeff00');
        bg.fillStyle=halo;bg.fillRect(x-5,y-5,10,10);
      }
    }
    const halo=bg.createRadialGradient(cx,cy,0,cx,cy,r*.21);
    halo.addColorStop(0,'#9bd4ff42');halo.addColorStop(1,'#9bd4ff00');
    bg.fillStyle=halo;bg.fillRect(0,0,w,h);
    for(const [dx,dy,color] of [[.038,-.041,'#d6f1ff'],[.108,.044,'#ffdeab']]) {
      const x=cx+r*dx, y=cy+r*dy;
      bg.fillStyle=color; bg.shadowBlur=12; bg.shadowColor=color;
      bg.beginPath(); bg.arc(x,y,1.95,0,Math.PI*2); bg.fill(); bg.shadowBlur=0;
    }
    bg.font='13px system-ui,sans-serif'; bg.fillStyle='#cde6ff';
    bg.fillText('双子座方向',cx-r*.06-64,cy+4);
    for(let layer=0;layer<4;layer++) {
      bg.fillStyle=['#222f43','#122037','#0b1425','#050b14'][layer];
      bg.beginPath(); bg.moveTo(0,h);
      for(let x=0;x<=w+2;x+=2) {
        const f=x/w, y=h*(.83+layer*.044-.038*Math.sin(14*f+layer*1.2)-.018*Math.sin(35*f+layer)-rng()*.012);
        bg.lineTo(x,y);
      }
      bg.lineTo(w,h); bg.closePath(); bg.fill();
    }
    bg.fillStyle='#060c16';
    for(let n=0;n<w/2;n++) {
      const x=rng()*w,y=h*(.98-.061*Math.cos(3*x/w)),s=(.15+rng()**4)*h*.077;
      for(let j=0;j<6;j++) {
        const top=y-s*(1-j*.142),dx=s*(.055+j*.023);
        bg.beginPath();bg.moveTo(x,top);bg.lineTo(x-dx,top+.34*s);bg.lineTo(x+dx,top+.34*s);bg.fill();
      }
    }
  }
  function streak(x,y,a,len,lum) {
    const x0=x-Math.cos(a)*len,y0=y-Math.sin(a)*len;
    const paint=ctx.createLinearGradient(x0,y0,x,y);
    paint.addColorStop(0,'#6cbaff00'); paint.addColorStop(.78,'#adf5ffac'); paint.addColorStop(1,'#fffff4');
    ctx.globalAlpha=lum; ctx.beginPath(); ctx.moveTo(x0,y0); ctx.lineTo(x,y);
    ctx.strokeStyle=paint; ctx.lineWidth=1.8; ctx.shadowBlur=7; ctx.shadowColor='#70d4ff'; ctx.stroke();
    ctx.lineWidth=.7; ctx.stroke(); ctx.shadowBlur=0;
    const halo=ctx.createRadialGradient(x,y,0,x,y,8);
    halo.addColorStop(0,'#fff9d7');halo.addColorStop(.21,'#a1f3ffb6');halo.addColorStop(1,'#7099ff00');
    ctx.fillStyle=halo;ctx.fillRect(x-8,y-8,16,16);ctx.globalAlpha=1;
  }
  const flashes=[];
  canvas.addEventListener('pointerdown',e=>{
    const rect=canvas.getBoundingClientRect();
    const x=e.clientX-rect.left,y=e.clientY-rect.top;
    flashes.push({x,y,a:Math.atan2(y-cy,x-cx),start:performance.now()});
    if(flashes.length>16)flashes.shift();
  });
  return { canvas, active: () => flashes.length > 0, draw(t) {
    if(w!==area.clientWidth||h!==area.clientHeight)background();
    ctx.drawImage(backdrop,0,0,w,h);
    for(const [start,a,depth,brightness] of trails) {
      const age=((start+t)%1)*18;
      if(age>1.38)continue;
      const d=r*(.083+.35*depth+age*.22);
      const x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d;
      if(y>h*.81)continue;
      streak(x,y,a,r*(.04+.18*brightness)*Math.min(1,age*3),Math.sin(age/1.38*Math.PI)*(.52+.48*brightness));
    }
    for (let i=flashes.length-1;i>=0;i--) {
      const {x,y,a,start}=flashes[i], q=(performance.now()-start)/880;
      if (q>1) { flashes.splice(i,1); continue; }
      streak(x+r*.24*q*Math.cos(a),y+r*.24*q*Math.sin(a),a,r*.24,Math.sin(q*Math.PI));
    }
  }};
}
