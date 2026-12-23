import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Store, Building2, User, Upload, AlertCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export default function ApplySellerPage() {
  const { t } = useLanguage();
  const { registerSeller } = useAuth();
  const navigate = useNavigate();

  const [sports, setSports] = useState([]);
  const [plans, setPlans] = useState([]);
  const [sellerType, setSellerType] = useState('SELLER_INDIVIDUAL');
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    shopName: '',
    rneNumber: '',
    slogan: '',
    description: '',
    city: 'Tunis',
    planCode: 'BASIC',
    sportIds: [],
  });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([apiRequest('/api/meta/sports'), apiRequest('/api/meta/plans')])
      .then(([sRes, pRes]) => {
        setSports(sRes.sports || []);
        setPlans(pRes.plans || []);
      })
      .catch(() => {});
  }, []);

  function toggleSport(id) {
    setForm((prev) => ({
      ...prev,
      sportIds: prev.sportIds.includes(id)
        ? prev.sportIds.filter((x) => x !== id)
        : [...prev.sportIds, id],
    }));
  }

  function handleLogoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setSubmitting(true);

    try {
      const fd = new FormData();
      fd.append('sellerType', sellerType);
      fd.append('fullName', form.fullName);
      fd.append('email', form.email);
      fd.append('phone', form.phone);
      fd.append('password', form.password);
      fd.append('shopName', form.shopName);
      fd.append('slogan', form.slogan);
      fd.append('description', form.description);
      fd.append('city', form.city);
      fd.append('planCode', form.planCode);
      fd.append('sportIds', JSON.stringify(form.sportIds));
      if (sellerType === 'SELLER_BUSINESS') {
        fd.append('rneNumber', form.rneNumber);
      }
      if (logoFile) {
        fd.append('logo', logoFile);
      }

      await registerSeller(fd);
      navigate('/vendeur', { replace: true });
    } catch (err) {
      setError(err.message);
      setFieldErrors(err.errors || {});
    } finally {
      setSubmitting(false);
    }
  }

  const isBusiness = sellerType === 'SELLER_BUSINESS';

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-6 sm:p-8">
        <div className="flex items-center gap-2.5 text-emerald-700">
          <Store className="h-6 w-6" />
          <span className="text-xs font-bold uppercase tracking-widest">{t('applySeller.application')}</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900">{t('applySeller.title')}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {t('applySeller.subtitle')}
        </p>

        {/* Seller type selector */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setSellerType('SELLER_INDIVIDUAL')}
            className={`rounded-2xl border p-4 text-left transition ${
              !isBusiness ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20' : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <User className="h-4 w-4 text-emerald-700" />
              {t('applySeller.individual')}
            </div>
            <p className="mt-1 text-xs text-slate-600">{t('applySeller.individualDesc')}</p>
          </button>

          <button
            type="button"
            onClick={() => setSellerType('SELLER_BUSINESS')}
            className={`rounded-2xl border p-4 text-left transition ${
              isBusiness ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20' : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Building2 className="h-4 w-4 text-emerald-700" />
              {t('applySeller.business')}
            </div>
            <p className="mt-1 text-xs text-slate-600">{t('applySeller.businessDesc')}</p>
          </button>
        </div>

        {error && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Nom complet</label>
              <input required className="input-field" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Karim Mansouri" />
              {fieldErrors.fullName && <p className="mt-1 text-xs text-rose-600">{fieldErrors.fullName}</p>}
            </div>
            <div>
              <label className="label-text">Téléphone</label>
              <input required className="input-field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+216 71 000 000" />
              {fieldErrors.phone && <p className="mt-1 text-xs text-rose-600">{fieldErrors.phone}</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">E-mail</label>
              <input type="email" required className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="contact@boutique.tn" />
              {fieldErrors.email && <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>}
            </div>
            <div>
              <label className="label-text">Mot de passe (min. 8 car.)</label>
              <input type="password" required minLength={8} className="input-field" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" />
              {fieldErrors.password && <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Nom unique de la boutique</label>
              <input required className="input-field" value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} placeholder="Carthage Sport Pro" />
              {fieldErrors.shopName && <p className="mt-1 text-xs text-rose-600">{fieldErrors.shopName}</p>}
            </div>
            <div>
              <label className="label-text">Ville</label>
              <input required className="input-field" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Tunis, Sousse, Sfax..." />
              {fieldErrors.city && <p className="mt-1 text-xs text-rose-600">{fieldErrors.city}</p>}
            </div>
          </div>

          {isBusiness && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text">Numéro RNE *</label>
                <input required className="input-field" value={form.rneNumber} onChange={(e) => setForm({ ...form, rneNumber: e.target.value })} placeholder="1234567A/M/000" />
                {fieldErrors.rneNumber && <p className="mt-1 text-xs text-rose-600">{fieldErrors.rneNumber}</p>}
              </div>
              <div>
                <label className="label-text">Slogan *</label>
                <input required className="input-field" value={form.slogan} onChange={(e) => setForm({ ...form, slogan: e.target.value })} placeholder="La performance à portée de main" />
                {fieldErrors.slogan && <p className="mt-1 text-xs text-rose-600">{fieldErrors.slogan}</p>}
              </div>
            </div>
          )}

          {!isBusiness && (
            <div>
              <label className="label-text">Slogan (optionnel)</label>
              <input className="input-field" value={form.slogan} onChange={(e) => setForm({ ...form, slogan: e.target.value })} placeholder="Matériel soigné et vérifié" />
            </div>
          )}

          <div>
            <label className="label-text">Description (min. 20 caractères)</label>
            <textarea
              rows={3}
              required
              minLength={20}
              className="input-field"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Présentez votre activité, vos spécialités et votre zone de livraison..."
            />
            {fieldErrors.description && <p className="mt-1 text-xs text-rose-600">{fieldErrors.description}</p>}
          </div>

          {/* Logo upload */}
          <div>
            <label className="label-text">Logo (optionnel · JPG, PNG ou WebP, max 3 Mo)</label>
            <div className="flex items-center gap-4">
              {logoPreview && (
                <img src={logoPreview} alt="Aperçu logo" className="h-14 w-14 rounded-xl border border-slate-200 object-cover" />
              )}
              <label className="btn-secondary cursor-pointer">
                <Upload className="h-4 w-4" />
                Choisir un logo
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={handleLogoChange} />
              </label>
            </div>
          </div>

          {/* Sports */}
          <div>
            <span className="label-text">Sports proposés *</span>
            <div className="flex flex-wrap gap-2">
              {sports.map((sport) => {
                const active = form.sportIds.includes(sport.id);
                return (
                  <button
                    key={sport.id}
                    type="button"
                    onClick={() => toggleSport(sport.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {sport.nameFr}
                  </button>
                );
              })}
            </div>
            {fieldErrors.sportIds && <p className="mt-1 text-xs text-rose-600">{fieldErrors.sportIds}</p>}
          </div>

          {/* Plan selection */}
          {plans.length > 0 && (
            <div>
              <span className="label-text">Forfait souhaité</span>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {plans.map((p) => {
                  const selected = form.planCode === p.code;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => setForm({ ...form, planCode: p.code })}
                      className={`rounded-xl border p-3 text-left transition ${
                        selected ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20' : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-sm font-bold text-slate-900">{p.nameFr}</div>
                      <div className="tabular-nums text-xs font-semibold text-emerald-700">
                        {Number(p.monthlyPriceTnd) === 0 ? 'Gratuit' : `${formatTnd(p.monthlyPriceTnd)}/mois`}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {p.maxActiveProducts === null ? 'Illimité' : `${p.maxActiveProducts} annonces`} · {p.commissionRatePct} %
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button type="submit" disabled={submitting} className="btn-primary w-full !py-3">
            {submitting ? t('applySeller.submitting') : t('applySeller.submit')}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
