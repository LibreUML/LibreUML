/** Which combined fragment sits inside which. */
import type { IRInteractionFragment } from './vfs.types';

export const messagesOf = (f: IRInteractionFragment) => f.operands.flatMap((op) => op.messageIds);

/** The fragment each one is inside of: the one it says, or the tightest around its messages. */
export function fragmentParents(fragments: IRInteractionFragment[]): Map<string, string> {
  const contents = new Map(fragments.map((f) => [f.id, new Set(messagesOf(f))]));
  const result = new Map<string, string>();
  for (const f of fragments) {
    if (f.parentFragmentId && contents.has(f.parentFragmentId)) { result.set(f.id, f.parentFragmentId); continue; }
    const own = contents.get(f.id)!;
    if (own.size === 0) continue;
    const around = fragments
      .filter((o) => contents.get(o.id)!.size > own.size && [...own].every((m) => contents.get(o.id)!.has(m)))
      .sort((a, b) => contents.get(a.id)!.size - contents.get(b.id)!.size)[0];
    if (around) result.set(f.id, around.id);
  }
  return result;
}
