import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Store, Clock, CheckCircle2, AlertTriangle, Send, Save, Upload, ShieldCheck, Package, ClipboardList, RotateCcw, Receipt } from 'lucide-react';
import SellerProductsPanel from './SellerProductsPanel';
import SellerOrdersPanel from './SellerOrdersPanel';
import SellerReturnsPanel from './SellerReturnsPanel';
import SellerInvoicesPanel from './SellerInvoicesPanel';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateTimeFr, APPEAL_LABELS } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import LoadingScreen from '../components/LoadingScreen';

export default function SellerDashboardPage() {
  const { user, refreshMe } = useAuth();
  const [profile, setProfile] = useState(null);
  const [workspace, setWorkspace] = useState(null);
  const [workspaceNotice, setWorkspaceNotice] = useState('');
  const [sports, setSports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('shop');

  const [slogan, setSlogan] = useState('');
  const [description, setDescription] = useState('');
  const [city, setCity] = useState('');
  const [sportIds, setSportIds] = useState([]);
  const [logoFile, setLogoFile] = useState(null);

  const [appealMessage, setAppealMessage] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadData() {
    setLoading(true);
    setWorkspaceNotice('');
    try {
      const [meRes, spRes] = await Promise.all([
        apiRequest('/api/seller/me'),
        apiRequest('/api/meta/sports'),
      ]);
      const p = meRes.sellerProfile;
      setProfile(p);
      setSports(spRes.sports || []);
      setSlogan(p.slogan || '');
      setDescription(p.description || '');
      setCity(p.city || '');
      setSportIds((p.sports || []).map((s) => s.id));

      try {
        const wsRes = await apiRequest('/api/seller/workspace');
        setWorkspace(wsRes.workspace);
      } catch (wsErr) {
        setWorkspace(null);
        setWorkspaceNotice(wsErr.message);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  function toggleSport(id) {
    setSportIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    setFeedback('');
    setError('');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('slogan', slogan);
      fd.append('description', description);
      fd.append('city', city);
      fd.append('sportIds', JSON.stringify(sportIds));
      if (logoFile) fd.append('logo', logoFile);

      const res = await apiRequest('/api/seller/me', { method: 'PATCH', body: fd });
      setProfile(res.sellerProfile);
      setLogoFile(null);
      setFeedback('Profil de boutique mis à jour.');
      await refreshMe();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAppeal(e) {
    e.preventDefault();
    setFeedback('');
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest('/api/seller/appeal', {
        method: 'POST',
        body: { message: appealMessage },
      });
      setProfile(res.sellerProfile);
      setAppealMessage('');
      setFeedback(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingScreen label="Chargement de votre espace vendeur..." />;

  const isBusiness = user?.role === 'SELLER_BUSINESS';

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white text-base font-extrabold text-emerald-700 shadow-sm">
              {profile?.logoUrl ? (
                <img src={profile.logoUrl} alt={profile.shopName} className="h-full w-full object-cover" />
              ) : (
                (profile?.shopName || 'ST').slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold text-slate-900">{profile?.shopName}</h1>
                <StatusBadge status={profile?.approvalStatus} />
              </div>
              <p className="mt-0.5 text-sm text-slate-500">
                {isBusiness ? 'Vendeur professionnel (produits neufs)' : 'Vendeur particulier (occasion uniquement)'}
                {profile?.rneNumber ? ` · RNE : ${profile.rneNumber}` : ''}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600">
            Forfait : <span className="font-bold text-slate-900">{profile?.plan?.nameFr}</span> ·{' '}
            <span className="tabular-nums font-semibold text-emerald-700">
              {profile?.plan?.commissionRatePct} %
            </span>{' '}
            commission
          </div>
        </div>

        {/* Status banner */}
        {profile?.approvalStatus === 'PENDING' && (
          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">Demande en attente de validation</p>
              <p className="mt-1 text-amber-800">{workspaceNotice}</p>
            </div>
          </div>
        )}

        {profile?.approvalStatus === 'REJECTED' && (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div className="flex-1">
                <p className="font-bold">Demande refusée par l’administration</p>
                {profile.rejectionReason && <p className="mt-1 text-rose-800">Motif : {profile.rejectionReason}</p>}
                <p className="mt-2 text-xs text-rose-700">
                  Statut du recours : <strong>{APPEAL_LABELS[profile.appealStatus] || profile.appealStatus}</strong>
                </p>
              </div>
            </div>
          </div>
        )}

        {profile?.approvalStatus === 'APPROVED' && workspace && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-bold">Boutique approuvée et active</p>
                <p className="mt-0.5 text-emerald-800">
                  Autorisation de vente : <strong>{workspace.allowedItemConditionFr}</strong> ·{' '}
                  {workspace.plan.maxActiveProducts === null
                    ? 'Annonces illimitées'
                    : `Limite : ${workspace.plan.maxActiveProducts} annonces actives`}
                  .
                </p>
              </div>
            </div>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-700 shadow-sm">
              {workspace.phaseNotice}
            </span>
          </div>
        )}

        {/* Tabs */}
        <div className="mt-6 flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setTab('shop')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === 'shop' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
            }`}
          >
            <Store className="h-4 w-4" />
            Ma boutique
          </button>
          <button
            type="button"
            onClick={() => setTab('listings')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === 'listings' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
            }`}
          >
            <Package className="h-4 w-4" />
            Mes annonces
          </button>
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === 'orders' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Commandes
          </button>
          <button
            type="button"
            onClick={() => setTab('returns')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === 'returns' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
            }`}
          >
            <RotateCcw className="h-4 w-4" />
            Retours & litiges
          </button>
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === 'invoices' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
            }`}
          >
            <Receipt className="h-4 w-4" />
            Factures
          </button>
        </div>

        {feedback && (
          <div className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            {feedback}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>
        )}

        {tab === 'listings' ? (
          <SellerProductsPanel profile={profile} onChanged={refreshMe} />
        ) : tab === 'orders' ? (
          <SellerOrdersPanel />
        ) : tab === 'returns' ? (
          <SellerReturnsPanel />
        ) : tab === 'invoices' ? (
          <SellerInvoicesPanel />
        ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          {/* Edit shop profile */}
          <form onSubmit={handleSaveProfile} className="card space-y-4 p-6 lg:col-span-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Store className="h-5 w-5 text-emerald-600" />
              Informations de la boutique
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text">Ville</label>
                <input className="input-field" value={city} onChange={(e) => setCity(e.target.value)} required />
              </div>
              <div>
                <label className="label-text">Slogan</label>
                <input className="input-field" value={slogan} onChange={(e) => setSlogan(e.target.value)} />
              </div>
            </div>

            <div>
              <label className="label-text">Description</label>
              <textarea
                rows={4}
                className="input-field"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                minLength={20}
              />
            </div>

            <div>
              <label className="label-text">Mettre à jour le logo</label>
              <label className="btn-secondary cursor-pointer">
                <Upload className="h-4 w-4" />
                {logoFile ? logoFile.name : 'Choisir une image (JPG/PNG/WebP)'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div>
              <span className="label-text">Sports couverts</span>
              <div className="mt-1 flex flex-wrap gap-2">
                {sports.map((sp) => {
                  const active = sportIds.includes(sp.id);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => toggleSport(sp.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {sp.nameFr}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="submit" disabled={busy} className="btn-primary">
              <Save className="h-4 w-4" />
              Enregistrer la boutique
            </button>
          </form>

          {/* Sidebar: rules + appeal */}
          <div className="space-y-4">
            <div className="card p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Règles du compte vendeur
              </div>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600">
                <li>• Vous pouvez naviguer sur le site public mais <strong>pas acheter</strong> avec ce compte.</li>
                <li>• Forfait mensuel : <strong className="tabular-nums">{formatTnd(profile?.plan?.monthlyPriceTnd)}</strong></li>
                <li>• Validé le : <strong>{formatDateTimeFr(profile?.approvedAt)}</strong></li>
              </ul>
            </div>

            {['REJECTED', 'SUSPENDED'].includes(profile?.approvalStatus) && (
              <form onSubmit={handleAppeal} className="card space-y-3 p-5">
                <h3 className="text-sm font-bold text-slate-900">Déposer un recours</h3>
                {profile.appealMessage && (
                  <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                    Dernier message : « {profile.appealMessage} »
                  </p>
                )}
                <textarea
                  rows={3}
                  required
                  minLength={15}
                  className="input-field text-xs"
                  value={appealMessage}
                  onChange={(e) => setAppealMessage(e.target.value)}
                  placeholder="Expliquez les corrections apportées à votre dossier..."
                />
                <button type="submit" disabled={busy} className="btn-primary w-full text-xs">
                  <Send className="h-3.5 w-3.5" />
                  Envoyer le recours
                </button>
              </form>
            )}
          </div>
        </div>
        )}
      </motion.div>
    </div>
  );
}
