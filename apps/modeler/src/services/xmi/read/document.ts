/**
 * An XMI file as a set of UML elements that point at each other. It hides how
 * each tool writes the same thing: a reference as an attribute or as a child,
 * a type under one prefix or another, a text in its body or in its value.
 */

/** Put before every id, so that no id of the file reads the same as a name in it. */
export const ID_PREFIX = 'xmi:';

const STANDARD_TYPES: Record<string, string> = {
  Integer: 'int', Boolean: 'boolean', Real: 'double', UnlimitedNatural: 'int', EString: 'String', EInt: 'int',
  EBoolean: 'boolean', EDouble: 'double', EFloat: 'float', ELong: 'long', EDate: 'Date',
};

/** The name of a type that is in another file: `…PrimitiveTypes.library.uml#String`, `EAJava_int`. */
function outsideType(reference: string): string {
  const name = decodeURIComponent(reference.split('#').pop()!).replace(/^EA(?:Java|CSharp|ANSI|none)?_/i, '').replace(/\?.*$/, '');
  return STANDARD_TYPES[name] ?? name;
}

/** Tools keep here, in words of their own, what they also say in UML. */
const isPrivate = (el: Element) => el.localName === 'Extension' || el.localName === 'Documentation';

const attribute = (el: Element, name: string) =>
  [...el.attributes].find((a) => a.localName === name && a.name !== name)?.value;

export class XmiFile {
  /** Version of the exporter, when the file was written by LibreUML. */
  readonly ownVersion: string | undefined;
  /** Kind of diagram, when the file says it. */
  readonly diagramType: string | undefined;
  readonly name: string;
  readonly roots: Element[];
  private readonly prefix: string;
  private readonly byId = new Map<string, Element>();
  private readonly taken = new Set<Element>();
  private readonly stereotypes = new Map<string, string[]>();

  constructor(text: string, prefix: string = ID_PREFIX) {
    this.prefix = prefix;
    const doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml');
    const error = doc.getElementsByTagName('parsererror')[0];
    if (error || !doc.documentElement) throw new Error(`XMI parse error: ${error?.textContent ?? 'empty file'}`);

    const exporter = [...doc.getElementsByTagName('*')].find((el) => el.localName === 'Documentation' && el.getAttribute('exporter') === 'LibreUML');
    this.ownVersion = exporter ? exporter.getAttribute('exporterVersion') ?? '1.0' : undefined;

    const isRoot = (el: Element) => ['Model', 'Package'].includes(el.localName);
    const top = doc.documentElement;
    const found = isRoot(top) ? [top] : [...top.children].filter(isRoot);
    this.roots = found.length > 0 ? found : [top];
    this.name = this.roots[0].getAttribute('name') ?? '';
    this.roots.forEach((root) => this.index(root));
    this.diagramType = this.annotation(this.roots[0], 'type') ?? (this.isOldDomain() ? 'DOMAIN_MODEL_DIAGRAM' : undefined);

    // A stereotype applied from a profile sits beside the model and points into it.
    for (const el of isRoot(top) ? [] : [...top.children]) {
      const base = [...el.attributes].find((a) => /^base_/.test(a.name))?.value;
      if (base) this.stereotypes.set(this.prefix + base, [...(this.stereotypes.get(this.prefix + base) ?? []), el.localName]);
    }
  }

  /** Version 1 did not say the kind, and wrote concepts as classes: only this told them apart. */
  private isOldDomain(): boolean {
    return this.ownVersion === '1.0' && [...this.byId].some(([id, el]) =>
      id.startsWith(`${this.prefix}design_`) || (el.localName === 'ownedEnd' && el.hasAttribute('lower')));
  }

  private index(el: Element): void {
    if (isPrivate(el)) return;
    const id = attribute(el, 'id');
    if (id) this.byId.set(this.prefix + id, el);
    for (const child of el.children) this.index(child);
  }

  /** What version 1 of LibreUML wrote beside the model. */
  oldNote(el: Element, key: string): string | undefined {
    if (this.ownVersion !== '1.0') return undefined;
    const id = this.idOf(el).slice(this.prefix.length);
    return [...el.ownerDocument.getElementsByTagName('eAnnotations')].filter((a) => a.getAttribute('references') === id)
      .flatMap((a) => this.children(a, 'details')).find((d) => d.getAttribute('key') === key)?.getAttribute('value') ?? undefined;
  }

  private annotation(el: Element, key: string): string | undefined {
    return this.children(el, 'eAnnotations').filter((a) => a.getAttribute('source') === 'LibreUML')
      .flatMap((a) => this.children(a, 'details')).find((d) => d.getAttribute('key') === key)?.getAttribute('value') ?? undefined;
  }

  /** `Class`, for `uml:Class`. */
  typeOf(el: Element | undefined): string {
    return (el && attribute(el, 'type')?.split(':').pop()) ?? '';
  }

  idOf(el: Element): string {
    const id = attribute(el, 'id');
    if (id) return this.prefix + id;
    // Whatever has no id gets one, always the same while the file is read.
    const made = `${this.prefix}unnamed_${this.byId.size}`;
    el.setAttributeNS('http://schema.omg.org/spec/XMI/2.1', 'xmi:id', made.slice(this.prefix.length));
    this.byId.set(made, el);
    return made;
  }

