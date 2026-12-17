import {
  getAttribute,
  hasAttribute,
  getClassList,
  removeAttribute,
  setAttribute,
  setClassList,
} from "../src/index.ts";

import type * as hast from "hast";
import { toHtml } from "hast-util-to-html";
import { JSDOM } from "jsdom";
import assert from "node:assert";
import test from "node:test";
import { find, html, svg } from "property-information";

const DIV = { type: "element" as const, tagName: "div", properties: {}, children: [] };

void test("preserves non-ASCII case distinctions in HTML attribute names", () => {
  for (const properties of [
    { "data-Ä": "upper", "data-ä": "lower" },
    { "data-ä": "lower", "data-Ä": "upper" },
  ]) {
    const element: hast.Element = { ...DIV, properties };
    const before = toHtml(element);
    const dom = JSDOM.fragment(before).firstElementChild;
    assert.ok(dom);
    assert.strictEqual(getAttribute(element, "data-Ä"), dom.getAttribute("data-Ä"));
    assert.strictEqual(getAttribute(element, "data-ä"), dom.getAttribute("data-ä"));

    element.properties = setAttribute(element, "id", "x");
    assert.strictEqual(toHtml(element), before.replace(">", ' id="x">'));
    element.properties = setClassList(element, ["example"]);
    assert.strictEqual(getAttribute(element, "data-Ä"), "upper");
    assert.strictEqual(getAttribute(element, "data-ä"), "lower");
    element.properties = setAttribute(element, "data-Ä", "updated");
    assert.strictEqual(getAttribute(element, "data-Ä"), "updated");
    assert.strictEqual(getAttribute(element, "data-ä"), "lower");
    const updatedDom = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(updatedDom);
    assert.strictEqual(updatedDom.getAttribute("data-Ä"), "updated");
    assert.strictEqual(updatedDom.getAttribute("data-ä"), "lower");
  }
});

void test("uses one property key for aliases that serialize to the same data attribute", () => {
  for (const name of ["datafoo", "DataFoo", "dataFoo", "data-foo"]) {
    const element: hast.Element = { ...DIV, properties: { [name]: "old" } };
    assert.strictEqual(toHtml(element), '<div data-foo="old"></div>');
    assert.strictEqual(getAttribute(element, "data-foo"), "old");
    assert.strictEqual(getAttribute(element, name), "old");
    element.properties = setAttribute(element, "data-foo", "new");
    assert.deepStrictEqual(element.properties, { dataFoo: "new" });
    assert.strictEqual(toHtml(element), '<div data-foo="new"></div>');
    assert.strictEqual(getAttribute(element, name), "new");
  }
  const element = { ...DIV, properties: { datafoo: "first", dataFoo: "second" } };
  assert.strictEqual(getAttribute(element, "data-foo"), "first");
  assert.deepStrictEqual(setAttribute(element, "id", "x"), {
    datafoo: "first",
    dataFoo: "second",
    id: "x",
  });
});

void test("treats empty boolean attributes according to the hast v3 serializer schema", () => {
  const element: Readonly<hast.Element> = Object.freeze({
    ...DIV,
    tagName: "input",
    properties: Object.freeze({ alpha: "", credentialless: "" }),
  });
  assert.strictEqual(toHtml(element), "<input>");
  assert.strictEqual(getAttribute(element, "alpha"), null);
  assert.strictEqual(getAttribute(element, "credentialless"), null);
  const properties = setAttribute(element, "id", "x");
  assert.deepStrictEqual(properties, { alpha: "", credentialless: "", id: "x" });
  assert.strictEqual(toHtml({ ...element, properties }), '<input id="x">');
});

