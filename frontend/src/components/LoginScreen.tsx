import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import type { AdminUser } from '../shared.ts';
import { api, ApiError, setStoredToken } from '../api.ts';
import { BrandLogo } from './Sidebar.tsx';

interface LoginScreenProps {
  onSuccess: (admin: AdminUser) => void;
}

export function LoginScreen({ onSuccess }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(email, password);
      setStoredToken(res.token);
      onSuccess(res.admin);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-[#F8FAFC] lg:grid-cols-12">
      {/* Left Side (7 cols): Editorial Visual Panel */}
      <div className="relative hidden overflow-hidden bg-[#0B1120] lg:col-span-7 lg:block">
        <img
          src="/login-hero.png"
          alt="JD Fashion LTD. flagship store interior"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/95 via-[#0B1120]/25 to-[#0B1120]/45"
        />

        <div className="relative z-10 flex h-full flex-col justify-between p-10 xl:p-14">
          <div className="flex items-center gap-3">
            <BrandLogo />
            <span className="text-lg font-bold tracking-tight text-white">JD Fashion LTD.</span>
          </div>

          <div className="max-w-lg">
            <h2 className="text-3xl font-semibold leading-tight tracking-tight text-white xl:text-4xl">
              From rack to checkout, every garment accounted for.
            </h2>
            <p className="mt-3.5 text-sm leading-relaxed text-slate-300">
              Built for JD Fashion LTD. — fast hangtag barcode scanning, size and batch visibility,
              and effortless daily store operations.
            </p>
          </div>
        </div>
      </div>

      {/* Right Side (5 cols): Framed Sign-In Card on #F8FAFC Canvas */}
      <div className="flex flex-col justify-center bg-[#F8FAFC] px-6 py-10 sm:px-10 lg:col-span-5 lg:px-12">
        <div className="mx-auto w-full max-w-[430px]">
          {/* Mobile Brand Header */}
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <BrandLogo size="sm" />
            <span className="text-base font-bold tracking-tight text-slate-900">
              JD Fashion LTD.
            </span>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_12px_36px_-12px_rgba(15,23,42,0.08)]">
            <div className="border-b border-slate-100 px-7 pt-7 pb-5 sm:px-8">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-slate-900">
                    Sign in to JD Fashion LTD.
                  </h1>
                  <p className="mt-1 text-xs text-slate-500">
                    Enter your credentials to access the store inventory system.
                  </p>
                </div>
                <div className="hidden sm:block">
                  <BrandLogo size="sm" />
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 px-7 py-6 sm:px-8">
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700">
                  Email
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-3 pr-3.5 pl-10 text-sm text-slate-900 transition outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-3 pr-10 pl-10 text-sm text-slate-900 transition outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-2.5 right-2.5 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="group mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B1120] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-50"
              >
                <span>{loading ? 'Signing in...' : 'Sign in'}</span>
                <ArrowRight className="h-4 w-4 text-emerald-400 transition-transform group-hover:translate-x-0.5" />
              </button>
            </form>

            <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/70 px-7 py-3.5 text-xs text-slate-500 sm:px-8">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Access is managed by your workspace administrator.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
