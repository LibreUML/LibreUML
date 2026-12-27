/** Where the lifelines of a sequence go, and its notes, for a drawing that comes without places. */
import type { SemanticModel, ViewNode } from '../../core/domain/vfs/vfs.types';
import type { NoteViewModel } from '../../adapters/view-models/node.view-model';
import { computeSlotLayout, LIFELINE_HEAD_W, stateInvariantSlotY } from '../../features/diagram/hooks/controllers/sequenceLayout';
import { getNoteShapeSize } from '../../canvas/shapes/NoteShape';

export interface LifelineNote {
  text: string;
  about: string;
  /** How many messages there are before the moment it talks about. */
  after: number;
}

const MIN_GAP = 200;
const CHAR_W = 7;

/** Centre of each lifeline, far enough apart for what is written between them. */
function centres(model: SemanticModel, order: string[]): number[] {
  const column = new Map(order.map((id, i) => [id, i]));
  const at: number[] = [];
  order.forEach((_, i) => {
    let x = i === 0 ? LIFELINE_HEAD_W / 2 : at[i - 1] + MIN_GAP;
    for (const m of Object.values(model.messages ?? {})) {
      const [from, to] = [column.get(m.sourceLifelineId), column.get(m.targetLifelineId)];
      // A lost or found message, or one of another diagram.
      if (from === undefined || to === undefined) continue;
      const ends = [from, to].sort((a, b) => a - b);
      const self = ends[0] === ends[1];
      if (self ? ends[0] !== i - 1 : ends[1] !== i) continue;
      x = Math.max(x, at[ends[0]] + m.name.length * CHAR_W + (self ? 110 : 60));
    }
    at.push(x);
  });
  return at;
}

export function placeLifelines(model: SemanticModel, order: string[]): ViewNode[] {
  const at = centres(model, order);
  return order.map((id, i) => ({ id: crypto.randomUUID(), elementId: id, x: at[i] - LIFELINE_HEAD_W / 2, y: 0 }));
}

/** Notes go in a column of their own, level with the moment they talk about. */
export function placeNotes(model: SemanticModel, order: string[], notes: LifelineNote[]): ViewNode[] {
  if (notes.length === 0) return [];
  const slots = computeSlotLayout(model);
  const selfCalls = Object.values(model.messages ?? {}).filter((m) => m.sourceLifelineId === order.at(-1) && m.targetLifelineId === order.at(-1));
  const x = (centres(model, order).at(-1) ?? 0) + LIFELINE_HEAD_W / 2 + 40 +
    Math.max(0, ...selfCalls.map((m) => m.name.length * CHAR_W));
  let free = 0;
  return notes.map((note) => {
    const { height } = getNoteShapeSize({ content: note.text, title: note.about } as NoteViewModel);
    const y = Math.max(free, stateInvariantSlotY(note.after, slots) - 20);
    free = y + height + 16;
    return { id: crypto.randomUUID(), elementId: '', x, y, content: note.text, noteTitle: note.about };
  });
}
