import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { eventTracks } from './events.js';
import { buildScene } from './scenes.js';
import './lens.css';

const dustIds=['methone','anthe','pallene'];
export function lensBodies(id) {
  if (dustIds.includes(id)) return ['saturn', ...dustIds];
  if (id === 'daphnis') return ['daphnis', 'saturn'];
  if (id === 'dinkinesh' || id === 'selam') return ['dinkinesh', 'selam'];
  if (id === 'atlas3i') return ['atlas3i', 'halley'];
  if (id === 'naiad' || id === 'thalassa') return ['naiad', 'thalassa', 'neptune'];
  return [id, ...(['kamo', 'phaethon', 'apophis'].includes(id) ? ['earth'] : [])];
}

export async function prepareLens(id, store) {
  if (dustIds.includes(id)) return import('./dust-comparison.js');
  if (id === 'apophis') return import('./apophis.js');
  if (id === 'dinkinesh' || id === 'selam') return import('./lucy.js');
  if (id === 'atlas3i') return import('./comet-crossing.js');
  if (id === 'jupiter') return import('./jupiter-1994.js');
  if (['arrokoth', 'eros', 'daphnis'].includes(id)) return null;
  return eventTracks(store, id);
}

function element(type, className, parent, text) {
  const node = document.createElement(type);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

export function createLens({ id, objects, vector, epoch, onClose }) {
  const body = objects.get(id);
  const dialog = element('dialog', 'world-lens', document.body);
  const area = element('div', 'wl-canvas', dialog);
  const heading = element('header', 'wl-header', dialog);
  const brand = element('div', '', heading);
  element('small', 'wl-kicker', brand, body.name + '   /   ' + body.english);
  const title = element('h2', '', brand, body.feature);
  title.id = 'wl-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const exit = element('button', 'wl-exit', heading, '返回图鉴  ×');
  const foot = element('div', 'wl-panel', dialog);
  const readout = element('div', 'wl-readout', foot);
  const options = element('div', 'wl-options', foot);
  const transport = element('div', 'wl-transport', foot);
  const toggle = element('button', 'wl-play', transport);
  const range = element('input', 'wl-range', transport);
  range.type = 'range'; range.min = '0'; range.max = '1000'; range.step = '1';
  range.setAttribute('aria-label', '拖动观察进度');
  const clock = element('output', 'wl-clock', transport);
  const note = element('p', 'wl-note', foot);
  const tip = element('span', 'wl-tip', dialog, '拖动旋转   /   滚轮或双指缩放');
  const reset = element('button', 'wl-reset', dialog, '复位');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer, observer, controls, raf, closed = false;
  const scene = new T.Scene();
  const borrowedGeometry = new Set();
  function finish() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    observer?.disconnect();
    controls?.dispose();
    scene.traverse(item => {
      if (item.isInstancedMesh) item.dispose();
      if (item.geometry && !borrowedGeometry.has(item.geometry)) item.geometry.dispose();
      if (item.isLight) item.dispose?.();
      for (const mat of [item.material].flat().filter(Boolean)) {
        mat.userData.ownedMap?.dispose();
        mat.dispose();
      }
    });
    renderer?.dispose();
    renderer?.forceContextLoss();
    if (dialog.open) dialog.close();
    dialog.remove();
    onClose();
  }
  exit.onclick = finish;
  dialog.addEventListener('cancel', event => { event.preventDefault(); finish(); });
  dialog.addEventListener('close', finish);
  try {
    dialog.showModal();
    renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const canvas = renderer.domElement;
    canvas.setAttribute('aria-label', body.name + '交互场景，可拖动和缩放');
    canvas.tabIndex = 0;
    area.append(canvas);
    const camera = new T.PerspectiveCamera(38, 1, .003, 800);
    controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = .12;
    controls.rotateSpeed = .64;
    const light = new T.DirectionalLight(0xfff3de, 3.8);
    light.position.set(-3, 3.8, 4);
    scene.add(light, new T.HemisphereLight(0xd5e6ff, 0x808199, 1));
    let time = 0, speed = 1 / 15, mode = 0, paused = reduced;
    let view, flight, last = performance.now(), dirty = true, beats;
    const tags = [];
    const buttonList = [];
    const temp = new T.Vector3();
    const ui = {
      id, scene, camera, controls, light, area, vector, epoch, encounter: vector?.buildEncounter,
      // For close observations the sky and cloud surface extend under the
      // controls. The controls remain DOM buttons, never painted onto WebGL.
      fullBleed(visible, color = '') {
        dialog.style.setProperty('--ice',color);
        dialog.classList.toggle('wl-immersive', visible);
        resize();
      },
      selfShadow(mesh) {
        renderer.shadowMap.enabled=true;
        renderer.shadowMap.type=T.PCFShadowMap;
        mesh.receiveShadow=mesh.castShadow=light.castShadow=true;
        light.shadow.mapSize.set(1024,1024);
        Object.assign(light.shadow.camera,{left:-1.21,right:1.21,top:1.21,bottom:-1.21,near:.15,far:9});
        light.shadow.normalBias=.0026;
        light.shadow.bias=-.00018;
        light.shadow.camera.updateProjectionMatrix();
      },
      map(key) { return objects.get(key).mesh.material.map; },
      earthLayers() {
        const earth = objects.get('earth');
        return {night:earth.nightMap, clouds:earth.clouds?.material?.alphaMap || earth.clouds?.material?.map};
      },
      refresh() { dirty = true; },
      checkpoints(stops) {
        beats ??= element('div','wl-beats',foot);
        foot.insertBefore(beats, transport);
        beats.replaceChildren();
        beats.hidden = !stops.length;
        for (const [label, at] of stops) {
          const button = element('button','wl-beat',beats,label);
          button.dataset.at = String(at);
          button.onclick = () => { time = at; setPlay(false); };
        }
      },
      photos(label, images) {
        const open = element('button', 'wl-evidence', area, label + ' ↗');
        open.setAttribute('aria-haspopup', 'dialog');
        open.onclick = () => {
          const resume = !paused;
          setPlay(false);
          const gallery = element('dialog', 'wl-gallery', dialog);
          gallery.setAttribute('aria-label', label);
          const back = element('button','wl-gallery-return',gallery,'返回演示 ×');
          back.onclick = () => gallery.close();
          const strip = element('div','wl-strip',gallery);
          for (const [src, caption, credit] of images) {
            const frame = element('figure','',strip);
            const expand = element('button','wl-zoom-image',frame);
            expand.setAttribute('aria-label','放大照片：'+caption);
            expand.setAttribute('aria-pressed','false');
            const image = element('img','',expand);
            expand.onclick=()=>{
              const zoom=expand.getAttribute('aria-pressed')!=='true';
              for (const item of strip.children)item.hidden=zoom&&item!==frame;
              expand.setAttribute('aria-pressed',String(zoom));
              expand.setAttribute('aria-label',(zoom?'显示全部照片：':'放大照片：')+caption);
              strip.classList.toggle('wl-enlarged',zoom);gallery.scrollTop=0;
            };
            image.alt = caption;
            image.onerror = () => { expand.hidden = true; element('p','',frame,'照片加载失败，请稍后重新打开。'); };
            image.src = '/solar-system/textures/frontier/reference/' + src;
            element('figcaption','',frame,caption);
            element('small','',frame,credit);
          }
          gallery.addEventListener('close', () => {
            gallery.remove();
            if (!closed) { setPlay(resume); open.focus(); }
          }, {once:true});
          gallery.showModal();
        };
      },
      get inFlight() { return Boolean(flight); },
      reduced,
      get mode() { return mode; },
      get time() { return time; },
      get paused() { return paused; },
      set time(t) { time = t; dirty = true; },
      set duration(seconds) { speed = 1 / seconds; },
      get aspect() { return camera.aspect; },
      title(text) { title.textContent = text; },
      note(text) { note.textContent = text; },
      result(text, label) {
        if (readout.textContent !== text) readout.textContent = text;
        if (clock.textContent !== label) clock.textContent = label;
      },
      setMode(index) { setMode(index); },
      play(active) { setPlay(active); },
      sky(active) { dialog.classList.toggle('wl-sky', active); tip.hidden = reset.hidden = active; },
      mesh(key, scale = 1) {
        const original = objects.get(key).mesh;
        borrowedGeometry.add(original.geometry);
        const map = original.material.map || null;
        const stone = objects.get(key).frontier && key !== 'arrokoth';
        const material = new T.MeshStandardMaterial({ map, color: map ? 0xffffff : objects.get(key).color,
          roughness: 1, bumpMap: stone ? map : null, bumpScale: scale * .01 });
        const mesh = new T.Mesh(original.geometry, material);
        mesh.scale.setScalar(scale);
        scene.add(mesh);
        return mesh;
      },
      tag(target, label, offset = 14) {
        const el = element('span', 'wl-tag', area, label);
        tags.push({ target, el, offset });
        return el;
      },
      // radius is the desired field half-width on the smaller screen axis.
      frame(direction, radius, center = [0, 0, 0], animate = true) {
        view = { direction, radius, center };
        const distance = radius / (Math.tan(T.MathUtils.degToRad(camera.fov * .5)) * Math.min(camera.aspect, 1));
        const point = new T.Vector3(...center);
        const normal = new T.Vector3(...direction).normalize();
        const position = point.clone().addScaledVector(normal, distance);
        controls.minDistance = Math.max(ui.minimumDistance ?? .3, distance * .17);
        controls.maxDistance = distance * 4;
        if (!animate || reduced || !raf) {
          flight = null;
          camera.position.copy(position);
          controls.target.copy(point);
          controls.update(); dirty = true;
        } else {
          flight = { started: performance.now(), from: camera.position.clone(), look: controls.target.clone(), position, point };
        }
      },
    };
    controls.addEventListener('start', () => { flight = null; });
    controls.addEventListener('change', () => { dirty = true; });
    function resize() {
      const w = Math.max(1, area.clientWidth), h = Math.max(1, area.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (ui.fit) ui.fit();
      else if (view) ui.frame(view.direction, view.radius, view.center, false);
      dirty = true;
    }
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(area);
    const content = buildScene(ui);
    function setMode(index) {
      mode = index;
      content.select(index);
      for (const [i, button] of buttonList.entries()) button.setAttribute('aria-pressed', String(i === index));
      dirty = true;
    }
    function setPlay(active) {
      if (active && content.once && time >= 1) time = 0;
      paused = !active;
      toggle.textContent = paused ? '▶' : 'Ⅱ';
      toggle.setAttribute('aria-label', paused ? '播放' : '暂停');
      dirty = true;
    }
    content.buttons.forEach((label, i) => {
      const button = element('button', 'wl-option', options, label);
      button.onclick = () => setMode(i);
      buttonList.push(button);
    });
    setMode(0);
    setPlay(!paused);
    reset.onclick = () => {
      if (view) ui.frame(view.direction, view.radius, view.center);
    };
    toggle.onclick = () => setPlay(paused);
    range.oninput = () => { time = Number(range.value) / 1000; setPlay(false); };
    dialog.addEventListener('keydown', event => {
      if (event.code === 'Space' && event.target.tagName !== 'BUTTON') {
        event.preventDefault(); setPlay(paused);
      }
      event.stopPropagation();
    });
    function render(now) {
      if (closed) return;
      raf = requestAnimationFrame(render);
      const dt = T.MathUtils.clamp((now - last) * .001, 0, .05);
      last = now;
      if (document.hidden) return;
      if (flight) {
        const p = T.MathUtils.smoothstep((now - flight.started) / 800, 0, 1);
        controls.target.lerpVectors(flight.look, flight.point, p);
        camera.position.lerpVectors(flight.from, flight.position, p);
        if (p === 1) flight = null;
        dirty = true;
      }
      controls.update();
      if (paused && !dirty && !content.redraw?.()) return;
      if (!paused) {
        time += speed * dt;
        if (content.once && time >= 1) { time = 1; setPlay(false); }
        else time %= 1;
      }
      content.update(time);
      if (beats && !beats.hidden) {
        let nearest = null;
        for (const tick of beats.children) {
          const dist = Math.abs(Number(tick.dataset.at) - time);
          if (!nearest || dist < nearest.dist) nearest = {tick, dist};
        }
        for (const tick of beats.children) {
          const active = String(nearest?.tick === tick);
          if (tick.getAttribute('aria-current') !== active) tick.setAttribute('aria-current',active);
        }
      }
      range.value = String(Math.round(1000 * time));
      range.style.setProperty('--fraction', (time * 100) + '%');
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
      for (const {el, target, offset} of tags) {
        target.getWorldPosition(temp).project(camera);
        el.hidden = !target.visible || Math.abs(temp.z) > 1 || Math.abs(temp.x) > 1 || Math.abs(temp.y) > 1;
        if (el.hidden) continue;
        const x = T.MathUtils.clamp((1 + temp.x) * area.clientWidth * .5, 50, area.clientWidth - 50);
        const y = T.MathUtils.clamp((1 - temp.y) * area.clientHeight * .5 + offset, 12, area.clientHeight - 24);
        el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translateX(-50%)';
      }
      dirty = false;
    }
    raf = requestAnimationFrame(render);
    return { dispose: finish };
  } catch (error) {
    finish();
    throw error;
  }
}
