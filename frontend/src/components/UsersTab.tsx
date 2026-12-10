import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, UserPlus, Users } from 'lucide-react';
import type { AdminUser } from '../shared.ts';
import { api, ApiError } from '../api.ts';

interface UsersTabProps {
  currentAdminId: number;
}

export function UsersTab({ currentAdminId }: UsersTabProps) {
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .listAdmins()
      .then((res) => setAdmins(res.admins))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const res = await api.createAdmin({ name, email, password });
      setAdmins((prev) => [...prev, res.admin]);
      setName('');
      setEmail('');
      setPassword('');
      setSuccess(`Added ${res.admin.email} as an active admin.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add user');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(admin: AdminUser) {
    setError(null);
    try {
      const res = await api.setAdminActive(admin.id, !admin.isActive);
      setAdmins((prev) =>
        prev.map((a) => (a.id === admin.id ? { ...a, isActive: res.isActive } : a)),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update status');
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left 7 cols: Users Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] lg:col-span-7">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Users className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Authorized Admins</h2>
              <p className="text-[11px] text-slate-400">
                Accounts with access to JD Fashion LTD.
              </p>
            </div>
          </div>
          <span className="font-mono-num rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {admins.length}
          </span>
        </div>

        {/* Mobile Card List */}
        <div className="divide-y divide-slate-100 md:hidden">
          {loading ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">Loading users...</div>
          ) : (
            admins.map((a) => (
              <div key={a.id} className="space-y-2.5 px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200/70">
                      {a.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                        <span className="truncate text-xs">{a.name}</span>
                        {a.id === currentAdminId && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            You
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-slate-400">{a.email}</div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      a.isActive
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <ShieldCheck className="h-3 w-3" />
                    {a.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="font-mono-num">
                    Added {new Date(a.createdAt).toLocaleDateString()}
                  </span>
                  {a.id !== currentAdminId && (
                    <button
                      type="button"
                      onClick={() => handleToggleActive(a)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      {a.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-6 py-3">User</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-6 py-3 text-right">Access</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-slate-400">
                    Loading users...
                  </td>
                </tr>
              ) : (
                admins.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200/70">
                          {a.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">
                            {a.name}
                            {a.id === currentAdminId && (
                              <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">{a.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          a.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <ShieldCheck className="h-3 w-3" />
                        {a.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="font-mono-num px-4 py-3.5 text-[11px] text-slate-400">
                      {new Date(a.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      {a.id !== currentAdminId ? (
                        <button
                          type="button"
                          onClick={() => handleToggleActive(a)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                          {a.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Right 5 cols: Add New Admin Form */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] lg:col-span-5">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <UserPlus className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Add New Admin</h2>
            <p className="text-[11px] text-slate-400">Grant full workspace access to a partner</p>
          </div>
        </div>

        <form onSubmit={handleAdd} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
              {success}
            </div>
          )}

          <div>
            <label htmlFor="nu-name" className="block text-xs font-semibold text-slate-700">
              Full Name
            </label>
            <input
              id="nu-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter name"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          <div>
            <label htmlFor="nu-email" className="block text-xs font-semibold text-slate-700">
              Email Address
            </label>
            <input
              id="nu-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="partner@company.com"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          <div>
            <label htmlFor="nu-password" className="block text-xs font-semibold text-slate-700">
              Initial Password
            </label>
            <input
              id="nu-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(5,150,105,0.28)] transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50"
          >
            {saving ? 'Creating Admin...' : 'Create Admin Account'}
          </button>
        </form>
      </section>
    </div>
  );
}
