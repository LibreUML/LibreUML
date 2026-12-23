/**
 * Whether what the user does is reaching the disk. The storage adapter reports
 * every write here; a key stays failed until a later write of it succeeds.
 */
import { create } from 'zustand';

export type SaveFailure = 'full' | 'other';

interface SaveStatusState {
  failed: Record<string, SaveFailure>;
}

export const useSaveStatus = create<SaveStatusState>(() => ({ failed: {} }));

const isQuotaError = (error: unknown): boolean => {
  const name = (error as { name?: string } | null)?.name;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
};

export function reportSaved(key: string): void {
  const { failed } = useSaveStatus.getState();
  if (!(key in failed)) return; // nothing changes, so nobody is told
  const { [key]: _recovered, ...rest } = failed;
  void _recovered;
  useSaveStatus.setState({ failed: rest });
}

export function reportSaveFailed(key: string, error: unknown): void {
  const kind: SaveFailure = isQuotaError(error) ? 'full' : 'other';
  const { failed } = useSaveStatus.getState();
  if (failed[key] !== kind) useSaveStatus.setState({ failed: { ...failed, [key]: kind } });
}

export const hasSaveFailed = (key: string): boolean => key in useSaveStatus.getState().failed;
