import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import {
  fetchMyEffectivePermissions,
  logoutAdminSession,
  recordLoginAttempt,
} from './services/adminSecurityService';
import { stopPresenceSync } from './services/playerPresenceService';
import {
  clearAdminSession,
  getStoredPermissions,
  isTokenExpired,
  setStoredPermissions,
} from './utils/authSession';
import { getDefaultLandingPath, hasPermission } from './utils/permissions';
import type { AdminPermissionKey, CounselRole } from './types';

// Route-level code splitting to keep initial bundle lean and fast
const DashboardOverview = lazy(() =>
  import('./pages/DashboardOverview').then((m) => ({ default: m.DashboardOverview })),
);
const InfrastructureOps = lazy(() =>
  import('./pages/InfrastructureOps').then((m) => ({ default: m.InfrastructureOps })),
);
const PlayerManagement = lazy(() =>
  import('./pages/PlayerManagement').then((m) => ({ default: m.PlayerManagement })),
);
const GachaManagement = lazy(() =>
  import('./pages/GachaManagement').then((m) => ({ default: m.GachaManagement })),
);
const ContentManagement = lazy(() =>
  import('./pages/ContentManagement').then((m) => ({ default: m.ContentManagement })),
);
const PaymentManagement = lazy(() =>
  import('./pages/PaymentManagement').then((m) => ({ default: m.PaymentManagement })),
);
const TopUpManagement = lazy(() =>
  import('./pages/TopUpManagement').then((m) => ({ default: m.TopUpManagement })),
);
const LiveSupport = lazy(() =>
  import('./pages/LiveSupport').then((m) => ({ default: m.LiveSupport })),
);
const MatchSupervision = lazy(() =>
  import('./pages/MatchSupervision').then((m) => ({ default: m.MatchSupervision })),
);
const BalanceAnalytics = lazy(() =>
  import('./pages/BalanceAnalytics').then((m) => ({ default: m.BalanceAnalytics })),
);
const RewardManagement = lazy(() =>
  import('./pages/RewardManagement').then((m) => ({ default: m.RewardManagement })),
);
const EventManagement = lazy(() =>
  import('./pages/EventManagement').then((m) => ({ default: m.EventManagement })),
);
const ShopManagement = lazy(() =>
  import('./pages/ShopManagement').then((m) => ({ default: m.ShopManagement })),
);
const SecurityGovernance = lazy(() =>
  import('./pages/SecurityGovernance').then((m) => ({ default: m.SecurityGovernance })),
);

const RouteLoadingFallback: React.FC = () => (
  <div className="flex items-center justify-center min-h-[280px] text-sm font-mono text-[var(--color-text-secondary)]">
    Loading console module...
  </div>
);

/**
 * Main Application Root & Router Provider
 *
 * Features:
 * 1. Session & Token State Management (sessionStorage + live RBAC sync via /api/admin/security/me/permissions).
 * 2. Dynamic Role-Based Access Control (RBAC) Route Guards across Admin, Moderator, and Technical Support:
 *    - Security & Governance (/security) is strictly exclusive to Admin.
 *    - All other operational modules are configurable dynamically for all 3 staff roles.
 * 3. Route-level React.lazy() code splitting for optimal production bundle size.
 */
