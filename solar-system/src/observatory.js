import "./observatory.css";

// These are lazy imports, including the catalogue itself (see main.js). Do not
// eagerly preload experiment code, styles, source imagery or telemetry.
const modules = import.meta.glob([
  "./missions/cassini.js", "./missions/saturn-rings.js",
  "./experiences/phobos.js", "./experiences/jupiter.js",
  "./mars-samples/index.js", "./sky-lab/mars-loop.js", "./sky-lab/venus-phases.js", "./sky-lab/analemma.js",
  "./mars-echo/index.js", "./eclipse-2027/index.js",
]);

const experiments = [
  ["cassini", "穿过冰泉，哪一刻读数最高？", "顺着卡西尼号的航迹，找最高的蓝点。", "土卫二", "档案", "./missions/cassini.js", "openCassini"],
  ["phobos", "太阳在哪儿先露头？", "同一秒换个站点，看太阳露出多少。", "火卫一", "星历", "./experiences/phobos.js", "openPhobosEclipse"],
  ["rings", "哪道土星环能藏住星星？", "把星星移进环缝，看看亮度怎么变。", "土星", "实验", "./missions/saturn-rings.js", "openSaturnRings"],
  ["samples", "毅力号把样本留在哪儿？", "点地图上的编号，看样本管实拍。", "火星", "档案", "./mars-samples/index.js", "openMarsSamples"],
  ["mars-loop", "火星怎么倒着走了？", "拖动地球，看火星在星空里掉头。", "火星", "星历", "./sky-lab/mars-loop.js", "openMarsLoop"],
  ["jupiter", "影子怎么比月亮还多？", "换个时刻，数一数木星上的黑点。", "木星", "星历", "./experiences/jupiter.js", "openJupiterShadows"],
  ["echo", "发出信号，多久能收到回音？", "切换火星和月球，比较光往返的时间。", "地月 · 火星", "实验", "./mars-echo/index.js", "openMarsEcho"],
  ["earth-eclipse", "在哪儿看日全食更久？", "沿 2027 年的预测食带，比较全食时长。", "地球", "预测", "./eclipse-2027/index.js", "openEclipse2027"],
  ["venus", "金星也有阴晴圆缺？", "对照两天的金星，看亮弧怎么换边。", "金星", "星历", "./sky-lab/venus-phases.js", "openVenusPhases"],
  ["analemma", "太阳一年能画出什么形状？", "换个钟点，对比地球的 8 字和火星的水滴。", "地球 · 火星", "星历", "./sky-lab/analemma.js", "openAnalemma"],
];

function card([id, title, description, world, kind]) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "observatory-card";
  button.dataset.experiment = id;
  button.dataset.kind = kind;
  button.innerHTML = '<span class="observatory-preview" aria-hidden="true">' +
    '<img alt="" width="384" height="216" loading="lazy" decoding="async"></span>' +
    '<span class="observatory-meta"></span><strong></strong><span class="observatory-summary"></span>';
  const image = button.querySelector("img");
  image.addEventListener("error", () => { image.replaceWith(world); }, { once: true });
  image.src = "/solar-system/observatory-thumbs/" + id + ".webp";
  button.querySelector(".observatory-meta").textContent = world + " · " + kind;
  button.querySelector("strong").textContent = title;
  button.querySelector(".observatory-summary").textContent = description;
  return button;
}

