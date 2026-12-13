import { backdrop } from './postcard.js';
import { signalAt } from './model.js';

// The antenna and blue/gold letters stand for sending/receiving a
// radio pulse. No link is made to a station, and nothing leaves this page.
const dish = `<svg viewBox="0 0 180 180" aria-hidden="true" class="echo-aerial">
  <defs>
    <linearGradient id="echo-steel"><stop stop-color="#344967"/><stop offset=".34" stop-color="#ccedff"/><stop offset=".44" stop-color="#f3faff"/><stop offset=".62" stop-color="#85a6c7"/><stop offset="1" stop-color="#2b4668"/></linearGradient>
    <linearGradient id="echo-pan" x2=".25" y2=".94"><stop stop-color="#efffff"/><stop offset=".54" stop-color="#9bbad7"/><stop offset=".8" stop-color="#597693"/><stop offset="1" stop-color="#1f3651"/></linearGradient>
    <linearGradient id="echo-cavity" x2=".82" y2=".43"><stop stop-color="#537293"/><stop offset=".5" stop-color="#bddbff"/><stop offset=".8" stop-color="#ebfbff"/><stop offset="1" stop-color="#799abe"/></linearGradient>
  </defs>
  <ellipse cx="90" cy="173" rx="56" ry="5" fill="#020818" opacity=".7"/>
  <path d="M48 171L74 101h32l26 70z" fill="#13273f"/>
  <path d="M58 165l49-38-38-12m54 50-49-38 32-12M89 103v65" fill="none" stroke="#7896b6" stroke-width="5"/>
  <path d="M71 103L47 168h10l24-65m21 0 22 65h10l-23-65" fill="url(#echo-steel)"/>
  <path d="M42 165h96v9H42zm16-52h62v10H58z" fill="url(#echo-steel)"/>
  <rect x="78" y="108" width="23" height="21" rx="4" fill="#405b79"/>
  <circle cx="90" cy="115" r="7" fill="#94b7ca"/>
  <rect x="77" y="145" width="26" height="20" rx="2" fill="url(#echo-steel)"/>
  <path d="M82 152h15m-15 5h10" stroke="#0c3753" stroke-width="2"/>
  <g transform="rotate(16 90 85)">
    <path d="M12 61Q34 121 91 120Q148 118 168 61Z" fill="url(#echo-pan)" stroke="#cbebff"/>
    <path d="M24 66Q49 113 88 118M45 67Q57 108 88 118M69 68Q76 112 88 118M147 71Q132 105 100 116M126 72Q119 111 100 116M101 72L98 116" fill="none" stroke="#3c5e7e" stroke-width="1.3" opacity=".75"/>
    <ellipse cx="90" cy="60" rx="78" ry="17" fill="url(#echo-cavity)" stroke="#e7f6ff" stroke-width="3"/>
    <ellipse cx="90" cy="63" rx="20" ry="5" fill="#526c8b"/>
    <path d="M25 60L90 15 154 60M77 72L90 15 113 71" fill="none" stroke="#344c6a" stroke-width="3.5"/>
    <path d="M25 58L90 13 154 58M76 72L89 15 112 71" fill="none" stroke="#d7e7ff" stroke-width="1.65"/>
    <rect x="82" y="11" width="16" height="12" rx="2" fill="url(#echo-steel)" stroke="#315272"/>
    <circle cx="90" cy="10" r="4" fill="currentColor" stroke="white" stroke-width="2"/>
  </g>
</svg>`;
const mark = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13l5 5L20 6"/></svg>`;
const mail = `<svg viewBox="0 0 60 42" aria-hidden="true">
  <path d="M3 10Q12 22 3 32M11 13Q17 22 11 29" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>
  <rect x="20" y="8" width="37" height="27" rx="5" fill="currentColor" stroke="white" stroke-width="2"/>
  <path d="M21 33l14-12m21 12L42 21" stroke="#092951" stroke-opacity=".32" stroke-width="1.5"/>
  <path d="M21 11l14 11q3 3 7 0l14-11" fill="#e9fbff" stroke="#0e365d" stroke-width="2.4" stroke-linejoin="round"/>
</svg>`;

