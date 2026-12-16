import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildGalaxyCatalog, formatLy, searchGalaxy, BUBBLE_RADIUS_LY } from './galaxy-catalog.js';
import { makeGalaxyField } from './galaxy-field.js';
import './galaxy-roam.css';

const layout = `
  <canvas aria-label="银河系三维地图"></canvas>
  <header>
    <button autofocus data-return>‹　返回太阳系</button>
    <div class="gr-search">
      <input type="search" placeholder="搜索恒星、HIP、M42…" aria-label="搜索银河系目标" autocomplete="off">
      <div class="gr-results" hidden></div>
    </div>
    <button data-help aria-expanded="false">说明</button>
  </header>
  <aside hidden>
    <strong>银河系漫游 · 数据与操作</strong>
    <p>拖动旋转，滚轮或双指捏合缩放。右键或双指拖动平移。W / S 前后飞行，A / D 左右移动，Q / E 升降，按住 Shift 加速。按 / 搜索，H 切换纯净视图，Esc 返回。</p>
    <p>点选星名或星点查看距离。选「从这里测距」，再点选或搜索另一目标。测量为两个目录位置间的三维直线距离，受星表精度限制。</p>
    <p>日心银道坐标 · J2000 静态截面。<a href="/solar-system/sky/hyg-neighborhood.json" target="_blank" rel="noopener">HYG v4.1 子集</a>，David Nash，CC BY-SA 4.0。收录 25 pc 内及 600 pc 内视星等 ≤ 5.5 的部分恒星。未推算自行。颜色依 B−V 近似，缺失时使用中性色，亮度与星点尺寸经压缩。</p>
    <p>星云、星团与 TRAPPIST-1 使用目录中心与约距。银心距离取 <a href="https://doi.org/10.1051/0004-6361/201935656" target="_blank" rel="noopener">GRAVITY 2019</a> 的 8,178 pc。</p>
    <p>银河系外观为三维艺术重建。结构参考 <a href="https://www.esa.int/media/the-best-milky-way-map-by-gaia-labelled" target="_blank" rel="noopener">ESA / Gaia 示意图</a>，尘带和星团参考 <a href="https://www.eso.org/public/images/eso0932a/" target="_blank" rel="noopener">ESO 银河全景</a>及哈勃拍摄的 <a href="https://esahubble.org/images/opo0501a/" target="_blank" rel="noopener">NGC 1300</a>、<a href="https://esahubble.org/images/potw1830a/" target="_blank" rel="noopener">NGC 6744</a>。<a href="https://arxiv.org/abs/2504.00093" target="_blank" rel="noopener">本地泡</a>用 150 pc 参考球表示。示意结构不可测距。</p>
  </aside>
  <div class="gr-markers"></div>
  <section class="gr-readout">
    <small></small>
    <h2></h2>
    <div class="gr-meta"></div>
    <div class="gr-distance" aria-live="polite"></div>
    <div class="gr-actions">
      <button data-go>飞近</button><button data-measure>从这里测距</button>
      <a hidden>进入观测站 ↗</a>
    </div>
  </section>
  <div class="gr-zoom">
    <button data-clean aria-pressed="false" title="隐藏标注和控制面板 (H)">纯净</button>
    <button aria-label="放大" data-zoom=".5">+</button>
    <button aria-label="缩小" data-zoom="2">−</button>
  </div>
  <footer>
    <nav aria-label="银河系尺度">
      <button data-view="near">近邻恒星</button>
      <button data-view="bubble">本地泡</button>
      <button data-view="arm">猎户支臂</button>
      <button data-view="disk">银河全景</button>
    </nav>
    <div class="gr-scale"></div>
  </footer>`;

export async function loadGalaxyCatalog() {
  const response = await fetch('/solar-system/sky/hyg-neighborhood.json');
  if (!response.ok) throw new Error('HYG ' + response.status);
  return buildGalaxyCatalog((await response.json()).stars);
}

