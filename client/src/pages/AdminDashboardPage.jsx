import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ShieldCheck,
  Store,
  Users,
  CreditCard,
  CalendarDays,
  ScrollText,
  Check,
  X,
  Ban,
  RotateCcw,
  Trash2,
  Plus,
  Package,
  Flag,
  AlertTriangle,
  Receipt,
  BarChart3,
} from 'lucide-react';
import AdminProductsPanel from '../components/AdminProductsPanel';
import AdminFlagsPanel from '../components/AdminFlagsPanel';
import AdminAfterSalePanel from '../components/AdminAfterSalePanel';
import AdminInvoicesPanel from '../components/AdminInvoicesPanel';
import AdminStatisticsPanel from '../components/AdminStatisticsPanel';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateTimeFr, ROLE_LABELS, APPEAL_LABELS } from '../lib/format';
import StatusBadge from '../components/StatusBadge';
import LoadingScreen from '../components/LoadingScreen';

const TABS = [
  { id: 'sellers', label: 'Vendeurs', icon: Store },
  { id: 'products', label: 'Produits', icon: Package },
  { id: 'flags', label: 'Signalements', icon: Flag },
  { id: 'returns', label: 'Retours', icon: RotateCcw },
  { id: 'disputes', label: 'Litiges', icon: AlertTriangle },
  { id: 'users', label: 'Utilisateurs', icon: Users },
  { id: 'plans', label: 'Forfaits', icon: CreditCard },
  { id: 'invoices', label: 'Factures', icon: Receipt },
  { id: 'statistics', label: 'Statistiques', icon: BarChart3 },
  { id: 'holidays', label: 'Jours fériés', icon: CalendarDays },
  { id: 'logs', label: 'Journal', icon: ScrollText },
];

