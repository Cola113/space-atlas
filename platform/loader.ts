import { sceneById } from './scenes.js';
import './loader.css';

export type LoaderTheme = 'solar-system' | 'black-hole' | 'orion-nebula' | 'whirlpool-galaxy' | 'pillars-of-creation' | 'surface';

export interface LoaderFact {
  tag: string;
  text: string;
  vignette: string;
}

export interface LoaderController {
  setProgress(fraction: number, status?: string): void;
  setStatus(status: string): void;
  finish(immediate?: boolean): void;
  hideImmediate(): void;
  dispose(): void;
}

const CIRCUMFERENCE = 2 * Math.PI * 72;

function formatEpochDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

function earthSeasonDispatch(now: Date): LoaderFact {
  const month = now.getUTCMonth() + 1;
  const day = now.getUTCDate();
  const epoch = formatEpochDate(now);
  let detail: string;
  if (month === 12 || month <= 2) {
    detail = '地球此刻运行在近日点附近，北半球处于冬季，日地距离比盛夏反而更近约 500 万公里。';
  } else if (month >= 3 && month <= 5) {
    detail = '太阳直射点正跨过赤道北移，北半球迎来春季，火星与地球的相对会合角持续变化。';
  } else if (month >= 6 && month <= 8) {
    detail = '地球运行在远日点附近，虽然北半球正值盛夏，但地球此刻其实离太阳最远。';
  } else {
    detail = '地球正由远日点向近日点加速滑行，轨道公转线速度约 29.8 公里/秒。';
  }
  return {
    tag: `LIVE EPHEMERIS · ${epoch} (${month}/${day})`,
    text: detail,
    vignette: 'light-beam',
  };
}

