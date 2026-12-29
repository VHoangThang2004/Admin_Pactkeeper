import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import {
  fetchMyEffectivePermissions,
  fetchRoleDefinitions,
  logoutAdminSession,
  recordLoginAttempt,
} from './services/adminSecurityService';
import { stopPresenceSync } from './services/playerPresenceService';
import {
  clearAdminSession,
  extractClaimsFromToken,
  getStoredPermissions,
  isTokenExpired,
  normalizeCounselRole,
  setStoredPermissions,
} from './utils/authSession';
import {
  getDefaultLandingPath,
  hasPermission,
  isAdminExclusivePermission,
  resolveDefaultRolePermissions,
} from './utils/permissions';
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
  const [permissions, setPermissions] = useState<AdminPermissionKey[] | null>(() =>
    getStoredPermissions(),
  );

  const handleLoginSuccess = (
    newToken: string,
    name: string,
    newRole: CounselRole,
    nextPermissions: AdminPermissionKey[] | null = null,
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
    setPermissions(null);
  };

  // Sync live effective permissions from Backend on session load so RBAC changes apply immediately.
  // If DEV mode is simulating another role with an Admin JWT, sync that target role's permissions
  // rather than leaking the underlying Admin account's permissions.
  useEffect(() => {
    if (!token) return;
    let active = true;
    const tokenRole = normalizeCounselRole(extractClaimsFromToken(token)?.role);
    const isSimulatedRole =
      Boolean(tokenRole) && tokenRole!.trim().toLowerCase() !== role.trim().toLowerCase();

    if (isSimulatedRole) {
      fetchRoleDefinitions().then((rolesRes) => {
        if (!active) return;
        const matched = rolesRes.items.find(
          (r) => r.name.trim().toLowerCase() === role.trim().toLowerCase(),
        );
        const targetIsAdmin = role.trim().toLowerCase() === 'admin';
        const resolved = matched
          ? matched.permissions.filter((p) => targetIsAdmin || !isAdminExclusivePermission(p))
          : resolveDefaultRolePermissions(role);
        setStoredPermissions(resolved);
        setPermissions(resolved);
      });
    } else {
      fetchMyEffectivePermissions().then((fresh) => {
        if (active && fresh !== null) {
          setStoredPermissions(fresh);
          setPermissions(fresh);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [token, role]);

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
        setPermissions(null);
      }
    };

    const initialTimer = window.setTimeout(checkExpiry, 0);
    const interval = window.setInterval(checkExpiry, 30_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [token, adminName, role]);

  const effectivePermissions = permissions ?? undefined;
  const defaultLandingPath = getDefaultLandingPath(role, effectivePermissions);
  const hasAnyRouteAccess = defaultLandingPath !== '/login';
  const fallbackPath = hasAnyRouteAccess ? defaultLandingPath : '/no-access';

  const canAccess = (perm: AdminPermissionKey) => hasPermission(role, perm, effectivePermissions);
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
                <Navigate to={fallbackPath} replace />
              )
            }
          />
          <Route
            element={
              token ? (
                <Layout
                  adminName={adminName}
                  role={role}
                  permissions={effectivePermissions}
                  onLogout={handleLogout}
                />
              ) : (
                <Navigate to="/login" replace />
              )
            }
          >
            <Route
              path="/no-access"
              element={
                hasAnyRouteAccess ? (
                  <Navigate to={defaultLandingPath} replace />
                ) : (
                  <div className="flex flex-col items-center justify-center min-h-[320px] gap-4 text-center px-4">
                    <div className="text-lg font-semibold text-[var(--color-text-primary)]">
                      No Permissions Assigned
                    </div>
                    <p className="max-w-md text-sm text-[var(--color-text-secondary)]">
                      Your role ({role}) currently has no enabled Admin Portal permissions. Contact
                      an Administrator to grant access, or sign out and use another account.
                    </p>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] text-[var(--color-text-primary)] hover:opacity-90 cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                )
              }
            />
            {/* Dashboard / Executive Overview */}
            <Route
              path="/"
              element={
                canAccess('dashboard.view') ? (
                  <DashboardOverview role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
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
                  <InfrastructureOps role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
                )
              }
            />

            {/* User Accounts & Directory */}
            <Route
              path="/players"
              element={
                canAccess('players.view') ? (
                  <PlayerManagement role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
                )
              }
            />

            {/* Match Supervision & Dedicated Server Logs */}
            <Route
              path="/matches"
              element={
                canAccess('matches.view') ? (
                  <MatchSupervision role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
                )
              }
            />

            {/* Match Telemetry, Balance & Game Version Releases */}
            <Route
              path="/balance"
              element={
                canAccess('balance.view') || canAccess('balance.manage') ? (
                  <BalanceAnalytics role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
                )
              }
            />

            {/* Quests & Reward Rules Management */}
            <Route
              path="/rewards"
              element={
                canAccess('rewards.view') || canAccess('rewards.manage') ? (
                  <RewardManagement role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
                )
              }
            />

            {/* Live Events Control (Login 7 Days, X2 First Top-Up, Ascension, Visit Website) */}
            <Route
              path="/events"
              element={
                canAccess('events.view') || canAccess('events.manage') ? (
                  <EventManagement role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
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
                  <Navigate to={fallbackPath} replace />
                )
              }
            />

            {/* Live Player Support Desk */}
            <Route
              path="/support"
              element={
                canAccess('support.chat') ? (
                  <LiveSupport role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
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
                  <Navigate to={fallbackPath} replace />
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
                  <Navigate to={fallbackPath} replace />
                )
              }
            />

            {/* PayOS Financial Ledger & Orders */}
            <Route
              path="/payments"
              element={
                canAccess('payments.view') ? (
                  <PaymentManagement role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
                )
              }
            />

            {/* Top-Up Packs Catalog Management (Game Management) */}
            <Route
              path="/top-up"
              element={
                canAccess('payments.manage') ? (
                  <TopUpManagement role={role} permissions={effectivePermissions} />
                ) : (
                  <Navigate to={fallbackPath} replace />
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
                  <Navigate to={fallbackPath} replace />
                )
              }
            />
          </Route>
          <Route path="*" element={<Navigate to={fallbackPath} replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default App;
