import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Edit2,
  ExternalLink,
  Gem,
  Package,
  Plus,
  Power,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { adminClient } from '../api/adminClient';
import { ConsolePage } from '../components/ConsolePage';
import { GemArt } from '../components/GemArt';
import { SensitiveActionModal } from '../components/SensitiveActionModal';
import { WEB_TOPUP_URL } from '../constants/links';
import { recordAuditEvent } from '../services/adminSecurityService';
import { fetchAdminEvents, formatEventCountdown } from '../services/gameEventService';
import type {
  AdminEventConfigDto,
  AdminPermissionKey,
  CounselRole,
  TopUpPackDto,
  TrinketDefinition,
  UnitDefinition,
  WeaponDefinition,
} from '../types';
import { hasAnyPermission, hasPermission } from '../utils/permissions';

type PackCategoryFilter = 'all' | 'gems' | 'bundles';

function isBundlePack(pack: TopUpPackDto): boolean {
  const bundledItemCount =
    (pack.unitNames?.length ?? 0) +
    (pack.weaponNames?.length ?? 0) +
    (pack.trinketNames?.length ?? 0);
  if (bundledItemCount > 0) return true;
  const normalized = (pack.name || '').toLowerCase();
  return (
    normalized.includes('pass') ||
    normalized.includes('bundle') ||
    normalized.includes('chest')
  );
}

