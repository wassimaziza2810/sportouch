import { useLanguage } from '../context/LanguageContext';

export default function LoadingScreen({ label }) {
  const { t } = useLanguage();
  const text = label || t('common.loading');
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-4">
      <div className="h-9 w-9 animate-spin rounded-full border-4 border-ink-950/10 border-t-solar-500" />
      <p className="text-sm font-medium text-ink-500">{text}</p>
    </div>
  );
}