void test("reads the first serialized value and preserves unrelated aliases on writes", () => {
  for (const properties of [
    { class: "first", className: ["second"], "data-foo": "one", dataFoo: "two" },
    { className: ["first"], class: "second", dataFoo: "one", "data-foo": "two" },
    { class: null, className: ["first"], "data-foo": false, dataFoo: "one" },
    { class: "", className: ["second"], "data-foo": 0, dataFoo: "two" },
  ]) {
    const element: Readonly<hast.Element> = Object.freeze({
      ...DIV,
      properties: Object.freeze(properties),
    });
    const dom = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(dom);
    assert.strictEqual(getAttribute(element, "class"), dom.getAttribute("class"));
    assert.strictEqual(getAttribute(element, "data-foo"), dom.getAttribute("data-foo"));
    const updated = setAttribute(element, "title", "added");
    assert.deepStrictEqual(updated, { ...properties, title: "added" });
    const normalizedDom = JSDOM.fragment(
      toHtml({ ...element, properties: updated }),
    ).firstElementChild;
    assert.ok(normalizedDom);
    assert.strictEqual(normalizedDom.getAttribute("class"), dom.getAttribute("class"));
    assert.strictEqual(normalizedDom.getAttribute("data-foo"), dom.getAttribute("data-foo"));
  }
});

void test("preserves unrelated keys, value types, and absent attributes", () => {
  const element = {
    ...DIV,
    properties: {
      hidden: true,
      download: true,
      class: ["b", "a"],
      tabindex: 0,
      title: "",
      ignored: null,
      unset: undefined,
      disabled: false,
      invalid: NaN,
    },
  };
  const properties = setAttribute(element, "title", "");
  assert.deepStrictEqual(properties, {
    hidden: true,
    download: true,
    class: ["b", "a"],
    tabindex: 0,
    title: "",
    ignored: null,
    unset: undefined,
    disabled: false,
    invalid: NaN,
  });
  assert.strictEqual(properties.class, element.properties.class);
  assert.strictEqual(toHtml({ ...element, properties }), toHtml(element));
  assert.deepStrictEqual(setAttribute({ ...element, properties }, "title", ""), properties);
});

void test("updates aliases and unknown HTML attribute casing without duplicates", () => {
  const element: Readonly<hast.Element> = Object.freeze({
    ...DIV,
    properties: Object.freeze({
      class: "old",
      className: ["later"],
      "data-foo": "old",
      CUSTOM: "first",
      custom: "later",
    }),
  });
  const target: hast.Element = { ...element };
  target.properties = setAttribute(target, "CUSTOM", "new");
  target.properties = setAttribute(target, "dataFoo", "new");
  target.properties = setClassList(target, ["new"]);
  assert.deepStrictEqual(target.properties, { className: ["new"], dataFoo: "new", custom: "new" });
  assert.strictEqual(getAttribute(target, "CUSTOM"), "new");
  assert.deepStrictEqual(getClassList(target), ["new"]);
  assert.strictEqual(toHtml(target), '<div class="new" data-foo="new" custom="new"></div>');
  assert.deepStrictEqual(element.properties, {
    class: "old",
    className: ["later"],
    "data-foo": "old",
    CUSTOM: "first",
    custom: "later",
  });
});

void test("keeps SVG context for reads and returned properties without replacing the element", () => {
  const element: hast.Element = {
    ...DIV,
    tagName: "circle",
    properties: { "stroke-linecap": "round", strokeLineCap: "butt" },
  };
  const root: hast.Root = {
    type: "root",
    children: [{ ...DIV, tagName: "svg", children: [element] }],
  };
  assert.strictEqual(getAttribute(element, "stroke-linecap", { root }), "round");
  assert.strictEqual(hasAttribute(element, "stroke-linecap", { root }), true);
  const properties = setAttribute(element, "stroke-linecap", "square", { root });
  assert.deepStrictEqual(element.properties, { "stroke-linecap": "round", strokeLineCap: "butt" });
  assert.deepStrictEqual(properties, { strokeLineCap: "square" });
  element.properties = properties;
  assert.strictEqual(getAttribute(element, "stroke-linecap", { root }), "square");
  assert.strictEqual(toHtml(root), '<svg><circle stroke-linecap="square"></circle></svg>');
});

