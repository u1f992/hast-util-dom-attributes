import type * as hast from "hast";
import { find, html, svg } from "property-information";

type Space = "html" | "svg";

export interface GetAttributeOptions {
  root?: Readonly<hast.Root>;
}

export type SetAttributeOptions = GetAttributeOptions;

export type NormalizeAttributesOptions = GetAttributeOptions;

function findElementSpace(
  parent: Readonly<hast.Root | hast.Element>,
  target: Readonly<hast.Element>,
  space: Space,
): Space | undefined {
  const children =
    parent.type === "element" && parent.tagName === "template" && space === "html"
      ? (parent.content?.children ?? [])
      : parent.children;

  for (const child of children) {
    if (child.type !== "element") continue;
    const childSpace = space === "html" && child.tagName === "svg" ? "svg" : space;
    if (child === target) return childSpace;
    const descendantSpace = findElementSpace(child, target, childSpace);
    if (descendantSpace) return descendantSpace;
  }
  return undefined;
}

function findElementSchema(element: Readonly<hast.Element>, root?: Readonly<hast.Root>) {
  const rootSpace = root ? findElementSpace(root, element, "html") : undefined;
  return rootSpace === "svg" || (rootSpace === undefined && element.tagName === "svg") ? svg : html;
}

function stringifyAttributeValue(
  info: ReturnType<typeof find>,
  initialValue: NonNullable<hast.Element["properties"]>[string],
): string | null {
  let value = initialValue;

  if (info.overloadedBoolean && (value === info.attribute || value === "")) {
    value = true;
  } else if (info.boolean || (info.overloadedBoolean && typeof value !== "string")) {
    value = Boolean(value);
  }

  if (
    value === undefined ||
    value === null ||
    value === false ||
    (typeof value === "number" && Number.isNaN(value))
  ) {
    return null;
  }
  if (value === true) return "";
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).join(info.commaSeparated ? ", " : " ");
  }
  return String(value);
}

export function getAttribute(
  element: Readonly<hast.Element>,
  qualifiedName: string,
  options?: Readonly<GetAttributeOptions>,
): string | null {
  const schema = findElementSchema(element, options?.root);
  const requestedInfo = find(schema, qualifiedName);
  const requestedAttribute =
    schema.space === "html" ? requestedInfo.attribute.toLowerCase() : requestedInfo.attribute;
  const props = (element.properties ?? {}) as NonNullable<hast.Element["properties"]>;

  for (const propertyName in props) {
    const propertyInfo = find(schema, propertyName);
    const propertyAttribute =
      schema.space === "html" ? propertyInfo.attribute.toLowerCase() : propertyInfo.attribute;
    if (propertyAttribute !== requestedAttribute) continue;
    const value = stringifyAttributeValue(propertyInfo, props[propertyName]);
    if (value !== null) return value;
  }
  return null;
}

export function hasAttribute(
  element: Readonly<hast.Element>,
  qualifiedName: string,
  options?: Readonly<GetAttributeOptions>,
): boolean {
  return getAttribute(element, qualifiedName, options) !== null;
}

export function setAttribute(
  element: hast.Element,
  qualifiedName: string,
  value: string,
  options?: Readonly<SetAttributeOptions>,
): void {
  const schema = findElementSchema(element, options?.root);
  const info = find(schema, qualifiedName);
  element.properties ??= {};
  element.properties[info.property] = value;
}

// Ordered set parsing splits on WHATWG Infra's ASCII whitespace: https://infra.spec.whatwg.org/#ascii-whitespace
const ASCII_WHITESPACE = /[\t\n\f\r ]+/u;

function parseClassList(value: string): string[] {
  return [...new Set(value.split(ASCII_WHITESPACE).filter(Boolean))];
}

export function getClassList(element: Readonly<hast.Element>): string[] {
  return parseClassList(getAttribute(element, "class") ?? "");
}

export function setClassList(element: hast.Element, classNames: readonly string[]): void {
  setAttribute(element, "class", parseClassList(classNames.join(" ")).join(" "));
}

export function normalizeAttributes(
  element: Readonly<hast.Element>,
  options?: Readonly<NormalizeAttributesOptions>,
): hast.Element {
  const schema = findElementSchema(element, options?.root);
  const properties = element.properties ?? {};
  const normalized = new Map<string, hast.Properties[string]>();
  for (const name in properties) {
    const info = find(schema, name);
    if (stringifyAttributeValue(info, properties[name]) === null) continue;
    const attribute = schema.space === "html" ? info.attribute.toLowerCase() : info.attribute;
    const property = find(schema, attribute).property;
    if (!normalized.has(property)) normalized.set(property, properties[name]);
  }
  return { ...element, properties: Object.fromEntries(normalized) };
}
