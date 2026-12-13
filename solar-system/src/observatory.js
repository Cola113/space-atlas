import "./observatory.css";
import { observe } from "./observing/viewer.js";

// These are lazy imports, including the catalogue itself (see main.js). Do not
// eagerly preload experiment code, styles, source imagery or telemetry.
const modules = import.meta.glob([
  "./missions/cassini.js", "./missions/saturn-rings.js",
  "./experiences/phobos.js", "./experiences/jupiter.js",
  "./mars-samples/index.js", "./sky-lab/mars-loop.js", "./sky-lab/venus-phases.js", "./sky-lab/analemma.js",
  "./mars-echo/index.js", "./eclipse-2027/index.js",
]);

const experiments = [
  ["rings", "星星穿过土星环", "土星环", "./missions/saturn-rings.js", "openSaturnRings", "扫过环缝，哪儿最透光？"],
  ["echo", "给月球和火星发信号", "月球与火星", "./mars-echo/index.js", "openMarsEcho", "同时发出，两地回信差多久？"],
  ["samples", "找火星上的样本管", "毅力号样本管", "./mars-samples/index.js", "openMarsSamples", "空气管和岩芯管，里面差在哪？"],
  ["venus", "看金星变成月牙", "一圆一弯的金星", "./sky-lab/venus-phases.js", "openVenusPhases", "为什么越弯，看起来越大？"],
  ["jupiter", "找木星上的影子", "木星上的影子", "./experiences/jupiter.js", "openJupiterShadows", "哪一道黑影属于木卫一？"],
  ["cassini", "飞过土卫二的冰泉", "土卫二冰泉", "./missions/cassini.js", "openCassini", "穿过冰雾时，飞船离地多高？"],
  ["phobos", "在火卫一看日食", "火卫一上露出一半的太阳", "./experiences/phobos.js", "openPhobosEclipse", "同一秒，两座站都能见光吗？"],
  ["mars-loop", "看火星掉头", "火星在星空里的回环", "./sky-lab/mars-loop.js", "openMarsLoop", "地球超车时，火星真倒退了？"],
  ["earth-eclipse", "追着月影看日全食", "长焦镜头下的日全食", "./eclipse-2027/index.js", "openEclipse2027", "换个地点，太阳何时重现？"],
  ["analemma", "看太阳画出 8 字", "地球与火星的太阳轨迹", "./sky-lab/analemma.js", "openAnalemma", "在火星拍一年，轨迹也一样吗？"],
];

function card([id, title, fallback, , , question]) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "observatory-card";
  button.dataset.experiment = id;
  button.innerHTML = '<span class="observatory-preview" aria-hidden="true">' +
    '<img alt="" width="384" height="216" loading="lazy" decoding="async"></span>' +
    '<span class="observatory-copy"><strong></strong><span></span></span>';
  const image = button.querySelector("img");
  image.addEventListener("error", () => { image.replaceWith(fallback); }, { once: true });
  image.src = "/solar-system/observatory-thumbs/" + id + ".webp";
  button.querySelector("strong").textContent = title;
  button.querySelector(".observatory-copy span").textContent = question;
  button.setAttribute("aria-label", title);
  button.setAttribute("aria-description", question);
  return button;
}

export function createObservatory({ onActive, solar } = {}) {
  const dialog = document.createElement("dialog");
  dialog.id = "observatory-dialog";
  dialog.setAttribute("aria-labelledby", "observatory-title");
  dialog.innerHTML = '<div class="observatory-body"><header class="observatory-header">' +
    '<h2 id="observatory-title">观测实验室</h2>' +
    '<button type="button" class="observatory-close" aria-label="关闭观测实验室">×</button></header>' +
    '<p class="observatory-status" role="status"></p><div class="observatory-list"><div class="observatory-grid"></div></div></div>';
  document.body.append(dialog);
  const grid = dialog.querySelector(".observatory-grid");
  const status = dialog.querySelector(".observatory-status");
  const closeButton = dialog.querySelector(".observatory-close");
  let opener = null;
  let selected = null;
  let active = false;
  let destroyed = false;
  let pending = null;
  const perId = new Map();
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
    const [, title, , path, entry] = definition;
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
      const result = observe({
        id, title, create: module.observation, signal:request.abort.signal,
        onClose: () => end(request, { back:true }),
        openTools: (restore,signal) => module[entry]({signal,onClose:restore,solar}),
      });
      if (pending !== request) { result?.dispose?.(); return; }
      request.instance = result;
      if (fromKeyboard) document.querySelector("#atlas-observation .ob-play")?.focus({preventScroll:true});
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
