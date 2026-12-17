import './viewer.css';
import { copyObservationLink, observationURL } from '../../../platform/share-state.ts';

const glyph = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.65" aria-hidden="true"><path d="'+path+'"/></svg>';
const play = glyph('M7 4L20 12L7 20Z'), pause = glyph('M8 5V19M16 5V19');
const shareGlyph = glyph('M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71');
const clamp = n => Math.min(2, Math.max(0, n));
const smooth = t => t*t*(3-2*t);

// The seek coordinate is a shot index, not a fraction of an orbit. Each
// observation defines its own mapping to a time, location and camera.
export function observe({ id, title, fromMoment, signal, onClose, create, openTools, initialPosition, initialChoice }) {
  const control = new AbortController();
  const local = control.signal;
  const dialog = document.createElement('dialog');
  dialog.id = 'atlas-observation';
  dialog.dataset.scene = id;
  dialog.setAttribute('aria-labelledby', 'ob-title');
  dialog.innerHTML = `
    <canvas class="ob-screen" role="img" aria-description="左右拖动观测进度，轻点切换下一段镜头"></canvas>
    <div class="ob-mask"></div>
    <button class="ob-reset" type="button" hidden title="拖动旋转，滚轮缩放，点击复位">复位视角</button>
    <header class="ob-top">
      <button class="ob-exit" type="button" aria-label="${fromMoment ? '返回推荐奇观' : '返回实验室'}">${glyph('M19 12H5M12 5L5 12L12 19')}</button>
      <div><small></small><h2 id="ob-title"></h2></div>
      <button class="ob-tools" type="button" title="打开独立实验台，返回时保留当前镜头">${glyph('M3 5H21V19H3ZM12 5V19')}<span>对照</span></button>
      <button class="ob-share" type="button" title="复制当前观测链接" aria-label="复制观测链接">${shareGlyph}<span>分享</span></button>
      <button class="ob-clean" type="button" title="隐藏界面 (H)，点画面恢复" aria-label="隐藏界面" aria-pressed="false">${glyph('M3 9V4H9M15 4H21V9M21 15V20H15M9 20H3V15')}</button>
    </header>
    <div class="ob-status" role="status">载入观测画面…</div>
    <footer class="ob-footer">
      <div class="ob-reading"><div><b></b><span></span></div><button type="button" class="ob-switch" hidden></button></div>
      <div class="ob-deck">
        <button type="button" class="ob-play" aria-label="播放镜头">${play}</button>
        <div class="ob-shots" role="group" aria-label="镜头"></div>
        <input type="range" min="0" max="2000" step="1" value="1000" aria-label="拖动观测过程">
        <output></output>
      </div>
      <div class="ob-credit"></div>
    </footer>`;
  const $ = selector => dialog.querySelector(selector);
  const screen = $('.ob-screen'), status = $('.ob-status'), playButton = $('.ob-play');
  const timeline = $('input'), change = $('.ob-switch');
  const listen = (el,type,fn) => el.addEventListener(type,fn,{signal:local});
  const smallMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const write = (el,text) => { if (el.textContent !== text) el.textContent = text; };
  let shot, value = 1, choice = 0, previous, moving, raf, pointer, panel, clean = false;
  let failed = false, dirty = true, started = false;
  const presets = [];
  const resize = new ResizeObserver(refresh);
  function dispose() {
    if (local.aborted) return;
    control.abort();
    resize.disconnect();
    cancelAnimationFrame(raf);
    panel?.abort();
    shot?.dispose?.();
    dialog.close();
    dialog.remove();
  }
  function back() { if (!local.aborted) { dispose(); onClose(); } }
  function refresh() {
    dirty = true;
    if (!local.aborted && !raf && !panel && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function stop() {
    moving = null;
    previous = null;
    if (playButton.getAttribute('aria-pressed') !== 'false') {
      playButton.setAttribute('aria-pressed','false');
      playButton.setAttribute('aria-label','播放镜头');
      playButton.innerHTML = play;
    }
  }
  function fail(error) {
    if (local.aborted) return;
    console.warn('Observation unavailable', id, error);
    failed = true;
    stop();
    dialog.dataset.ready = 'error';
    $('.ob-footer').hidden = true;
    if (clean) hideUI(false);
    status.hidden = false;
    status.textContent = '观测画面暂不可用，可打开右上方的实验台';
    $('.ob-tools span').textContent = '实验台';
  }
  function frame(now) {
    raf = 0;
    if (!shot || failed || local.aborted || panel || document.hidden) return;
    if (moving) {
      moving.elapsed += previous == null ? 0 : Math.min(now - previous, 120);
      previous = now;
      const t = Math.min(1, moving.elapsed / moving.duration);
      const u = moving.tour ? t : smooth(t);
      value = moving.from + (moving.to - moving.from)*u;
      if (t === 1) stop();
      dirty = true;
    }
    if (dirty) {
      dirty = false;
      try {
        const w = screen.clientWidth, h = screen.clientHeight;
        if (!w || !h) return;
        const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(4000000/(w*h)));
        const info = shot.draw(value, choice, w, h, dpr);
        if (!info) return;
        status.hidden = info.ready !== false;
        dialog.dataset.ready = String(status.hidden);
        dialog.dataset.position = String(Math.round(value * 1000));
        dialog.dataset.choice = String(choice);
        const current = Math.round(value);
        presets.forEach((btn, i) => btn.setAttribute('aria-pressed',String(i === current)));
        timeline.value = dialog.dataset.position;
        timeline.style.setProperty('--run', value*50+'%');
        timeline.setAttribute('aria-valuetext', info.reading + '，' + info.detail);
        screen.setAttribute('aria-label', info.head + '，' + info.detail);
        write($('.ob-reading b'),info.head);
        write($('.ob-reading span'),info.detail);
        write($('output'),info.reading);
        write($('.ob-credit'),info.note ?? shot.note);
        if (shot.switches) {
          const next=shot.switches[(choice+1)%shot.switches.length];
          write(change,'切换至 '+next);
          change.setAttribute('aria-label','当前'+shot.switches[choice]+'，切换至'+next);
        }
      } catch (e) { fail(e); }
    }
    if (moving) refresh();
  }
  function seek(target, animate = false) {
    if (!shot || failed) return;
    stop();
    started = true;
    target = clamp(target);
    if (animate && !smallMotion.matches && Math.abs(target-value) > .025) {
      moving = {from:value,to:target,duration:520+440*Math.abs(target-value),elapsed:0};
    } else value = target;
    refresh();
  }
  function toggle() {
    if (!shot || failed) return;
    if (moving?.tour) { stop(); refresh(); return; }
    if (moving) stop();
    if (value >= 1.999 || !started) value = 0;
    started = true;
    moving = {from:value,to:2,duration:(shot.duration ?? 16000)*(1-value/2),elapsed:0,tour:true};
    playButton.setAttribute('aria-pressed','true');
    playButton.setAttribute('aria-label','暂停');
    playButton.innerHTML = pause;
    refresh();
  }
  function hideUI(next) {
    clean = next;
    if (shot?.rotate) refresh();
    dialog.toggleAttribute('data-clean',clean);
    $('.ob-clean').setAttribute('aria-pressed',String(clean));
    $('.ob-clean').setAttribute('aria-label',clean ? '显示界面' : '隐藏界面');
    $('.ob-footer').inert = clean;
    $('.ob-top').inert = clean;
    if (clean) dialog.focus({preventScroll:true});
    else $('.ob-clean').focus({preventScroll:true});
  }

  // The instrument runs on its own established clock. The camera underneath
  // stays paused at exactly the selected shot and releases no input to orbit.
  async function instruments() {
    if (panel || local.aborted) return;
    stop();
    const visit = new AbortController();
    panel = visit;
    pointer = null;
    dialog.close();
    dialog.hidden = true;
    const restore = () => {
      if (local.aborted || panel !== visit) return;
      panel = null;
      visit.abort();
      dialog.hidden = false;
      dialog.showModal();
      $('.ob-tools').focus({preventScroll:true});
      refresh();
    };
    try {
      const next = await openTools(restore,visit.signal);
      if (visit.signal.aborted) next?.dispose?.();
      else visit.signal.addEventListener('abort',()=>next?.dispose?.(),{once:true});
    } catch (error) {
      restore();
      console.error(error);
    }
  }
  listen(signal,'abort',dispose);
  listen(dialog,'cancel',e=>{e.preventDefault(); if (clean) hideUI(false); else back();});
  listen(dialog,'keydown',e=>{
    e.stopPropagation();
    if (e.key === 'Escape' && clean) {e.preventDefault(); hideUI(false); return;}
    if (e.key === 'Escape') return;
    if (e.key.toLowerCase() === 'h') { e.preventDefault(); hideUI(!clean); }
    else if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
    else if (['ArrowRight','ArrowLeft'].includes(e.key)) {
      e.preventDefault(); seek(value + (e.key === 'ArrowRight' ? 1 : -1)*(e.shiftKey ? .001 : .02));
    }
  });
  listen($('.ob-exit'),'click',back);
  listen($('.ob-clean'),'click',()=>hideUI(!clean));
  listen($('.ob-tools'),'click',instruments);
  let shareTimer = 0;
  listen($('.ob-share'),'click',async()=>{
    const link = observationURL(location.origin, { kind: 'lab', lab: id, position: value, choice });
    if (await copyObservationLink(link) && !local.aborted) {
      const label = $('.ob-share span');
      const prev = label.textContent;
      label.textContent = '已复制';
      clearTimeout(shareTimer);
      shareTimer = setTimeout(() => { if (!local.aborted) label.textContent = prev; }, 2200);
    }
  });
  listen(playButton,'click',toggle);
  listen(change,'click',()=>{
    stop();
    choice = (choice+1)%shot.switches.length;
    refresh();
  });
  listen(timeline,'input',()=>seek(timeline.valueAsNumber/1000));
  listen($('.ob-reset'),'click',()=>shot?.reset?.());
  listen(screen,'wheel',e=>{
    if (!shot?.zoom) return;
    e.preventDefault();
    shot.zoom(e.deltaY);
  });
  listen(screen,'pointerdown',e=>{
    if (!e.isPrimary || e.button!==0) return;
    stop();
    pointer = {id:e.pointerId,x:e.clientX,y:e.clientY,from:value,moved:false};
    screen.setPointerCapture(e.pointerId);
  });
  listen(screen,'pointermove',e=>{
    if (e.pointerId!==pointer?.id) return;
    const dx = e.clientX-pointer.x;
    if (Math.hypot(dx,e.clientY-pointer.y)<5 && !pointer.moved) return;
    if (shot?.rotate) {
      pointer.moved=true;
      shot.rotate(dx,e.clientY-pointer.y);
      pointer.x=e.clientX;
      pointer.y=e.clientY;
      return;
    }
    pointer.moved = true;
    seek(pointer.from + 2.45*dx/screen.clientWidth);
  });
  listen(screen,'pointerup',e=>{
    if (e.pointerId!==pointer?.id) return;
    if (!pointer.moved && Math.abs(e.clientY-pointer.y)<8) {
      if (clean) hideUI(false);
      else seek(value>1.95 ? 0 : Math.floor(value+.05)+1,true);
    }
    pointer = null;
  });
  listen(screen,'lostpointercapture',()=>{pointer=null;});
  listen(screen,'webglcontextlost',fail);
  listen(screen,'pointercancel',()=>{pointer=null;});
  listen(document,'visibilitychange',()=>{stop();refresh();});
  listen(smallMotion,'change',()=>{if(moving && !moving.tour) seek(moving.to);});
  $('.ob-top h2').textContent = title;
  dialog.tabIndex = -1;
  document.body.append(dialog);
  dialog.showModal();
  resize.observe(screen);
  Promise.resolve().then(()=>{
    local.throwIfAborted();
    return create({canvas:screen,signal:local,refresh});
  }).then(scene=>{
    if (local.aborted) {scene.dispose?.();return;}
    shot = scene;
    if (shot.rotate) {
      dialog.dataset.spatial='true';
      $('.ob-reset').hidden=false;
      screen.setAttribute('aria-description','拖动旋转视角，滚轮缩放，轻点切换镜头，用下方时间轴改变进度');
    }
    value = Number.isFinite(initialPosition) ? clamp(initialPosition) : (shot.initial ?? 1);
    if (Number.isInteger(initialChoice) && shot.switches?.length) {
      choice = Math.max(0, Math.min(shot.switches.length - 1, initialChoice));
    }
    $('.ob-top small').textContent = shot.kicker;
    $('.ob-tools span').textContent = shot.tools;
    $('.ob-tools').setAttribute('aria-label',shot.tools);
    change.hidden = !shot.switches;
    shot.steps.forEach((name,i)=>{
      const button = document.createElement('button');
      button.type='button';
      button.textContent=name;
      listen(button,'click',()=>seek(i,true));
      $('.ob-shots').append(button);
      presets.push(button);
    });
    stop();
    refresh();
  }).catch(fail);
  return { dispose };
}
