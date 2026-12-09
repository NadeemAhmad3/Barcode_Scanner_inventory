import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
} from 'lucide-react';

export type TabKey = 'overview' | 'stock-in' | 'stock-out' | 'inventory' | 'activity' | 'users';

interface SidebarProps {
  activeTab: TabKey | null;
  onSelectTab: (tab: TabKey) => void;
  lowStockCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
}

const WORKSPACE_ITEMS: {
  key: TabKey;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'stock-in', label: 'Stock In', icon: ArrowDownToLine },
  { key: 'stock-out', label: 'Stock Out', icon: ArrowUpFromLine },
  { key: 'inventory', label: 'Inventory', icon: Boxes },
  { key: 'activity', label: 'Activity', icon: History },
];

export function BrandLogo({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const cls = size === 'sm' ? 'h-7 w-7' : 'h-9 w-9';
  return (
    <svg viewBox="0 0 36 36" className={`${cls} shrink-0`} aria-hidden="true">
      <defs>
        <linearGradient id="jdBrandGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="10"
        fill="#0F172A"
        stroke="rgba(16,185,129,0.45)"
        strokeWidth="1.5"
      />
      {/* Garment hanger hook */}
      <path
        d="M15.75 11.25a2.25 2.25 0 1 1 3.7 1.72L18 14.3"
        fill="none"
        stroke="#A7F3D0"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Tailored hanger shoulders & base */}
      <path
        d="M18 14.3L8.5 20.6a1.4 1.4 0 0 0 .78 2.57h17.44a1.4 1.4 0 0 0 .78-2.57L18 14.3Z"
        fill="none"
        stroke="url(#jdBrandGrad)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Subtle stitch detail */}
      <path
        d="M13.5 26.2h9"
        fill="none"
        stroke="#A7F3D0"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}

export function Sidebar({
  activeTab,
  onSelectTab,
  lowStockCount,
  mobileOpen,
  onCloseMobile,
  onLogout,
}: SidebarProps) {
  const content = (
    <div className="flex h-full flex-col justify-between bg-[#0B1120] px-3.5 py-5 text-slate-300">
      <div>
        {/* Brand */}
        <div className="flex items-center justify-between border-b border-white/[0.07] px-2 pb-5">
          <div className="flex items-center gap-3">
            <BrandLogo />
            <div>
              <div className="text-sm font-bold tracking-tight text-white">JD Fashion LTD.</div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-emerald-400/90">
                Apparel Inventory
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Workspace Nav */}
        <div className="mt-6">
          <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            Workspace
          </div>
          <nav className="mt-2.5 space-y-1.5" aria-label="Workspace">
            {WORKSPACE_ITEMS.map(({ key, label, icon: Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    onSelectTab(key);
                    onCloseMobile();
                  }}
                  className={`relative flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[13px] font-medium transition ${
                    active
                      ? 'bg-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <span className="absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-emerald-400" />
                  )}
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-4 w-4 ${active ? 'text-emerald-400' : 'text-slate-400'}`}
                    />
                    {label}
                  </span>

                  {key === 'inventory' && lowStockCount > 0 && (
                    <span className="font-mono-num rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                      {lowStockCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Administration Nav */}
        <div className="mt-7">
          <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            Administration
          </div>
          <nav className="mt-2.5 space-y-1.5" aria-label="Administration">
            <button
              type="button"
              onClick={() => {
                onSelectTab('users');
                onCloseMobile();
              }}
              className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition ${
                activeTab === 'users'
                  ? 'bg-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
              }`}
            >
              {activeTab === 'users' && (
                <span className="absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-emerald-400" />
              )}
              <Users
                className={`h-4 w-4 ${
                  activeTab === 'users' ? 'text-emerald-400' : 'text-slate-400'
                }`}
              />
              Manage Users
            </button>
          </nav>
        </div>
      </div>

      {/* Bottom Sign Out Button */}
      <div className="border-t border-white/10 pt-3">
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-300"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-60 shrink-0 border-r border-slate-800 lg:block">
        <div className="sticky top-0 h-screen">{content}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-64 max-w-[85vw]">{content}</div>
        </div>
      )}
    </>
  );
}

export function MobileMenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
      aria-label="Open menu"
    >
      <Menu className="h-5 w-5" />
    </button>
  );
}
