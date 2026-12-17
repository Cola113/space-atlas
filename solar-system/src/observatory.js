import "./observatory.css";
import { observe } from "./observing/viewer.js";

// These are lazy imports, including the catalogue itself (see main.js). Do not
// eagerly preload experiment code, styles, source imagery or telemetry.
const modules = import.meta.glob([
  "./missions/cassini.js", "./missions/saturn-rings.js",
  "./experiences/phobos.js", "./experiences/jupiter.js",
  "./mars-samples/index.js", "./sky-lab/mars-loop.js", "./sky-lab/venus-phases.js", "./sky-lab/analemma.js",
  "./sky-lab/lunar-libration.js", "./sky-lab/gravity-assist.js",
  "./sky-lab/laplace-resonance.js", "./sky-lab/earth-seasons.js",
  "./sky-lab/horseshoe-orbit.js", "./sky-lab/mercury-resonance.js",
  "./sky-lab/lagrange-jwst.js", "./sky-lab/kepler-area.js",
  "./mars-echo/index.js", "./eclipse-2027/index.js",
]);

import { experiments, observations, shotMoments } from './experiment-catalog.js';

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

export function createObservatory({ onActive, solar, returnToMoment } = {}) {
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
    if (back && !destroyed && shotMoments.has(entry.id)) {
      setActive(false);
      returnToMoment(entry.id, error);
    } else if (back && !destroyed) {
      showPicker({ error, focus: entry.id });
    } else {
      if (dialog.open) dialog.close();
      setActive(false);
      if (opener?.isConnected && opener.checkVisibility?.()) opener.focus({ preventScroll: true });
    }
  }

  async function launch(id, fromKeyboard = false, options = null) {
    if (destroyed || pending) return;
    const definition = observations.find((item) => item[0] === id);
    if (!definition) return;
    const [, title, , path, entry] = definition;
    if (!modules[path]) {
      const error = "这一项尚未加入当前测试包。";
      if (shotMoments.has(id)) returnToMoment(id, error);
      else showPicker({ error, focus: id });
      return;
    }
    if (!shotMoments.has(id)) selected = id;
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
        id, title, fromMoment: shotMoments.has(id), create: module.observation, signal:request.abort.signal,
        initialPosition: options?.initialPosition,
        initialChoice: options?.initialChoice,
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
    open({ source = null, id = null, options = null } = {}) {
      if (destroyed || active) return;
      opener = source;
      if (!shotMoments.has(id)) showPicker({ focus: selected });
      if (id) void launch(id, false, options);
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
