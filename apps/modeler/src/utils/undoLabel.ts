/**
 * What an undo step says, in the language of the interface. Steps keep their
 * name as it was recorded ("Create Class: Persona"); reading it is a verb, what
 * it acts on, and the name after the colon, which is the user's and stays.
 */
import type { TFunction } from 'i18next';

/** The steps that name something halfway through. */
const AROUND_A_NAME: [key: string, shape: RegExp][] = [
  ['moveToPackage', /^Move (.+) to Package$/],
  ['attachDiagram', /^Attach diagram to (.+)$/],
  ['removeDiagram', /^Remove diagram from (.+)$/],
];

export function undoLabel(label: string, t: TFunction): string {
  const read = (key: string): string | undefined => {
    const text: string = t(`undoStep.${key}`, { defaultValue: '' });
    return text || undefined;
  };
  const at = label.indexOf(': ');
  const head = at < 0 ? label : label.slice(0, at);
  const name = at < 0 ? '' : label.slice(at);

  for (const [key, shape] of AROUND_A_NAME) {
    const found = shape.exec(head);
    if (found) return t(`undoStep.${key}`, { name: found[1], interpolation: { escapeValue: false } }) + name;
  }

  const phrase = read(`phrase.${head}`);
  if (phrase) return phrase + name;

  const space = head.indexOf(' ');
  const verb = read(`verb.${space < 0 ? head : head.slice(0, space)}`);
  if (!verb) return label;
  // What follows the verb is a kind of element, or the name of one.
  const rest = space < 0 ? '' : head.slice(space + 1);
  return `${verb}${rest && ` ${read(`noun.${rest}`) ?? rest}`}${name}`;
}
