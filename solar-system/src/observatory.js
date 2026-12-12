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
  ["cassini", "沿卡西尼航迹穿过冰泉", "拖动真实航迹，停在一次仪器采样发生的位置。", "土卫二", "档案", "./missions/cassini.js", "openCassini", "arc"],
  ["phobos", "在火卫一追第一缕阳光", "把两处落点拨到同一秒，看太阳何时露出。", "火卫一", "星历", "./experiences/phobos.js", "openPhobosEclipse", "eclipse"],
  ["rings", "用一颗星照穿土星环", "拖动背景星，看看哪道环缝能透过星光。", "土星", "实验", "./missions/saturn-rings.js", "openSaturnRings", "rings"],
  ["samples", "跟毅力号找十支样本管", "翻看车辙和投放记录，找到每支样本的实拍。", "火星", "档案", "./mars-samples/index.js", "openMarsSamples", "track"],
  ["mars-loop", "亲手画出火星逆行", "拖着地球走，看火星怎样在恒星之间画圈。", "火星", "星历", "./sky-lab/mars-loop.js", "openMarsLoop", "track"],
  ["jupiter", "木星的三颗月亮和三道影子", "拨动时间，分开辨认月亮与投在木星上的影子。", "木星", "星历", "./experiences/jupiter.js", "openJupiterShadows", "discs"],
  ["echo", "给火星发个回声", "同一刻向月球和火星发信号，看谁先回。", "地月 · 火星", "实验", "./mars-echo/index.js", "openMarsEcho", "echo"],
  ["earth-eclipse", "追 2027 年日全食的月影", "沿地球上的预测食带追踪月影，比较全食时长。", "地球", "预测", "./eclipse-2027/index.js", "openEclipse2027", "arc"],
  ["venus", "金星越近，为什么亮面越细？", "用同一把角尺比较不同日期的金星大小和亮弧。", "金星", "星历", "./sky-lab/venus-phases.js", "openVenusPhases", "eclipse"],
  ["analemma", "画出一整年的太阳轨迹", "锁定当地钟点比较地球的 8 字与火星的水滴。", "地球 · 火星", "星历", "./sky-lab/analemma.js", "openAnalemma", "analemma"],
];

const glyph = {
  arc: '<circle cx="39" cy="38" r="22"/><path d="M4 64C33 50 42 17 75 11"/><circle cx="52" cy="27" r="3" class="node"/>',
  eclipse: '<circle cx="36" cy="38" r="22"/><path d="M40 16a22 22 0 0 0 0 44 25 25 0 0 1 0-44Z"/><path d="M8 70h56"/>',
  rings: '<circle cx="40" cy="40" r="16"/><g transform="rotate(-27 40 40)"><ellipse cx="40" cy="40" rx="36" ry="9"/><ellipse cx="40" cy="40" rx="28" ry="6"/></g><circle cx="65" cy="24" r="2.5" class="node"/>',
  track: '<path d="M9 64 24 46 20 18 54 24 41 44 72 59"/><circle cx="9" cy="64" r="3" class="node"/><circle cx="20" cy="18" r="3" class="node"/><circle cx="41" cy="44" r="3" class="node"/><circle cx="72" cy="59" r="3" class="node"/>',
  discs: '<circle cx="40" cy="40" r="25"/><path d="M23 21c3 8 32 9 37 5M15 35c12 4 42 4 50 0M17 49c17-6 39-2 46 1M27 60c7-5 16-4 22-3"/><circle cx="31" cy="35" r="4" class="node"/><circle cx="54" cy="47" r="3" class="node"/>',
  echo: '<circle cx="13" cy="42" r="5"/><circle cx="67" cy="42" r="10"/><path d="M23 32h29m-4-4 4 4-4 4M52 54H24m4-4-4 4 4 4"/><circle cx="35" cy="32" r="2.5" class="node"/>',
  analemma: '<path d="M45 11c-18-6-28 12-13 27 11 11 17 21 6 31-12 5-22-11-15-22 8-12 37-21 22-36Z"/><circle cx="41" cy="11" r="3" class="node"/><path d="M13 73h53"/>',
};

function card([id, title, description, world, kind, , , illustration], index) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "observatory-card";
  button.dataset.experiment = id;
  button.dataset.kind = kind;
  button.innerHTML = '<svg class="observatory-glyph" viewBox="0 0 80 80" focusable="false" aria-hidden="true">' +
    glyph[illustration] + '</svg><span class="observatory-card-index"></span><span class="observatory-meta"></span>' +
    '<strong></strong><span class="observatory-summary"></span><span class="observatory-cta" aria-hidden="true">进入实验　↗</span>';
  button.querySelector(".observatory-card-index").textContent = String(index + 1).padStart(2, "0");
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
    '<p>十个可以亲手操作的太阳系实验。从真实任务档案、星历或光学数据出发。</p></div>' +
    '<button type="button" class="observatory-close" aria-label="关闭观测实验室">×</button></header>' +
    '<div class="observatory-select" role="group" aria-label="按类别筛选"></div>' +
    '<p class="observatory-status" role="status"></p><div class="observatory-list" tabindex="0" aria-label="实验列表"><div class="observatory-grid"></div>' +
    '<footer>实测数据、几何计算与画面示意，会在各实验里分别标明。</footer></div></div>';
  document.body.append(dialog);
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
      for (const item of filterBox.children) item.setAttribute("aria-pressed", String(item.textContent === group));
      for (const item of grid.children) item.hidden = group !== "全部" && item.dataset.kind !== group;
    });
    filterBox.append(button);
  }
  experiments.forEach((entry, index) => {
    const button = card(entry, index);
    perId.set(entry[0], button);
    grid.append(button);
    button.addEventListener("click", () => void launch(entry[0]));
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
    (perId.get(focus) || closeButton).focus({ preventScroll: true });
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

  async function launch(id) {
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