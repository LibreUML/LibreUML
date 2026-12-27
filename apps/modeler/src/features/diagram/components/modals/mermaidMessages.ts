import type { TFunction } from 'i18next';
import type { MermaidReport } from '../../../../services/mermaid/import';

/** Why no diagram came out of a text. */
export function nothingRead(report: MermaidReport, t: TFunction): string {
  return report.unsupported.length > 0
    ? t('mermaid.unsupported', { kinds: [...new Set(report.unsupported)].join(', ') })
    : t('mermaid.nothing');
}
