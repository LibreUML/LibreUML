import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { useModelStore } from '../../../../store/model.store';
import { lifelineSubject } from '../../../../core/domain/vfs/lifelineSubjects';
import type {
  IRLifeline,
  IRMessage,
  IRActivation,
  IRInteractionFragment,
  IRStateInvariant,
  IRGate,
  ViewNode,
} from '../../../../core/domain/vfs/vfs.types';
import type {
  LifelineViewModel,
  MessageViewModel,
  ActivationViewModel,
  StateInvariantViewModel,
  GateViewModel,
  GeneralOrderingViewModel,
  TimeConstraintViewModel,
  CoregionViewModel,
  LifelineParticipantKindVM,
} from '../../../../adapters/view-models/node.view-model';
import { resolveSemanticElement, getAbsolutePosition, makeNoteNode, type NodeBuilderContext } from './sharedNodeBuilders';
import {
  LIFELINE_HEAD_W,
  LIFELINE_HEAD_H,
  MESSAGE_BAND_H,
  ACTIVATION_W,
  ACTIVATION_END_PAD,
  CHILD_CONTAINMENT_PAD,
  STATE_INVARIANT_H,
  FOUND_LOST_OFFSET,
  GATE_SIZE,
  computeSlotLayoutFor,
  computeTimelineLength,
  messageYForIndex,
  stateInvariantSlotY,
  estimateStateInvariantWidth,
  fragmentHorizontalBounds,
  computeHierarchicalNumbers,
} from './sequenceLayout';
import { findRootExecutions } from './sequenceRootExecutions';
import { layoutFragments } from './fragmentLayout';
import { buildFragmentNodes, buildInteractionUseNodes, buildContinuationNodes } from './sequenceContainers';

// Callers of the builder also read its layout.
export {
  LIFELINE_HEAD_H,
  MESSAGE_BAND_H,
  TIMELINE_TOP_PAD,
  type SlotLayout,
  computeSlotLayoutFor,
  computeSlotLayout,
  messageYForIndex,
  stateInvariantSlotY,
  estimateStateInvariantWidth,
  yToMessageSlot,
  yToInvariantSlot,
  computeHierarchicalNumbers,
} from './sequenceLayout';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function resolveLifelineDisplayName(
  ll: IRLifeline,
  ctx: NodeBuilderContext,
): string {
  return ll.alias || lifelineSubject(ctx.model, ll.represents)?.label || ll.name || 'Lifeline';
}

function participantKindFromIR(k: IRLifeline['participantKind']): LifelineParticipantKindVM {
  return k;
}

// ─── Builder ──────────────────────────────────────────────────────────────────

