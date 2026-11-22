// Lesson companion: one interactive element per visible slide in the taught brief.
export const SLIDES = [
  {slide: 1, section: "Introduction", title: "How GPS knows where you are"},
  {slide: 2, section: "Introduction", title: "What this lesson covers"},
  {slide: 3, section: "Introduction", title: "Why care?"},
  {slide: 4, section: "Introduction", title: "GPS through the years"},
  {slide: 5, section: "Introduction", title: "Segments and services"},
  {slide: 6, section: "Introduction", title: "The space segment"},
  {slide: 7, section: "Introduction", title: "Four steps to a position"},
  {slide: 8, section: "Basic positioning", title: "Trilateration"},
  {slide: 9, section: "Basic positioning", title: "Clock error (Delta T)"},
  {slide: 11, section: "The GPS signal", title: "The legacy GPS signal"},
  {slide: 12, section: "The GPS signal", title: "Coarse/Acquisition code"},
  {slide: 13, section: "The GPS signal", title: "C/A ranging code"},
  {slide: 14, section: "The GPS signal", title: "The navigation message"},
  {slide: 15, section: "The GPS signal", title: "Precise P(Y) code"},
  {slide: 16, section: "Startup", title: "GPS startup"},
  {slide: 17, section: "Startup", title: "Cold start"},
  {slide: 18, section: "Startup", title: "Cold start signal acquisition"},
  {slide: 21, section: "Startup", title: "Acquisition in time: first guess"},
  {slide: 22, section: "Startup", title: "Acquisition in time: second attempt"},
  {slide: 23, section: "Startup", title: "Acquisition in time: full correlation"},
  {slide: 24, section: "Startup", title: "Warm and hot start"},
  {slide: 25, section: "Startup", title: "Position vs velocity"},
  {slide: 26, section: "Intermediate theory", title: "Satellite geometry (DOP)"},
  {slide: 27, section: "Intermediate theory", title: "Atmospheric delay"},
  {slide: 28, section: "Intermediate theory", title: "Orbit, receiver noise and multipath"},
  {slide: 73, section: "Other GNSS", title: "Other constellations"},
  {slide: 85, section: "Augmentation", title: "Augmentation concepts"},
  {slide: 86, section: "Augmentation", title: "SBAS and GBAS"},
  {slide: 87, section: "Augmentation", title: "Global SBAS coverage"},
  {slide: 97, section: "Modernisation", title: "GPS modernisation"},
  {slide: 122, section: "NAVWAR", title: "Where you aren't"},
  {slide: 124, section: "NAVWAR", title: "GPS interference maps"},
  {slide: 125, section: "NAVWAR", title: "Deliberate, accidental, environmental"},
  {slide: 126, section: "NAVWAR", title: "Deliberate action"},
  {slide: 127, section: "NAVWAR", title: "Types of jamming"},
  {slide: 128, section: "NAVWAR", title: "Jammer power and reach"},
  {slide: 132, section: "NAVWAR", title: "Counter-jamming"},
  {slide: 135, section: "NAVWAR", title: "Jamming impacts"},
  {slide: 136, section: "NAVWAR", title: "Jamming in the cockpit"},
  {slide: 139, section: "NAVWAR", title: "Spoofing: denial"},
  {slide: 140, section: "NAVWAR", title: "Spoofing: deception"},
  {slide: 141, section: "NAVWAR", title: "Spoofing maps"},
  {slide: 143, section: "NAVWAR", title: "Civilian spoofing"},
  {slide: 144, section: "NAVWAR", title: "What deception spoofing looks like"},
  {slide: 145, section: "NAVWAR", title: "Counter-spoofing (RAIM)"},
  {slide: 146, section: "NAVWAR", title: "Cyber"},
  {slide: 147, section: "NAVWAR", title: "Kinetic action"},
  {slide: 148, section: "NAVWAR", title: "Space weather"},
  {slide: 149, section: "NAVWAR", title: "Receiver choices"},
];

const PARTS = ["part-a", "part-b", "part-c", "part-d", "part-e", "part-f"];

