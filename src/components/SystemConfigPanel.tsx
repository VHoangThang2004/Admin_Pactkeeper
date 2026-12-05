import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  RefreshCw,
  Save,
  Sliders,
  ToggleRight,
  Wrench,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { Grid } from '@astryxdesign/core/Grid';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Icon } from '@astryxdesign/core/Icon';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { SensitiveActionModal } from './SensitiveActionModal';
import { fetchSystemConfig, updateSystemConfig } from '../services/systemConfigService';
import type { SystemConfig } from '../types';

interface SystemConfigPanelProps {
  canEdit: boolean;
  onConfigSaved?: (cfg: SystemConfig) => void;
  onOpenGamePorts?: () => void;
}

const toLocalDatetimeInput = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const SystemConfigPanel: React.FC<SystemConfigPanelProps> = ({
  canEdit,
  onConfigSaved,
  onOpenGamePorts,
}) => {
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Editable draft fields
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(false);
  const [maintenanceTitle, setMaintenanceTitle] = useState<string>('Scheduled Server Maintenance');
  const [maintenanceMessage, setMaintenanceMessage] = useState<string>(
    'Pactkeeper servers are undergoing maintenance. Please check back shortly.',
  );
  const [estimatedEndLocal, setEstimatedEndLocal] = useState<string>('');
  const [maxQueueSeconds, setMaxQueueSeconds] = useState<number>(120);
  const [maxConcurrentMatches, setMaxConcurrentMatches] = useState<number>(24);
  const [enableRankedQueue, setEnableRankedQueue] = useState<boolean>(true);
  const [enableFriendlyMatches, setEnableFriendlyMatches] = useState<boolean>(true);
  const [enableGachaSummons, setEnableGachaSummons] = useState<boolean>(true);
  const [enableTopUpStore, setEnableTopUpStore] = useState<boolean>(true);

  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ status: 'success' | 'error'; text: string } | null>(null);

  const hydrateDraft = useCallback((cfg: SystemConfig) => {
    setConfig(cfg);
    setMaintenanceMode(Boolean(cfg.maintenanceMode));
    setMaintenanceTitle(cfg.maintenanceTitle || 'Scheduled Server Maintenance');
    setMaintenanceMessage(cfg.maintenanceMessage || '');
    setEstimatedEndLocal(toLocalDatetimeInput(cfg.maintenanceEstimatedEndUtc));
    setMaxQueueSeconds(cfg.matchmakingMaxQueueSeconds ?? 120);
    setMaxConcurrentMatches(cfg.maxConcurrentMatches ?? 24);
    setEnableRankedQueue(cfg.enableRankedQueue ?? true);
    setEnableFriendlyMatches(cfg.enableFriendlyMatches ?? true);
    setEnableGachaSummons(cfg.enableGachaSummons ?? true);
    setEnableTopUpStore(cfg.enableTopUpStore ?? true);
  }, []);

  const fetchSnapshot = useCallback(async () => {
    try {
      const data = await fetchSystemConfig();
      return { data, error: null as string | null };
    } catch (err: any) {
      return {
        data: null as SystemConfig | null,
        error:
          err?.response?.status === 404
            ? 'Global System Configuration is currently unavailable on the server.'
            : err?.response?.data?.message || 'Unable to load global system configuration.',
      };
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchSnapshot()
      .then((snap) => {
        if (!active) return;
        setLoadError(snap.error);
        if (snap.data) hydrateDraft(snap.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchSnapshot, hydrateDraft]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const snap = await fetchSnapshot();
      setLoadError(snap.error);
      if (snap.data) hydrateDraft(snap.data);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmSave = async (rationale: string) => {
    if (!canEdit) return;
    setSaving(true);
    setSaveError(null);
    try {
      const estimatedEndUtc = estimatedEndLocal
        ? new Date(estimatedEndLocal).toISOString()
        : null;
      const updated = await updateSystemConfig({
        maintenanceMode,
        maintenanceTitle: maintenanceTitle.trim(),
        maintenanceMessage: maintenanceMessage.trim(),
        maintenanceEstimatedEndUtc: estimatedEndUtc,
        matchmakingMaxQueueSeconds: Math.max(15, Math.round(maxQueueSeconds)),
        maxConcurrentMatches: Math.max(1, Math.round(maxConcurrentMatches)),
        enableRankedQueue,
        enableFriendlyMatches,
        enableGachaSummons,
        enableTopUpStore,
        rationale,
      });
      hydrateDraft(updated);
      setConfirmOpen(false);
      setNotice({
        status: 'success',
        text: `Saved global system configuration (Maintenance: ${updated.maintenanceMode ? 'ON' : 'OFF'}).`,
      });
      onConfigSaved?.(updated);
    } catch (err: any) {
      setSaveError(
        err?.response?.data?.message || 'Failed to persist global system configuration.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card padding={4}>
      <VStack gap={3}>
        <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
          <HStack gap={2} vAlign="center">
            <Icon icon={Wrench} size="md" color="accent" />
            <VStack gap={0.5}>
              <Heading level={3} className="font-cinzel">
                SYSTEM CONFIGURATION
              </Heading>
              <Text type="supporting" size="xsm" color="secondary">
                Maintenance notice, matchmaking limits, and live feature toggles
                {config?.updatedAt
                  ? ` • Updated ${new Date(config.updatedAt).toLocaleString()} by ${config.updatedBy}`
                  : ''}
              </Text>
            </VStack>
          </HStack>

          <HStack gap={2} vAlign="center" wrap="wrap">
            <Badge
              label={maintenanceMode ? 'MAINTENANCE ON' : 'SERVER OPEN'}
              variant={maintenanceMode ? 'error' : 'success'}
            />
            {!canEdit && <Badge label="READ ONLY" variant="neutral" />}
            <Button
              variant="secondary"
              size="sm"
              isLoading={loading}
              icon={<Icon icon={RefreshCw} />}
              label="Reload"
              onClick={handleRefresh}
            />
            {canEdit && (
              <Button
                variant="primary"
                size="sm"
                isDisabled={Boolean(loadError)}
                icon={<Icon icon={Save} />}
                label="Save Config"
                onClick={() => {
                  setSaveError(null);
                  setConfirmOpen(true);
                }}
              />
            )}
          </HStack>
        </HStack>

        {notice && (
          <Banner
            status={notice.status}
            title={notice.status === 'success' ? 'Configuration Saved' : 'Update Failed'}
            description={notice.text}
            isDismissable
            onDismiss={() => setNotice(null)}
          />
        )}

        {loadError ? (
          <Banner
            status="warning"
            title="System Configuration Unavailable"
            description={loadError}
          />
        ) : (
          <Grid columns={{ minWidth: 280, max: 3 }} gap={3}>
            {/* Maintenance Banner */}
            <Card variant="muted" padding={3}>
              <VStack gap={2}>
                <HStack justify="between" vAlign="center">
                  <HStack gap={1.5} vAlign="center">
                    <Icon icon={AlertTriangle} size="sm" color="warning" />
                    <Text type="label" size="xsm" className="font-cinzel">
                      MAINTENANCE BANNER
                    </Text>
                  </HStack>
                  <Switch
                    label="Maintenance Mode"
                    value={maintenanceMode}
                    isDisabled={!canEdit}
                    size="sm"
                    onChange={setMaintenanceMode}
                  />
                </HStack>

                <TextInput
                  label="Banner Title"
                  size="sm"
                  value={maintenanceTitle}
                  isDisabled={!canEdit}
                  onChange={setMaintenanceTitle}
                />

                <TextArea
                  label="Player Notice Message"
                  rows={3}
                  value={maintenanceMessage}
                  isDisabled={!canEdit}
                  onChange={setMaintenanceMessage}
                />

                <VStack gap={1}>
                  <label className="text-xs font-medium text-[var(--color-text-secondary)]">
                    Estimated Completion (Local Time)
                  </label>
                  <input
                    type="datetime-local"
                    value={estimatedEndLocal}
                    disabled={!canEdit}
                    onChange={(e) => setEstimatedEndLocal(e.target.value)}
                    className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-default)] px-2.5 py-1.5 text-xs font-mono text-[var(--color-text-primary)]"
                  />
                </VStack>

                <Text type="supporting" size="xsm" color="secondary">
                  Enabling Maintenance Mode automatically blocks Player Login &amp; pauses
                  Matchmaking Queue; turning it off re-opens both.
                </Text>
              </VStack>
            </Card>

            {/* Matchmaking & Capacity */}
            <Card variant="muted" padding={3}>
              <VStack gap={2}>
                <HStack justify="between" vAlign="center">
                  <HStack gap={1.5} vAlign="center">
                    <Icon icon={Sliders} size="sm" color="info" />
                    <Text type="label" size="xsm" className="font-cinzel">
                      MATCHMAKING PARAMETERS
                    </Text>
                  </HStack>
                  {onOpenGamePorts && (
                    <Button
                      variant="ghost"
                      size="sm"
                      label="Game Ports →"
                      onClick={onOpenGamePorts}
                    />
                  )}
                </HStack>

                <NumberInput
                  label="Max Queue Wait (Seconds)"
                  value={maxQueueSeconds}
                  min={15}
                  max={1800}
                  isDisabled={!canEdit}
                  onChange={(val) => setMaxQueueSeconds(val ?? 120)}
                />

                <NumberInput
                  label="Configured Match Target"
                  value={maxConcurrentMatches}
                  min={1}
                  max={200}
                  isDisabled={!canEdit}
                  onChange={(val) => setMaxConcurrentMatches(val ?? 24)}
                />

                <Divider />

                <Text type="supporting" size="xsm" color="secondary">
                  Live match capacity is controlled by unlocked ports in{' '}
                  <strong>Health &amp; Game Ports</strong>. Feature toggles sync automatically to
                  players.
                </Text>
              </VStack>
            </Card>

            {/* Feature Flags */}
            <Card variant="muted" padding={3}>
              <VStack gap={2}>
                <HStack gap={1.5} vAlign="center">
                  <Icon icon={ToggleRight} size="sm" color="success" />
                  <Text type="label" size="xsm" className="font-cinzel">
                    GAME FEATURE TOGGLES
                  </Text>
                </HStack>

                <Text type="supporting" size="xsm" color="secondary">
                  Synced live to the game client and Web Top-Up portal.
                </Text>

                <Switch
                  label="Enable Ranked Queue"
                  value={enableRankedQueue}
                  isDisabled={!canEdit}
                  onChange={setEnableRankedQueue}
                />
                <Switch
                  label="Enable Friendly Matches"
                  value={enableFriendlyMatches}
                  isDisabled={!canEdit}
                  onChange={setEnableFriendlyMatches}
                />
                <Switch
                  label="Enable Gacha Summons"
                  value={enableGachaSummons}
                  isDisabled={!canEdit}
                  onChange={setEnableGachaSummons}
                />
                <Switch
                  label="Enable Top-Up Store"
                  value={enableTopUpStore}
                  isDisabled={!canEdit}
                  onChange={setEnableTopUpStore}
                />
              </VStack>
            </Card>
          </Grid>
        )}
      </VStack>

      <SensitiveActionModal
        isOpen={confirmOpen}
        title="Apply Global System Configuration"
        description="Saves the maintenance banner, matchmaking settings, and feature toggles (toggling Maintenance Mode also updates the Login and Matchmaking Queue gates)."
        severity={maintenanceMode ? 'CRITICAL' : 'HIGH'}
        actionLabel="Save System Config"
        targetSummary={`Maintenance: ${maintenanceMode ? 'ENABLED' : 'OFF'} • Ranked: ${enableRankedQueue ? 'ON' : 'OFF'} • Gacha: ${enableGachaSummons ? 'ON' : 'OFF'} • Top-Up: ${enableTopUpStore ? 'ON' : 'OFF'}`}
        loading={saving}
        error={saveError}
        onCancel={() => {
          setConfirmOpen(false);
          setSaveError(null);
        }}
        onConfirm={handleConfirmSave}
      />
    </Card>
  );
};
