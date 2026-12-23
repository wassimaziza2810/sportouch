import { useEffect, useState } from 'react';
import {
  Plus,
  Pencil,
  Archive,
  RotateCcw,
  Trash2,
  Upload,
  X,
  Package,
  ImageOff,
  AlertTriangle,
  Send,
  Save,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatTnd, formatDateTimeFr, CONDITION_LABELS, APPEAL_LABELS } from '../lib/format';
import StatusBadge from '../components/StatusBadge';

const STATUS_FILTERS = [
  { code: '', label: 'Toutes' },
  { code: 'PENDING', label: 'En attente' },
  { code: 'APPROVED', label: 'En ligne' },
  { code: 'REJECTED', label: 'Refusées' },
  { code: 'SUSPENDED', label: 'Suspendues' },
  { code: 'ARCHIVED', label: 'Archivées' },
];

export default function SellerProductsPanel({ profile, onChanged }) {
  const { user } = useAuth();
  const allowedCondition = user?.role === 'SELLER_INDIVIDUAL' ? 'USED' : 'NEW';
  const sellerSports = profile?.sports || [];

  const [products, setProducts] = useState([]);
  const [usage, setUsage] = useState(null);
  const [rights, setRights] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [metaSports, setMetaSports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    sportId: '',
    priceTnd: '',
    stock: '0',
    description: '',
    attributes: {},
    variants: [],
  });
  const [existingImages, setExistingImages] = useState([]);
  const [newFiles, setNewFiles] = useState([]);

  const [appealOpenId, setAppealOpenId] = useState(null);
  const [appealDraft, setAppealDraft] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/seller/products');
      setProducts(res.products || []);
      setUsage(res.usage || null);
      setRights(res.rights || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    apiRequest('/api/meta/sports')
      .then((res) => setMetaSports(res.sports || []))
      .catch(() => {});
  }, []);

  const selectedSportId = Number(form.sportId) || null;
  const selectedSportMeta = metaSports.find((s) => s.id === selectedSportId) || null;
  const attrFields = selectedSportMeta?.filterSchema?.fields || [];

  const displayedProducts = statusFilter ? products.filter((p) => p.status === statusFilter) : products;
  const limitReached =
    usage && usage.maxActiveProducts !== null && usage.activeCount >= usage.maxActiveProducts;
  const canCreate = profile?.approvalStatus === 'APPROVED' && !limitReached;

  function notify(msg) {
    setFeedback(msg);
    setError('');
    setTimeout(() => setFeedback(''), 5000);
  }

  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      sportId: sellerSports[0]?.id ? String(sellerSports[0].id) : '',
      priceTnd: '',
      stock: '0',
      description: '',
      attributes: {},
      variants: [],
    });
    setExistingImages([]);
    setNewFiles([]);
    setError('');
    setFeedback('');
    setFormOpen(true);
  }

  function openEdit(product) {
    setEditing(product);
    setForm({
      name: product.name,
      sportId: product.sport?.id ? String(product.sport.id) : sellerSports[0]?.id ? String(sellerSports[0].id) : '',
      priceTnd: product.priceTnd,
      stock: product.variants?.length ? '0' : String(product.baseStock ?? product.stock ?? 0),
      description: product.description,
      attributes: { ...(product.attributes || {}) },
      variants: (product.variants || []).map((v) => ({
        name: v.name,
        priceTnd: v.priceTnd || '',
        stock: String(v.stock ?? 0),
      })),
    });
    setExistingImages(product.images || []);
    setNewFiles([]);
    setError('');
    setFeedback('');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeForm() {
    newFiles.forEach((f) => URL.revokeObjectURL(f.preview));
    setFormOpen(false);
    setEditing(null);
    setNewFiles([]);
    setExistingImages([]);
  }

  function addVariantRow() {
    setForm((prev) => ({ ...prev, variants: [...prev.variants, { name: '', priceTnd: '', stock: '1' }] }));
  }

  function updateVariant(idx, patch) {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.map((v, i) => (i === idx ? { ...v, ...patch } : v)),
    }));
  }

  function removeVariant(idx) {
    setForm((prev) => ({ ...prev, variants: prev.variants.filter((_, i) => i !== idx) }));
  }

  function handleFiles(e) {
    const chosen = Array.from(e.target.files || []);
    const room = 6 - existingImages.length - newFiles.length;
    if (chosen.length > room) {
      setError(room <= 0 ? '6 photos maximum par annonce.' : `6 photos maximum : ${room} place(s) restante(s).`);
    }
    const accepted = chosen.slice(0, Math.max(room, 0)).map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));
    if (accepted.length > 0) {
      setNewFiles((prev) => [...prev, ...accepted]);
      setError('');
    }
    e.target.value = '';
  }

  function removeNewFile(idx) {
    setNewFiles((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== idx);
    });
  }

  function removeExistingImage(id) {
    setExistingImages((prev) => prev.filter((img) => img.id !== id));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFeedback('');

    if (existingImages.length + newFiles.length === 0) {
      setError('Ajoutez au moins une photo (JPG, PNG ou WebP).');
      return;
    }

    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('name', form.name);
      fd.append('description', form.description);
      fd.append('sportId', form.sportId);
      fd.append('condition', editing ? editing.condition : allowedCondition);
      fd.append('priceTnd', form.priceTnd);
      fd.append('stock', form.variants.length > 0 ? (editing ? editing.baseStock ?? 0 : 0) : form.stock || '0');
      fd.append('attributes', JSON.stringify(form.attributes));
      fd.append(
        'variants',
        JSON.stringify(
          form.variants
            .filter((v) => v.name.trim())
            .map((v) => ({
              name: v.name.trim(),
              priceTnd: v.priceTnd === '' ? undefined : v.priceTnd,
              stock: Number(v.stock || 0),
            }))
        )
      );
      if (editing) {
        fd.append('keepImageIds', JSON.stringify(existingImages.map((img) => img.id)));
      }
      newFiles.forEach(({ file }) => fd.append('images', file));

      const res = await apiRequest(editing ? `/api/seller/products/${editing.id}` : '/api/seller/products', {
        method: editing ? 'PATCH' : 'POST',
        body: fd,
      });
      closeForm();
      await load();
      notify(res.message);
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function runAction(url, method = 'POST', body) {
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest(url, { method, body });
      await load();
      notify(res.message);
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(product) {
    if (!window.confirm(`Supprimer définitivement l’annonce « ${product.name} » ?`)) return;
    await runAction(`/api/seller/products/${product.id}`, 'DELETE');
  }

  async function handleAppealSubmit(e, product) {
    e.preventDefault();
    await runAction(`/api/seller/products/${product.id}/appeal`, 'POST', { message: appealDraft });
    setAppealOpenId(null);
    setAppealDraft('');
  }

  return (
    <div className="mt-6 space-y-5">
      {/* Usage + create */}
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Package className="h-5 w-5 text-emerald-600" />
              Mes annonces
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Publication autorisée : <strong>{CONDITION_LABELS[allowedCondition]}</strong> uniquement
              {rights?.sellerType === 'SELLER_INDIVIDUAL'
                ? ' (compte particulier).'
                : ' (compte professionnel).'}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            disabled={!canCreate || formOpen}
            title={
              profile?.approvalStatus !== 'APPROVED'
                ? 'Boutique en attente de validation'
                : limitReached
                  ? 'Limite de votre forfait atteinte'
                  : 'Créer une annonce'
            }
            className="btn-primary"
          >
            <Plus className="h-4 w-4" />
            Nouvelle annonce
          </button>
        </div>

        {usage && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Annonces actives (en attente, en ligne, suspendues)</span>
              <span className="tabular-nums">
                {usage.activeCount} / {usage.maxActiveProducts === null ? '∞' : usage.maxActiveProducts}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all ${
                  limitReached ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
                style={{
                  width:
                    usage.maxActiveProducts === null
                      ? '12%'
                      : `${Math.min(100, Math.round((usage.activeCount / usage.maxActiveProducts) * 100))}%`,
                }}
              />
            </div>
            {limitReached && (
              <p className="mt-1.5 text-xs font-medium text-rose-600">
                Limite du forfait atteinte. Archivez une annonce ou changez de forfait.
              </p>
            )}
          </div>
        )}
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Create / edit form */}
      {formOpen && (
        <form onSubmit={handleSubmit} className="card space-y-4 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">
              {editing ? 'Modifier l’annonce' : 'Nouvelle annonce'}
            </h3>
            <button type="button" onClick={closeForm} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            Toute création ou modification est envoyée à la validation par un administrateur avant publication.
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label-text">Nom du produit *</label>
              <input
                required
                minLength={3}
                maxLength={140}
                className="input-field"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ballon de football taille 5"
              />
            </div>

            <div>
              <label className="label-text">Sport *</label>
              <select
                required
                className="input-field"
                value={form.sportId}
                onChange={(e) => setForm({ ...form, sportId: e.target.value, attributes: {} })}
              >
                {sellerSports.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.nameFr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="label-text">État</label>
              <div className="input-field flex items-center bg-slate-50 text-slate-600">
                {CONDITION_LABELS[editing ? editing.condition : allowedCondition]}
              </div>
            </div>

            <div>
              <label className="label-text">Prix (TND, 3 décimales) *</label>
              <input
                type="number"
                required
                min="0.001"
                step="0.001"
                className="input-field"
                value={form.priceTnd}
                onChange={(e) => setForm({ ...form, priceTnd: e.target.value })}
                placeholder="89.000"
              />
            </div>

            <div>
              <label className="label-text">Stock {form.variants.length > 0 ? '(géré par variante)' : '*'}</label>
              <input
                type="number"
                min="0"
                step="1"
                disabled={form.variants.length > 0}
                className="input-field disabled:bg-slate-50 disabled:text-slate-400"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="label-text">Description (min. 20 caractères) *</label>
            <textarea
              rows={4}
              required
              minLength={20}
              maxLength={4000}
              className="input-field"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="État, taille, points forts, conditions de remise ou livraison..."
            />
          </div>

          {/* Sport-specific attributes */}
          {attrFields.length > 0 && (
            <div>
              <span className="label-text">Caractéristiques · {selectedSportMeta?.nameFr}</span>
              <div className="grid gap-3 sm:grid-cols-2">
                {attrFields.map((field) => (
                  <div key={field.key}>
                    <label className="label-text">{field.labelFr}</label>
                    <select
                      className="input-field !py-2 text-xs"
                      value={form.attributes[field.key] || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          attributes: { ...form.attributes, [field.key]: e.target.value },
                        })
                      }
                    >
                      <option value="">Non précisé</option>
                      {(field.options || []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Variants */}
          <div>
            <div className="flex items-center justify-between">
              <span className="label-text !mb-0">Variantes (optionnel : tailles, pointures, couleurs...)</span>
              <button
                type="button"
                onClick={addVariantRow}
                disabled={form.variants.length >= 20}
                className="text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50"
              >
                + Ajouter une variante
              </button>
            </div>
            {form.variants.length > 0 && (
              <div className="mt-2 space-y-2">
                <div className="grid grid-cols-12 gap-2 px-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  <span className="col-span-5">Nom</span>
                  <span className="col-span-3">Prix (optionnel)</span>
                  <span className="col-span-2">Stock</span>
                  <span className="col-span-2" />
                </div>
                {form.variants.map((v, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <input
                      className="input-field col-span-5 !py-1.5 text-xs"
                      placeholder="Taille 42 / Noir"
                      value={v.name}
                      onChange={(e) => updateVariant(idx, { name: e.target.value })}
                    />
                    <input
                      type="number"
                      min="0.001"
                      step="0.001"
                      className="input-field col-span-3 !py-1.5 text-xs"
                      placeholder={form.priceTnd || 'Prix de base'}
                      value={v.priceTnd}
                      onChange={(e) => updateVariant(idx, { priceTnd: e.target.value })}
                    />
                    <input
                      type="number"
                      min="0"
                      step="1"
                      className="input-field col-span-2 !py-1.5 text-xs"
                      value={v.stock}
                      onChange={(e) => updateVariant(idx, { stock: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => removeVariant(idx)}
                      className="col-span-2 inline-flex justify-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Supprimer la variante"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Images */}
          <div>
            <span className="label-text">
              Photos (max. 6 · JPG, PNG ou WebP, 3 Mo max chacune) *
            </span>
            <div className="flex flex-wrap gap-2">
              {existingImages.map((img) => (
                <div key={img.id} className="relative h-20 w-20 overflow-hidden rounded-xl border border-slate-200">
                  <img src={img.url} alt="Photo" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeExistingImage(img.id)}
                    className="absolute right-1 top-1 rounded-full bg-slate-900/80 p-0.5 text-white hover:bg-rose-600"
                    aria-label="Retirer la photo"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {newFiles.map((f, idx) => (
                <div key={idx} className="relative h-20 w-20 overflow-hidden rounded-xl border border-emerald-200">
                  <img src={f.preview} alt="Nouvelle photo" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeNewFile(idx)}
                    className="absolute right-1 top-1 rounded-full bg-slate-900/80 p-0.5 text-white hover:bg-rose-600"
                    aria-label="Retirer la photo"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {existingImages.length + newFiles.length < 6 && (
                <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 text-slate-400 transition hover:border-emerald-400 hover:text-emerald-600">
                  <Upload className="h-4 w-4" />
                  <span className="text-[10px] font-semibold">Ajouter</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="sr-only"
                    onChange={handleFiles}
                  />
                </label>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <button type="submit" disabled={busy} className="btn-primary">
              <Save className="h-4 w-4" />
              {busy ? 'Enregistrement...' : editing ? 'Enregistrer et soumettre' : 'Créer l’annonce'}
            </button>
            <button type="button" onClick={closeForm} disabled={busy} className="btn-secondary">
              Annuler
            </button>
          </div>
        </form>
      )}

      {/* Product list */}
      <div className="card p-5">
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((f) => {
            const count = f.code ? usage?.statusCounts?.[f.code] || 0 : usage?.totalCount || products.length;
            return (
              <button
                key={f.code || 'all'}
                type="button"
                onClick={() => setStatusFilter(f.code)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  statusFilter === f.code
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                {f.label} ({count})
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="mt-4 space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : displayedProducts.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <Package className="h-9 w-9 text-slate-300" />
            <p className="text-sm font-bold text-slate-800">Aucune annonce</p>
            <p className="text-xs text-slate-500">Créez votre première annonce pour la soumettre à validation.</p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {displayedProducts.map((p) => (
              <div key={p.id} className="rounded-2xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start gap-4">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                    {p.images?.[0]?.url ? (
                      <img src={p.images[0].url} alt={p.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-300">
                        <ImageOff className="h-6 w-6" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{p.name}</h3>
                      <StatusBadge status={p.status} label={p.status === 'APPROVED' ? 'En ligne' : undefined} />
                      {p.counts?.flags > 0 && (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          {p.counts.flags} signalement{p.counts.flags > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {p.sport?.nameFr} · {CONDITION_LABELS[p.condition]} ·{' '}
                      <span className="tabular-nums font-semibold text-slate-700">{formatTnd(p.priceTnd)}</span> · Stock :{' '}
                      {p.stock}
                      {p.variants?.length > 0 ? ` (${p.variants.length} variante${p.variants.length > 1 ? 's' : ''})` : ''}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">Créée le {formatDateTimeFr(p.createdAt)}</p>

                    {p.status === 'REJECTED' && p.rejectionReason && (
                      <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          <strong>Motif de refus :</strong> {p.rejectionReason}
                        </span>
                      </p>
                    )}
                    {p.status === 'SUSPENDED' && p.suspensionReason && (
                      <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          <strong>Motif de suspension :</strong> {p.suspensionReason}
                        </span>
                      </p>
                    )}
                    {p.appealMessage && (
                      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <strong>{APPEAL_LABELS[p.appealStatus] || p.appealStatus} :</strong> {p.appealMessage}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2">
                      {['PENDING', 'APPROVED', 'REJECTED'].includes(p.status) && (
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          disabled={busy || formOpen}
                          className="btn-secondary !px-3 !py-1.5 text-xs"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Modifier
                        </button>
                      )}
                      {p.status !== 'ARCHIVED' && (
                        <button
                          type="button"
                          onClick={() => runAction(`/api/seller/products/${p.id}/archive`)}
                          disabled={busy}
                          className="btn-secondary !px-3 !py-1.5 text-xs"
                        >
                          <Archive className="h-3.5 w-3.5" />
                          Archiver
                        </button>
                      )}
                      {p.status === 'ARCHIVED' && (
                        <button
                          type="button"
                          onClick={() => runAction(`/api/seller/products/${p.id}/unarchive`)}
                          disabled={busy}
                          className="btn-primary !px-3 !py-1.5 text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Republier
                        </button>
                      )}
                      {['PENDING', 'REJECTED', 'ARCHIVED'].includes(p.status) && (
                        <button
                          type="button"
                          onClick={() => handleDelete(p)}
                          disabled={busy}
                          className="btn-secondary !px-3 !py-1.5 text-xs text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Supprimer
                        </button>
                      )}
                      {['REJECTED', 'SUSPENDED'].includes(p.status) && p.appealStatus !== 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAppealOpenId(appealOpenId === p.id ? null : p.id);
                            setAppealDraft('');
                          }}
                          className="btn-secondary !px-3 !py-1.5 text-xs text-amber-800"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Déposer un recours
                        </button>
                      )}
                    </div>

                    {appealOpenId === p.id && (
                      <form onSubmit={(e) => handleAppealSubmit(e, p)} className="mt-3 space-y-2">
                        <textarea
                          rows={2}
                          required
                          minLength={15}
                          className="input-field text-xs"
                          placeholder="Expliquez les corrections apportées..."
                          value={appealDraft}
                          onChange={(e) => setAppealDraft(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <button type="submit" disabled={busy} className="btn-primary !px-3 !py-1.5 text-xs">
                            Envoyer le recours
                          </button>
                          <button
                            type="button"
                            onClick={() => setAppealOpenId(null)}
                            className="btn-secondary !px-3 !py-1.5 text-xs"
                          >
                            Annuler
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