const MINI_VIGNETTES: Record<string, string> = {
  'light-beam': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="9" cy="20" r="5" fill="#ffd27d"/>
      <circle cx="9" cy="20" r="8" fill="#ffb84d" opacity="0.22"/>
      <line x1="15" y1="20" x2="31" y2="20" stroke="rgba(255,255,255,0.22)" stroke-width="1" stroke-dasharray="2 2"/>
      <circle class="mini-photon" cx="13" cy="20" r="1.8" fill="#ffffff"/>
      <circle cx="33" cy="20" r="3.4" fill="#6aa9ff"/>
      <path d="M31.5 18.6c1 .2 1.8 1.2 1.6 2.5" stroke="#a7e3b9" stroke-width="1.1" fill="none" stroke-linecap="round"/>
    </svg>`,
  'saturn-float': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <g class="mini-bob">
        <ellipse cx="20" cy="18" rx="14" ry="3.8" fill="none" stroke="#e6c88e" stroke-width="1.6" opacity="0.85"/>
        <circle cx="20" cy="18" r="6.2" fill="#d9b97c"/>
        <path d="M7.5 19.2c4 2.2 21 2.2 25 0" fill="none" stroke="#f5e3be" stroke-width="1.4" stroke-linecap="round"/>
      </g>
      <path d="M6 31q4-2.2 8 0t8 0 8 0 4 0" fill="none" stroke="#6aa9ff" stroke-width="1.2" opacity="0.6" stroke-linecap="round"/>
    </svg>`,
  'mars-tilt': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <line x1="13" y1="7" x2="27" y2="33" stroke="rgba(255,255,255,0.28)" stroke-width="1" stroke-dasharray="2 2"/>
      <circle cx="20" cy="20" r="9.5" fill="#c7623d"/>
      <path d="M12.5 19c4 1.6 9.5-.8 14.5 2.4" stroke="#8d381d" stroke-width="1.6" fill="none" opacity="0.65"/>
      <ellipse class="mini-mars-cap" cx="16.4" cy="11.7" rx="4.3" ry="1.8" transform="rotate(-24 16.4 11.7)" fill="#f3eee8"/>
    </svg>`,
  'ganymede-aurora': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <path d="M8 20c0-9 5.5-15 12-15s12 6 12 15-5.5 15-12 15S8 29 8 20Z" fill="none" stroke="rgba(106,169,255,0.26)" stroke-width="1" stroke-dasharray="2.2 2"/>
      <circle cx="20" cy="20" r="8.5" fill="#7c7a77"/>
      <path class="mini-aurora-wave" d="M13.2 13.6c3.8-2.6 9.8-2.6 13.6 0" fill="none" stroke="#60d5ff" stroke-width="2" stroke-linecap="round"/>
      <path class="mini-aurora-wave" d="M14 26.8c3.4 2.2 8.6 2.2 12 0" fill="none" stroke="#7ea2ff" stroke-width="1.7" stroke-linecap="round" opacity="0.85"/>
    </svg>`,
  'venus-spin': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="8.5" fill="#e2c897"/>
      <g class="mini-spin-ccw">
        <path d="M10 14a11.5 11.5 0 0 1 18-3" fill="none" stroke="#ffffff" stroke-width="1.3" stroke-linecap="round" opacity="0.8"/>
        <path d="M27.5 10.2l1.4 2.6-2.9.2" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="mini-spin-cw">
        <path d="M30 26a11.5 11.5 0 0 1-18 3" fill="none" stroke="#fc3d21" stroke-width="1.2" stroke-linecap="round" opacity="0.75"/>
      </g>
    </svg>`,
  'io-plume': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="25" r="10" fill="#d9be63"/>
      <circle cx="17" cy="23" r="1.8" fill="#8b4513" opacity="0.7"/>
      <circle cx="20" cy="15.2" r="1.4" fill="#fc3d21"/>
      <path class="mini-plume" d="M20 15C20 8 13.5 7 11 13" fill="none" stroke="#ffcf77" stroke-width="1.5" stroke-linecap="round"/>
      <path class="mini-plume" d="M20 15C20 8 26.5 7 29 13" fill="none" stroke="#ffcf77" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`,
  'jupiter-storm': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="10.5" fill="#cfa782"/>
      <path d="M10.5 16.5h19M10 23.5h20" stroke="#9d6d4d" stroke-width="1.8" opacity="0.55"/>
      <g class="mini-spin-ccw">
        <ellipse cx="22.5" cy="22.5" rx="4" ry="2.6" fill="#d96b43" stroke="#f5d9bf" stroke-width="0.9"/>
      </g>
    </svg>`,
  'titan-lakes': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="10" fill="#d49c52"/>
      <ellipse cx="20" cy="14.5" rx="5.5" ry="2.2" fill="#2d3c4e" opacity="0.8"/>
      <g class="mini-glint">
        <path d="M20 11v7M16.5 14.5h7" stroke="#fff6d6" stroke-width="1.3" stroke-linecap="round"/>
      </g>
    </svg>`,
  'black-hole-lens': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <path class="mini-lens-ray" d="M4 11c9 0 12 3 16 9s7 9 16 9" fill="none" stroke="#ffcf7d" stroke-width="1.3" stroke-linecap="round"/>
      <path class="mini-lens-ray" d="M4 29c9 0 12-3 16-9s7-9 16-9" fill="none" stroke="#6aa9ff" stroke-width="1.1" stroke-linecap="round" opacity="0.7"/>
      <circle cx="20" cy="20" r="6.2" fill="#05070b" stroke="#ffba66" stroke-width="1.4"/>
    </svg>`,
  'orion-birth': `
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle class="mini-ripple" cx="20" cy="20" r="12" fill="none" stroke="#6aa9ff" stroke-width="1.1" opacity="0.55"/>
      <circle cx="20" cy="20" r="10" fill="#cf5c8c" opacity="0.22"/>
      <circle class="al-orion-star" cx="17.5" cy="18" r="1.7" fill="#ffffff"/>
      <circle class="al-orion-star" cx="23" cy="17.5" r="1.4" fill="#b7dcff"/>
      <circle class="al-orion-star" cx="21.5" cy="23" r="1.6" fill="#ffffff"/>
      <circle class="al-orion-star" cx="16.5" cy="22.5" r="1.1" fill="#ffd9b3"/>
    </svg>`,
};

function buildFacts(theme: LoaderTheme): LoaderFact[] {
  const now = new Date();
  if (theme === 'black-hole') {
    return [
      { tag: 'RELATIVITY · 01', text: '黑洞阴影的视直径约为事件视界半径的 2.6 倍，因为掠过光子球的光线会被引力强烈捕获。', vignette: 'black-hole-lens' },
      { tag: 'DOPPLER BEAMING · 02', text: '高速旋向观测者的吸积盘一侧会因相对论多普勒聚束而显著更亮、色温更偏蓝白。', vignette: 'black-hole-lens' },
      { tag: 'GRAVITATIONAL LENS · 03', text: '黑洞正后方的吸积盘并没有被挡住——强引力把它的光线弯折到了阴影的上下方。', vignette: 'black-hole-lens' },
      { tag: 'TIME DILATION · 04', text: '越靠近事件视界，引力时间膨胀越剧烈；在远处看来，坠落时钟的指针几乎会冻结在视界边缘。', vignette: 'light-beam' },
    ];
  }
  if (theme === 'orion-nebula') {
    return [
      { tag: 'M42 / NGC 1976 · 01', text: '猎户座星云距地球约 1,344 光年，是肉眼可见距离我们最近的大质量恒星诞生地。', vignette: 'orion-birth' },
      { tag: 'TRAPEZIUM CLUSTER · 02', text: '核心“梯形星团”由四颗年轻炙热的大质量恒星主导，强烈紫外辐射正雕琢出云海中的发光空腔。', vignette: 'orion-birth' },
      { tag: 'PROTOPLANETARY DISKS · 03', text: '哈勃望远镜在 M42 中拍到上百个原行星盘（Proplyds），每一枚都在孕育未来的行星系统。', vignette: 'light-beam' },
    ];
  }
  if (theme === 'whirlpool-galaxy') {
    return [
      { tag: 'M51 · 01', text: '在涡状星系的旋臂上，粉红色的发光气体标出了许多恒星诞生的地方。', vignette: 'orion-birth' },
      { tag: 'HUBBLE · 02', text: '选择「尘埃对照」，可以比较同一片天区的可见光影像和减去大部分星光的近红外图。', vignette: 'light-beam' },
    ];
  }
  if (theme === 'pillars-of-creation') {
    return [
      { tag: 'M16 · 创生之柱', text: '在哈勃的可见光照片上，左侧像是一根高耸的尘柱。把三维模型转向侧面，就能看到前后错开的两团尘云。', vignette: 'orion-birth' },
      { tag: 'TRAPPIST-1 · 系外行星', text: '从 TRAPPIST-1e 望去，邻近的 d 和 f 在最接近时，视直径可超过地球上看到的满月。', vignette: 'light-beam' },
    ];
  }
  return [
    earthSeasonDispatch(now),
    { tag: 'LIGHT TIME · 太阳系尺度', text: '太阳光以每秒 30 万公里飞驰，抵达地球需约 8 分 20 秒，抵达冥王星则要超过 5 个小时。', vignette: 'light-beam' },
    { tag: 'MARS SEASONS · 火星极冠', text: '火星自转轴倾角约 25.2°，与地球相近；南北两极的二氧化碳干冰霜盖会随季节大幅伸缩。', vignette: 'mars-tilt' },
    { tag: 'GANYMEDE · 唯一磁层卫星', text: '木卫三比水星还大，也是太阳系唯一拥有自身内禀磁场的卫星，南北中高纬常年舞动着极光卵。', vignette: 'ganymede-aurora' },
    { tag: 'SATURN DENSITY · 气态巨星', text: '土星平均密度约 0.69 g/cm³，比水还轻；它壮丽的光环宽达数十万公里，主环厚度却常不足百米。', vignette: 'saturn-float' },
    { tag: 'VENUS RETROGRADE · 逆向自转', text: '金星自转方向与地球相反，太阳从西边升起；且自转一圈（243 天）比绕太阳公转一年还慢。', vignette: 'venus-spin' },
    { tag: 'IO VOLCANISM · 潮汐熔炉', text: '木卫一是太阳系火山最活跃的世界，木星与轨道共振的潮汐拉扯在它表面催生了数百座活火山。', vignette: 'io-plume' },
    { tag: 'TITAN SEAS · 甲烷湖海', text: '土卫六的浓厚氮气云霾之下，北极散布着液态甲烷与乙烷汇成的真实湖海，在特定角度可反射阳光。', vignette: 'titan-lakes' },
    { tag: 'GREAT RED SPOT · 百年风暴', text: '木星大红斑是一场持续至少数百年的巨型反气旋风暴，外围风速超过每秒百米。', vignette: 'jupiter-storm' },
  ];
}

export function heroEmblemMarkup(theme: LoaderTheme): string {
  const outer = `
    <circle class="al-dial-ring" cx="80" cy="80" r="72"/>
    <circle class="al-dial-ticks" cx="80" cy="80" r="66"/>
    <circle class="al-dial-progress" cx="80" cy="80" r="72"
      stroke-dasharray="${CIRCUMFERENCE.toFixed(1)}"
      stroke-dashoffset="${CIRCUMFERENCE.toFixed(1)}"/>
    <g class="al-sweep">
      <line x1="80" y1="8" x2="80" y2="15" stroke="#fc3d21" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="80" cy="8" r="2.2" fill="#fc3d21"/>
    </g>
    <line x1="80" y1="3" x2="80" y2="6" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
    <line x1="80" y1="154" x2="80" y2="157" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
    <line x1="3" y1="80" x2="6" y2="80" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
    <line x1="154" y1="80" x2="157" y2="80" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
  `;

  if (theme === 'surface') {
    return `<svg viewBox="0 0 160 160" aria-hidden="true">
      ${outer}
      <circle class="al-descent-pulse" cx="80" cy="80" r="44" fill="none" stroke="rgba(106,169,255,0.5)" stroke-width="1.2"/>
      <circle class="al-descent-pulse delay" cx="80" cy="80" r="44" fill="none" stroke="rgba(252,61,33,0.42)" stroke-width="1.1"/>
      <path d="M34 106a64 64 0 0 1 92 0" fill="none" stroke="rgba(245,247,250,0.45)" stroke-width="1.5"/>
      <line x1="80" y1="36" x2="80" y2="90" stroke="rgba(255,255,255,0.24)" stroke-width="1" stroke-dasharray="3 3"/>
      <path d="M72 80h16M80 72v16" stroke="#f5f7fa" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="80" cy="80" r="3" fill="#fc3d21"/>
    </svg>`;
  }

  return `<svg viewBox="0 0 160 160" aria-hidden="true">
    ${outer}
    <image href="${sceneById(theme)!.icon}" x="22" y="22" width="116" height="116"/>
  </svg>`;
}

export function surfaceFactForSite(siteName?: string): string {
  const facts = [
    '地表天空中的太阳、行星、卫星与亮星均由同一套实时物理星历计算。',
    '可拖动环顾 360° 全景，滚轮或双指缩放还能像望远镜一样拉近主星与卫星。',
    '太阳、行星的角直径与地平高度均按真实公里距离与实测半径换算。',
    `${siteName || '此落点'}的时间流速与轨道视图实时同步，可随时暂停或倒放观测日升月落。`,
  ];
  return facts[Math.floor(Math.random() * facts.length)];
}

export function mountSceneLoader(
  host: HTMLElement | null,
  options: {
    theme: LoaderTheme;
    eyebrow: string;
    title: string;
    initialStatus: string;
    indeterminate?: boolean;
    progressId?: string;
    statusId?: string;
  },
): LoaderController {
  if (!host) {
    return {
      setProgress() {},
      setStatus() {},
      finish() {},
      hideImmediate() {},
      dispose() {},
    };
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const facts = buildFacts(options.theme);
  let factIndex = 0;
  let highestProgress = 0;
  let disposed = false;
  let hideTimer = 0;
  let swapTimer = 0;
  let rotateTimer = 0;

  host.classList.add('atlas-loader');
  host.classList.remove('is-leaving');
  host.innerHTML = `
    <div class="atlas-loader-core">
      <div class="atlas-loader-stage">${heroEmblemMarkup(options.theme)}</div>
      <div class="atlas-loader-head">
        <span class="atlas-loader-eyebrow"><i aria-hidden="true"></i><span>${options.eyebrow}</span></span>
        <h2 class="atlas-loader-title">${options.title}</h2>
      </div>
      <div class="atlas-loader-meter">
        <div class="atlas-loader-track${options.indeterminate ? ' is-indeterminate' : ''}">
          <div ${options.progressId ? `id="${options.progressId}"` : ''} class="atlas-loader-fill"></div>
        </div>
        <div class="atlas-loader-meta">
          <small ${options.statusId ? `id="${options.statusId}"` : ''} class="atlas-loader-status" role="status">${options.initialStatus}</small>
          <span class="atlas-loader-percent" aria-hidden="true">${options.indeterminate ? 'SYNC' : '0%'}</span>
        </div>
      </div>
      <button type="button" class="atlas-dispatch" aria-label="切换下一条天文简讯">
        <span class="atlas-dispatch-icon"></span>
        <span class="atlas-dispatch-body">
          <span class="atlas-dispatch-top">
            <span class="atlas-dispatch-tag"></span>
            <span class="atlas-dispatch-next">换一条 ›</span>
          </span>
          <p class="atlas-dispatch-text"></p>
        </span>
      </button>
    </div>
  `;

  const fillEl = host.querySelector<HTMLElement>('.atlas-loader-fill')!;
  const trackEl = host.querySelector<HTMLElement>('.atlas-loader-track')!;
  const statusEl = host.querySelector<HTMLElement>('.atlas-loader-status')!;
  const percentEl = host.querySelector<HTMLElement>('.atlas-loader-percent')!;
  const dialProgress = host.querySelector<SVGCircleElement>('.al-dial-progress');
  const dispatchBtn = host.querySelector<HTMLButtonElement>('.atlas-dispatch')!;
  const dispatchIcon = host.querySelector<HTMLElement>('.atlas-dispatch-icon')!;
  const dispatchTag = host.querySelector<HTMLElement>('.atlas-dispatch-tag')!;
  const dispatchText = host.querySelector<HTMLElement>('.atlas-dispatch-text')!;

  const renderFact = (index: number, animate: boolean) => {
    const fact = facts[index % facts.length];
    const apply = () => {
      dispatchIcon.innerHTML = MINI_VIGNETTES[fact.vignette] || MINI_VIGNETTES['light-beam'];
      dispatchTag.textContent = fact.tag;
      dispatchText.textContent = fact.text;
    };
    if (!animate || reducedMotion) {
      apply();
      return;
    }
    dispatchBtn.classList.add('is-swapping');
    window.clearTimeout(swapTimer);
    swapTimer = window.setTimeout(() => {
      if (disposed) return;
      apply();
      dispatchBtn.classList.remove('is-swapping');
    }, 180);
  };

  const scheduleRotate = () => {
    window.clearInterval(rotateTimer);
    if (facts.length <= 1) return;
    rotateTimer = window.setInterval(() => {
      if (disposed || host.hidden) return;
      factIndex = (factIndex + 1) % facts.length;
      renderFact(factIndex, true);
    }, 5200);
  };

  renderFact(0, false);
  scheduleRotate();

  const onDispatchClick = () => {
    if (disposed || host.hidden) return;
    factIndex = (factIndex + 1) % facts.length;
    renderFact(factIndex, true);
    scheduleRotate();
  };
  dispatchBtn.addEventListener('click', onDispatchClick);

  const setProgress = (fraction: number, status?: string) => {
    if (disposed) return;
    const clamped = Math.max(highestProgress, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
    highestProgress = clamped;
    trackEl.classList.remove('is-indeterminate');
    fillEl.style.width = `${(clamped * 100).toFixed(1)}%`;
    percentEl.textContent = `${Math.round(clamped * 100)}%`;
    if (dialProgress) {
      dialProgress.style.strokeDashoffset = `${(CIRCUMFERENCE * (1 - clamped)).toFixed(1)}`;
    }
    if (status) statusEl.textContent = status;
  };

  const setStatus = (status: string) => {
    if (!disposed) statusEl.textContent = status;
  };

  const stopTimers = () => {
    window.clearTimeout(hideTimer);
    window.clearTimeout(swapTimer);
    window.clearInterval(rotateTimer);
  };

  const hideImmediate = () => {
    stopTimers();
    host.classList.remove('is-leaving');
    host.hidden = true;
  };

  const finish = (immediate = false) => {
    if (disposed) return;
    setProgress(1);
    stopTimers();
    if (immediate || reducedMotion) {
      host.hidden = true;
      return;
    }
    host.classList.add('is-leaving');
    hideTimer = window.setTimeout(() => {
      host.hidden = true;
      host.classList.remove('is-leaving');
    }, 280);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stopTimers();
    dispatchBtn.removeEventListener('click', onDispatchClick);
  };

  return { setProgress, setStatus, finish, hideImmediate, dispose };
}