export function buildSequenceDiagramNodes(ctx: NodeBuilderContext) {
  const { diagramView, model, isStandalone, activeTabId, handleNoteUpdate } = ctx;

  // 1. Collect lifeline view nodes (the ones with a resolvable IRLifeline)
  //    and notes. Other elementIds → notes fallback (orphan).
  const lifelineViewNodes: ViewNode[] = [];
  const noteViewNodes: ViewNode[] = [];

  for (const vn of diagramView.nodes) {
    const { kind } = resolveSemanticElement(model, vn.elementId);
    if (kind === 'LIFELINE') lifelineViewNodes.push(vn);
    else if (kind === 'NOTE' || kind === 'UNKNOWN') noteViewNodes.push(vn);
  }

  // 2. Lifeline-id → center X (computed once; reused by messages and gates).
  const lifelineCenterX = new Map<string, number>();
  for (const vn of lifelineViewNodes) {
    lifelineCenterX.set(vn.elementId, vn.x + LIFELINE_HEAD_W / 2);
  }

  // 2b. Gate-id → boundary X (the gate's owner fragment edge). Used to route
  //     gate-attached message ends and to render the gate markers.
  const gateEdgeX = new Map<string, number>();
  for (const gate of Object.values(model.gates ?? {}) as IRGate[]) {
    const owner = model.interactionFragments?.[gate.ownerFragmentId];
    if (!owner) continue;
    const bounds = fragmentHorizontalBounds(owner.coveredLifelineIds, lifelineCenterX);
    if (!bounds) continue;
    gateEdgeX.set(gate.id, gate.side === 'LEFT' ? bounds.left : bounds.right);
  }
  const llPresent = (id: string) => lifelineCenterX.has(id);

  // 3. Order messages by sequenceNumber for stable indexing.
  const allMessages: IRMessage[] = Object.values(model.messages ?? {})
    .filter((m) => {
      // Found/lost messages only have ONE real lifeline endpoint.
      if (m.isFound) return llPresent(m.targetLifelineId);
      if (m.isLost)  return llPresent(m.sourceLifelineId);
      // A gate-attached end resolves through gateEdgeX instead of a lifeline.
      const srcOk = m.sourceGateId ? gateEdgeX.has(m.sourceGateId) : llPresent(m.sourceLifelineId);
      const tgtOk = m.targetGateId ? gateEdgeX.has(m.targetGateId) : llPresent(m.targetLifelineId);
      return srcOk && tgtOk;
    })
    .sort((a, b) => a.sequenceNumber - b.sequenceNumber);

  // Variable slot layout (P4): widen bands that open fragments so headers don't
  // compress. Shared by every Y derivation below and by the drag/insert inverses.
  const slotLayout = computeSlotLayoutFor(
    allMessages,
    Object.values(model.interactionFragments ?? {}),
  );

  const timelineLength = computeTimelineLength(allMessages.length, slotLayout);

  // 3b. Build a lookup from messageId → 1-based slot (used by activations,
  //     fragments, state invariants and the create/destroy geometry below).
  const messageIndex = new Map<string, number>();
  allMessages.forEach((m, i) => messageIndex.set(m.id, i + 1));

  // The gates sit on the edge their fragment ends up with.
  const fragments = Object.values(model.interactionFragments ?? {});
  const fragmentBoxes = layoutFragments(fragments, lifelineCenterX, messageIndex, slotLayout);
  for (const gate of Object.values(model.gates ?? {})) {
    const box = fragmentBoxes.get(gate.ownerFragmentId);
    if (!box) continue;
    const { manualLeft, manualWidth } = model.interactionFragments![gate.ownerFragmentId];
    const left = manualLeft ?? box.left;
    gateEdgeX.set(gate.id, gate.side === 'LEFT' ? left : left + (manualWidth ?? box.right - box.left));
  }

  // 3c. Create/Destroy events (UML 2.5 §17.4): map each target lifeline to the
  //     slot of the CREATE message that births it / the DESTROY message that
  //     terminates it. The earliest such message wins.
  const createSlotByLifeline = new Map<string, number>();
  const destroySlotByLifeline = new Map<string, number>();
  for (const m of allMessages) {
    const slot = messageIndex.get(m.id)!;
    if (m.messageKind === 'CREATE' && m.sourceLifelineId !== m.targetLifelineId) {
      const prev = createSlotByLifeline.get(m.targetLifelineId);
      if (prev === undefined || slot < prev) createSlotByLifeline.set(m.targetLifelineId, slot);
    } else if (m.messageKind === 'DESTROY') {
      const prev = destroySlotByLifeline.get(m.targetLifelineId);
      if (prev === undefined || slot < prev) destroySlotByLifeline.set(m.targetLifelineId, slot);
    }
  }
  const normalBottomY = LIFELINE_HEAD_H + timelineLength;

  // 4. Emit Lifelines.
  const lifelineNodes = lifelineViewNodes.map((viewNode) => {
    const ll = model.lifelines?.[viewNode.elementId] as IRLifeline;
    const displayName = resolveLifelineDisplayName(ll, ctx);

    const onRename = (name: string) => {
      if (isStandalone && activeTabId) {
        standaloneModelOps(activeTabId).updateLifeline(viewNode.elementId, { alias: name });
      } else {
        useModelStore.getState().updateLifeline(viewNode.elementId, { alias: name });
      }
    };

    // Create/Destroy geometry: a created lifeline's head drops to the create
    // message's Y; a destroyed lifeline's timeline ends at the destroy Y.
    const createSlot = createSlotByLifeline.get(viewNode.elementId);
    const destroySlot = destroySlotByLifeline.get(viewNode.elementId);
    const headTopOffset = createSlot !== undefined
      ? Math.max(0, messageYForIndex(createSlot, slotLayout) - LIFELINE_HEAD_H / 2)
      : 0;
    const headBottomY = headTopOffset + LIFELINE_HEAD_H;
    const endY = destroySlot !== undefined ? messageYForIndex(destroySlot, slotLayout) : normalBottomY;
    // G-c: a manual length stretches the timeline past the last message. Ignored
    // for destroyed lifelines, whose timeline ends at the destroy occurrence.
    const isManualTimeline = destroySlot === undefined && ll.manualTimelineLength !== undefined;
    const llTimelineLength = isManualTimeline
      ? Math.max(MESSAGE_BAND_H * 0.5, ll.manualTimelineLength!)
      : Math.max(MESSAGE_BAND_H * 0.5, endY - headBottomY);

    const viewModel: LifelineViewModel = {
      __brand: 'lifeline',
      id: viewNode.id,
      domainId: viewNode.elementId,
      name: displayName,
      participantKind: participantKindFromIR(ll.participantKind),
      isExternal: ll.isExternal,
      timelineLength: llTimelineLength,
      isManualTimeline,
      headWidth: LIFELINE_HEAD_W,
      headHeight: LIFELINE_HEAD_H,
      headTopOffset,
      isDestroyed: destroySlot !== undefined,
      decomposedRef: ll.decomposedAs ? (ll.decomposedName || 'ref') : undefined,
      decomposedDiagramId: ll.decomposedAs,
      onRename,
    };

    return {
      id: viewNode.id,
      type: 'umlLifeline',
      position: getAbsolutePosition(viewNode, diagramView.nodes),
      data: viewModel,
      domainId: viewNode.elementId,
    };
  });

  // 4c. Emit Activations BEFORE messages so arrows render on top of bars.
  const allActivations: IRActivation[] = Object.values(model.activations ?? {}).filter((a) => {
    const lifelineInDiagram = lifelineViewNodes.some((vn) => vn.elementId === a.lifelineId);
    return lifelineInDiagram && messageIndex.has(a.startMessageId);
  });

  const activationsById = new Map(allActivations.map((a) => [a.id, a]));

  // Visual X offset depth. Prefer the explicit parentActivationId chain (set when
  // a SYNC nests inside an open activation — self-calls / re-entrant calls); fall
  // back to the geometric overlap heuristic for legacy data without the field.
  const startIndexOf = (act: IRActivation): number => messageIndex.get(act.startMessageId)!;
  const endIndexOf = (act: IRActivation): number =>
    act.endMessageId ? messageIndex.get(act.endMessageId) ?? allMessages.length + 1 : allMessages.length + 1;

  // A parent execution only nests a child it actually CONTAINS in time: it must
  // start before the child and still be open at (or end after) the child's start.
  // A parent that already returned before the child begins — because a REPLY (even
  // one inserted later) closed it, or because the child kept a stale
  // parentActivationId from when the parent was still open — does NOT contain it.
  // The child is then a fresh principal execution, not a sub-activation.
  const parentContains = (parent: IRActivation, child: IRActivation): boolean => {
    const ps = startIndexOf(parent);
    const cs = startIndexOf(child);
    return ps < cs && endIndexOf(parent) > cs;
  };

  const geometricDepthFor = (act: IRActivation): number => {
    const startIdx = startIndexOf(act);
    let depth = 0;
    for (const other of allActivations) {
      if (other.id === act.id) continue;
      if (other.lifelineId !== act.lifelineId) continue;
      if (startIndexOf(other) < startIdx && endIndexOf(other) > startIdx) depth++;
    }
    return depth;
  };

  const computeNestingDepth = (act: IRActivation): number => {
    if (act.parentActivationId) {
      let depth = 0;
      let cursor: IRActivation | undefined = act;
      const seen = new Set<string>();
      while (cursor?.parentActivationId && !seen.has(cursor.id)) {
        seen.add(cursor.id);
        const parent = activationsById.get(cursor.parentActivationId);
        if (!parent) break;
        // Stop at the first ancestor that does not actually contain `act`: a
        // closed-before / stale parent must not push the child down a level.
        if (!parentContains(parent, act)) break;
        depth++;
        cursor = parent;
      }
      return depth;
    }
    return geometricDepthFor(act);
  };

  const rootExecutions = findRootExecutions(allMessages).filter((root) =>
    lifelineViewNodes.some((vn) => vn.elementId === root.lifelineId),
  );
  const rootLifelines = new Set(rootExecutions.map((root) => root.lifelineId));

  // Resolve every depth once. It feeds two sort comparators and the view model,
  // and the geometric fallback scans all activations — recomputing it inside a
  // comparator made this quadratic in the number of bars.
  // A call back into the lifeline that started it all sits one level inside its bar.
  const depthById = new Map(allActivations.map((act) => [
    act.id,
    computeNestingDepth(act) + (rootLifelines.has(act.lifelineId) ? 1 : 0),
  ]));
  const depthOf = (act: IRActivation): number => depthById.get(act.id) ?? 0;

  // Raw vertical span of each bar from its own start/end (open bars extend by a
  // fixed pad). Containment is layered on top of this below.
  const rawTopY = new Map<string, number>();
  const finalBottomY = new Map<string, number>();
  const selfCallActIds = new Set<string>();
  for (const act of allActivations) {
    const startIdx = messageIndex.get(act.startMessageId)!;
    const top = messageYForIndex(startIdx, slotLayout);

    // A self-call is an atomic call+return: it has no reply of its own, so its
    // execution is a short, self-contained nested bar (≈ one slot) regardless of
    // whether the stack-unwind later stamped it with an endMessageId. Matches
    // EA/StarUML — otherwise it would stretch down to wherever its caller returns.
    const startMsg = model.messages?.[act.startMessageId];
    const isSelfCall =
      !!startMsg && startMsg.sourceLifelineId === startMsg.targetLifelineId;

    let bottom: number;
    if (isSelfCall) {
      selfCallActIds.add(act.id);
      bottom = messageYForIndex(startIdx + 1, slotLayout);
    } else {
      const endIdx = act.endMessageId ? messageIndex.get(act.endMessageId) ?? null : null;
      bottom = endIdx
        ? messageYForIndex(endIdx, slotLayout)
        : top + MESSAGE_BAND_H + ACTIVATION_END_PAD;
    }
    rawTopY.set(act.id, top);
    finalBottomY.set(act.id, bottom);
  }

  // Containment (UML): a parent bar must enclose its children, extending a little
  // below the deepest one. Process deepest-first so a child's already-extended
  // bottom propagates up to its parent (and transitively to grandparents).
  const byDepthDesc = [...allActivations].sort((a, b) => depthOf(b) - depthOf(a));
  for (const act of byDepthDesc) {
    const parentId = act.parentActivationId;
    if (!parentId) continue;
    const parent = activationsById.get(parentId);
    if (!parent) continue;
    // Only an OPEN parent grows to enclose its nested children (call-stack
    // containment: a self-message pushed onto an open execution is a deeper frame).
    // A *closed* execution already ends at its REPLY (endMessageId) — it must NOT
    // be stretched below that to chase a child that a later insert/reorder left
    // orphaned beyond the return, which is what produced the runaway bar spanning
    // a whole gap down to a far-away self-message.
    if (parent.endMessageId) continue;
    const need = finalBottomY.get(act.id)! + CHILD_CONTAINMENT_PAD;
    if (finalBottomY.get(parentId)! < need) finalBottomY.set(parentId, need);
  }

  const rootNodes = rootExecutions.map(({ lifelineId, firstSlot, lastSlot }) => {
    const topY = messageYForIndex(firstSlot, slotLayout);
    const ownEnd = lastSlot > firstSlot
      ? messageYForIndex(lastSlot, slotLayout)
      : topY + MESSAGE_BAND_H + ACTIVATION_END_PAD;
    // It encloses whatever runs inside it.
    const nested = allActivations
      .filter((act) => act.lifelineId === lifelineId)
      .map((act) => finalBottomY.get(act.id)! + CHILD_CONTAINMENT_PAD);
    const id = `act-root-${lifelineId}`;

    const viewModel: ActivationViewModel = {
      __brand: 'activation',
      id,
      domainId: lifelineId,
      width: ACTIVATION_W,
      height: Math.max(ownEnd, ...nested) - topY,
      isOpen: false,
      nestingDepth: 0,
      derived: true,
    };

    return {
      id,
      type: 'umlActivation',
      position: { x: lifelineCenterX.get(lifelineId) ?? 0, y: topY },
      data: viewModel,
      domainId: lifelineId,
    };
  });

  // Render shallow bars first so deeper (nested self-calls / re-entrant calls)
  // paint ON TOP of their parent — otherwise a parent emitted later would cover
  // the nested bar, hiding it. Combined with the per-depth tint this makes nested
  // executions clearly visible instead of blending into the parent.
  const activationsForRender = [...allActivations].sort((a, b) => depthOf(a) - depthOf(b));

  const activationNodes = activationsForRender.map((act) => {
    // Geometry is fully system-managed: the bar is anchored to its lifeline and
    // its height is the derived execution span (grows to contain nested content).
    const topY = rawTopY.get(act.id)!;
    const height = Math.max(MESSAGE_BAND_H * 0.4, finalBottomY.get(act.id)! - topY);
    const centerX = lifelineCenterX.get(act.lifelineId) ?? 0;

    const viewModel: ActivationViewModel = {
      __brand: 'activation',
      id: act.id,
      domainId: act.id,
      width: ACTIVATION_W,
      height,
      // Self-calls always render solid (atomic call+return), never dashed-open.
      isOpen: !act.endMessageId && !selfCallActIds.has(act.id),
      nestingDepth: depthOf(act),
    };

    return {
      id: `act-${act.id}`,
      type: 'umlActivation',
      position: { x: centerX, y: topY },
      data: viewModel,
      domainId: act.id,
    };
  });

  // 5. Emit Messages (as pseudo-edge nodes — see plan §5).
  const allFragments = Object.values(model.interactionFragments ?? {}) as IRInteractionFragment[];
  const hierarchicalNumbers = computeHierarchicalNumbers(allMessages, allFragments);

  const messageNodes = allMessages.map((msg, idx) => {
    const isFound = !!msg.isFound;
    const isLost = !!msg.isLost;
    const hasGate = !!msg.sourceGateId || !!msg.targetGateId;
    // A gate-attached end resolves to the gate's boundary X; otherwise the lifeline.
    const srcX = msg.sourceGateId
      ? gateEdgeX.get(msg.sourceGateId) ?? 0
      : lifelineCenterX.get(msg.sourceLifelineId) ?? 0;
    const tgtX = msg.targetGateId
      ? gateEdgeX.get(msg.targetGateId) ?? 0
      : lifelineCenterX.get(msg.targetLifelineId) ?? srcX;
    // Found/lost/gate messages are never self-loops.
    const isSelf =
      !isFound && !isLost && !hasGate && msg.sourceLifelineId === msg.targetLifelineId;
    // Hybrid layout (B2): a manual override pins the glyph Y; otherwise it sits on
    // the computed slot. Ordering/numbering still come from `sequenceNumber`.
    const isManualY = msg.manualY !== undefined;
    const y = msg.manualY ?? messageYForIndex(idx + 1, slotLayout);

    let posX: number;
    let length: number;
    if (isFound) {
      // Dot to the LEFT of the target; arrow points right into the lifeline.
      const realX = lifelineCenterX.get(msg.targetLifelineId) ?? 0;
      posX = realX - FOUND_LOST_OFFSET;
      length = FOUND_LOST_OFFSET;
    } else if (isLost) {
      // Arrow from the source lifeline to a dot on the RIGHT.
      const realX = lifelineCenterX.get(msg.sourceLifelineId) ?? 0;
      posX = realX;
      length = FOUND_LOST_OFFSET;
    } else {
      posX = srcX;
      length = isSelf ? 0 : tgtX - srcX;
      // CREATE arrows stop at the target head's near edge (the head is centred
      // on this same Y), so they visually "create" the box rather than cross it.
      if (msg.messageKind === 'CREATE') {
        const half = LIFELINE_HEAD_W / 2;
        length = tgtX > srcX ? (tgtX - half) - srcX : (tgtX + half) - srcX;
      }
    }

    const viewModel: MessageViewModel = {
      __brand: 'message',
      id: msg.id,
      domainId: msg.id,
      name: msg.name || '',
      messageKind: msg.messageKind,
      sequenceNumber: msg.sequenceNumber,
      displayNumber: hierarchicalNumbers.get(msg.id) ?? `${msg.sequenceNumber}`,
      length,
      isSelfMessage: isSelf,
      isFound,
      isLost,
      guard: msg.guard,
      isManualY,
      onRename: (name: string) => {
        if (isStandalone && activeTabId) {
          standaloneModelOps(activeTabId).updateMessage(msg.id, { name });
        } else {
          useModelStore.getState().updateMessage(msg.id, { name });
        }
      },
    };

    return {
      id: `msg-${msg.id}`,
      type: 'umlMessage',
      position: { x: posX, y },
      data: viewModel,
      domainId: msg.id,
    };
  });

  // 5b. Emit State Invariants (UML 2.5 §17.4) — small state symbols centred on
  //     the lifeline at a Y derived from their temporal anchor. Pure derivations
  //     of the IR (no ViewNode), like messages and activations.
  const stateInvariantNodes = Object.values(model.stateInvariants ?? {})
    .filter((si) => lifelineCenterX.has(si.lifelineId))
    .map((si: IRStateInvariant) => {
      const centerX = lifelineCenterX.get(si.lifelineId)!;
      const slot = Math.max(0, Math.min(allMessages.length, si.afterSequenceNumber));
      const cy = stateInvariantSlotY(slot, slotLayout);
      // G-d: manual width/height override the text-derived box (kept centered).
      const isManual = si.manualWidth !== undefined || si.manualHeight !== undefined;
      const width = si.manualWidth ?? estimateStateInvariantWidth(si.constraint);
      const height = si.manualHeight ?? STATE_INVARIANT_H;

      const viewModel: StateInvariantViewModel = {
        __brand: 'stateInvariant',
        id: si.id,
        domainId: si.id,
        constraint: si.constraint,
        width,
        height,
        afterSequenceNumber: slot,
        totalMessages: allMessages.length,
        isManual,
      };

      return {
        id: `si-${si.id}`,
        type: 'umlStateInvariant',
        position: { x: centerX - width / 2, y: cy - height / 2 },
        data: viewModel,
        domainId: si.id,
      };
    });

  // 5c. Emit Gates (UML 2.5 §17.4) — small squares straddling the owner
  //     fragment's boundary at the gate's temporal slot.
  const gateNodes = Object.values(model.gates ?? {})
    .filter((g: IRGate) => gateEdgeX.has(g.id))
    .map((g: IRGate) => {
      const edgeX = gateEdgeX.get(g.id)!;
      const slot = Math.max(0, Math.min(allMessages.length, g.afterSequenceNumber));
      const cy = stateInvariantSlotY(slot, slotLayout);

      const viewModel: GateViewModel = {
        __brand: 'gate',
        id: g.id,
        domainId: g.id,
        name: g.name || '',
        side: g.side,
        size: GATE_SIZE,
        afterSequenceNumber: slot,
        totalMessages: allMessages.length,
      };

      return {
        id: `gate-${g.id}`,
        type: 'umlGate',
        position: { x: edgeX - GATE_SIZE / 2, y: cy - GATE_SIZE / 2 },
        data: viewModel,
        domainId: g.id,
      };
    });

  // 5d. Emit General Orderings (UML 2.5 §17.2) — a dotted arrow forcing a
  //     temporal order between two message occurrences. Position is fully
  //     derived from the two anchored messages (no slot anchor of its own).
  const messageById = new Map(allMessages.map((m) => [m.id, m]));
  const occurrencePoint = (
    messageId: string,
    end: 'SEND' | 'RECEIVE',
  ): { x: number; y: number } | null => {
    const msg = messageById.get(messageId);
    if (!msg) return null;
    const slot = messageIndex.get(messageId);
    if (slot === undefined) return null;
    const y = msg.manualY ?? messageYForIndex(slot, slotLayout);
    const lifelineId = end === 'SEND' ? msg.sourceLifelineId : msg.targetLifelineId;
    const x = lifelineCenterX.get(lifelineId);
    if (x === undefined) return null;
    return { x, y };
  };

  const generalOrderingNodes = Object.values(model.generalOrderings ?? {})
    .map((go) => {
      const from = occurrencePoint(go.beforeMessageId, go.beforeEnd);
      const to = occurrencePoint(go.afterMessageId, go.afterEnd);
      if (!from || !to) return null;

      const minX = Math.min(from.x, to.x);
      const minY = Math.min(from.y, to.y);
      const width = Math.abs(to.x - from.x);
      const height = Math.abs(to.y - from.y);

      const viewModel: GeneralOrderingViewModel = {
        __brand: 'generalOrdering',
        id: go.id,
        domainId: go.id,
        from: { x: from.x - minX, y: from.y - minY },
        to: { x: to.x - minX, y: to.y - minY },
        width,
        height,
      };

      return {
        id: `go-${go.id}`,
        type: 'umlGeneralOrdering',
        position: { x: minX, y: minY },
        data: viewModel,
        domainId: go.id,
      };
    })
    .filter(<T>(n: T | null): n is T => n !== null);

  // 5e. Emit Time / Duration Constraints (UML 2.5 §17.2). A TIME constraint is a
  //     label at one occurrence; a DURATION constraint is a vertical bracket
  //     between two occurrences with a label. Geometry is fully derived; the
  //     bracket/label sits just right of the anchoring lifeline.
  const DURATION_X_OFFSET = 24;
  const TC_LABEL_CHAR_W = 6;
  const TC_LABEL_PAD = 20;
  const tcLabelWidth = (expr: string) => (expr.length + 2) * TC_LABEL_CHAR_W + TC_LABEL_PAD;

  const timeConstraintNodes = Object.values(model.timeConstraints ?? {})
    .map((tc) => {
      const fromP = occurrencePoint(tc.fromMessageId, tc.fromEnd);
      if (!fromP) return null;

      if (tc.constraintKind === 'DURATION') {
        if (!tc.toMessageId || !tc.toEnd) return null;
        const toP = occurrencePoint(tc.toMessageId, tc.toEnd);
        if (!toP) return null;
        const bracketX = fromP.x + DURATION_X_OFFSET;
        const minY = Math.min(fromP.y, toP.y);
        const viewModel: TimeConstraintViewModel = {
          __brand: 'timeConstraint',
          id: tc.id,
          domainId: tc.id,
          constraintKind: 'DURATION',
          expression: tc.expression,
          from: { x: 0, y: fromP.y - minY },
          to: { x: 0, y: toP.y - minY },
          width: tcLabelWidth(tc.expression),
          height: Math.abs(toP.y - fromP.y),
        };
        return {
          id: `tc-${tc.id}`,
          type: 'umlTimeConstraint',
          position: { x: bracketX, y: minY },
          data: viewModel,
          domainId: tc.id,
        };
      }

      // TIME: single-occurrence label with a small tick.
      const viewModel: TimeConstraintViewModel = {
        __brand: 'timeConstraint',
        id: tc.id,
        domainId: tc.id,
        constraintKind: 'TIME',
        expression: tc.expression,
        from: { x: 0, y: 0 },
        width: tcLabelWidth(tc.expression),
        height: 16,
      };
      return {
        id: `tc-${tc.id}`,
        type: 'umlTimeConstraint',
        position: { x: fromP.x, y: fromP.y },
        data: viewModel,
        domainId: tc.id,
      };
    })
    .filter(<T>(n: T | null): n is T => n !== null);

  // 5f. Emit Coregions (UML 2.5 §17.4) — square brackets `[ ]` over a vertical
  //     span of ONE lifeline marking an unordered region. Slot-anchored like
  //     state invariants; fully derived geometry (not draggable).
  const COREGION_W = 18;
  const COREGION_MIN_H = MESSAGE_BAND_H * 0.7;
  const coregionNodes = Object.values(model.coregions ?? {})
    .filter((cr) => lifelineCenterX.has(cr.lifelineId))
    .map((cr) => {
      const centerX = lifelineCenterX.get(cr.lifelineId)!;
      const lo = Math.max(0, Math.min(allMessages.length, Math.min(cr.fromSequence, cr.toSequence)));
      const hi = Math.max(0, Math.min(allMessages.length, Math.max(cr.fromSequence, cr.toSequence)));
      const topY = stateInvariantSlotY(lo, slotLayout);
      const rawBottomY = stateInvariantSlotY(hi, slotLayout);
      const height = Math.max(COREGION_MIN_H, rawBottomY - topY);

      const viewModel: CoregionViewModel = {
        __brand: 'coregion',
        id: cr.id,
        domainId: cr.id,
        width: COREGION_W,
        height,
      };

      return {
        id: `cr-${cr.id}`,
        type: 'umlCoregion',
        position: { x: centerX - COREGION_W / 2, y: topY },
        data: viewModel,
        domainId: cr.id,
      };
    });

  // 6. Emit Notes (reuse existing makeNoteNode helper).
  const noteNodes = noteViewNodes.map((vn) =>
    makeNoteNode(vn, handleNoteUpdate, diagramView.nodes),
  );

  // 7. Emit Combined Fragments. They must render BEHIND messages/activations
  //    so we prepend them to the result.
  const fragmentNodes = buildFragmentNodes(fragments, fragmentBoxes);

  // 8. Emit Interaction Uses (`ref`). Rendered with fragments at the back.
  const interactionUseNodes = buildInteractionUseNodes(
    Object.values(model.interactionUses ?? {}),
    lifelineCenterX,
    allMessages.length,
    slotLayout,
  );

  // 8b. Emit Continuations (UML 2.5 §17.3) — named stadium boxes spanning the
  //     covered lifelines at a temporal slot. Slot-anchored & draggable like refs.
  const continuationNodes = buildContinuationNodes(
    Object.values(model.continuations ?? {}),
    lifelineCenterX,
    allMessages.length,
    slotLayout,
  );

  return [
    ...fragmentNodes,
    ...interactionUseNodes,
    ...lifelineNodes,
    ...coregionNodes,
    ...rootNodes,
    ...activationNodes,
    ...messageNodes,
    ...stateInvariantNodes,
    ...gateNodes,
    ...generalOrderingNodes,
    ...timeConstraintNodes,
    ...continuationNodes,
    ...noteNodes,
  ];
}