export async function loadWidgets(importer = (name) => import(`./slides/${name}.js`)) {
  const widgets = new Map(), failures = [];
  await Promise.all(PARTS.map(async (name) => {
    try {
      const module = await importer(name);
      for (const widget of module.widgets || []) widgets.set(widget.slide, widget);
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  }));
  return {widgets, failures};
}

function element(tag, attributes = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === "text") node.textContent = value;
    else if (key === "className") node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

export function initialState(widget) {
  const state = {};
  for (const control of widget.controls || []) if (control.type !== "button") state[control.id] = control.value;
  return state;
}

// Builds the controls, canvas and readout for one widget and runs it until unmounted.
export function mountWidget(widget, container, {now = () => performance.now(), frame = (cb) => requestAnimationFrame(cb), cancel = (id) => cancelAnimationFrame(id)} = {}) {
  const state = initialState(widget);
  const prefix = `slide${widget.slide}`;
  const canvas = element("canvas", {width: widget.canvas?.width ?? 720, height: widget.canvas?.height ?? 420, className: "lesson-canvas", "aria-label": widget.canvasLabel || widget.objective || "Interactive diagram"});
  const readout = element("p", {className: "feedback lesson-readout", role: "status", "aria-live": "polite"});
  const controlsBox = element("div", {className: "experiment-controls lesson-controls"});
  const inputs = new Map();
  let mounted = true, frameId = null, start = now(), last = start;
  const api = {
    canvas, state, width: canvas.width, height: canvas.height, t: 0, dt: 0,
    set(id, value) {
      state[id] = value;
      const input = inputs.get(id);
      if (input) {
        if (input.type === "checkbox") input.checked = Boolean(value); else input.value = String(value);
        updateOutput(id);
      }
    },
    redraw: () => draw(),
    restart() { start = now(); api.t = 0; },
  };
  const outputs = new Map();
  function updateOutput(id) {
    const control = (widget.controls || []).find((item) => item.id === id);
    const output = outputs.get(id);
    if (output && control) output.textContent = control.format ? control.format(state[id], state) : control.type === "select" ? "" : String(state[id]);
  }
  for (const control of widget.controls || []) {
    const id = `${prefix}-${control.id}`;
    if (control.type === "button") {
      const button = element("button", {className: "secondary", type: "button", id, text: control.label});
      button.addEventListener("click", () => { control.action?.(state, api); draw(); });
      controlsBox.append(button);
      continue;
    }
    if (control.type === "checkbox") {
      const input = element("input", {type: "checkbox", id});
      input.checked = Boolean(control.value);
      input.addEventListener("change", () => { state[control.id] = input.checked; control.onChange?.(state, api); draw(); });
      inputs.set(control.id, input);
      controlsBox.append(element("label", {className: "range-option", for: id}, [input, ` ${control.label}`]));
      continue;
    }
    const output = element("output", {for: id});
    outputs.set(control.id, output);
    const label = element("label", {for: id}, [control.label, output]);
    let input;
    if (control.type === "select") {
      input = element("select", {id});
      for (const [value, text] of control.options) input.append(element("option", {value, text}));
      input.value = String(control.value);
      input.addEventListener("change", () => { state[control.id] = input.value; updateOutput(control.id); control.onChange?.(state, api); draw(); });
    } else {
      input = element("input", {type: "range", id, min: control.min, max: control.max, step: control.step ?? 1, value: control.value});
      input.addEventListener("input", () => { state[control.id] = Number(input.value); updateOutput(control.id); control.onChange?.(state, api); draw(); });
    }
    inputs.set(control.id, input);
    controlsBox.append(label, input);
    updateOutput(control.id);
  }
  const point = (event) => {
    const bounds = canvas.getBoundingClientRect();
    return {x: (event.clientX - bounds.left) * canvas.width / bounds.width, y: (event.clientY - bounds.top) * canvas.height / bounds.height, buttons: event.buttons ?? 0};
  };
  if (widget.onPointer) {
    canvas.classList.add("interactive");
    for (const type of ["pointerdown", "pointermove", "pointerup"]) {
      canvas.addEventListener(type, (event) => {
        if (type === "pointerdown") canvas.setPointerCapture?.(event.pointerId);
        if (widget.onPointer({type: type.slice(7), ...point(event)}, state, api)) draw();
      });
    }
  }
  const ctx = canvas.getContext("2d");
  function draw() {
    if (!mounted) return;
    for (const id of outputs.keys()) updateOutput(id);
    let result;
    try {
      result = widget.draw(ctx, state, api);
    } catch (error) {
      result = {text: `This element could not be drawn: ${error.message}`, tone: "error"};
    }
    const message = typeof result === "string" ? {text: result} : result || {text: ""};
    readout.textContent = message.text;
    readout.classList.toggle("error", message.tone === "error");
    readout.classList.toggle("lesson-ok", message.tone === "ok");
    readout.hidden = !message.text;
  }
  function tick() {
    if (!mounted) return;
    const time = now();
    api.dt = Math.min(0.1, (time - last) / 1000); api.t = (time - start) / 1000; last = time;
    if (!document.hidden && !container.closest?.("[hidden]")) draw();
    frameId = frame(tick);
  }
  widget.init?.(state, api);
  const prompts = widget.prompts?.length ? element("div", {className: "lesson-prompts"}, [element("h3", {text: "Try this"}), element("ol", {}, widget.prompts.map((prompt) => element("li", {text: prompt})))]) : null;
  const notes = widget.notes ? element("details", {className: "small lesson-notes"}, [element("summary", {text: "Model notes and limits"}), element("p", {text: widget.notes})]) : null;
  container.replaceChildren(
    element("div", {className: "experiment-layout lesson-layout"}, [element("div", {className: "lesson-stage"}, [canvas, readout]), controlsBox]),
    prompts, notes,
  );
  if (!(widget.controls || []).length) controlsBox.hidden = true;
  if (widget.animate) frameId = frame(tick); else draw();
  return {state, api, draw, unmount() { mounted = false; if (frameId !== null) cancel(frameId); }};
}

export function createLesson(root = document) {
  const byId = (id) => root.getElementById(id);
  const nav = byId("lesson-slide-nav"), stage = byId("lesson-stage"), heading = byId("lesson-title");
  const eyebrow = byId("lesson-eyebrow"), objective = byId("lesson-objective"), counter = byId("lesson-counter");
  let widgets = new Map(), current = null, index = 0;
  const buttons = [];
  let section = "";
  for (const [position, slide] of SLIDES.entries()) {
    if (slide.section !== section) {
      section = slide.section;
      nav.append(element("p", {className: "companion-section", text: section}));
    }
    const button = element("button", {className: "companion-button", type: "button", "data-slide": slide.slide}, [element("span", {className: "slide-number", text: String(slide.slide)}), ` ${slide.title}`]);
    button.addEventListener("click", () => show(position, true));
    buttons.push(button); nav.append(button);
  }
  function show(position, updateHash = false) {
    index = (position + SLIDES.length) % SLIDES.length;
    const slide = SLIDES[index], widget = widgets.get(slide.slide);
    current?.unmount(); current = null;
    buttons.forEach((button, i) => { button.classList.toggle("active", i === index); if (i === index) button.setAttribute("aria-current", "true"); else button.removeAttribute("aria-current"); });
    eyebrow.textContent = `SLIDE ${slide.slide} · ${slide.section.toUpperCase()}`;
    heading.textContent = widget?.title || slide.title;
    objective.textContent = widget?.objective || "";
    counter.textContent = `${index + 1} of ${SLIDES.length}`;
    if (widget) current = mountWidget(widget, stage);
    else stage.replaceChildren(element("p", {className: "feedback", text: "This element is still loading or is unavailable."}));
    if (updateHash && typeof history !== "undefined") history.replaceState(null, "", `#slide-${slide.slide}`);
  }
  function fromHash() {
    const match = /^#slide-(\d+)$/.exec(location.hash);
    const position = match ? SLIDES.findIndex((slide) => slide.slide === Number(match[1])) : -1;
    return position;
  }
  byId("lesson-prev").addEventListener("click", () => show(index - 1, true));
  byId("lesson-next").addEventListener("click", () => show(index + 1, true));
  byId("lesson-present").addEventListener("click", (event) => {
    const page = byId("lesson");
    const on = page.classList.toggle("presenting");
    event.currentTarget.setAttribute("aria-pressed", String(on));
    event.currentTarget.textContent = on ? "Exit presenting view" : "Presenting view";
  });
  root.addEventListener("keydown", (event) => {
    if (byId("lesson").hidden || event.altKey || event.ctrlKey || event.metaKey) return;
    if (["INPUT", "SELECT", "TEXTAREA"].includes(event.target?.tagName)) return;
    if (["ArrowRight", "PageDown"].includes(event.key)) { event.preventDefault(); show(index + 1, true); }
    if (["ArrowLeft", "PageUp"].includes(event.key)) { event.preventDefault(); show(index - 1, true); }
  });
  const ready = loadWidgets().then((result) => {
    widgets = result.widgets;
    if (result.failures.length) console.warn("Lesson elements failed to load", result.failures);
    show(Math.max(0, fromHash()));
    return result;
  });
  return {show, ready, fromHash, get index() { return index; }};
}
