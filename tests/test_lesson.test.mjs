import test from "node:test";
import assert from "node:assert/strict";
import {SLIDES, loadWidgets, initialState} from "../web/lesson.js";

const VISIBLE_SLIDES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27, 28, 73, 85, 86, 87, 97, 122, 124, 125, 126, 127, 128, 132, 135, 136, 139, 140, 141, 143, 144, 145, 146, 147, 148, 149];

test("the companion lists every visible slide of the brief once, in order", () => {
  assert.deepEqual(SLIDES.map((slide) => slide.slide), VISIBLE_SLIDES);
});

test("a failing part is reported without hiding the others", async () => {
  const {widgets, failures} = await loadWidgets(async (name) => {
    if (name === "part-b") throw new Error("boom");
    return {widgets: name === "part-a" ? [{slide: 1}] : []};
  });
  assert.deepEqual([...widgets.keys()], [1]);
  assert.deepEqual(failures, ["part-b: boom"]);
});

test("initial state comes from control defaults and ignores buttons", () => {
  const state = initialState({controls: [{id: "a", type: "range", value: 2}, {id: "b", type: "checkbox", value: false}, {id: "go", type: "button"}]});
  assert.deepEqual(state, {a: 2, b: false});
});

test("every visible slide has an interactive element", async () => {
  const {widgets, failures} = await loadWidgets((name) => import(`../web/slides/${name}.js`));
  assert.deepEqual(failures, []);
  assert.deepEqual(VISIBLE_SLIDES.filter((slide) => !widgets.has(slide)), []);
});
