/**
 * The text on a transition, `trigger [guard] / effect` (UML 2.5 §14.2.4.9), with
 * whatever it has of the three. Undefined when it has none.
 */
export function formatTransitionLabel(
  trigger: string | undefined,
  guard: string | undefined,
  effect: string | undefined,
): string | undefined {
  const parts: string[] = [];
  if (trigger?.trim()) parts.push(trigger.trim());
  if (guard?.trim()) parts.push(`[${guard.trim()}]`);
  if (effect?.trim()) parts.push(`/ ${effect.trim()}`);
  return parts.length ? parts.join(' ') : undefined;
}
