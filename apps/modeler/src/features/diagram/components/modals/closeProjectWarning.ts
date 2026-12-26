export const SUPPRESS_CLOSE_WARNING_KEY = 'libreuml-suppress-close-project-warning';

export function isCloseProjectWarningSuppressed(): boolean {
  try {
    return localStorage.getItem(SUPPRESS_CLOSE_WARNING_KEY) === '1';
  } catch {
    return false;
  }
}
