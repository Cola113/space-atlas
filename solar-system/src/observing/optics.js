export const mix = (a,b,u) => a+(b-a)*u;
export const clamp = v => Math.max(0,Math.min(1,v));
export const ease = t => { const u=clamp(t); return u*u*(3-2*u); };
export const arc = (p,a,b,c) => p<1 ? mix(a,b,p) : mix(b,c,p-1);
export const lens = (p,a,b,c) => p<1 ? mix(a,b,ease(p)) : mix(b,c,ease(p-1));
export const stamp = t => new Date(t).toISOString().slice(11,19);
export const date = t => new Date(t).toISOString().slice(0,10).replaceAll('-','.');
export const center = (w,h) => w<h ? h*.405 : h<541 ? h*.438 : h*.445;

export function surface(canvas,w,h,dpr) {
  const ctx=canvas.getContext('2d',{alpha:false});
  const width=Math.round(w*dpr),height=Math.round(h*dpr);
  if (width!==canvas.width || height!==canvas.height) {canvas.width=width; canvas.height=height;}
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle='#020306';
  ctx.fillRect(0,0,w,h);
  return ctx;
}

export async function image(src, signal) {
  const photo = new Image();
  const abort=()=>photo.removeAttribute('src');
  signal.throwIfAborted();
  signal.addEventListener('abort',abort,{once:true});
  try {
    photo.decoding='async';
    photo.src=src;
    await photo.decode();
    signal.throwIfAborted();
    return photo;
  } finally { signal.removeEventListener('abort',abort); }
}

export function halo(ctx,x,y,r,color,opacity=1) {
  ctx.save();
  ctx.globalCompositeOperation='screen';
  ctx.globalAlpha*=opacity;
  const fade=ctx.createRadialGradient(x,y,0,x,y,r);
  for(const [t,a] of [[0,'ff'],[.06,'ba'],[.18,'67'],[.42,'23'],[.74,'07'],[1,'00']])
    fade.addColorStop(t,color+a);
  ctx.fillStyle=fade;
  ctx.fillRect(x-r,y-r,2*r,2*r);
  ctx.restore();
}