export function openGalaxy({ host, targets, near, onClose }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'galaxy-roam';
  dialog.setAttribute('aria-label', '银河系三维漫游');
  dialog.innerHTML = layout;
  const $ = sel => dialog.querySelector(sel);
  const canvas = $('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setClearColor(0x03060e);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 1, .01, 600000);
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = .08;
  controls.maxDistance = 480000;
  controls.zoomSpeed = 1.48;
  controls.rotateSpeed = .6;
  const field = makeGalaxyField(renderer, scene, targets, innerWidth < 800);
  const [sun, center] = targets;
  const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({
    color: 0x84f6ed, transparent: true, opacity: .8, depthTest: false,
  }));
  line.renderOrder = 5;
  line.frustumCulled = false;
  scene.add(line);
  const input = $('input'), results = $('.gr-results');
  const keys = new Set();
  let selected = near ? sun : center, origin = null, flight = null, frame = 0, last = 0;
  let clean = false;
  let width, height, closed = false, currentView = near ? 'near' : 'disk';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const presets = { near: 52, bubble: 1530, arm: 17700, disk: 107000 };
  const scaleFit = () => Math.max(1, 1.12 / camera.aspect);
  const defaultAxis = new THREE.Vector3(-.56,.69,.56).normalize();
  function fly(pos, distance, axis = camera.position.clone().sub(controls.target).normalize()) {
    const from = controls.target.clone(), start = controls.getDistance();
    const end = THREE.MathUtils.clamp(distance, controls.minDistance, controls.maxDistance);
    flight = { from, to: pos.clone(), start, end, axis, time: performance.now(),
      duration: reduced.matches ? 0 : Math.min(2400, 570 + Math.abs(Math.log(end/start)) * 190) };
    schedule();
  }
  function view(id, initial = false) {
    const target = id === 'disk' ? center : sun;
    currentView = id;
    origin = null;
    select(target);
    const range = presets[id] * scaleFit();
    if (initial) {
      controls.target.copy(target.pos);
      camera.position.copy(target.pos).addScaledVector(defaultAxis, range);
      controls.update();
    } else {
      fly(target.pos, range);
    }
  }
  function approach() {
    const range = selected === center ? 19000 : selected.id.startsWith('M') ? 330 : 8;
    fly(selected.pos, range * scaleFit());
  }
  function select(t, focus = false) {
    selected = t;
    const length = t.pos.length();
    const separation = origin?.pos.distanceTo(t.pos);
    $('h2').textContent = t.name;
    $('.gr-meta').textContent = [
      t.code || (t === sun ? '日心坐标原点' : t === center ? '人马座 A*' : t.id === 'trappist' ? '七行星系统' : t.id),
      length ? '距太阳约 ' + formatLy(length) : '',
    ].filter(Boolean).join('　·　');
    $('.gr-distance').textContent = !origin ? '' : !separation ? '起点 · ' + origin.name + '　请选择终点'
      : origin.name + ' → ' + t.name + '　约 ' + formatLy(separation);
    $('[data-measure]').textContent = origin ? '清除测距' : '从这里测距';
    const link = $('.gr-actions a');
    link.hidden = !t.href;
    if (t.href) link.href = t.href;
    if (separation) {
      line.geometry.setFromPoints([origin.pos, t.pos]);
      line.computeLineDistances();
      line.material.dashSize = separation / 52;
      line.material.gapSize = separation / 100;
    }
    if (focus && separation) {
      const mid = origin.pos.clone().lerp(t.pos, .5);
      const along = origin.pos.clone().sub(mid).normalize();
      let axis = camera.position.clone().sub(controls.target).projectOnPlane(along);
      if (axis.lengthSq() < 1e-9) axis = defaultAxis.clone().projectOnPlane(along);
      fly(mid, separation * 2.25 * scaleFit(), axis.normalize());
    } else if (focus) approach();
    schedule();
  }
  const special = targets.filter(t => t.label);
  const bubble = { name: '本地泡 · 参考半径 150 pc', pos: new THREE.Vector3(0,BUBBLE_RADIUS_LY,0) };
  const labels = Array.from({length: 20}, () => {
    const el = document.createElement('button');
    el.onclick = () => select(el.targetObject, true);
    $('.gr-markers').append(el);
    return el;
  });
  const ndc = new THREE.Vector3();
  const labelSizes = new Map();
  function project(pos) {
    ndc.copy(pos).project(camera);
    return Math.abs(ndc.z) <= 1 && Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1;
  }
  function annotate(d) {
    const boxes = [$('.gr-readout'), $('.gr-zoom'), $('header'), $('footer')].map(el => el.getBoundingClientRect());
    let count = 0;
    const candidates = [selected, origin, sun, center];
    if (d > 9000) candidates.push(...field.labels);
    if (d > 450 && d < 5200) candidates.push(bubble);
    if (d < 20000) candidates.push(...special);
    for (const t of new Set(candidates)) {
      if (!t || !project(t.pos)) continue;
      if (t !== selected && t !== origin && t !== sun && t !== center && t.id &&
          ((d > 3300 && !t.id.startsWith('M')) || t.pos.distanceTo(camera.position) > d * scaleFit() * 3)) continue;
      const x = (ndc.x + 1) * width / 2, y = (1 - ndc.y) * height / 2;
      const el = labels[count];
      const style = t === selected || t === origin ? 'gr-selected' : t === sun ? 'gr-sun' : '';
      const key = style + t.name;
      function bind() {
        el.hidden = false;
        el.disabled = !t.id;
        el.targetObject = t;
        if (el.textContent !== t.name) el.textContent = t.name;
        if (el.className !== style) el.className = style;
      }
      if (!labelSizes.has(key)) {
        bind();
        labelSizes.set(key,[el.offsetWidth,el.offsetHeight]);
      }
      const [w,h] = labelSizes.get(key);
      const left = x - 12, top = y - h/2;
      if (left < 3 || left+w > width-3 || top < 2 || top+h > height-2 ||
          boxes.some(b => left < b.right+5 && left+w > b.left-5 && top < b.bottom+3 && top+h > b.top-3)) continue;
      bind();
      el.style.transform = `translate(${left}px,${top}px)`;
      boxes.push({ left, top, right:left+w, bottom:top+h });
      if (++count === labels.length) break;
    }
    for (let i = count; i < labels.length; i++) labels[i].hidden = true;
  }
  function render(now) {
    frame = 0;
    const dt = Math.min(.06, (now-last)/1000);
    last = now;
    if (flight) {
      const {from,to,start,end,axis,time,duration} = flight;
      const s = duration ? THREE.MathUtils.smoothstep(now-time, 0, duration) : 1;
      const base = start * Math.pow(end/start,s);
      // Rise above the local field on long translations between nearby views.
      const lift = Math.max(0, from.distanceTo(to) - Math.max(start, end));
      const range = base + lift * Math.sin(s * Math.PI);
      // Shift focus early on approach and late on departure, while both ends fit.
      const f = Math.abs(end-start) > .01 ? (base-start)/(end-start) : s;
      controls.target.lerpVectors(from,to,f);
      camera.position.copy(controls.target).addScaledVector(axis,range);
      if (s >= 1) flight = null;
    }
    if (keys.size) {
      const dir = (a,b) => Number(keys.has(a)) - Number(keys.has(b));
      const delta = new THREE.Vector3(dir('d','a'),dir('e','q'),dir('s','w'))
        .normalize().applyQuaternion(camera.quaternion)
        .multiplyScalar(dt * controls.getDistance() * (keys.has('shift') ? 2 : .45));
      camera.position.add(delta);
      controls.target.add(delta);
    }
    controls.update();
    const d = controls.getDistance();
    camera.near = Math.max(.001, d * .00002);
    const normalized = d / scaleFit();
    // The near half of the tilted disk projects larger. Offset the framing only,
    // leaving the Galactic coordinates and the point used by OrbitControls intact.
    const tilt = controls.getPolarAngle();
    const offset = .096 * Math.sin(2*tilt) * THREE.MathUtils.smoothstep(normalized,50000,98000)
      * Math.min(1, (107000/d)**2);
    camera.setViewOffset(width,height,0,height*offset,width,height);
    line.visible = Boolean(!clean && origin && !origin.pos.equals(selected.pos));
    field.update(camera,normalized,renderer.getPixelRatio(),height,Boolean(flight || keys.size), clean);
    renderer.render(scene,camera);
    currentView = normalized < 240 ? 'near' : normalized < 5300 ? 'bubble' : normalized < 46000 ? 'arm' : 'disk';
    for (const b of dialog.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === currentView));
    $('.gr-readout small').textContent = normalized >= 5300 ? '银河系 · 星盘与旋臂示意'
      : normalized >= 240 ? '本地泡　/　球面为尺度示意' : '恒星目录 · J2000';
    $('.gr-scale').textContent = '焦平面视宽 ≈ ' + formatLy(2*d*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*camera.aspect);
    if (!clean) annotate(normalized);
    if (flight || keys.size > Number(keys.has('shift'))) schedule();
  }
  function schedule() {
    if (!frame && !closed) frame = requestAnimationFrame(render);
  }
  function resize() {
    labelSizes.clear();
    width = dialog.clientWidth;
    height = dialog.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width,height,false);
    camera.aspect = width/height;
    schedule();
  }
  function list() {
    results.replaceChildren();
    const matches = searchGalaxy(targets,input.value);
    for (const t of matches) {
      const btn = document.createElement('button');
      btn.textContent = t.name + '　·　' + formatLy(t.pos.length());
      btn.onclick = () => {
        results.hidden = true;
        input.value = '';
        dialog.focus();
        select(t,true);
      };
      results.append(btn);
    }
    if (!matches.length) results.textContent = '未找到目标，试试天狼星或 HIP 91262';
    results.hidden = false;
    help(false);
  }
  function help(open) {
    $('aside').hidden = !open;
    $('[data-help]').setAttribute('aria-expanded',String(open));
  }
  input.oninput = input.onfocus = input.onclick = list;
  $('[data-return]').onclick = () => dialog.close();
  $('[data-help]').onclick = () => help($('aside').hidden);
  $('[data-go]').onclick = approach;
  $('[data-measure]').onclick = () => { origin = origin ? null : selected; select(selected); };
  for (const b of dialog.querySelectorAll('[data-view]')) b.onclick = () => view(b.dataset.view);
  for (const b of dialog.querySelectorAll('[data-zoom]')) b.onclick = () => fly(controls.target, controls.getDistance()*Number(b.dataset.zoom));
  dialog.onpointerdown = e => {
    if (!e.target.closest('.gr-search')) results.hidden = true;
    if (!e.target.closest('aside,[data-help]')) help(false);
  };
  function toggleClean() {
    clean = !clean;
    results.hidden = true;
    help(false);
    dialog.classList.toggle('gr-clean',clean);
    const b = $('[data-clean]');
    b.setAttribute('aria-pressed',String(clean));
    b.textContent = clean ? '恢复' : '纯净';
    b.title = clean ? '恢复标注和控制面板 (H)' : '隐藏标注和控制面板 (H)';
    dialog.focus();
    schedule();
  }
  $('[data-clean]').onclick = toggleClean;
  function onKeyDown(e) {
    e.stopPropagation();
    if (e.key === 'Escape' && (!results.hidden || !$('aside').hidden)) {
      e.preventDefault(); results.hidden = true; help(false); input.blur(); return;
    }
    if (e.target === input) {
      if (e.key === 'Enter') results.querySelector('button')?.click();
      if (e.key === 'ArrowDown') { e.preventDefault(); results.querySelector('button')?.focus(); }
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if ((key === 'h' && !e.repeat) || (clean && key === 'escape')) {
      e.preventDefault();
      toggleClean();
      return;
    }
    if (key === '/' && !clean) { e.preventDefault(); input.focus(); }
    if (key === 'shift') { keys.add(key); return; }
    if (['w','a','s','d','q','e'].includes(key)) {
      flight = null; keys.add(key); schedule();
    }
  }
  const onKeyUp = e => { if (keys.delete(e.key.toLowerCase())) schedule(); };
  window.addEventListener('keydown',onKeyDown,true);
  window.addEventListener('keyup',onKeyUp);
  const blur = () => { keys.clear(); schedule(); };
  window.addEventListener('blur',blur);
  let down;
  canvas.onpointerdown = e => { down = e.isPrimary && e.button === 0 ? [e.clientX,e.clientY] : null; };
  canvas.onpointerup = e => {
    if (clean || !down || Math.hypot(e.clientX-down[0],e.clientY-down[1]) > 5) return;
    let hit, best = e.pointerType === 'touch' ? 16 : 9;
    for (const t of targets) {
      if (!project(t.pos) || (controls.getDistance() / scaleFit() >= 15000 && t !== sun && t !== center)) continue;
      const diff = Math.hypot((ndc.x+1)*width/2-e.clientX, (1-ndc.y)*height/2-e.clientY);
      if (diff < best) { hit = t; best = diff; }
    }
    if (hit) select(hit, Boolean(origin));
  };
  controls.addEventListener('start', () => { flight = null; });
  controls.addEventListener('change', schedule);
  const observer = new ResizeObserver(resize);
  function dispose() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('blur',blur);
    window.removeEventListener('keydown',onKeyDown,true);
    window.removeEventListener('keyup',onKeyUp);
    observer.disconnect();
    controls.dispose();
    field.dispose();
    scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    renderer.dispose();
    renderer.forceContextLoss();
    dialog.remove();
    onClose();
  }
  dialog.onclose = dispose;
  host.append(dialog);
  dialog.showModal();
  resize();
  observer.observe(dialog);
  view(currentView,true);
  return { dispose };
}