function formatVnd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString('en-US')} ₫`;
}

async function fetchTopUpSnapshot(canViewEvents: boolean): Promise<{
  packs: TopUpPackDto[] | null;
  x2Event: AdminEventConfigDto | null;
  hasEventResult: boolean;
  syncError: string | null;
}> {
  const packsPromise = adminClient.get('/topuppack/all');
  const eventsPromise = canViewEvents ? fetchAdminEvents() : Promise.resolve(null);
  const [packsRes, eventsRes] = await Promise.allSettled([packsPromise, eventsPromise]);

  const packs =
    packsRes.status === 'fulfilled' && Array.isArray(packsRes.value.data)
      ? (packsRes.value.data as TopUpPackDto[])
      : null;
  const syncError = packs ? null : 'Unable to load top-up packs from the server.';

  const hasEventResult = eventsRes.status === 'fulfilled' && Array.isArray(eventsRes.value);
  const x2Event = hasEventResult
    ? (eventsRes.value as AdminEventConfigDto[]).find((ev) => ev.eventKey === 'x2_first_topup') ??
      null
    : null;

  return { packs, x2Event, hasEventResult, syncError };
}

interface TopUpManagementProps {
  role?: CounselRole;
  permissions?: AdminPermissionKey[];
}

export const TopUpManagement: React.FC<TopUpManagementProps> = ({
  role = 'Admin',
  permissions,
}) => {
  const canManagePacks = hasPermission(role, 'payments.manage', permissions);
  const canViewEvents = hasAnyPermission(
    role,
    ['rewards.view', 'rewards.manage', 'content.manage', 'system.config'],
    permissions,
  );
  const navigate = useNavigate();

  const [packs, setPacks] = useState<TopUpPackDto[]>([]);
  const [x2Event, setX2Event] = useState<AdminEventConfigDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [packCategory, setPackCategory] = useState<PackCategoryFilter>('all');
  const [togglingPackId, setTogglingPackId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; status: 'success' | 'error' } | null>(null);

  // Create / Edit / Delete Top-Up Pack state
  const [isPackModalOpen, setIsPackModalOpen] = useState(false);
  const [editingPack, setEditingPack] = useState<TopUpPackDto | null>(null);
  const [packName, setPackName] = useState('');
  const [packPriceVnd, setPackPriceVnd] = useState<number>(20000);
  const [packGemsAmount, setPackGemsAmount] = useState<number>(300);
  const [packIsAvailable, setPackIsAvailable] = useState<boolean>(true);
  const [selectedUnitIds, setSelectedUnitIds] = useState<number[]>([]);
  const [selectedWeaponIds, setSelectedWeaponIds] = useState<number[]>([]);
  const [selectedTrinketIds, setSelectedTrinketIds] = useState<number[]>([]);
  const [catalogUnits, setCatalogUnits] = useState<UnitDefinition[]>([]);
  const [catalogWeapons, setCatalogWeapons] = useState<WeaponDefinition[]>([]);
  const [catalogTrinkets, setCatalogTrinkets] = useState<TrinketDefinition[]>([]);
  const [loadingCatalogItems, setLoadingCatalogItems] = useState(false);
  const [packModalError, setPackModalError] = useState<string | null>(null);
  const [savingPack, setSavingPack] = useState(false);

  const [pendingDeletePack, setPendingDeletePack] = useState<TopUpPackDto | null>(null);
  const [deletingPack, setDeletingPack] = useState(false);
  const [deletePackError, setDeletePackError] = useState<string | null>(null);

  const showNotice = (text: string, status: 'success' | 'error' = 'success') => {
    setNotice({ text, status });
  };

  useEffect(() => {
    let active = true;
    fetchTopUpSnapshot(canViewEvents)
      .then((res) => {
        if (!active) return;
        if (res.packs) setPacks(res.packs);
        setSyncError(res.syncError);
        if (res.hasEventResult) setX2Event(res.x2Event);
      })
      .catch(() => {
        if (active) setSyncError('Failed to connect to the top-up catalog service.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canViewEvents]);

  const handleRefresh = async (silentNotice = false) => {
    setRefreshing(true);
    try {
      const res = await fetchTopUpSnapshot(canViewEvents);
      if (res.packs) setPacks(res.packs);
      setSyncError(res.syncError);
      if (res.hasEventResult) setX2Event(res.x2Event);
      if (!silentNotice) {
        showNotice('Top-Up Packs catalog refreshed.');
      }
    } catch {
      setSyncError('Failed to refresh Top-Up Packs catalog.');
      showNotice('Refresh failed. Check server connectivity.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const togglePackAvailability = async (pack: TopUpPackDto) => {
    if (togglingPackId || !canManagePacks) return;
    const nextState = !pack.isAvailable;
    setTogglingPackId(pack.id);
    try {
      await adminClient.patch(`/topuppack/${pack.id}/availability`, {
        isAvailable: nextState,
      });
      void recordAuditEvent({
        action: 'TOPUP_PACK_AVAILABILITY_TOGGLED',
        category: 'PAYMENT',
        severity: 'HIGH',
        targetType: 'TopUpPack',
        targetId: pack.id,
        targetLabel: pack.name,
        beforeState: { isAvailable: pack.isAvailable },
        afterState: { isAvailable: nextState },
      });
      setPacks((prev) =>
        prev.map((item) => (item.id === pack.id ? { ...item, isAvailable: nextState } : item)),
      );
      showNotice(
        `${pack.name} is now ${nextState ? 'visible in the store' : 'hidden from the store'}.`,
      );
    } catch {
      showNotice(`Failed to update availability for ${pack.name}.`, 'error');
    } finally {
      setTogglingPackId(null);
    }
  };

  const ensureCatalogDefinitionsLoaded = async () => {
    if (catalogUnits.length === 0 && catalogWeapons.length === 0 && catalogTrinkets.length === 0) {
      setLoadingCatalogItems(true);
      try {
        const [uRes, wRes, tRes] = await Promise.allSettled([
          adminClient.get('/UnitDefinition'),
          adminClient.get('/WeaponDefinition'),
          adminClient.get('/TrinketDefinition'),
        ]);
        if (uRes.status === 'fulfilled' && Array.isArray(uRes.value.data)) {
          setCatalogUnits(uRes.value.data);
        }
        if (wRes.status === 'fulfilled' && Array.isArray(wRes.value.data)) {
          setCatalogWeapons(wRes.value.data);
        }
        if (tRes.status === 'fulfilled' && Array.isArray(tRes.value.data)) {
          setCatalogTrinkets(tRes.value.data);
        }
      } finally {
        setLoadingCatalogItems(false);
      }
    }
  };

  const openCreatePackDialog = async () => {
    setEditingPack(null);
    setPackName('');
    setPackPriceVnd(20000);
    setPackGemsAmount(300);
    setPackIsAvailable(true);
    setSelectedUnitIds([]);
    setSelectedWeaponIds([]);
    setSelectedTrinketIds([]);
    setPackModalError(null);
    setIsPackModalOpen(true);
    await ensureCatalogDefinitionsLoaded();
  };

  const openEditPackDialog = async (pack: TopUpPackDto) => {
    setEditingPack(pack);
    setPackName(pack.name || '');
    setPackPriceVnd(pack.priceVnd ?? 0);
    setPackGemsAmount(pack.gemsAmount ?? 0);
    setPackIsAvailable(Boolean(pack.isAvailable));
    setSelectedUnitIds(pack.unitDefinitionIds ?? []);
    setSelectedWeaponIds(pack.weaponDefinitionIds ?? []);
    setSelectedTrinketIds(pack.trinketDefinitionIds ?? []);
    setPackModalError(null);
    setIsPackModalOpen(true);
    await ensureCatalogDefinitionsLoaded();
  };

  const handleSavePack = async () => {
    if (!canManagePacks) return;
    const trimmedName = packName.trim();
    if (!trimmedName) {
      setPackModalError('Top-Up pack name is required.');
      return;
    }
    if (!Number.isFinite(packPriceVnd) || packPriceVnd <= 0) {
      setPackModalError('Price (VND) must be greater than 0.');
      return;
    }
    if (!Number.isFinite(packGemsAmount) || packGemsAmount < 0) {
      setPackModalError('Astral Gems amount cannot be negative.');
      return;
    }

    setPackModalError(null);
    setSavingPack(true);
    const payload = {
      name: trimmedName,
      priceVnd: Math.round(packPriceVnd),
      gemsAmount: Math.round(packGemsAmount),
      isAvailable: packIsAvailable,
      unitDefinitionIds: selectedUnitIds,
      weaponDefinitionIds: selectedWeaponIds,
      trinketDefinitionIds: selectedTrinketIds,
    };

    try {
      if (editingPack) {
        try {
          await adminClient.put(`/topuppack/${editingPack.id}`, payload);
        } catch (putErr: any) {
          const status = putErr?.response?.status;
          const sameCoreFields =
            trimmedName === editingPack.name &&
            payload.priceVnd === editingPack.priceVnd &&
            payload.gemsAmount === editingPack.gemsAmount &&
            JSON.stringify(selectedUnitIds) ===
              JSON.stringify(editingPack.unitDefinitionIds ?? []) &&
            JSON.stringify(selectedWeaponIds) ===
              JSON.stringify(editingPack.weaponDefinitionIds ?? []) &&
            JSON.stringify(selectedTrinketIds) ===
              JSON.stringify(editingPack.trinketDefinitionIds ?? []);

          if (
            (status === 404 || status === 405) &&
            sameCoreFields &&
            packIsAvailable !== editingPack.isAvailable
          ) {
            await adminClient.patch(`/topuppack/${editingPack.id}/availability`, {
              isAvailable: packIsAvailable,
            });
          } else {
            throw putErr;
          }
        }

        void recordAuditEvent({
          action: 'TOPUP_PACK_UPDATED',
          category: 'PAYMENT',
          severity: 'HIGH',
          targetType: 'TopUpPack',
          targetId: editingPack.id,
          targetLabel: trimmedName,
          beforeState: {
            name: editingPack.name,
            priceVnd: editingPack.priceVnd,
            gemsAmount: editingPack.gemsAmount,
            isAvailable: editingPack.isAvailable,
          },
          afterState: payload,
        });
        setIsPackModalOpen(false);
        setEditingPack(null);
        showNotice(`Updated Top-Up Pack "${trimmedName}".`);
      } else {
        const res = await adminClient.post('/topuppack', payload);
        const created = res.data as TopUpPackDto;
        if (!packIsAvailable && created?.id) {
          await adminClient.patch(`/topuppack/${created.id}/availability`, {
            isAvailable: false,
          });
        }
        void recordAuditEvent({
          action: 'TOPUP_PACK_CREATED',
          category: 'PAYMENT',
          severity: 'HIGH',
          targetType: 'TopUpPack',
          targetId: created?.id,
          targetLabel: trimmedName,
          afterState: payload,
        });
        setIsPackModalOpen(false);
        showNotice(`Created new Top-Up Pack "${trimmedName}" (${formatVnd(payload.priceVnd)}).`);
      }
      await handleRefresh(true);
    } catch (err: any) {
      const status = err?.response?.status;
      setPackModalError(
        editingPack && (status === 404 || status === 405)
          ? 'Updating Top-Up Packs is currently unavailable on the server.'
          : err.response?.data?.message ||
              (editingPack ? 'Failed to update Top-Up Pack.' : 'Failed to create Top-Up Pack.'),
      );
    } finally {
      setSavingPack(false);
    }
  };

  const executeDeletePack = async (rationale: string) => {
    if (!pendingDeletePack || !canManagePacks) return;
    setDeletePackError(null);
    setDeletingPack(true);
    try {
      await adminClient.delete(`/topuppack/${pendingDeletePack.id}`);
      void recordAuditEvent({
        action: 'TOPUP_PACK_DELETED',
        category: 'PAYMENT',
        severity: 'CRITICAL',
        targetType: 'TopUpPack',
        targetId: pendingDeletePack.id,
        targetLabel: pendingDeletePack.name,
        rationale,
        beforeState: {
          priceVnd: pendingDeletePack.priceVnd,
          gemsAmount: pendingDeletePack.gemsAmount,
        },
      });
      setPacks((prev) => prev.filter((item) => item.id !== pendingDeletePack.id));
      showNotice(`Deleted Top-Up Pack "${pendingDeletePack.name}".`);
      setPendingDeletePack(null);
    } catch (err: any) {
      setDeletePackError(err.response?.data?.message || 'Failed to delete Top-Up Pack.');
    } finally {
      setDeletingPack(false);
    }
  };

  const availablePacksCount = useMemo(() => packs.filter((p) => p.isAvailable).length, [packs]);

  const filteredPacks = useMemo(() => {
    if (packCategory === 'all') return packs;
    if (packCategory === 'bundles') return packs.filter(isBundlePack);
    return packs.filter((p) => !isBundlePack(p));
  }, [packs, packCategory]);

  const topBanner =
    notice || syncError ? (
      <VStack gap={2}>
        {notice && (
          <Banner
            status={notice.status === 'error' ? 'error' : 'success'}
            title={notice.status === 'error' ? 'Action Failed' : 'Success'}
            description={notice.text}
            isDismissable
            onDismiss={() => setNotice(null)}
          />
        )}
        {syncError && (
          <Banner
            status="warning"
            title="Catalog Load Warning"
            description={syncError}
            isDismissable
            onDismiss={() => setSyncError(null)}
          />
        )}
      </VStack>
    ) : undefined;

  return (
    <ConsolePage
      badge="TOP-UP STORE"
      badgeVariant="yellow"
      icon={<Icon icon={Package} size="lg" color="accent" />}
      meta={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="code" size="xsm" color="secondary">
            Web Top-Up Storefront Catalog
          </Text>
          <Badge
            label={loading ? 'Packs: ...' : `${availablePacksCount} / ${packs.length} Active`}
            variant="success"
          />
        </HStack>
      }
      title="Top-Up Packs"
      subtitle="Manage Gem packages, bundles, pricing, and availability on the Web Top-Up Store."
      actions={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Button
            label="Web Top-Up Store"
            variant="secondary"
            size="sm"
            icon={<ExternalLink size={14} />}
            href={WEB_TOPUP_URL}
            target="_blank"
            rel="noopener noreferrer"
          />
          <Button
            label={refreshing ? 'Refreshing...' : 'Refresh'}
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />}
            isLoading={refreshing || loading}
            onClick={() => void handleRefresh()}
          />
          {canManagePacks && (
            <Button
              label="Create Top-Up Pack"
              variant="primary"
              size="sm"
              icon={<Plus size={14} />}
              onClick={() => void openCreatePackDialog()}
            />
          )}
        </HStack>
      }
      banner={topBanner}
      toolbar={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            label="Filter top-up packs"
            size="sm"
            value={packCategory}
            onChange={(val) => setPackCategory(val as PackCategoryFilter)}
          >
            <SegmentedControlItem value="all" label={`All (${packs.length})`} />
            <SegmentedControlItem
              value="gems"
              label={`Crystals (${packs.filter((p) => !isBundlePack(p)).length})`}
            />
            <SegmentedControlItem
              value="bundles"
              label={`Bundles (${packs.filter(isBundlePack).length})`}
            />
          </SegmentedControl>

          <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
            {availablePacksCount} of {packs.length} packs active
          </Text>
        </div>
      }
    >
      <VStack gap={3}>
        {x2Event && (
          <Card padding={4} variant="default" className="border border-[var(--color-border)]">
            <HStack justify="between" vAlign="center" wrap="wrap" gap={3}>
              <HStack gap={3} vAlign="center">
                <div className="w-10 h-10 rounded-lg pk-icon-emblem flex items-center justify-center shrink-0">
                  <Icon icon={Gem} size="md" color="accent" />
                </div>
                <VStack gap={0.5}>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Text weight="bold" size="sm">
                      X2 First Top-Up Event
                    </Text>
                    <Badge
                      label={x2Event.isActiveNow ? 'ACTIVE NOW' : 'INACTIVE'}
                      variant={x2Event.isActiveNow ? 'success' : 'error'}
                    />
                    <Badge label={`CYCLE #${x2Event.cycleNumber}`} variant="yellow" />
                  </HStack>
                  <Text type="supporting" size="xsm" color="secondary">
                    {x2Event.isActiveNow
                      ? `First completed Gem purchase grants 2× Gems (once per account this cycle) · ${formatEventCountdown(x2Event.remainingSeconds)} left.`
                      : 'X2 First Top-Up bonus is currently turned off. Activate a new cycle in Live Events to offer double Gems again.'}
                  </Text>
                </VStack>
              </HStack>
              <Button
                label="Manage Live Events"
                variant="secondary"
                size="sm"
                endContent={<ChevronRight size={14} />}
                onClick={() => navigate('/events')}
              />
            </HStack>
          </Card>
        )}

        <Card padding={4}>
          {loading ? (
            <EmptyState
              isCompact
              icon={<Package size={24} />}
              title="Loading Top-Up Packs..."
              description="Fetching top-up crystal denominations and bundle packages."
            />
          ) : filteredPacks.length === 0 ? (
            <EmptyState
              isCompact
              icon={<Package size={24} />}
              title="No Top-Up Packs in Category"
              description="Switch categories or create a new pack to populate the store."
            />
          ) : (
            <Grid columns={{ minWidth: 270, max: 3 }} gap={4} className="pk-kpi-strip">
              {filteredPacks.map((pack) => {
                const bundleItems = [
                  ...(pack.unitNames ?? []).map((n) => `Unit: ${n}`),
                  ...(pack.weaponNames ?? []).map((n) => `Weapon: ${n}`),
                  ...(pack.trinketNames ?? []).map((n) => `Trinket: ${n}`),
                ];
                const isToggling = togglingPackId === pack.id;

                return (
                  <Card
                    key={pack.id}
                    padding={4}
                    variant={pack.isAvailable ? 'default' : 'muted'}
                    className={
                      pack.isAvailable
                        ? 'pk-interactive-card pk-gold-frame pk-spotlight pk-corner-frame'
                        : 'pk-interactive-card pk-spotlight'
                    }
                  >
                    <VStack gap={3}>
                      <HStack justify="between" vAlign="start" gap={3}>
                        <HStack gap={3} vAlign="center" className="min-w-0">
                          <div className="pk-cashier-stage w-16 h-16 rounded-xl flex items-center justify-center shrink-0">
                            <GemArt gemsAmount={pack.gemsAmount} size={46} />
                          </div>
                          <VStack gap={0.5} className="min-w-0">
                            <Text weight="bold" size="sm" maxLines={1}>
                              {pack.name}
                            </Text>
                            <Text type="code" size="xsm" color="secondary">
                              {pack.gemsAmount.toLocaleString('en-US')} Astral Gems
                            </Text>
                            <Text type="code" size="sm" weight="bold" hasTabularNumbers>
                              {formatVnd(pack.priceVnd)}
                            </Text>
                          </VStack>
                        </HStack>

                        <Badge
                          label={pack.isAvailable ? 'Active' : 'Hidden'}
                          variant={pack.isAvailable ? 'success' : 'neutral'}
                        />
                      </HStack>

                      {bundleItems.length > 0 && (
                        <HStack gap={1.5} wrap="wrap">
                          {bundleItems.map((label) => (
                            <Badge key={label} label={label} variant="purple" />
                          ))}
                        </HStack>
                      )}

                      <div className="pt-3 border-t border-[var(--color-border-subtle)]">
                        <HStack justify="between" vAlign="center" gap={2}>
                          <Text type="code" size="xsm" color="secondary" maxLines={1}>
                            ID: {pack.id}
                          </Text>
                          <StackItem size="static">
                            <HStack gap={1.5} vAlign="center">
                              {canManagePacks && (
                                <>
                                  <IconButton
                                    label={`Edit ${pack.name}`}
                                    tooltip="Edit Pack"
                                    variant="secondary"
                                    size="sm"
                                    icon={<Icon icon={Edit2} />}
                                    isDisabled={togglingPackId !== null || deletingPack}
                                    onClick={() => void openEditPackDialog(pack)}
                                  />
                                  <IconButton
                                    label={`Delete ${pack.name}`}
                                    tooltip="Delete Pack"
                                    variant="ghost"
                                    size="sm"
                                    icon={<Icon icon={Trash2} color="error" />}
                                    isDisabled={togglingPackId !== null || deletingPack}
                                    onClick={() => {
                                      setDeletePackError(null);
                                      setPendingDeletePack(pack);
                                    }}
                                  />
                                </>
                              )}
                              <Button
                                label={
                                  isToggling
                                    ? 'Updating...'
                                    : pack.isAvailable
                                      ? 'Disable Pack'
                                      : 'Enable Pack'
                                }
                                variant={pack.isAvailable ? 'destructive' : 'secondary'}
                                size="sm"
                                icon={<Power size={13} />}
                                isDisabled={togglingPackId !== null || !canManagePacks}
                                isLoading={isToggling}
                                onClick={() => void togglePackAvailability(pack)}
                              />
                            </HStack>
                          </StackItem>
                        </HStack>
                      </div>
                    </VStack>
                  </Card>
                );
              })}
            </Grid>
          )}
        </Card>
      </VStack>

      {/* Create / Edit Top-Up Pack Dialog */}
      <Dialog
        isOpen={isPackModalOpen}
        onOpenChange={(open) => {
          if (!open && !savingPack) {
            setIsPackModalOpen(false);
            setEditingPack(null);
            setPackModalError(null);
          }
        }}
        purpose="form"
        width={620}
        maxHeight="88dvh"
        padding={5}
      >
        <div className="flex flex-col flex-1 min-h-0 gap-4">
          <div className="shrink-0">
            <DialogHeader
              title={editingPack ? `EDIT TOP-UP PACK — ${editingPack.name}` : 'CREATE TOP-UP PACK'}
              subtitle={
                editingPack
                  ? 'Modify pack pricing, gem amount, availability, or bundled rewards.'
                  : 'Create a new gem package or hero/equipment bundle for the storefront.'
              }
              startContent={<Icon icon={Package} size="md" color="accent" />}
              onOpenChange={(open) => {
                if (!open && !savingPack) {
                  setIsPackModalOpen(false);
                  setEditingPack(null);
                  setPackModalError(null);
                }
              }}
            />
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
            <VStack gap={4}>
              {packModalError && (
                <Banner
                  status="error"
                  title={editingPack ? 'Update Failed' : 'Creation Failed'}
                  description={packModalError}
                />
              )}

              <TextInput
                label="Pack Name"
                isRequired
                value={packName}
                onChange={setPackName}
                placeholder="e.g. Astral Starter Chest / 980 Astral Gems"
                width="100%"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <NumberInput
                  label="Price (VND)"
                  value={packPriceVnd}
                  onChange={setPackPriceVnd}
                  min={1000}
                  step={10000}
                  isIntegerOnly
                  hasNumberSteppers
                  units="VND"
                  width="100%"
                />
                <NumberInput
                  label="Astral Gems Amount"
                  value={packGemsAmount}
                  onChange={setPackGemsAmount}
                  min={0}
                  step={60}
                  isIntegerOnly
                  hasNumberSteppers
                  units="Gems"
                  width="100%"
                />
              </div>

              <CheckboxInput
                label="Available in Store (Active)"
                description="Uncheck to hide this package from the store."
                value={packIsAvailable}
                onChange={setPackIsAvailable}
              />

              <Card variant="muted" padding={3}>
                <VStack gap={3}>
                  <HStack justify="between" vAlign="center">
                    <Text type="label" size="xsm" color="secondary">
                      OPTIONAL BUNDLE ATTACHMENTS
                    </Text>
                    <Badge
                      label={`${selectedUnitIds.length + selectedWeaponIds.length + selectedTrinketIds.length} Selected`}
                      variant="info"
                    />
                  </HStack>

                  {loadingCatalogItems ? (
                    <Text type="supporting" size="xsm">
                      Loading Units, Weapons &amp; Trinkets from Game Content...
                    </Text>
                  ) : (
                    <div className="max-h-52 overflow-y-auto pr-1 flex flex-col gap-3">
                      {catalogUnits.length > 0 && (
                        <VStack gap={1}>
                          <Text type="code" size="xsm" color="secondary">
                            Units ({catalogUnits.length})
                          </Text>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {catalogUnits.map((u) => {
                              const checked = selectedUnitIds.includes(u.uId);
                              return (
                                <CheckboxInput
                                  key={u.uId}
                                  label={`${u.unitName || u.name || 'Unit'} (#${u.uId})`}
                                  value={checked}
                                  onChange={(next) =>
                                    setSelectedUnitIds((prev) =>
                                      next ? [...prev, u.uId] : prev.filter((id) => id !== u.uId),
                                    )
                                  }
                                />
                              );
                            })}
                          </div>
                        </VStack>
                      )}

                      {catalogWeapons.length > 0 && (
                        <VStack gap={1}>
                          <Text type="code" size="xsm" color="secondary">
                            Weapons ({catalogWeapons.length})
                          </Text>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {catalogWeapons.map((w) => {
                              const checked = selectedWeaponIds.includes(w.weaponId);
                              return (
                                <CheckboxInput
                                  key={w.weaponId}
                                  label={`${w.name} (#${w.weaponId})`}
                                  value={checked}
                                  onChange={(next) =>
                                    setSelectedWeaponIds((prev) =>
                                      next
                                        ? [...prev, w.weaponId]
                                        : prev.filter((id) => id !== w.weaponId),
                                    )
                                  }
                                />
                              );
                            })}
                          </div>
                        </VStack>
                      )}

                      {catalogTrinkets.length > 0 && (
                        <VStack gap={1}>
                          <Text type="code" size="xsm" color="secondary">
                            Trinkets ({catalogTrinkets.length})
                          </Text>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {catalogTrinkets.map((t) => {
                              const checked = selectedTrinketIds.includes(t.trinketId);
                              return (
                                <CheckboxInput
                                  key={t.trinketId}
                                  label={`${t.name} (#${t.trinketId})`}
                                  value={checked}
                                  onChange={(next) =>
                                    setSelectedTrinketIds((prev) =>
                                      next
                                        ? [...prev, t.trinketId]
                                        : prev.filter((id) => id !== t.trinketId),
                                    )
                                  }
                                />
                              );
                            })}
                          </div>
                        </VStack>
                      )}
                    </div>
                  )}
                </VStack>
              </Card>
            </VStack>
          </div>

          <div className="shrink-0 pt-3 border-t border-[var(--color-border-subtle)]">
            <HStack gap={2} hAlign="end">
              <Button
                variant="secondary"
                label="Cancel"
                isDisabled={savingPack}
                onClick={() => {
                  setIsPackModalOpen(false);
                  setEditingPack(null);
                  setPackModalError(null);
                }}
              />
              <Button
                variant="primary"
                label={editingPack ? 'Save Pack Changes' : 'Create Pack'}
                icon={editingPack ? <Edit2 size={14} /> : <Plus size={14} />}
                isLoading={savingPack}
                onClick={() => void handleSavePack()}
              />
            </HStack>
          </div>
        </div>
      </Dialog>

      {/* Delete Top-Up Pack Confirmation */}
      <SensitiveActionModal
        isOpen={pendingDeletePack !== null}
        title={`Delete Top-Up Pack — ${pendingDeletePack?.name ?? ''}`}
        description="Permanently removes this top-up package from the storefront catalog. Historical payment orders keep their recorded amounts."
        severity="CRITICAL"
        actionLabel="Delete Pack"
        targetSummary={
          pendingDeletePack
            ? `${pendingDeletePack.name} (${formatVnd(pendingDeletePack.priceVnd)} • ${pendingDeletePack.gemsAmount} Gems)`
            : undefined
        }
        requireKeyword="DELETE"
        loading={deletingPack}
        error={deletePackError}
        onCancel={() => {
          if (!deletingPack) {
            setPendingDeletePack(null);
            setDeletePackError(null);
          }
        }}
        onConfirm={executeDeletePack}
      />
    </ConsolePage>
  );
};

export default TopUpManagement;
