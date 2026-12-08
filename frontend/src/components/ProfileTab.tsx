import { useState, type FormEvent } from 'react';
import { KeyRound, Mail, ShieldCheck, User } from 'lucide-react';
import type { AdminUser } from '../shared.ts';
import { api, ApiError } from '../api.ts';

interface ProfileTabProps {
  admin: AdminUser;
}

export function ProfileTab({ admin }: ProfileTabProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (newPassword !== confirmPassword) {
      setMessage({ ok: false, text: 'New passwords do not match.' });
      return;
    }

    setSaving(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage({ ok: true, text: 'Password updated successfully.' });
    } catch (err) {
      setMessage({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Failed to update password',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Account Details Section */}
      <section className="grid gap-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] md:grid-cols-12">
        <div className="md:col-span-4">
          <h2 className="text-sm font-bold text-slate-900">Account Information</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Your administrator identity recorded on stock movements and audit logs.
          </p>
        </div>

        <div className="space-y-4 md:col-span-8">
          <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-base font-bold text-white shadow-xs ring-4 ring-emerald-50">
              {admin.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="text-base font-bold text-slate-900">{admin.name}</div>
              <div className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                <ShieldCheck className="h-3 w-3" />
                Administrator
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <User className="h-3.5 w-3.5" />
                Display Name
              </label>
              <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-slate-800">
                {admin.name}
              </div>
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <Mail className="h-3.5 w-3.5" />
                Email Address
              </label>
              <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-slate-800">
                {admin.email}
              </div>
            </div>
          </div>

          <div className="font-mono-num text-xs text-slate-400">
            Member since {new Date(admin.createdAt).toLocaleDateString()}
          </div>
        </div>
      </section>

      {/* Password & Security Section */}
      <section className="grid gap-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-6px_rgba(15,23,42,0.06)] md:grid-cols-12">
        <div className="md:col-span-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">Password &amp; Security</h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Update your login password regularly to keep your inventory ledger secure.
          </p>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-4 md:col-span-8">
          {message && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                message.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {message.text}
            </div>
          )}

          <div>
            <label htmlFor="pf-curr" className="block text-xs font-semibold text-slate-700">
              Current Password
            </label>
            <input
              id="pf-curr"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pf-new" className="block text-xs font-semibold text-slate-700">
                New Password
              </label>
              <input
                id="pf-new"
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
            <div>
              <label htmlFor="pf-conf" className="block text-xs font-semibold text-slate-700">
                Confirm New Password
              </label>
              <input
                id="pf-conf"
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(5,150,105,0.28)] transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50"
            >
              {saving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
