# hast-util-dom-attributes

`getAttribute`, `hasAttribute`, `setAttribute`, `getClassList`, `setClassList`, and `normalizeAttributes` for [hast](https://github.com/syntax-tree/hast) elements, consistent with the DOM.

In hast, the values of the `properties` record may be, in addition to the intuitively reasonable `string`, `boolean`, `number`, and `(string | number)[]`, also `null` and `undefined` ([v2](https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/types/hast/v2/index.d.ts)/[v3](https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/types/hast/index.d.ts)). This is convenient when constructing a tree, but things get a bit complicated when you want to check for presence or obtain a string in a type-safe way.

Below are the results observed from the input/output of [hast-util-to-html](https://github.com/syntax-tree/hast-util-to-html). You can see that simply relying on truthy/falsy or using `String` does not yield correct results.

| `properties: `         | `toHtml(node)`             |
| ---------------------- | -------------------------- |
| `undefined` (v2)       | `<div></div>`              |
| `{}`                   | `<div></div>`              |
| `{ foo: true }`        | `<div foo></div>`          |
| `{ foo: false }`       | `<div></div>`              |
| `{ foo: 42 }`          | `<div foo="42"></div>`     |
| `{ foo: 0 }`           | `<div foo="0"></div>`      |
| `{ foo: "bar" }`       | `<div foo="bar"></div>`    |
| `{ foo: "" }`          | `<div foo=""></div>`       |
| `{ foo: [42, "bar"] }` | `<div foo="42 bar"></div>` |
| `{ foo: [] }`          | `<div foo=""></div>`       |
| `{ foo: null }`        | `<div></div>`              |
| `{ foo: undefined }`   | `<div></div>`              |

Writing attributes with both camel case and kebab case names can create collisions. For example, both `dataFoo` and `data-foo` serialize to `data-foo`. If both keys are present, the resulting HTML contains duplicate attributes, and the value read by the DOM or `getAttribute` depends on their insertion order. Using `setAttribute` as the single entry point for writes normalizes both names to `dataFoo`, preventing this collision.

In hast, both `class` and `className` correspond to the HTML `class` attribute, and their values can be strings or arrays. For example, `{ class: "foo bar" }`, `{ class: ["foo", "bar"] }`, `{ className: "foo bar" }`, and `{ className: ["foo", "bar"] }` all serialize to `class="foo bar"`. Reading a property directly therefore requires handling both names and both value forms to determine which classes an element has. `getClassList` provides access to those classes without making callers account for these differences in representation.

When writing class names back to hast, `setClassList` handles converting the list to an attribute value and choosing the corresponding property name, so callers do not need to manage the representation themselves.

External hast trees may already contain attribute names such as `class` or `data-foo`, while writes through these utilities use `className` or `dataFoo`. Use the element returned by `normalizeAttributes(element)` before applying setters to establish a consistent property representation without changing the input. The returned element is a shallow copy with a new `properties` record; other fields are shared with the input. When aliases collide, the first value that would be serialized is retained, matching `getAttribute`. For nested SVG elements, pass `{ root }` so normalization uses the original element's namespace. The returned copy is not part of that tree; operations that locate elements by identity must use the original element or a tree containing the copy.
