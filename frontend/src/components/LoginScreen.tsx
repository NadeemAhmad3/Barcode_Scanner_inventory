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
      {/* Left Side (6 cols / 50%): Editorial Boutique Panel */}
      <div className="relative hidden overflow-hidden bg-[#0B1120] lg:col-span-6 lg:block">
        <img
          src="/login-hero.png"
          alt="JD Fashion LTD. flagship store interior"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0B1120] via-[#0B1120]/35 to-[#0B1120]/50"
        />

        <div className="relative z-10 flex h-full flex-col justify-between p-10 xl:p-12">
          {/* Top Brand Mark */}
          <div className="flex items-center gap-3">
            <BrandLogo />
            <div>
              <div className="text-base font-bold tracking-tight text-white">JD Fashion LTD.</div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-400">
                Apparel Inventory
              </div>
            </div>
          </div>

          {/* Bottom Organized Editorial Block */}
          <div className="max-w-md">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="h-0.5 w-8 rounded-full bg-emerald-400" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-300">
                Store Operations
              </span>
            </div>

            <h2 className="text-3xl font-semibold leading-[1.2] tracking-tight text-white">
              From rack to checkout, every garment accounted for.
            </h2>

            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Built for JD Fashion LTD. — fast hangtag scanning, size and batch visibility, and
              effortless daily store operations.
            </p>

            <div className="mt-6 grid grid-cols-3 gap-4 border-t border-white/15 pt-4 text-[11px]">
              <div>
                <div className="font-semibold text-white">Hangtag Scan</div>
                <div className="mt-0.5 text-slate-400">Instant SKU lookup</div>
              </div>
              <div>
                <div className="font-semibold text-white">Batch Layers</div>
                <div className="mt-0.5 text-slate-400">Exact cost tracking</div>
              </div>
              <div>
                <div className="font-semibold text-white">Live Stock</div>
                <div className="mt-0.5 text-slate-400">Real-time store sync</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Side (6 cols / 50%): Grouped Sign-In Card */}
      <div className="flex flex-col justify-center bg-[#F8FAFC] px-5 py-10 sm:px-10 lg:col-span-6 lg:px-14">
        <div className="mx-auto w-full max-w-[420px]">
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_14px_40px_-14px_rgba(15,23,42,0.1)]">
            {/* Grouped Card Header: Logo + Brand + Heading */}
            <div className="border-b border-slate-100 px-7 pt-7 pb-6 sm:px-8">
              <div className="flex items-center gap-3">
                <BrandLogo size="sm" />
                <div>
                  <div className="text-sm font-bold tracking-tight text-slate-900">
                    JD Fashion LTD.
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-widest text-emerald-600">
                    Store Portal
                  </div>
                </div>
              </div>

              <h1 className="mt-5 text-xl font-bold tracking-tight text-slate-900">
                Welcome back
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                Sign in with your administrator email and password to continue.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 px-7 py-6 sm:px-8">
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700">
                  Email Address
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
                    placeholder="name@jdfashion.com"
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
              <span>Access is managed by your store administrator.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
