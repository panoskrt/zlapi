/**
 * A tiny, dependency-free XML → DOM-like tree, just enough of the DOM API for @tmcw/togeojson
 * (getElementsByTagName[NS], getAttribute, attributes, childNodes, parentNode, nodeType, nodeName,
 * tagName, localName, textContent, normalize). Web Workers have no DOMParser, and route files must be
 * parsed off the main thread (PLAN §11.1 / T-104).
 */

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, body: string) => {
    if (body.startsWith('#x')) return String.fromCodePoint(parseInt(body.slice(2), 16));
    if (body.startsWith('#')) return String.fromCodePoint(parseInt(body.slice(1), 10));
    return ENTITIES[body] ?? m;
  });
}

/** Array with the NodeList `item()` accessor. */
export class MiniNodeList extends Array<MiniNode> {
  item(index: number): MiniNode | null {
    return this[index] ?? null;
  }
}

export class MiniNode {
  parentNode: MiniElement | MiniDocument | null = null;
  readonly childNodes: MiniNodeList = new MiniNodeList();
  constructor(
    readonly nodeType: number,
    readonly nodeName: string,
    readonly data = '',
  ) {}

  get textContent(): string {
    if (this.nodeType === 3 || this.nodeType === 4) return this.data;
    return this.childNodes.map((c) => (c.nodeType === 8 ? '' : c.textContent)).join('');
  }

  normalize(): void {
    // Adjacent text nodes are already merged by the parser.
  }

  protected collect(match: (el: MiniElement) => boolean, out: MiniElement[]): MiniElement[] {
    for (const child of this.childNodes) {
      if (child instanceof MiniElement) {
        if (match(child)) out.push(child);
        child.collect(match, out);
      }
    }
    return out;
  }

  getElementsByTagName(name: string): MiniElement[] {
    return this.collect((el) => name === '*' || el.tagName === name, []);
  }

  getElementsByTagNameNS(ns: string | null, localName: string): MiniElement[] {
    return this.collect(
      (el) =>
        (ns === '*' || el.namespaceURI === ns) && (localName === '*' || el.localName === localName),
      [],
    );
  }
}

export class MiniElement extends MiniNode {
  readonly localName: string;
  readonly prefix: string | null;
  namespaceURI: string | null = null;
  readonly attributes: { name: string; value: string; nodeName: string; nodeValue: string }[];

  constructor(
    readonly tagName: string,
    attrs: [string, string][],
  ) {
    super(1, tagName);
    const colon = tagName.indexOf(':');
    this.prefix = colon >= 0 ? tagName.slice(0, colon) : null;
    this.localName = colon >= 0 ? tagName.slice(colon + 1) : tagName;
    this.attributes = attrs.map(([name, value]) => ({
      name,
      value,
      nodeName: name,
      nodeValue: value,
    }));
  }

  getAttribute(name: string): string | null {
    return this.attributes.find((a) => a.name === name)?.value ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.some((a) => a.name === name);
  }
}

export class MiniDocument extends MiniNode {
  constructor() {
    super(9, '#document');
  }

  get documentElement(): MiniElement | null {
    return this.childNodes.find((c): c is MiniElement => c instanceof MiniElement) ?? null;
  }
}

const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gy;
const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export function parseXml(xml: string): MiniDocument {
  const doc = new MiniDocument();
  let current: MiniElement | MiniDocument = doc;
  const nsStack: Map<string, string>[] = [new Map<string, string>()];

  const append = (node: MiniNode): void => {
    node.parentNode = current;
    current.childNodes.push(node);
  };
  const appendText = (text: string, type: 3 | 4): void => {
    const last = current.childNodes[current.childNodes.length - 1];
    if (type === 3 && last?.nodeType === 3) {
      current.childNodes[current.childNodes.length - 1] = Object.assign(
        new MiniNode(3, '#text', last.data + text),
        { parentNode: current },
      );
      return;
    }
    append(new MiniNode(type, type === 3 ? '#text' : '#cdata-section', text));
  };

  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while (TOKEN.lastIndex < xml.length && (m = TOKEN.exec(xml)) !== null) {
    const [whole, cdata, closeName, openName, attrText, selfClose, text] = m;
    if (whole.startsWith('<!--') || whole.startsWith('<?') || whole.startsWith('<!DOCTYPE')) {
      continue;
    }
    if (cdata !== undefined) {
      appendText(cdata, 4);
    } else if (closeName !== undefined) {
      if (current instanceof MiniElement && current.tagName === closeName) {
        current = current.parentNode ?? doc;
        nsStack.pop();
      } else {
        throw new Error('xml.mismatched_tag');
      }
    } else if (openName !== undefined) {
      const attrs: [string, string][] = [];
      ATTR.lastIndex = 0;
      let a: RegExpExecArray | null;
      while ((a = ATTR.exec(attrText ?? '')) !== null) {
        attrs.push([a[1] ?? '', decodeEntities(a[2] ?? a[3] ?? '')]);
      }
      const scope = new Map<string, string>(nsStack[nsStack.length - 1]);
      for (const [name, value] of attrs) {
        if (name === 'xmlns') scope.set('', value);
        else if (name.startsWith('xmlns:')) scope.set(name.slice(6), value);
      }
      const el = new MiniElement(openName, attrs);
      el.namespaceURI = scope.get(el.prefix ?? '') ?? null;
      append(el);
      if (selfClose !== '/') {
        current = el;
        nsStack.push(scope);
      }
    } else if (text !== undefined) {
      if (current !== doc) appendText(decodeEntities(text), 3);
    }
  }
  if (current !== doc) throw new Error('xml.unclosed_tag');
  if (!doc.documentElement) throw new Error('xml.empty');
  return doc;
}