  get(id: string | undefined): Element | undefined {
    return id ? this.byId.get(id) : undefined;
  }

  children(el: Element, ...tags: string[]): Element[] {
    return [...el.children].filter((child) => (tags.length === 0 ? !isPrivate(child) : tags.includes(child.localName)));
  }

  /** Every element under one, itself left out, in the order of the file. */
  within(el: Element): Element[] {
    return this.children(el).flatMap((child) => [child, ...this.within(child)]);
  }

  /** The ids something points at, written either way. */
  refs(el: Element, name: string): string[] {
    const written = el.getAttribute(name)?.split(/\s+/).filter(Boolean) ?? [];
    const pointed = this.children(el, name).map((child) => attribute(child, 'idref')).filter((id): id is string => !!id);
    return [...new Set([...written, ...pointed])].map((id) => this.prefix + id);
  }

  ref(el: Element, name: string): string | undefined {
    return this.refs(el, name)[0];
  }

  flag(el: Element, name: string): boolean {
    return el.getAttribute(name) === 'true';
  }

  /** Marks what has been read, so that the rest can be told. */
  take<T extends Element | undefined>(el: T): T {
    if (el) this.taken.add(el);
    return el;
  }

  /** What an expression says, in its body, its value or its name. */
  text(el: Element | undefined): string {
    if (!el) return '';
    const type = this.typeOf(el);
    const body = this.children(el, 'body').map((b) => b.textContent ?? '').join('\n') || el.getAttribute('body');
    if (body) return body.trim();
    const value = el.getAttribute('value') ?? el.getAttribute('symbol');
    if (value !== null) return value;
    // Tools leave out a value that is the default of its type.
    if (type === 'LiteralInteger' || type === 'LiteralUnlimitedNatural') return '0';
    if (type === 'LiteralBoolean') return 'false';
    if (type === 'LiteralNull') return 'null';
    return this.text(this.children(el, 'expr', 'specification')[0]) || (el.getAttribute('name') ?? '');
  }

  /** The type of a member as it reads, and what it points at if that is in the file. */
  typeName(el: Element): { name: string; id?: string } | undefined {
    const id = this.ref(el, 'type');
    const target = this.get(id);
    if (target) return { name: target.getAttribute('name') || 'Object', id };
    const outside = this.children(el, 'type')[0]?.getAttribute('href') ?? id?.slice(this.prefix.length);
    return outside ? { name: outsideType(outside) } : undefined;
  }

  /** Keywords, and stereotypes of a profile. */
  stereotypesOf(el: Element): string[] {
    const keywords = this.children(el, 'eAnnotations').filter((a) => a.getAttribute('source')?.endsWith('/UML'))
      .flatMap((a) => this.children(a, 'details')).flatMap((d) => d.getAttribute('key') ?? []);
    return [...keywords, ...(this.stereotypes.get(this.idOf(el)) ?? [])];
  }

  /** `3`, `0..*`, or nothing if it is not said. */
  multiplicity(el: Element): string | undefined {
    const [lower, upper] = ['lowerValue', 'upperValue'].map((tag) => this.children(el, tag)[0]);
    const [least, most] = ['lower', 'upper'].map((name) => el.getAttribute(name));
    if (!lower && !upper && !least && !most) return undefined;
    const low = lower ? this.text(lower) : least ?? '1';
    const high = (upper ? this.text(upper) : most ?? '1').replace(/^-1$/, '*');
    return low === high ? low : `${low}..${high}`;
  }

  /** The kinds of element nobody read, with how many there are of each. */
  unread(): Map<string, number> {
    const counts = new Map<string, number>();
    const visit = (el: Element) => {
      const type = this.typeOf(el);
      if (type && !DETAILS.has(type) && !this.taken.has(el) && !this.idOf(el).endsWith('_implied')) {
        counts.set(type, (counts.get(type) ?? 0) + 1);
        return;
      }
      this.children(el).forEach(visit);
    };
    this.roots.flatMap((root) => this.children(root)).forEach(visit);
    return counts;
  }
}

/** Parts of something else: whoever reads that reads them, and they say nothing alone. */
const DETAILS = new Set([
  'Model', 'PrimitiveType', 'Comment', 'Constraint', 'InteractionConstraint', 'OpaqueExpression', 'Expression', 'StringExpression',
  'LiteralString', 'LiteralInteger', 'LiteralUnlimitedNatural', 'LiteralBoolean', 'LiteralNull', 'LiteralReal', 'InstanceValue',
  'OpaqueBehavior', 'FunctionBehavior', 'RedefinableTemplateSignature', 'TemplateSignature', 'ClassifierTemplateParameter', 'TemplateParameter',
  'Region', 'TimeInterval', 'DurationInterval', 'TimeExpression', 'Duration', 'Interval', 'Clause', 'ProfileApplication', 'ElementImport',
  'Event', 'SignalEvent', 'CallEvent', 'TimeEvent', 'ChangeEvent', 'AnyReceiveEvent', 'ReceiveSignalEvent', 'SendSignalEvent',
  'MessageOccurrenceSpecification', 'OccurrenceSpecification', 'ExecutionOccurrenceSpecification', 'DestructionOccurrenceSpecification',
]);