const names = { moon: '月球', mars: '火星' };

export const sceneMarkup = `
  <div class="echo-story">
    <div class="echo-stage">
      <canvas class="echo-space" aria-hidden="true"></canvas>
      <button type="button" class="echo-transmit lab-play-target">
        ${dish}
        <span><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor"/></svg><b></b></span>
      </button>
      ${Object.entries(names).map(([id, name]) => `
        <button type="button" class="echo-world" data-world="${id}">
          <span class="echo-state"><b>${name}</b><span>${mark}<span></span></span></span>
        </button>
        <div class="echo-letter" data-post="${id}" aria-hidden="true" hidden>${mail}</div>`).join('')}
    </div>
    <div class="echo-tools">
      <button type="button" class="echo-rewind" aria-label="回到发信前" title="回到发信前">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 3v6h6M4 9a9 9 0 1 1 0 7"/>
        </svg>
      </button>
      <output class="echo-elapsed" for="echo-scrub" aria-live="off"></output>
      <input type="range" min="0" max="1000" step="any" value="0" id="echo-scrub" aria-label="拖动送信时间，开头放大月球往返">
      <button type="button" class="echo-warp">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 4l10 8-10 8zm11 0 10 8-10 8z"/></svg><span></span>
      </button>
    </div>
  </div>`;

const icons = {
  send: 'M2 3l21 9L2 21l2-8 11-1-11-1z',
  replay: 'M5 7V3L0 8l5 5V9a8 8 0 1 1-.2 6H2A10.8 10.8 0 1 0 5 7',
  resume: 'M6 3l15 9L6 21z',
  pause: 'M5 3h5v18H5zm9 0h5v18h-5z',
  skip: 'M2 4l10 8-10 8zm11 0 10 8-10 8z',
};
function secondsLabel(t) {
  const sec = Math.round(t);
  if (t < 10) return t.toFixed(2) + ' 秒';
  if (sec < 60) return sec + ' 秒';
  return Math.floor(sec / 60) + ' 分 ' + String(sec % 60).padStart(2, '0') + ' 秒';
}