export function createObservatory({ onActive, solar } = {}) {
  const dialog = document.createElement("dialog");
  dialog.id = "observatory-dialog";
  dialog.setAttribute("aria-labelledby", "observatory-title");
  dialog.innerHTML = '<div class="observatory-body"><header class="observatory-header">' +
    '<div><div class="observatory-eyebrow">SOLAR SYSTEM / FIELD LAB</div><h2 id="observatory-title">观测实验室</h2>' +
    '<p>选个问题，点绿色按钮看变化，或自己动手调。</p></div>' +
    '<button type="button" class="observatory-close" aria-label="关闭观测实验室">×</button></header>' +
    '<div class="observatory-select" role="group" aria-label="按类别筛选"></div>' +
    '<p class="observatory-status" role="status"></p><div class="observatory-list" tabindex="0" aria-label="实验列表"><div class="observatory-grid"></div>' +
    '<footer>实测数据、几何计算与画面示意，会在各实验里分别标明。</footer></div></div>';
  document.body.append(dialog);
  const list = dialog.querySelector(".observatory-list");
  const grid = dialog.querySelector(".observatory-grid");
  const status = dialog.querySelector(".observatory-status");
  const filterBox = dialog.querySelector(".observatory-select");
  const closeButton = dialog.querySelector(".observatory-close");
  let opener = null;
  let selected = null;
  let active = false;
  let destroyed = false;
  let pending = null;
  let filter = "全部";
  const perId = new Map();
  const filters = ["全部", "档案", "星历", "实验", "预测"];
  for (const group of filters) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = group;
    button.setAttribute("aria-pressed", String(group === filter));
    button.addEventListener("click", () => {
      filter = group;
      list.scrollTop = 0;
      for (const item of filterBox.children) item.setAttribute("aria-pressed", String(item.textContent === group));
      for (const item of grid.children) item.hidden = group !== "全部" && item.dataset.kind !== group;
    });
    filterBox.append(button);
  }
  experiments.forEach((entry) => {
    const button = card(entry);
    perId.set(entry[0], button);
    grid.append(button);
    button.addEventListener("click", (event) => void launch(entry[0], event.detail === 0));
  });

  const setActive = (value) => {
    if (active === value) return;
    active = value;
    onActive?.(value);
  };

  function showPicker({ error = "", focus = null } = {}) {
    if (destroyed) return;
    dialog.removeAttribute("aria-busy");
    status.textContent = error;
    setActive(true);
    if (!dialog.open) dialog.showModal();
    const card = perId.get(focus);
    if (card && !card.hidden) card.focus();
    else closeButton.focus({ preventScroll: true });
  }

  function end(entry, { back = false, error = "" } = {}) {
    if (pending !== entry) return;
    pending = null;
    entry.abort.abort();
    try { entry.instance?.dispose?.(); } catch (cause) { console.error("observatory disposal", cause); }
    if (back && !destroyed) {
      showPicker({ error, focus: entry.id });
    } else {
      if (dialog.open) dialog.close();
      setActive(false);
      if (opener?.isConnected && opener.checkVisibility?.()) opener.focus({ preventScroll: true });
    }
  }

  async function launch(id, fromKeyboard = false) {
    if (destroyed || pending) return;
    const definition = experiments.find((item) => item[0] === id);
    if (!definition) return;
    const [, title, , , , path, entry] = definition;
    if (!modules[path]) {
      showPicker({ error: "这一项尚未加入当前测试包。", focus: id });
      return;
    }
    selected = id;
    setActive(true);
    const request = { id, abort: new AbortController(), instance: null, phase: "import" };
    pending = request;
    status.textContent = "正在打开「" + title + "」…";
    dialog.setAttribute("aria-busy", "true");
    try {
      const module = await modules[path]();
      if (pending !== request) return;
      if (dialog.open) dialog.close("launch");
      request.phase = "experiment";
      if (typeof module[entry] !== "function") throw new Error("Missing observatory entry: " + entry);
      const result = await module[entry]({
        signal: request.abort.signal, onClose: () => end(request, { back: true }), solar,
      });
      if (pending !== request) { result?.dispose?.(); return; }
      request.instance = result;
      // A keyboard visitor can press Enter again to compare rather than
      // landing on the exit button or tabbing through every toolbar.
      if (fromKeyboard) document.querySelector("dialog[open] .lab-guide-action")?.focus({ preventScroll: true });
      if (!result || typeof result.dispose !== "function") throw new Error("Missing observatory disposer: " + entry);
    } catch (cause) {
      if (pending !== request) return;
      console.error("observatory launch", cause);
      end(request, { back: true, error: "没有打开「" + title + "」。可再点一次重试。" });
    }
  }

  const close = () => {
    if (pending) { end(pending); return; }
    if (dialog.open) dialog.close();
    setActive(false);
    if (opener?.isConnected && opener.checkVisibility?.()) opener.focus({ preventScroll: true });
  };

  closeButton.addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  dialog.addEventListener("close", () => {
    // A queued close event from switching into an experiment must not cancel
    // the new dialog or a picker reopened synchronously by an entry.
    if (!dialog.open && pending?.phase !== "experiment" && active) close();
  });

  return {
    open({ source = null, id = null } = {}) {
      if (destroyed || active) return;
      opener = source;
      showPicker({ focus: selected });
      if (id) void launch(id);
    },
    close,
    get active() { return active; },
    dispose() {
      if (destroyed) return;
      destroyed = true;
      close();
      dialog.remove();
    },
  };
}