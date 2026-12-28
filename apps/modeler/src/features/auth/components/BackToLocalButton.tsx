import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/auth.store';

/** The way out of a page that needs the server: back to working without an account. */
export default function BackToLocalButton({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const enterLocalMode = useAuthStore((s) => s.enterLocalMode);

  return (
    <button
      type="button"
      onClick={() => {
        enterLocalMode();
        navigate('/', { replace: true });
      }}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-surface-border text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors ${className}`}
    >
      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
      {t('auth.backToLocal')}
    </button>
  );
}
