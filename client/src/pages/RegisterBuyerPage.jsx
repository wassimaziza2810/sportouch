import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { UserPlus, AlertCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export default function RegisterBuyerPage() {
  const { t } = useLanguage();
  const { registerBuyer } = useAuth();
  const navigate = useNavigate();

  const [sports, setSports] = useState([]);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    favouriteSportIds: [],
  });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest('/api/meta/sports')
      .then((res) => setSports(res.sports || []))
      .catch(() => {});
  }, []);

  function toggleSport(id) {
    setForm((prev) => ({
      ...prev,
      favouriteSportIds: prev.favouriteSportIds.includes(id)
        ? prev.favouriteSportIds.filter((x) => x !== id)
        : [...prev.favouriteSportIds, id],
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setSubmitting(true);
    try {
      await registerBuyer(form);
      navigate('/acheteur', { replace: true });
    } catch (err) {
      setError(err.message);
      setFieldErrors(err.errors || {});
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-10 sm:py-14">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-6 sm:p-8">
        <h1 className="text-2xl font-extrabold text-slate-900">{t('registerBuyer.title')}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {t('registerBuyer.subtitle')}
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="label-text" htmlFor="buyer-name">{t('registerBuyer.fullName')}</label>
            <input
              id="buyer-name"
              required
              className="input-field"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="Youssef Trabelsi"
            />
            {fieldErrors.fullName && <p className="mt-1 text-xs text-rose-600">{fieldErrors.fullName}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text" htmlFor="buyer-email">{t('registerBuyer.email')}</label>
              <input
                id="buyer-email"
                type="email"
                required
                className="input-field"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="youssef@exemple.tn"
              />
              {fieldErrors.email && <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>}
            </div>

            <div>
              <label className="label-text" htmlFor="buyer-phone">{t('registerBuyer.phone')}</label>
              <input
                id="buyer-phone"
                required
                className="input-field"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+216 22 000 000"
              />
              {fieldErrors.phone && <p className="mt-1 text-xs text-rose-600">{fieldErrors.phone}</p>}
            </div>
          </div>

          <div>
            <label className="label-text" htmlFor="buyer-password">{t('registerBuyer.password')}</label>
            <input
              id="buyer-password"
              type="password"
              required
              minLength={8}
              className="input-field"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="••••••••"
            />
            {fieldErrors.password && <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>}
          </div>

          {sports.length > 0 && (
            <div>
              <span className="label-text">{t('registerBuyer.favSports')}</span>
              <p className="mb-2 text-xs text-slate-500">
                {t('registerBuyer.favSportsHint')}
              </p>
              <div className="flex flex-wrap gap-2">
                {sports.map((sport) => {
                  const active = form.favouriteSportIds.includes(sport.id);
                  return (
                    <button
                      key={sport.id}
                      type="button"
                      onClick={() => toggleSport(sport.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {sport.nameFr}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button type="submit" disabled={submitting} className="btn-primary w-full !py-3">
            <UserPlus className="h-4 w-4" />
            {submitting ? t('registerBuyer.creating') : t('registerBuyer.create')}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          {t('registerBuyer.wantToSell')}{' '}
          <Link to="/devenir-vendeur" className="font-semibold text-emerald-700 hover:underline">
            {t('registerBuyer.applySeller')}
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
