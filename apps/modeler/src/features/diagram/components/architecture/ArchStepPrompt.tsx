import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiStore } from '../../../../store/uiStore';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { editScenarioStep, scenarioContext } from '../../hooks/controllers/architectureScenarios';

interface Props {
  /** Where the line between two elements is drawn, in the canvas's pixels. */
  locate: (sourceElementId: string, targetElementId: string) => { x: number; y: number } | null;
}

/** Asks for the text of the step just drawn, on the line itself. Enter keeps it, Escape leaves it blank. */
export default function ArchStepPrompt({ locate }: Props) {
  const stepId = useUiStore((s) => s.archStepPrompt);
  const tabId = useWorkspaceStore((s) => s.activeTabId);
  const context = stepId ? scenarioContext(tabId) : null;
  const index = context?.scenario.steps.findIndex((s) => s.id === stepId) ?? -1;
  if (!stepId || !context || index < 0) return null;
  const step = context.scenario.steps[index];
  const at = locate(step.sourceId, step.targetId);
  if (!at) return null;
  return <Field key={stepId} fileId={context.fileId} stepId={stepId} number={index + 1} at={at} />;
}

function Field({ fileId, stepId, number, at }: { fileId: string; stepId: string; number: number; at: { x: number; y: number } }) {
  const { t } = useTranslation();
  const setPrompt = useUiStore((s) => s.setArchStepPrompt);
  const [text, setText] = useState('');
  const done = useRef(false);

  const close = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    if (keep && text.trim()) editScenarioStep(fileId, stepId, { label: text.trim() });
    setPrompt(null);
  };

  return (
    <div
      data-testid="arch-step-prompt"
      className="absolute z-30 flex items-center gap-1 -translate-x-1/2 -translate-y-1/2 rounded-md border border-[#7C83FF] bg-[#161d2f] px-2 py-1 shadow-2xl"
      style={{ left: at.x, top: at.y }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <span className="text-xs font-semibold text-[#e2e8f0]">{number}.</span>
      <input
        autoFocus
        className="w-48 bg-transparent text-xs text-[#e2e8f0] focus:outline-none"
        aria-label={t('architecture.scenario.prompt', { number })}
        placeholder={t('architecture.scenario.text')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => close(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') close(true);
          if (e.key === 'Escape') close(false);
        }}
      />
    </div>
  );
}
