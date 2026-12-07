import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Boxes,
  Cloud,
  CreditCard,
  FilePlus2,
  Home,
  LogOut,
  Menu,
  Receipt,
  RefreshCw,
  Settings,
  ShieldCheck,
  Ship,
  ShoppingBag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AbmsLogo, DeveloperFooter } from './components/AbmsBranding';
import { AuthScreen } from './components/AuthScreen';
import { BiometricLockOverlay } from './components/BiometricLockOverlay';
import { SplashScreen } from './components/SplashScreen';
import { AbmsProvider, useAbms } from './context/AbmsContext';
import { useAutoUpdate } from './hooks/useAutoUpdate';
import { AdminPanelView } from './modules/AdminPanelView';
import { AmountInHandView } from './modules/AmountInHandView';
import { CustomerKhataView } from './modules/CustomerKhataView';
import { DashboardView } from './modules/DashboardView';
import { InventoryView } from './modules/InventoryView';
import { NotRefundedExpenseView } from './modules/NotRefundedExpenseView';
import { PartiesView } from './modules/PartiesView';
import { PurchasesView } from './modules/PurchasesView';
import { ReportsView } from './modules/ReportsView';
import { SalesInvoiceView } from './modules/SalesInvoiceView';
import { SettingsView } from './modules/SettingsView';
import { ShipmentsView } from './modules/ShipmentsView';
import { SubscriptionView } from './modules/SubscriptionView';
import { APP_FULL_NAME, APP_SHORT_NAME, TabId } from './types/abms';