export default function AdminDashboardPage() {
  const [tab, setTab] = useState('sellers');
  const [stats, setStats] = useState(null);
  const [sellers, setSellers] = useState([]);
  const [sellerFilter, setSellerFilter] = useState('');
  const [users, setUsers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  // Modal-free inline reason input
  const [newHoliday, setNewHoliday] = useState({ date: '', labelFr: '', isRecurringYearly: false });
  const [editingPlanId, setEditingPlanId] = useState(null);
  const [planDraft, setPlanDraft] = useState({});

  async function refreshAll() {
    setError('');
    try {
      const [ov, se, us, pl, ho, lg] = await Promise.all([
        apiRequest('/api/admin/overview'),
        apiRequest(`/api/admin/sellers${sellerFilter ? `?status=${sellerFilter}` : ''}`),
        apiRequest('/api/admin/users'),
        apiRequest('/api/admin/plans'),
        apiRequest('/api/admin/holidays'),
        apiRequest('/api/admin/logs?limit=40'),
      ]);
      setStats(ov.stats);
      setSellers(se.sellers || []);
      setUsers(us.users || []);
      setPlans(pl.plans || []);
      setHolidays(ho.holidays || []);
      setLogs(lg.logs || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshAll();
  }, [sellerFilter]);

  function notify(msg) {
    setToast(msg);
    setError('');
    setTimeout(() => setToast(''), 4000);
  }

  async function handleSellerAction(id, action, promptLabel) {
    let reason = '';
    if (promptLabel) {
      reason = window.prompt(promptLabel) || '';
      if (reason.trim().length < 5) {
        setError('Une justification d’au moins 5 caractères est obligatoire.');
        return;
      }
    }
    try {
      const res = await apiRequest(`/api/admin/sellers/${id}/${action}`, {
        method: 'POST',
        body: reason ? { reason } : {},
      });
      notify(res.message);
      refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUserSuspend(u) {
    const reason = window.prompt(`Motif de suspension pour ${u.fullName} :`);
    if (!reason || reason.trim().length < 5) return;
    try {
      const res = await apiRequest(`/api/admin/users/${u.id}/suspend`, {
        method: 'POST',
        body: { reason },
      });
      notify(res.message);
      refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUserUnsuspend(u) {
    try {
      const res = await apiRequest(`/api/admin/users/${u.id}/unsuspend`, { method: 'POST', body: {} });
      notify(res.message);
      refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUserDelete(u) {
    if (!window.confirm(`Supprimer définitivement le compte ${u.email} ?`)) return;
    try {
      const res = await apiRequest(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      notify(res.message);
      refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function startEditPlan(p) {
    setEditingPlanId(p.id);
    setPlanDraft({
      nameFr: p.nameFr,
      monthlyPriceTnd: p.monthlyPriceTnd,
      maxActiveProducts: p.maxActiveProducts ?? '',
      commissionRatePct: p.commissionRatePct,
    });
  }

  async function savePlan(id) {
    try {
      const res = await apiRequest(`/api/admin/plans/${id}`, {
        method: 'PATCH',
        body: {
          nameFr: planDraft.nameFr,
          monthlyPriceTnd: Number(planDraft.monthlyPriceTnd),
          maxActiveProducts: planDraft.maxActiveProducts === '' ? null : Number(planDraft.maxActiveProducts),
          commissionRatePct: Number(planDraft.commissionRatePct),
        },
      });
      setEditingPlanId(null);
      notify(res.message);
      refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddHoliday(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/admin/holidays', {
        method: 'POST',
        body: newHoliday,
      });
      setNewHoliday({ date: '', labelFr: '', isRecurringYearly: false });
      notify(res.message);
      refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteHoliday(id) {
    try {
      const res = await apiRequest(`/api/admin/holidays/${id}`, { method: 'DELETE' });
      notify(res.message);
      refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <LoadingScreen label="Chargement de l’administration..." />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Console Administrateur
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">Pilotage Sportouch</h1>
          </div>
        </div>

        {/* KPI cards */}
        {stats && (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Utilisateurs', value: stats.totalUsers, tone: 'text-slate-900' },
              { label: 'Vendeurs en attente', value: stats.pendingSellers, tone: 'text-amber-600' },
              { label: 'Vendeurs approuvés', value: stats.approvedSellers, tone: 'text-emerald-700' },
              { label: 'Recours vendeurs', value: stats.pendingAppeals, tone: 'text-rose-600' },
              { label: 'Produits à valider', value: stats.pendingProducts ?? 0, tone: 'text-amber-600' },
              { label: 'Signalements ouverts', value: stats.openFlags ?? 0, tone: 'text-rose-600' },
              { label: 'Retours contestés', value: stats.contestedReturns ?? 0, tone: 'text-amber-600' },
              { label: 'Litiges ouverts', value: stats.openDisputes ?? 0, tone: 'text-rose-600' },
              { label: 'Factures émises', value: stats.totalInvoices ?? 0, tone: 'text-slate-900' },
            ].map((k) => (
              <div key={k.label} className="card p-4">
                <div className="text-xs font-semibold text-slate-500">{k.label}</div>
                <div className={`tabular-nums mt-1 text-2xl font-extrabold ${k.tone}`}>{k.value}</div>
              </div>
            ))}
          </div>
        )}

        {toast && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            {toast}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
            {error}
          </div>
        )}

        {/* Tabs */}
        <div className="mt-6 flex gap-1.5 overflow-x-auto pb-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                tab === id ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        {/* Tab: Sellers */}
        {tab === 'sellers' && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap gap-2">
              {[
                { code: '', label: 'Tous' },
                { code: 'PENDING', label: 'En attente' },
                { code: 'APPROVED', label: 'Approuvés' },
                { code: 'REJECTED', label: 'Refusés' },
                { code: 'SUSPENDED', label: 'Suspendus' },
              ].map((f) => (
                <button
                  key={f.code || 'all'}
                  type="button"
                  onClick={() => setSellerFilter(f.code)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    sellerFilter === f.code
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {sellers.length === 0 && (
                <div className="card p-8 text-center text-sm text-slate-500">Aucun dossier vendeur trouvé.</div>
              )}
              {sellers.map((s) => (
                <div key={s.id} className="card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">{s.shopName}</h3>
                        <StatusBadge status={s.approvalStatus} />
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {ROLE_LABELS[s.sellerType]}
                        </span>
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          {s.plan?.nameFr}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {s.user?.fullName} ({s.user?.email}) · {s.city}
                        {s.rneNumber ? ` · RNE : ${s.rneNumber}` : ''}
                      </p>
                      <p className="mt-2 text-sm text-slate-700">{s.description}</p>
                      {s.rejectionReason && (
                        <p className="mt-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-800">
                          Motif de refus : {s.rejectionReason}
                        </p>
                      )}
                      {s.appealMessage && (
                        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                          <strong>{APPEAL_LABELS[s.appealStatus]} :</strong> {s.appealMessage}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {['PENDING', 'REJECTED'].includes(s.approvalStatus) && (
                        <button
                          type="button"
                          onClick={() => handleSellerAction(s.id, 'approve')}
                          className="btn-primary !px-3 !py-2 text-xs"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approuver
                        </button>
                      )}
                      {s.approvalStatus === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => handleSellerAction(s.id, 'reject', `Motif de refus pour ${s.shopName} :`)}
                          className="btn-danger !px-3 !py-2 text-xs"
                        >
                          <X className="h-3.5 w-3.5" />
                          Refuser
                        </button>
                      )}
                      {s.approvalStatus === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => handleSellerAction(s.id, 'suspend', `Motif de suspension pour ${s.shopName} :`)}
                          className="btn-secondary !px-3 !py-2 text-xs text-rose-700"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Suspendre
                        </button>
                      )}
                      {s.approvalStatus === 'SUSPENDED' && (
                        <button
                          type="button"
                          onClick={() => handleSellerAction(s.id, 'unsuspend')}
                          className="btn-primary !px-3 !py-2 text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Réactiver
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab: Products moderation */}
        {tab === 'products' && (
          <AdminProductsPanel notify={notify} setError={setError} refreshAll={refreshAll} />
        )}

        {/* Tab: Flags */}
        {tab === 'flags' && (
          <AdminFlagsPanel notify={notify} setError={setError} refreshAll={refreshAll} />
        )}

        {/* Phase 4 — Contested returns */}
        {tab === 'returns' && (
          <AdminAfterSalePanel kind="returns" notify={notify} setError={setError} refreshAll={refreshAll} />
        )}

        {/* Phase 4 — Delivery disputes */}
        {tab === 'disputes' && (
          <AdminAfterSalePanel kind="disputes" notify={notify} setError={setError} refreshAll={refreshAll} />
        )}

        {/* Tab: Users */}
        {tab === 'users' && (
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Utilisateur</th>
                  <th className="px-4 py-3">Rôle</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3">Commandes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{u.fullName}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">{ROLE_LABELS[u.role]}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {u.hasOrders ? (
                        <span className="font-semibold text-amber-700">Oui (protégé)</span>
                      ) : (
                        <span className="text-slate-400">Aucune</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {u.role !== 'ADMIN' && (
                        <div className="flex justify-end gap-2">
                          {u.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => handleUserSuspend(u)}
                              className="btn-secondary !px-2.5 !py-1.5 text-xs"
                            >
                              Suspendre
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleUserUnsuspend(u)}
                              className="btn-primary !px-2.5 !py-1.5 text-xs"
                            >
                              Réactiver
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleUserDelete(u)}
                            title={u.hasOrders ? 'Impossible : compte avec commandes' : 'Supprimer'}
                            className="btn-secondary !px-2.5 !py-1.5 text-xs text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab: Plans */}
        {tab === 'plans' && (
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {plans.map((p) => {
              const isEditing = editingPlanId === p.id;
              return (
                <div key={p.id} className="card space-y-3 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{p.code}</span>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => startEditPlan(p)}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Modifier
                      </button>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div>
                        <label className="label-text">Nom</label>
                        <input className="input-field !py-1.5 text-xs" value={planDraft.nameFr} onChange={(e) => setPlanDraft({ ...planDraft, nameFr: e.target.value })} />
                      </div>
                      <div>
                        <label className="label-text">Prix mensuel (TND)</label>
                        <input type="number" step="0.001" className="input-field !py-1.5 text-xs" value={planDraft.monthlyPriceTnd} onChange={(e) => setPlanDraft({ ...planDraft, monthlyPriceTnd: e.target.value })} />
                      </div>
                      <div>
                        <label className="label-text">Limite produits (vide = illimité)</label>
                        <input type="number" className="input-field !py-1.5 text-xs" value={planDraft.maxActiveProducts} onChange={(e) => setPlanDraft({ ...planDraft, maxActiveProducts: e.target.value })} />
                      </div>
                      <div>
                        <label className="label-text">Commission (%)</label>
                        <input type="number" step="0.1" className="input-field !py-1.5 text-xs" value={planDraft.commissionRatePct} onChange={(e) => setPlanDraft({ ...planDraft, commissionRatePct: e.target.value })} />
                      </div>
                      <div className="flex gap-2 pt-1">
                        <button type="button" onClick={() => savePlan(p.id)} className="btn-primary !py-1.5 text-xs">
                          Enregistrer
                        </button>
                        <button type="button" onClick={() => setEditingPlanId(null)} className="btn-secondary !py-1.5 text-xs">
                          Annuler
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <h3 className="text-lg font-extrabold text-slate-900">{p.nameFr}</h3>
                      <div className="tabular-nums text-xl font-extrabold text-emerald-700">
                        {formatTnd(p.monthlyPriceTnd)} <span className="text-xs font-normal text-slate-500">/ mois</span>
                      </div>
                      <div className="text-xs text-slate-600">
                        Max actifs : <strong>{p.maxActiveProducts === null ? 'Illimité' : p.maxActiveProducts}</strong>
                      </div>
                      <div className="text-xs text-slate-600">
                        Commission : <strong className="tabular-nums">{p.commissionRatePct} %</strong>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Phase 5 — Invoices */}
        {tab === 'invoices' && (
          <AdminInvoicesPanel notify={notify} setError={setError} refreshAll={refreshAll} />
        )}

        {/* Phase 5 — Platform statistics */}
        {tab === 'statistics' && <AdminStatisticsPanel setError={setError} />}

        {/* Tab: Holidays */}
        {tab === 'holidays' && (
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <form onSubmit={handleAddHoliday} className="card space-y-3 p-5 md:col-span-1">
              <h3 className="text-sm font-bold text-slate-900">Ajouter un jour férié</h3>
              <div>
                <label className="label-text">Date</label>
                <input type="date" required className="input-field" value={newHoliday.date} onChange={(e) => setNewHoliday({ ...newHoliday, date: e.target.value })} />
              </div>
              <div>
                <label className="label-text">Libellé</label>
                <input required className="input-field" placeholder="Aïd el-Fitr..." value={newHoliday.labelFr} onChange={(e) => setNewHoliday({ ...newHoliday, labelFr: e.target.value })} />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={newHoliday.isRecurringYearly}
                  onChange={(e) => setNewHoliday({ ...newHoliday, isRecurringYearly: e.target.checked })}
                />
                Récurrent chaque année
              </label>
              <button type="submit" className="btn-primary w-full text-xs">
                <Plus className="h-4 w-4" />
                Ajouter
              </button>
            </form>

            <div className="card divide-y divide-slate-100 md:col-span-2">
              {holidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <span className="tabular-nums font-bold text-slate-900">{h.date}</span>
                    <span className="ml-3 text-slate-700">{h.labelFr}</span>
                    {h.isRecurringYearly && (
                      <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                        Annuel
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteHoliday(h.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="Supprimer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab: Logs */}
        {tab === 'logs' && (
          <div className="card mt-4 divide-y divide-slate-100">
            {logs.length === 0 && (
              <div className="p-8 text-center text-sm text-slate-500">Aucune action enregistrée.</div>
            )}
            {logs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 text-xs">
                <div>
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                    {log.action}
                  </span>
                  <span className="ml-2 font-semibold text-slate-800">
                    {log.actor?.fullName || 'Système'}
                  </span>
                  {log.targetUser && (
                    <span className="text-slate-500"> → {log.targetUser.fullName}</span>
                  )}
                  {log.reason && <p className="mt-1 text-slate-600">Motif : {log.reason}</p>}
                </div>
                <span className="tabular-nums text-slate-400">{formatDateTimeFr(log.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
}
