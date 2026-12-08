import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, UserPlus, X } from 'lucide-react';
import type { AdminUser } from '../shared.ts';
import { api, ApiError } from '../api.ts';

interface AdminsModalProps {
  currentAdminId: number;
  onClose: () => void;
}

export function AdminsModal({ currentAdminId, onClose }: AdminsModalProps) {
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  useEffect(() => {
    api.listAdmins().then((res) => setAdmins(res.admins)).catch(() => {});
  }, []);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await api.createAdmin({ name, email, password });
      setAdmins((prev) => [...prev, res.admin]);
      setName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add admin');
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
      setError(err instanceof ApiError ? err.message : 'Failed to update admin status');
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwMessage(null);
    setPwSaving(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwMessage({ ok: true, text: 'Password updated successfully.' });
    } catch (err) {
      setPwMessage({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Failed to update password',
      });
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-stone-900">Manage Admins</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 max-h-44 space-y-2 overflow-y-auto">
          {admins.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between rounded-lg border border-stone-200 px-3 py-2 text-sm"
            >
              <div>
                <div className="font-medium text-stone-900">{a.name}</div>
                <div className="text-xs text-stone-500">{a.email}</div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    a.isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-stone-100 text-stone-500'
                  }`}
                >
                  {a.isActive ? 'Active' : 'Inactive'}
                </span>
                {a.id !== currentAdminId && (
                  <button
                    type="button"
                    onClick={() => handleToggleActive(a)}
                    className="rounded border border-stone-300 px-2 py-0.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                  >
                    {a.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAdd} className="mt-5 space-y-3 border-t border-stone-100 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
            <UserPlus className="h-3.5 w-3.5" />
            Add Another Admin
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <input
            type="text"
            required
            placeholder="Name (e.g. Partner)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password (min 6 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
          >
            {saving ? 'Adding...' : 'Add Admin'}
          </button>
        </form>

        <form onSubmit={handleChangePassword} className="mt-5 space-y-3 border-t border-stone-100 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
            <KeyRound className="h-3.5 w-3.5" />
            Change My Password
          </div>

          {pwMessage && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                pwMessage.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {pwMessage.text}
            </div>
          )}

          <input
            type="password"
            required
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="New password (min 6 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
          <button
            type="submit"
            disabled={pwSaving}
            className="w-full rounded-lg border border-stone-300 bg-stone-50 px-4 py-2 text-sm font-medium text-stone-900 hover:bg-stone-100 disabled:opacity-50"
          >
            {pwSaving ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