const AbmsShell: React.FC = () => {
  const {
    booting,
    currentUser,
    subscriptionAccess,
    isOnline,
    isCloudConnected,
    isSyncing,
    pendingSyncCount,
    isAppLocked,
    expiryWarningDismissed,
    dismissExpiryWarning,
    connectCloudSync,
    syncNow,
    logout,
  } = useAbms();
  const { updateAvailable, autoCountdown, remoteVersion, applyUpdate, dismissUpdate } = useAutoUpdate();

  const [splashDone, setSplashDone] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [backNotice, setBackNotice] = useState<string | null>(null);

  const activeTabRef = useRef<TabId>(activeTab);
  activeTabRef.current = activeTab;
  const mobileMenuOpenRef = useRef(mobileMenuOpen);
  mobileMenuOpenRef.current = mobileMenuOpen;
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const isAppLockedRef = useRef(isAppLocked);
  isAppLockedRef.current = isAppLocked;
  const lastDashboardBackRef = useRef<number>(0);

  useEffect(() => {
    const t = setTimeout(() => setSplashDone(true), 800);
    return () => clearTimeout(t);
  }, []);

  // Initialize history root when user session becomes active
  useEffect(() => {
    if (!currentUser) {
      setActiveTab('dashboard');
      return;
    }
    try {
      if (!window.history.state?.abmsRoot && !window.history.state?.abmsTab) {
        window.history.replaceState({ abmsRoot: true, abmsTab: 'dashboard' }, '');
      }
    } catch {
      // ignore restricted history environments
    }
  }, [currentUser]);

  const navigateToTab = useCallback((nextTab: TabId) => {
    setMobileMenuOpen(false);
    setBackNotice(null);
    if (nextTab === activeTabRef.current) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    try {
      if (nextTab === 'dashboard') {
        window.history.replaceState({ abmsRoot: true, abmsTab: 'dashboard' }, '');
      } else if (activeTabRef.current === 'dashboard') {
        window.history.pushState({ abmsTab: nextTab }, '');
      } else {
        window.history.replaceState({ abmsTab: nextTab }, '');
      }
    } catch {
      // ignore restricted history environments
    }
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Handle mobile hardware/gesture Back & browser Back button -> return to Dashboard instead of exiting app
  useEffect(() => {
    let noticeTimer: ReturnType<typeof setTimeout> | null = null;
    const handlePopState = () => {
      if (!currentUserRef.current || isAppLockedRef.current) return;

      if (mobileMenuOpenRef.current) {
        setMobileMenuOpen(false);
        try {
          window.history.pushState(
            { abmsRoot: activeTabRef.current === 'dashboard', abmsTab: activeTabRef.current },
            ''
          );
        } catch {
          // ignore
        }
        return;
      }

      if (activeTabRef.current !== 'dashboard') {
        setActiveTab('dashboard');
        setBackNotice(null);
        window.scrollTo({ top: 0, behavior: 'auto' });
        try {
          window.history.replaceState({ abmsRoot: true, abmsTab: 'dashboard' }, '');
        } catch {
          // ignore
        }
        return;
      }

      const now = Date.now();
      if (now - lastDashboardBackRef.current > 2200) {
        lastDashboardBackRef.current = now;
        try {
          window.history.pushState({ abmsRoot: true, abmsTab: 'dashboard' }, '');
        } catch {
          // ignore
        }
        setBackNotice('Already on Dashboard — press Back again to exit');
        if (noticeTimer) clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => setBackNotice(null), 2200);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (noticeTimer) clearTimeout(noticeTimer);
    };
  }, []);

  const updateToast = updateAvailable ? (
    <div className="fixed bottom-16 right-4 z-50 max-w-sm rounded-2xl border border-[#D4AF37]/80 bg-[#12233F] p-4">
      <div className="flex items-start gap-3">
        <RefreshCw className="h-5 w-5 text-[#F3CE68] shrink-0 mt-0.5" />
        <div className="space-y-2">
          <h4 className="text-sm font-extrabold">
            Auto-Updating ABMS (v{remoteVersion})
            {autoCountdown !== null ? ` · ${autoCountdown}s` : ''}
          </h4>
          <p className="text-xs text-[#CBD5E1]">
            A newer version of ABMS has been released. Applying update automatically for all users.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void applyUpdate()}
              className="min-h-[34px] rounded-lg border px-3 text-xs abms-gold-btn"
            >
              Update Now
            </button>
            <button
              type="button"
              onClick={dismissUpdate}
              className="min-h-[34px] rounded-lg px-3 text-xs abms-btn-secondary"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  if (booting || !splashDone) {
    return <SplashScreen />;
  }

  if (!currentUser) {
    return (
      <>
        <AuthScreen />
        {updateToast}
      </>
    );
  }

  const allNavItems: Array<{ id: TabId; label: string; icon: React.ElementType; adminOnly?: boolean }> = [
    { id: 'dashboard', label: 'Home', icon: Home },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'sales', label: 'Sales / Invoice', icon: FilePlus2 },
    { id: 'purchases', label: 'Purchases', icon: ShoppingBag },
    { id: 'shipments', label: 'Shipments', icon: Ship },
    { id: 'customerKhata', label: 'Customer Khata', icon: BookOpen },
    { id: 'amountInHand', label: 'Amount In Hand', icon: Wallet },
    { id: 'expenses', label: 'Not Refunded Expense', icon: Receipt },
    { id: 'parties', label: 'Parties Master', icon: Users },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'subscription', label: 'Subscription', icon: CreditCard },
    ...(subscriptionAccess.isSuperAdmin
      ? [{ id: 'admin' as TabId, label: 'Admin Panel', icon: ShieldCheck, adminOnly: true }]
      : []),
    { id: 'settings', label: 'Settings & Lock', icon: Settings },
  ];

  const navItems =
    currentUser.role === 'staff' && Array.isArray(currentUser.allowedModules)
      ? allNavItems.filter(
          (item) => item.id === 'dashboard' || item.id === 'settings' || currentUser.allowedModules?.includes(item.id)
        )
      : allNavItems;

  // Auto-Lock all Pro modules unless authenticated as verified Pro Owner
  const isBlockedByExpiry =
    (!subscriptionAccess.isPro || (subscriptionAccess.isExpired && !subscriptionAccess.isSuperAdmin)) &&
    activeTab !== 'subscription' &&
    activeTab !== 'settings';

  const renderContent = () => {
    if (isBlockedByExpiry) {
      return <SubscriptionView lockedNotice />;
    }
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView onNavigate={navigateToTab} />;
      case 'inventory':
        return <InventoryView />;
      case 'sales':
        return <SalesInvoiceView />;
      case 'purchases':
        return <PurchasesView />;
      case 'shipments':
        return <ShipmentsView />;
      case 'customerKhata':
        return <CustomerKhataView />;
      case 'amountInHand':
        return <AmountInHandView />;
      case 'expenses':
        return <NotRefundedExpenseView />;
      case 'parties':
        return <PartiesView />;
      case 'reports':
        return <ReportsView />;
      case 'subscription':
        return <SubscriptionView />;
      case 'admin':
        return <AdminPanelView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView onNavigate={navigateToTab} />;
    }
  };

  return (
    <div id="abms-app-shell" className="min-h-screen flex flex-col bg-[#0A1428] text-[#E2E8F0]">
      <BiometricLockOverlay />

      {/* Live Auto-Update Popup */}
      {updateToast}

      {/* 3-Day Expiry Warning Popup (NEVER shown to Super Admin) */}
      {subscriptionAccess.showExpiryWarning && !expiryWarningDismissed && !subscriptionAccess.isSuperAdmin && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0A1428]/90 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/70 bg-[#12233F] p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#F3CE68]">
              <AlertTriangle className="h-6 w-6" />
              <h3 className="text-lg font-extrabold text-[#F3CE68]">Subscription Expiring Soon</h3>
            </div>
            <p className="text-sm text-[#CBD5E1]">
              Your ABMS subscription expires in{' '}
              <strong className="text-[#F8FAFC]">{subscriptionAccess.daysLeft} day(s)</strong>. Please renew via
              Meezan Bank / EasyPaisa / JazzCash to prevent lock.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={dismissExpiryWarning}
                className="min-h-[40px] rounded-xl px-4 text-xs abms-btn-secondary"
              >
                Remind Later
              </button>
              <button
                type="button"
                onClick={() => {
                  dismissExpiryWarning();
                  navigateToTab('subscription');
                }}
                className="min-h-[40px] rounded-xl border px-5 text-xs abms-gold-btn"
              >
                Pay Now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Back on Dashboard Notice Toast */}
      {backNotice && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-40 rounded-xl border border-[#D4AF37]/70 bg-[#12233F] px-4 py-2 text-xs font-bold text-[#F8FAFC] whitespace-nowrap">
          {backNotice}
        </div>
      )}

      {/* Top Locked Header Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#D4AF37]/30 bg-[#0A1428] px-4 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {activeTab !== 'dashboard' && (
            <button
              type="button"
              onClick={() => navigateToTab('dashboard')}
              className="min-h-[40px] flex items-center gap-1.5 rounded-xl px-3 text-xs abms-btn-secondary shrink-0"
              aria-label="Back to Dashboard"
            >
              <ArrowLeft className="h-4 w-4 text-[#F3CE68]" />
              <span className="hidden sm:inline">Dashboard</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl abms-btn-secondary shrink-0"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <AbmsLogo size={42} />
          <div className="truncate">
            <div className="text-sm sm:text-base font-extrabold truncate abms-gold-heading">
              {APP_SHORT_NAME} — {APP_FULL_NAME}
            </div>
            <div className="text-[11px] font-medium text-[#94A3B8] truncate">
              {isOnline ? (isCloudConnected ? 'Cloud Synced' : 'Online (Local)') : 'Offline Mode'} · Queue: {pendingSyncCount}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isOnline && !isCloudConnected ? (
            <button
              type="button"
              onClick={() => void connectCloudSync()}
              className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-3 text-xs abms-btn-secondary"
              title="Connect Google Cloud Sync for real-time backup across devices"
            >
              <Cloud className="h-3.5 w-3.5 text-[#F3CE68]" />
              <span className="hidden sm:inline">Connect Cloud Sync</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSyncing || !isOnline}
              onClick={() => void syncNow()}
              className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-3 text-xs abms-btn-secondary disabled:opacity-60"
              title="Sync pending updates now"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#F3CE68]" />
              <span className="hidden sm:inline">
                {isSyncing ? 'Syncing...' : pendingSyncCount > 0 ? `Sync (${pendingSyncCount})` : 'Synced'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-3.5 text-xs abms-btn-secondary"
          >
            <LogOut className="h-3.5 w-3.5 text-[#F3CE68]" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-60 shrink-0 flex-col justify-between border-r border-[#D4AF37]/25 bg-[#0A1428] p-3">
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToTab(item.id)}
                  className={`w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 text-xs font-bold transition-colors ${
                    active
                      ? 'border abms-gold-btn'
                      : 'text-[#CBD5E1] hover:bg-[#162B4D] hover:text-[#F3CE68]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="w-64 bg-[#0A1428] border-r border-[#D4AF37]/50 p-4 space-y-2 h-full overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-[#D4AF37]/25">
                <span className="text-sm font-extrabold abms-gold-heading">{APP_SHORT_NAME} Menu</span>
                <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-[#CBD5E1]">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      navigateToTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 text-xs font-bold ${
                      active
                        ? 'border abms-gold-btn'
                        : 'text-[#CBD5E1] hover:bg-[#162B4D] hover:text-[#F3CE68]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex-1 bg-[#0A1428]/80" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-6 overflow-x-hidden pb-20 lg:pb-6">
          {renderContent()}
        </main>
      </div>

      {/* Mobile Bottom Quick Tabs */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 flex items-stretch overflow-x-auto border-t border-[#D4AF37]/30 bg-[#0A1428]">
        {[
          { id: 'dashboard' as TabId, label: 'Home', icon: Home },
          { id: 'inventory' as TabId, label: 'Stock', icon: Boxes },
          { id: 'sales' as TabId, label: 'Invoice', icon: FilePlus2 },
          { id: 'shipments' as TabId, label: 'Shipments', icon: Ship },
          { id: 'customerKhata' as TabId, label: 'Khata', icon: BookOpen },
          { id: 'reports' as TabId, label: 'Reports', icon: BarChart3 },
          { id: 'settings' as TabId, label: 'Settings', icon: Settings },
        ].map((m) => {
          const Icon = m.icon;
          const active = activeTab === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => navigateToTab(m.id)}
              className={`flex-1 min-w-[54px] flex flex-col items-center justify-center py-2 text-[10px] font-bold ${
                active ? 'text-[#F3CE68] bg-[#12233F]' : 'text-[#94A3B8]'
              }`}
            >
              <Icon className="h-4 w-4 mb-0.5" />
              {m.label}
            </button>
          );
        })}
      </nav>

      {/* Footer on EVERY screen */}
      <DeveloperFooter className="mb-12 lg:mb-0" />
    </div>
  );
};

export function App() {
  return (
    <AbmsProvider>
      <AbmsShell />
    </AbmsProvider>
  );
}

export default App;
