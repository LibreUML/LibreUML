/** A refusal of the repository, said in the language of the app. */
import i18n from 'i18next';
import type { ArchError } from '../../../../core/architecture';

export const archErrorText = (error: ArchError): string => i18n.t(`architecture.error.${error.code}`);