export const App: React.FC = () => {
  const [token, setToken] = useState<string | null>(sessionStorage.getItem('adminToken'));
  const [adminName, setAdminName] = useState<string>(
    sessionStorage.getItem('adminName') || 'System Admin',
  );
  const [role, setRole] = useState<CounselRole>(
    (sessionStorage.getItem('adminRole') as CounselRole) || 'Admin',
  );
  const [permissions, setPermissions] = useState<AdminPermissionKey[]>(() => getStoredPermissions());

  const handleLoginSuccess = (
    newToken: string,
    name: string,
    newRole: CounselRole,
    nextPermissions: AdminPermissionKey[] = [],
  ) => {
    sessionStorage.setItem('adminToken', newToken);
    sessionStorage.setItem('adminName', name);
    sessionStorage.setItem('adminRole', newRole);
    sessionStorage.setItem('adminLoginAt', new Date().toISOString());
    setStoredPermissions(nextPermissions);
    setToken(newToken);
    setAdminName(name);
    setRole(newRole);
    setPermissions(nextPermissions);
  };

  const handlePermissionsUpdated = useCallback((nextPerms: AdminPermissionKey[]) => {
    setStoredPermissions(nextPerms);
    setPermissions(nextPerms);
  }, []);

  const handleLogout = () => {
    void logoutAdminSession(adminName, role);
    stopPresenceSync();
    clearAdminSession();
    setToken(null);
    setPermissions([]);
  };

  // Sync live effective permissions from Backend on session load so RBAC changes apply immediately
  useEffect(() => {
    if (!token) return;
    let active = true;
    fetchMyEffectivePermissions().then((fresh) => {
      if (active && fresh && fresh.length > 0) {
        setStoredPermissions(fresh);
        setPermissions(fresh);
      }
    });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;

    const checkExpiry = () => {
      if (isTokenExpired(token)) {
        recordLoginAttempt({
          username: adminName,
          resolvedRole: role,
          status: 'SESSION_EXPIRED',
          reason: 'JWT token expiration reached in active portal session',
        });
        stopPresenceSync();
        clearAdminSession();
        setToken(null);
        setPermissions([]);
      }
    };

    const initialTimer = window.setTimeout(checkExpiry, 0);
    const interval = window.setInterval(checkExpiry, 30_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [token, adminName, role]);

  const defaultLandingPath = getDefaultLandingPath(role, permissions);

  const canAccess = (perm: AdminPermissionKey) => hasPermission(role, perm, permissions);
  const canSecurity =
    canAccess('security.accounts') || canAccess('security.roles') || canAccess('security.audit');

  return (
    <BrowserRouter>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route
            path="/login"
            element={
              !token ? (
                <Login onLoginSuccess={handleLoginSuccess} />
              ) : (
                <Navigate to={defaultLandingPath} replace />
              )
            }
          />
          <Route
            element={
              token ? (
                <Layout
                  adminName={adminName}
                  role={role}
                  permissions={permissions}
                  onLogout={handleLogout}
                />
              ) : (
                <Navigate to="/login" replace />
              )
            }
          >
            {/* Dashboard / Executive Overview */}
            <Route
              path="/"
              element={
                canAccess('dashboard.view') ? (
                  <DashboardOverview role={role} permissions={permissions} />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Infrastructure, Game Ports, Emergency Controls & Technical Diagnostics */}
            <Route
              path="/infrastructure"
              element={
                canAccess('dashboard.view') ||
                canAccess('server.killswitch') ||
                canAccess('system.config') ? (
                  <InfrastructureOps role={role} permissions={permissions} />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* User Accounts & Directory */}
            <Route
              path="/players"
              element={
                canAccess('players.view') ? (
                  <PlayerManagement role={role} permissions={permissions} />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Match Supervision & Dedicated Server Logs */}
            <Route
              path="/matches"
              element={
                canAccess('matches.view') ? (
                  <MatchSupervision role={role} permissions={permissions} />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Match Telemetry, Balance & Game Version Releases */}
            <Route
              path="/balance"
              element={
                canAccess('balance.view') || canAccess('balance.manage') ? (
                  <BalanceAnalytics role={role} permissions={permissions} />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Quests & Reward Rules Management */}
            <Route
              path="/rewards"
              element={
                canAccess('rewards.view') || canAccess('rewards.manage') ? (
                  <RewardManagement role={role} permissions={permissions} />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Live Events Control (Login 7 Days, X2 First Top-Up, Ascension, Visit Website) */}
            <Route
              path="/events"
              element={
                canAccess('rewards.view') ||
                canAccess('rewards.manage') ||
                canAccess('content.manage') ||
                canAccess('system.config') ? (
                  <EventManagement role={role} permissions={permissions} />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* In-Game Gem Shops & Event Storefronts */}
            <Route
              path="/shops"
              element={
                canAccess('shops.manage') ? (
                  <ShopManagement />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Live Player Support Desk */}
            <Route
              path="/support"
              element={
                canAccess('support.chat') ? (
                  <LiveSupport />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Gacha Banners & Summon Pools */}
            <Route
              path="/gacha"
              element={
                canAccess('gacha.manage') ? (
                  <GachaManagement />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Game Content Codex (SRPG Definitions) */}
            <Route
              path="/content"
              element={
                canAccess('content.manage') ? (
                  <ContentManagement />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* PayOS Financial Ledger (Admin) & Technical Order Diagnostics (Technical Support) */}
            <Route
              path="/payments"
              element={
                canAccess('payments.view') || canAccess('payments.troubleshoot') ? (
                  <PaymentManagement role={role} permissions={permissions} />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Top-Up Packs Catalog Management (Game Management) */}
            <Route
              path="/top-up"
              element={
                canAccess('payments.manage') ? (
                  <TopUpManagement role={role} permissions={permissions} />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />

            {/* Security & Governance — Strictly Admin Only */}
            <Route
              path="/security"
              element={
                canSecurity ? (
                  <SecurityGovernance
                    currentUsername={adminName}
                    currentRole={role}
                    onCurrentPermissionsUpdated={handlePermissionsUpdated}
                  />
                ) : (
                  <Navigate to={defaultLandingPath} replace />
                )
              }
            />
          </Route>
          <Route path="*" element={<Navigate to={defaultLandingPath} replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default App;
