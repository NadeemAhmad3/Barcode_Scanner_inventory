import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, LogOut, Plus, User, Users } from 'lucide-react';
import type { AdminUser, ProductSummary } from './shared.ts';
import {
  api,
  ApiError,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
  type AnalyticsDto,
  type MovementDto,
} from './api.ts';
import { LoginScreen } from './components/LoginScreen.tsx';
import { NewProductModal } from './components/NewProductModal.tsx';
import { MobileMenuButton, Sidebar, type TabKey } from './components/Sidebar.tsx';
import { OverviewTab } from './components/OverviewTab.tsx';
import { InventoryTab } from './components/InventoryTab.tsx';
import { StockInTab } from './components/StockInTab.tsx';
import { StockOutTab } from './components/StockOutTab.tsx';
import { ActivityTab } from './components/ActivityTab.tsx';
import { UsersTab } from './components/UsersTab.tsx';
import { ProfileTab } from './components/ProfileTab.tsx';

type PageKey = TabKey | 'profile';

const PAGE_TITLES: Record<PageKey, { title: string; subtitle: string }> = {
  overview: {
    title: 'Overview',
    subtitle: 'Inventory valuation, stock flow, and daily performance',
  },
  'stock-in': {
    title: 'Stock In',
    subtitle: 'Scan garment hangtags to receive stock into new price batches',
  },
  'stock-out': {
    title: 'Stock Out',
    subtitle: '1-keystroke FIFO checkout deduction with negative-stock protection',
  },
  inventory: {
    title: 'Inventory',
    subtitle: 'Manage apparel SKUs, inspect price layers, print hangtag labels, and export CSV',
  },
  activity: {
    title: 'Activity',
    subtitle: 'Immutable audit trail, customer returns, and stock adjustments',
  },
  users: {
    title: 'Manage Users',
    subtitle: 'Create admin accounts and manage workspace access',
  },
  profile: {
    title: 'Profile Settings',
    subtitle: 'Manage your account details and security password',
  },
};

const VALID_PAGES: PageKey[] = [
  'overview',
  'stock-in',
  'stock-out',
  'inventory',
  'activity',
  'users',
  'profile',
];

function getInitialPage(): PageKey {
  const hash = window.location.hash.replace('#', '') as PageKey;
  return VALID_PAGES.includes(hash) ? hash : 'overview';
}

