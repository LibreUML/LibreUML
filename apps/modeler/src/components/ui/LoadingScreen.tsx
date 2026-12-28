import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** After this long, say that the wait is expected: a bare spinner looks frozen. */
const SLOW_AFTER_MS = 6000;

/** Full screen shown while a page's code or the session check is on its way. */
export default function LoadingScreen() {
  const { t } = useTranslation();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div role="status" className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-neutral-950 px-6 text-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-neutral-700 border-t-blue-500" />
      <p className="text-sm text-neutral-300">{t('loadingScreen.title')}</p>
      {slow && <p className="max-w-xs text-xs text-neutral-500">{t('loadingScreen.slow')}</p>}
    </div>
  );
}