void test("supports readonly input for all operations without changing existing properties", () => {
  const element: Readonly<hast.Element> = Object.freeze({
    ...DIV,
    properties: Object.freeze({ class: "old", "data-foo": "original" }),
  });
  assert.strictEqual(getAttribute(element, "data-foo"), "original");
  assert.strictEqual(hasAttribute(element, "class"), true);
  assert.deepStrictEqual(getClassList(element), ["old"]);
  const attributes: hast.Properties = setAttribute(element, "data-foo", "changed");
  const classes: hast.Properties = setClassList(element, ["new"]);
  assert.deepStrictEqual(attributes, { class: "old", dataFoo: "changed" });
  assert.deepStrictEqual(classes, { className: ["new"], "data-foo": "original" });
  assert.notStrictEqual(attributes, element.properties);
  assert.notStrictEqual(classes, element.properties);
  assert.deepStrictEqual(element.properties, { class: "old", "data-foo": "original" });
});

void test("preserves distinct data attributes when camel casing would merge their names", () => {
  for (const [tagName, firstName, firstValue, secondName, secondValue] of [
    ["div", "data--foo", "first", "data-foo", "second"],
    ["div", "data-foo", "second", "data--foo", "first"],
    ["svg", "data-Foo", "upper", "data-foo", "lower"],
    ["svg", "data-foo", "lower", "data-Foo", "upper"],
  ] as const) {
    const element: hast.Element = {
      ...DIV,
      tagName,
      properties: { [firstName]: firstValue, [secondName]: secondValue },
    };
    const before = toHtml(element);
    assert.strictEqual(getAttribute(element, firstName), firstValue);
    assert.strictEqual(getAttribute(element, secondName), secondValue);

    element.properties = setAttribute(element, "id", "x");
    assert.strictEqual(toHtml(element), before.replace(">", ' id="x">'));
    assert.strictEqual(getAttribute(element, firstName), firstValue);
    assert.strictEqual(getAttribute(element, secondName), secondValue);

    element.properties = setAttribute(element, secondName, "changed");
    assert.strictEqual(getAttribute(element, firstName), firstValue);
    assert.strictEqual(getAttribute(element, secondName), "changed");
    element.properties = setAttribute(element, firstName, "updated");
    assert.strictEqual(getAttribute(element, firstName), "updated");
    assert.strictEqual(getAttribute(element, secondName), "changed");
    assert.strictEqual(
      toHtml(element),
      `<${tagName} ${firstName}="updated" ${secondName}="changed" id="x"></${tagName}>`,
    );
  }
});

void test("does not invent the lowercase SVG attribute for a differently cased name", () => {
  const element = { ...DIV, tagName: "svg", properties: { "data-Foo": "upper" } };
  assert.strictEqual(getAttribute(element, "data-foo"), null);
  assert.strictEqual(hasAttribute(element, "data-foo"), false);
  const properties = setClassList(element, ["example"]);
  assert.strictEqual(
    toHtml({ ...element, properties }),
    '<svg data-Foo="upper" class="example"></svg>',
  );
});

void test("preserves mixed data property names across repeated reads and unrelated writes", () => {
  for (const name of ["datafoo-bar", "dataa-foo", "data_-foo"]) {
    const element: hast.Element = {
      ...DIV,
      properties: { "data-before": "reset", [name]: "first", "data-foo-bar": "second" },
    };
    const before = toHtml(element);
    for (let iteration = 0; iteration < 3; iteration++) {
      assert.strictEqual(getAttribute(element, name), "first");
      assert.strictEqual(getAttribute(element, "data-foo-bar"), "second");
      const properties = setAttribute(element, "id", "x");
      assert.strictEqual(toHtml({ ...element, properties }), before.replace(">", ' id="x">'));
      assert.strictEqual(properties[name], "first");
    }
    element.properties = setAttribute(element, name, "updated");
    assert.strictEqual(getAttribute(element, name), "updated");
    assert.strictEqual(getAttribute(element, "data-foo-bar"), "second");
  }
});