function write(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export function createScene(dialog, events, { transmit, warp, seek, visit, pause }) {
  const $ = selector => dialog.querySelector(selector);
  const title = $('h2'), stage = $('.echo-stage'), send = $('.echo-transmit');
  title.setAttribute('aria-live', 'polite');
  const rate = $('.echo-warp'), dial = $('.echo-elapsed'), timer = $('#echo-scrub');
  const destinations = Object.entries(names).map(([id, name]) => {
    const body = $(`[data-world="${id}"]`);
    const letter = $(`[data-post="${id}"]`);
    body.addEventListener('click', () => visit(id), events);
    return { id, name, body, letter, status: body.querySelector('.echo-state > span > span') };
  });
  send.addEventListener('click', transmit, events);
  rate.addEventListener('click', warp, events);
  $('.echo-rewind').addEventListener('click', () => seek(0), events);
  timer.addEventListener('pointerdown', pause, events);
  timer.addEventListener('input', () => seek(unpack(timer.valueAsNumber)), events);
  let geometry, state, previousEntry;

  // Magnify the lunar leg on the scrubber instead of making it inaccessible
  // in a fraction of a pixel. Both messages still use the same elapsed time.
  function unpack(p) {
    const t = state.entry.moon.returned;
    return p <= 300 ? p / 300 * t : t + (p - 300) / 700 * (state.entry.mars.returned - t);
  }
  function paint() {
    if (!geometry || !state) return;
    const { entry, elapsed, playing, fast } = state;
    const { x, y, dish } = geometry.station;
    const first = entry.moon.returned, last = entry.mars.returned;
    const sent = elapsed > 0 || playing, finished = elapsed >= last;
    const waiting = elapsed === first && !playing;
    const key = playing ? 'pause' : finished ? 'replay' : !sent ? 'send' : waiting ? 'skip' : 'resume';
    if (send.dataset.action !== key) {
      send.dataset.action = key;
      send.querySelector('span path').setAttribute('d', icons[key]);
      const label = {
        send: '同时发信', pause: '暂停', skip: '快进等火星', resume: '继续', replay: '再发一次',
      }[key];
      write(send.querySelector('b'), label);
      send.setAttribute('aria-label', key === 'send' ? '从地球向月球和火星同时发信' : label);
    }
    write(title, finished ? '两封回信都到了！' : elapsed >= entry.mars.arrival ? '火星收到，回信中'
      : elapsed >= first ? '月球的回信先到！' : elapsed >= entry.moon.arrival ? '月球收到，回信中' : '谁先回信？');
    write(dial, secondsLabel(elapsed));
    timer.value = elapsed <= first ? 300 * elapsed / first : 300 + 700 * (elapsed - first) / (last - first);
    timer.style.setProperty('--progress', timer.valueAsNumber / 10 + '%');
    timer.setAttribute('aria-valuetext', '发信后 ' + secondsLabel(elapsed));
    rate.disabled = elapsed < first || finished;
    write(rate.querySelector('span'), fast && !finished ? '180×' : '快进');
    rate.setAttribute('aria-pressed', String(fast && !finished));
    rate.setAttribute('aria-label', fast && !finished ? '当前快进 180 倍，恢复原速' : '快进 180 倍');
    for (const { id, body, letter, status, name } of destinations) {
      const { phase, position } = signalAt(entry[id], elapsed);
      const answered = phase === 'returned';
      const going = phase === 'outbound' || phase === 'start';
      if (body.dataset.phase !== phase || entry !== previousEntry) {
        body.dataset.phase = phase;
        const label = {
          start: id === 'moon' ? '近' : '远', outbound: '信还在路上', arrived: '收到，立即回信',
          returning: '回信在路上', returned: '回信已到',
        }[phase];
        write(status, answered ? secondsLabel(entry[id].returned) : label);
        const tap = phase === 'start' ? '同时发给月球和火星' : phase === 'arrived' ? '看回到地球的时刻' : '看收到信的时刻';
        body.setAttribute('aria-label', name + '，' + label + (answered ? '，用时 ' + status.textContent : '') + '。' + tap);
      }
      letter.hidden = !sent || answered;
      if (letter.hidden) continue;
      const p = geometry[id];
      const ox = x + dish * (id === 'moon' ? -.045 : .28), oy = y - dish * .886;
      const distance = Math.hypot(p.x - ox, p.y - oy);
      const u = position * (1 - p.r * .95 / distance);
      const dx = ox + (p.x - ox) * u, dy = oy + (p.y - oy) * u;
      const right = (id === 'moon') !== going;
      letter.dataset.trip = going ? 'send' : 'reply';
      const angle = Math.atan2(p.y - oy, Math.abs(p.x - ox)) * (id === 'moon' ? -1 : 1);
      letter.style.transform = `translate(${dx}px,${dy}px) translate(-50%,-50%) rotate(${angle * .47}rad) scaleX(${right ? 1 : -1})`;
    }
    previousEntry = entry;
  }
  backdrop($('.echo-space'), events.signal, scene => {
    geometry = scene;
    stage.classList.toggle('echo-top-labels', scene.above);
    stage.style.setProperty('--dish', scene.station.dish + 'px');
    stage.style.setProperty('--ground', scene.station.y + 'px');
    for (const {id, body} of destinations) {
      const { x, y, r } = scene[id];
      body.style.width = Math.max(2 * r, Math.min(136, stage.clientWidth * .44)) + 'px';
      body.style.height = 2 * r + 'px';
      body.style.setProperty('--world', 2 * r + 'px');
      body.style.left = x + 'px';
      body.style.top = y - r + 'px';
    }
    paint();
  });
  return function update(next) {
    state = next;
    paint();
  };
}