export function App() {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activePage, setActivePage] = useState<PageKey>(getInitialPage);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsDto | null>(null);
  const [recentMovements, setRecentMovements] = useState<MovementDto[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [showNewProduct, setShowNewProduct] = useState(false);
  const [prefillBarcode, setPrefillBarcode] = useState('');
  const [loadedProductForScan, setLoadedProductForScan] = useState<ProductSummary | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingProducts(true);
    setWorkspaceError(null);
    try {
      const [prodRes, analyticsRes, movRes] = await Promise.all([
        api.listProducts(),
        api.getAnalytics(),
        api.listMovements({ limit: 8 }),
      ]);
      setProducts(prodRes.products);
      setAnalytics(analyticsRes);
      setRecentMovements(movRes.movements);
    } catch (err) {
      setWorkspaceError(
        err instanceof ApiError ? err.message : 'Unable to reach API / MySQL database',
      );
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAdmin(null);
      setProducts([]);
      setAnalytics(null);
      setRecentMovements([]);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    api
      .me()
      .then((res) => setAdmin(res.admin))
      .catch(() => setStoredToken(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    if (admin) {
      loadWorkspaceData();
    }
  }, [admin, loadWorkspaceData]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [profileMenuOpen]);

  const navigateTo = useCallback((page: PageKey) => {
    setActivePage(page);
    if (window.location.hash !== `#${page}`) {
      window.history.pushState(null, '', `#${page}`);
    }
  }, []);

  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, '', `#${activePage}`);
    }
    function handlePop() {
      setActivePage(getInitialPage());
    }
    window.addEventListener('popstate', handlePop);
    window.addEventListener('hashchange', handlePop);
    return () => {
      window.removeEventListener('popstate', handlePop);
      window.removeEventListener('hashchange', handlePop);
    };
  }, []);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.status !== 'OK').length,
    [products],
  );

  function handleLogout() {
    setProfileMenuOpen(false);
    setStoredToken(null);
    setAdmin(null);
    setProducts([]);
    setAnalytics(null);
    setRecentMovements([]);
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm font-medium text-slate-500">
        Loading JD Fashion LTD...
      </div>
    );
  }

  if (!admin) {
    return <LoginScreen onSuccess={setAdmin} />;
  }

  const headerInfo = PAGE_TITLES[activePage];
  const sidebarActiveTab: TabKey | null = activePage === 'profile' ? null : activePage;

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      <Sidebar
        activeTab={sidebarActiveTab}
        onSelectTab={(tab) => navigateTo(tab)}
        lowStockCount={lowStockCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={handleLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-8 sm:py-3.5">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <MobileMenuButton onClick={() => setMobileMenuOpen(true)} />
              {activePage === 'profile' && (
                <button
                  type="button"
                  onClick={() => navigateTo('overview')}
                  title="Back to Overview"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  {activePage === 'profile' ? (
                    <>
                      <span className="sm:hidden">Profile</span>
                      <span className="hidden sm:inline">{headerInfo.title}</span>
                    </>
                  ) : activePage === 'users' ? (
                    <>
                      <span className="sm:hidden">Users</span>
                      <span className="hidden sm:inline">{headerInfo.title}</span>
                    </>
                  ) : (
                    headerInfo.title
                  )}
                </h1>
                <p className="hidden text-xs text-slate-500 sm:block">
                  {headerInfo.subtitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setShowNewProduct(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(5,150,105,0.28)] transition hover:bg-emerald-700 active:scale-[0.98] sm:px-4"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">New Product</span>
                <span className="sm:hidden">New</span>
              </button>

              <div ref={profileMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-2.5 rounded-full border border-slate-200 bg-white py-1 pr-3 pl-1.5 shadow-xs transition hover:border-slate-300 hover:bg-slate-50"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white">
                    {admin.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="hidden text-left sm:block">
                    <span className="block text-xs font-semibold leading-tight text-slate-800">
                      {admin.name}
                    </span>
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </button>

                {profileMenuOpen && (
                  <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-xl">
                    <div className="border-b border-slate-100 px-4 py-2.5">
                      <div className="truncate text-xs font-bold text-slate-900">{admin.name}</div>
                      <div className="truncate text-[11px] text-slate-500">{admin.email}</div>
                    </div>
                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          navigateTo('profile');
                        }}
                        className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        Profile Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          navigateTo('users');
                        }}
                        className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        Manage Users
                      </button>
                    </div>
                    <div className="border-t border-slate-100 pt-1">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-6 sm:px-8">
          {workspaceError && (
            <div className="mb-5 flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              <span>{workspaceError}</span>
              <button
                type="button"
                onClick={loadWorkspaceData}
                className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Retry
              </button>
            </div>
          )}

          {activePage === 'overview' ? (
            <OverviewTab
              products={products}
              analytics={analytics}
              recentMovements={recentMovements}
              onGoStockIn={(product) => {
                if (product) setLoadedProductForScan(product);
                navigateTo('stock-in');
              }}
              onGoStockOut={(product) => {
                if (product) setLoadedProductForScan(product);
                navigateTo('stock-out');
              }}
              onGoInventory={() => navigateTo('inventory')}
              onGoActivity={() => navigateTo('activity')}
            />
          ) : activePage === 'stock-in' ? (
            <StockInTab
              products={products}
              externalLoadedProduct={loadedProductForScan}
              onClearExternalProduct={() => setLoadedProductForScan(null)}
              onUnknownBarcode={(code) => {
                setPrefillBarcode(code);
                setShowNewProduct(true);
              }}
              onStockUpdated={loadWorkspaceData}
            />
          ) : activePage === 'stock-out' ? (
            <StockOutTab
              products={products}
              externalLoadedProduct={loadedProductForScan}
              onClearExternalProduct={() => setLoadedProductForScan(null)}
              onUnknownBarcode={(code) => {
                setPrefillBarcode(code);
                setShowNewProduct(true);
              }}
              onStockUpdated={loadWorkspaceData}
            />
          ) : activePage === 'inventory' ? (
            <InventoryTab
              products={products}
              loading={loadingProducts}
              onRefresh={loadWorkspaceData}
            />
          ) : activePage === 'activity' ? (
            <ActivityTab products={products} onStockUpdated={loadWorkspaceData} />
          ) : activePage === 'users' ? (
            <UsersTab currentAdminId={admin.id} />
          ) : (
            <ProfileTab admin={admin} />
          )}
        </main>
      </div>

      {showNewProduct && (
        <NewProductModal
          initialBarcode={prefillBarcode}
          products={products}
          onClose={() => {
            setShowNewProduct(false);
            setPrefillBarcode('');
          }}
          onCreated={(created) => {
            setShowNewProduct(false);
            setPrefillBarcode('');
            loadWorkspaceData();
            if (activePage === 'stock-in' || activePage === 'stock-out') {
              setLoadedProductForScan(created);
            }
          }}
        />
      )}
    </div>
  );
}