void test("preserves an isolated mixed data property name across calls", () => {
  for (const name of ["datafoo-bar", "dataa-foo", "data_-foo"]) {
    const element: Readonly<hast.Element> = Object.freeze({
      ...DIV,
      properties: Object.freeze({ [name]: "original" }),
    });
    for (let iteration = 0; iteration < 3; iteration++) {
      assert.strictEqual(getAttribute(element, name), "original");
      assert.strictEqual(hasAttribute(element, name), true);
      assert.deepStrictEqual(setAttribute(element, "id", "x"), {
        [name]: "original",
        id: "x",
      });
      assert.deepStrictEqual(setAttribute(element, name, "updated"), { [name]: "updated" });
      assert.deepStrictEqual(setClassList(element, ["example"]), {
        [name]: "original",
        className: ["example"],
      });
    }
    assert.deepStrictEqual(element.properties, { [name]: "original" });
  }
});

// constructor and __proto__ are valid attribute names in the DOM, but property-information@7.2.0 looks
// names up with the in operator. It matches the members inherited from Object.prototype, so find()
// returns undefined. hast-util-to-html@9.0.7 throws for the same reason. This is an upstream issue:
// https://github.com/wooorm/property-information/blob/f6f547b1ab52429dba18dcee19fd1ef4c1212b78/lib/find.js#L48-L50
void test("throws a TypeError for attribute names inherited from Object.prototype", () => {
  for (const tagName of ["div", "svg"]) {
    for (const name of ["constructor", "__proto__"]) {
      const element: hast.Element = { ...DIV, tagName };
      const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
      assert.ok(domElement);
      domElement.setAttribute(name, "value");
      assert.strictEqual(domElement.getAttribute(name), "value");

      assert.strictEqual(find(tagName === "svg" ? svg : html, name), undefined);
      assert.throws(() => getAttribute(element, name), TypeError);
      assert.throws(() => setAttribute(element, name, "value"), TypeError);
      assert.throws(() => removeAttribute(element, name), TypeError);

      const elementWithName: hast.Element = { ...element, properties: { [name]: "value" } };
      assert.throws(() => getAttribute(elementWithName, "id"), TypeError);
      assert.throws(() => setAttribute(elementWithName, "id", "value"), TypeError);
      assert.throws(() => removeAttribute(elementWithName, "id"), TypeError);
      assert.throws(() => toHtml(elementWithName), TypeError);
    }
  }
});

void test("reads only matching values and stops at the first serialized match", () => {
  const properties = Object.defineProperties(
    { class: null, className: ["first"] },
    {
      title: {
        enumerable: true,
        get() {
          assert.fail("unrelated values must not be read");
        },
      },
    },
  );
  const element = { ...DIV, properties };
  assert.strictEqual(getAttribute(element, "class"), "first");
  assert.strictEqual(getAttribute(element, "missing"), null);
  assert.strictEqual(hasAttribute(element, "class"), true);
  assert.deepStrictEqual(getClassList(element), ["first"]);
});

void test("replaces all matching aliases including absent values at the first matching position", () => {
  const element = {
    ...DIV,
    properties: {
      id: "before",
      class: null,
      title: "between",
      className: undefined,
      CLASS: false,
      "data-foo": "first",
      dataFoo: "second",
    },
  };
  const properties = setClassList(element, ["new"]);
  assert.deepStrictEqual(properties, {
    id: "before",
    className: ["new"],
    title: "between",
    "data-foo": "first",
    dataFoo: "second",
  });
  assert.deepStrictEqual(Object.keys(properties), [
    "id",
    "className",
    "title",
    "data-foo",
    "dataFoo",
  ]);
  assert.strictEqual(element.properties.class, null);
});
