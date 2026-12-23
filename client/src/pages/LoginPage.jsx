import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { LogIn, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const DEMO_ACCOUNTS = [
  { label: 'Administrateur', email: 'admin@sportouch.tn', pass: 'Admin123!' },
  { label: 'Acheteur', email: 'acheteur@sportouch.tn', pass: 'Sportouch123!' },
  { label: 'Boutique pro (approuvée)', email: 'pro.approuve@sportouch.tn', pass: 'Sportouch123!' },
  { label: 'Boutique pro (en attente)', email: 'pro.attente@sportouch.tn', pass: 'Sportouch123!' },
  { label: 'Particulier (approuvé)', email: 'particulier.approuve@sportouch.tn', pass: 'Sportouch123!' },
  { label: 'Particulier (refusé + recours)', email: 'particulier.rejete@sportouch.tn', pass: 'Sportouch123!' },
];

export default function LoginPage() {
  const { t } = useLanguage();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showDemo, setShowDemo] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setReason('');
    setSubmitting(true);
    try {
      const loggedUser = await login(email, password);
      const fallback =
        loggedUser.role === 'ADMIN' ? '/admin' : loggedUser.role === 'BUYER' ? '/acheteur' : '/vendeur';
      navigate(location.state?.from || fallback, { replace: true });
    } catch (err) {
      setError(err.message);
      if (err.data?.reason) setReason(err.data.reason);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-16">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-6 sm:p-8">
        <h1 className="text-2xl font-extrabold text-slate-900">{t('auth.loginTitle')}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {t('auth.secureAuth')}
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">{error}</p>
                {reason && <p className="mt-1 text-xs text-rose-700">{t('auth.reason')}: {reason}</p>}
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="label-text" htmlFor="login-email">
              {t('auth.email')}
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('auth.emailPlaceholder')}
              className="input-field"
            />
          </div>

          <div>
            <label className="label-text" htmlFor="login-password">
              {t('auth.password')}
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="input-field"
            />
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full !py-3">
            <LogIn className="h-4 w-4" />
            {submitting ? t('auth.loggingIn') : t('auth.loginButton')}
          </button>
        </form>

        <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
          {t('auth.noAccount')}{' '}
          <Link to="/inscription" className="font-semibold text-emerald-700 hover:underline">
            {t('common.buyer')}
          </Link>{' '}
          {t('auth.or')}{' '}
          <Link to="/devenir-vendeur" className="font-semibold text-emerald-700 hover:underline">
            {t('common.seller')}
          </Link>
        </div>

        {/* Collapsible fake demo credentials helper */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={() => setShowDemo((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-slate-700"
          >
            <span>{t('auth.demoAccounts')}</span>
            {showDemo ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showDemo && (
            <div className="space-y-1.5 border-t border-slate-200 px-3 py-3">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.pass);
                  }}
                  className="flex w-full items-center justify-between rounded-lg bg-white px-2.5 py-2 text-left text-xs transition hover:bg-emerald-50"
                >
                  <div>
                    <div className="font-semibold text-slate-800">{acc.label}</div>
                    <div className="text-[11px] text-slate-500">{acc.email}</div>
                  </div>
                  <span className="font-medium text-emerald-700">{t('auth.fill')}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
