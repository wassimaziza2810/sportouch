import { Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function UnauthorizedPage() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
        <ShieldAlert className="h-8 w-8" />
      </div>
      <h1 className="mt-5 text-2xl font-extrabold text-slate-900">{t('unauthorized.title')}</h1>
      <p className="mt-2 text-sm text-slate-600">
        {t('unauthorized.subtitle')}
      </p>
      <Link to="/" className="btn-primary mt-6">
        <ArrowLeft className="h-4 w-4" />
        {t('unauthorized.back')}
      </Link>
    </div>
  );
}
