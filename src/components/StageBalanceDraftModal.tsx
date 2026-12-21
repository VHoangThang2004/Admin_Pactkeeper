import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileEdit, Gauge, ShieldAlert, Sparkles } from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Selector, type SelectorOptionData } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { VStack } from '@astryxdesign/core/VStack';
import { adminClient } from '../api/adminClient';
import { upsertBalanceDraftItem } from '../services/balanceService';
import type {
  BalancePatchDraft,
  BalanceStatSnapshot,
  BalanceTelemetryMetric,
  TrinketDefinition,
  UnitDefinition,
  WeaponDefinition,
} from '../types';

export interface StageBalanceDraftModalProps {
  isOpen: boolean;
  metric: BalanceTelemetryMetric | null;
  activeDraft: BalancePatchDraft | null;
  onClose: () => void;
  onStaged: (updatedDraft: BalancePatchDraft) => void;
}

const EMPTY_STATS: BalanceStatSnapshot = {
  maxHP: 0,
  speed: 0,
  maxSkillPoint: 0,
  damageMultiplier: 100,
  damageReduction: 0,
};

function formatDelta(before: number, after: number, suffix = ''): string | null {
  if (before === after) return null;
  const diff = after - before;
  return `${before}${suffix} → ${after}${suffix} (${diff > 0 ? `+${diff}` : diff}${suffix})`;
}

export const StageBalanceDraftModal: React.FC<StageBalanceDraftModalProps> = ({
  isOpen,
  metric,
  activeDraft,
  onClose,
  onStaged,
}) => {
  const [loadingDef, setLoadingDef] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [unitDef, setUnitDef] = useState<UnitDefinition | null>(null);
  const [selectedGrade, setSelectedGrade] = useState<number>(1);
  const [currentStats, setCurrentStats] = useState<BalanceStatSnapshot>(EMPTY_STATS);
  const [proposedStats, setProposedStats] = useState<BalanceStatSnapshot>(EMPTY_STATS);
  const [rationale, setRationale] = useState('');

  const entityTypeUpper = useMemo<'UNIT' | 'WEAPON' | 'TRINKET'>(() => {
    if (metric?.entityType === 'weapon') return 'WEAPON';
    if (metric?.entityType === 'trinket') return 'TRINKET';
    return 'UNIT';
  }, [metric?.entityType]);

  const numericEntityId = useMemo(() => {
    const parsed = Number(metric?.entityId);
    return Number.isFinite(parsed) ? parsed : 0;
  }, [metric?.entityId]);

  // Load live definition when modal opens
  useEffect(() => {
    if (!isOpen || !metric) return;
    let cancelled = false;

    const loadDefinition = async () => {
      setLoadingDef(true);
      setError(null);
      setUnitDef(null);

      try {
        if (entityTypeUpper === 'UNIT') {
          const res = await adminClient.get<UnitDefinition[]>('/unitdefinition');
          const list = Array.isArray(res.data) ? res.data : [];
          const found = list.find((u) => Number(u.uId) === numericEntityId);
          if (!found) {
            if (!cancelled) setError(`Unit definition #${numericEntityId} not found.`);
            return;
          }
          if (cancelled) return;
          setUnitDef(found);
          const firstGrade = found.statsByGrade?.[0]?.grade ?? 1;
          setSelectedGrade(firstGrade);

          const gStats = found.statsByGrade?.find((g) => g.grade === firstGrade);
          const base: BalanceStatSnapshot = gStats
            ? {
                maxHP: gStats.maxHP,
                speed: gStats.speed,
                maxSkillPoint: gStats.maxSkillPoint,
                damageMultiplier: gStats.damageMultiplier,
                damageReduction: gStats.damageReduction,
              }
            : EMPTY_STATS;

          const existingItem = activeDraft?.items.find(
            (i) => i.entityType === 'UNIT' && i.entityId === numericEntityId && i.grade === firstGrade
          );
          setCurrentStats(base);
          setProposedStats(existingItem ? { ...existingItem.proposedStats } : { ...base });
          setRationale(existingItem?.rationale ?? '');
        } else if (entityTypeUpper === 'WEAPON') {
          const res = await adminClient.get<WeaponDefinition[]>('/weapondefinition');
          const list = Array.isArray(res.data) ? res.data : [];
          const found = list.find((w) => Number(w.weaponId) === numericEntityId);
          if (!found) {
            if (!cancelled) setError(`Weapon definition #${numericEntityId} not found.`);
            return;
          }
          if (cancelled) return;
          const m = found.statModifiers ?? EMPTY_STATS;
          const base: BalanceStatSnapshot = {
            maxHP: m.maxHP ?? 0,
            speed: m.speed ?? 0,
            maxSkillPoint: m.maxSkillPoint ?? 0,
            damageMultiplier: m.damageMultiplier ?? 0,
            damageReduction: m.damageReduction ?? 0,
          };
          const existingItem = activeDraft?.items.find(
            (i) => i.entityType === 'WEAPON' && i.entityId === numericEntityId
          );
          setCurrentStats(base);
          setProposedStats(existingItem ? { ...existingItem.proposedStats } : { ...base });
          setRationale(existingItem?.rationale ?? '');
        } else {
          const res = await adminClient.get<TrinketDefinition[]>('/trinketdefinition');
          const list = Array.isArray(res.data) ? res.data : [];
          const found = list.find((t) => Number(t.trinketId) === numericEntityId);
          if (!found) {
            if (!cancelled) setError(`Trinket definition #${numericEntityId} not found.`);
            return;
          }
          if (cancelled) return;
          const m = found.statModifiers ?? EMPTY_STATS;
          const base: BalanceStatSnapshot = {
            maxHP: m.maxHP ?? 0,
            speed: m.speed ?? 0,
            maxSkillPoint: m.maxSkillPoint ?? 0,
            damageMultiplier: m.damageMultiplier ?? 0,
            damageReduction: m.damageReduction ?? 0,
          };
          const existingItem = activeDraft?.items.find(
            (i) => i.entityType === 'TRINKET' && i.entityId === numericEntityId
          );
          setCurrentStats(base);
          setProposedStats(existingItem ? { ...existingItem.proposedStats } : { ...base });
          setRationale(existingItem?.rationale ?? '');
        }
      } catch {
        if (!cancelled) {
          setError('Unable to load current live definition from backend.');
        }
      } finally {
        if (!cancelled) setLoadingDef(false);
      }
    };

    void loadDefinition();
    return () => {
      cancelled = true;
    };
  }, [isOpen, metric, entityTypeUpper, numericEntityId, activeDraft]);

  const handleGradeChange = (gradeStr: string) => {
    const grade = Number(gradeStr);
    setSelectedGrade(grade);
    const gStats = unitDef?.statsByGrade?.find((g) => g.grade === grade);
    if (!gStats) return;
    const base: BalanceStatSnapshot = {
      maxHP: gStats.maxHP,
      speed: gStats.speed,
      maxSkillPoint: gStats.maxSkillPoint,
      damageMultiplier: gStats.damageMultiplier,
      damageReduction: gStats.damageReduction,
    };
    const existingItem = activeDraft?.items.find(
      (i) => i.entityType === 'UNIT' && i.entityId === numericEntityId && i.grade === grade
    );
    setCurrentStats(base);
    setProposedStats(existingItem ? { ...existingItem.proposedStats } : { ...base });
    setRationale(existingItem?.rationale ?? '');
  };

  const gradeOptions = useMemo<SelectorOptionData[]>(() => {
    if (!unitDef?.statsByGrade?.length) return [];
    return unitDef.statsByGrade.map((g) => ({
      value: String(g.grade),
      label: `Grade ${g.grade}`,
    }));
  }, [unitDef]);

  const hpChanged = proposedStats.maxHP !== currentStats.maxHP;
  const speedOrSpChanged =
    proposedStats.speed !== currentStats.speed ||
    proposedStats.maxSkillPoint !== currentStats.maxSkillPoint;
  const dmgChanged =
    proposedStats.damageMultiplier !== currentStats.damageMultiplier ||
    proposedStats.damageReduction !== currentStats.damageReduction;
  const hasAnyChange = hpChanged || speedOrSpChanged || dmgChanged;

  const diffSummary = useMemo(() => {
    const parts: string[] = [];
    const speedD = formatDelta(currentStats.speed, proposedStats.speed);
    const spD = formatDelta(currentStats.maxSkillPoint, proposedStats.maxSkillPoint);
    const dmgD = formatDelta(currentStats.damageMultiplier, proposedStats.damageMultiplier, '%');
    const redD = formatDelta(currentStats.damageReduction, proposedStats.damageReduction, '%');
    const hpD = formatDelta(currentStats.maxHP, proposedStats.maxHP);
    if (speedD) parts.push(`Speed ${speedD}`);
    if (spD) parts.push(`Max SP ${spD}`);
    if (dmgD) parts.push(`Dmg Mult ${dmgD}`);
    if (redD) parts.push(`Dmg Red ${redD}`);
    if (hpD) parts.push(`Max HP ${hpD}`);
    return parts;
  }, [currentStats, proposedStats]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metric) return;
    if (!hasAnyChange) {
      setError('Change at least one stat before staging to the balance draft.');
      return;
    }
    if (hpChanged && !rationale.trim()) {
      setError(
        'Modifying MaxHP impacts core hero/item value for paying players. Please provide a clear balance rationale.'
      );
      return;
    }

    setSaving(true);
    setError(null);
    const res = await upsertBalanceDraftItem({
      entityType: entityTypeUpper,
      entityId: numericEntityId,
      grade: entityTypeUpper === 'UNIT' ? selectedGrade : null,
      proposedStats,
      rationale: rationale.trim() || `Winrate ${metric.winRate.toFixed(1)}% (${metric.pickCount} picks)`,
    });
    setSaving(false);

    if (!res.data) {
      setError(res.error || 'Failed to save balance draft item.');
      return;
    }

    onStaged(res.data);
    onClose();
  };

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      purpose="form"
    >
      <form onSubmit={(e) => void handleSubmit(e)}>
        <VStack gap={4}>
          <DialogHeader
            title={`Stage Balance Draft · ${metric?.name ?? ''}`}
            subtitle="Flow 5 Stage 3 — Changes are saved in Draft only (NOT live). They apply atomically during scheduled maintenance."
            startContent={<Icon icon={FileEdit} size="md" color="accent" />}
            onOpenChange={(open) => {
              if (!open && !saving) onClose();
            }}
          />

          {metric && (
            <Card variant="muted" padding={3}>
              <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
                <HStack gap={2} vAlign="center">
                  <Badge label={entityTypeUpper} variant="cyan" />
                  <Text size="sm" weight="semibold">
                    {metric.name} #{metric.entityId}
                  </Text>
                </HStack>
                <HStack gap={2} vAlign="center">
                  <Badge
                    label={`Winrate ${metric.winRate.toFixed(1)}%`}
                    variant={metric.winRate >= 60 ? 'error' : metric.winRate <= 40 ? 'yellow' : 'success'}
                  />
                  <Text type="code" size="sm" color="secondary">
                    {metric.pickCount} picks · Avg DMG {metric.avgDamage.toFixed(1)}
                  </Text>
                </HStack>
              </HStack>
            </Card>
          )}

          {error && <Banner status="error" title="Cannot stage adjustment" description={error} />}

          {loadingDef ? (
            <Card variant="muted" padding={4}>
              <Text size="sm" color="secondary">
                Loading current live stats...
              </Text>
            </Card>
          ) : (
            <VStack gap={3}>
              {entityTypeUpper === 'UNIT' && gradeOptions.length > 0 && (
                <Selector
                  label="Hero Grade to Balance"
                  options={gradeOptions}
                  value={String(selectedGrade)}
                  onChange={handleGradeChange}
                  size="sm"
                  width={220}
                />
              )}

              {/* TIER 1: PRIORITY TEMPO */}
              <Card padding={3}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center">
                    <Icon icon={Gauge} size="sm" color="accent" />
                    <Text size="sm" weight="semibold">
                      Tier 1 · Priority Tempo &amp; Resource (Recommended First)
                    </Text>
                    <Badge label="SPEED / SP" variant="success" />
                  </HStack>
                  <Text size="xsm" color="secondary">
                    Tune Speed and Max Skill Points first to adjust skill cadence without devaluing core unit stats.
                  </Text>
                  <Grid columns={{ minWidth: 180 }} gap={3}>
                    <NumberInput
                      label={`Speed (Current: ${currentStats.speed})`}
                      value={proposedStats.speed}
                      onChange={(val) =>
                        setProposedStats((prev) => ({ ...prev, speed: Number(val ?? 0) }))
                      }
                      width="100%"
                    />
                    <NumberInput
                      label={`Max Skill Point · SP (Current: ${currentStats.maxSkillPoint})`}
                      value={proposedStats.maxSkillPoint}
                      onChange={(val) =>
                        setProposedStats((prev) => ({ ...prev, maxSkillPoint: Number(val ?? 0) }))
                      }
                      width="100%"
                    />
                  </Grid>
                </VStack>
              </Card>

              {/* TIER 2: SCALING */}
              <Card padding={3}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center">
                    <Icon icon={Sparkles} size="sm" />
                    <Text size="sm" weight="semibold">
                      Tier 2 · Damage &amp; Defense Scaling
                    </Text>
                    <Badge label="SCALING" variant="info" />
                  </HStack>
                  <Grid columns={{ minWidth: 180 }} gap={3}>
                    <NumberInput
                      label={`Damage Multiplier % (Current: ${currentStats.damageMultiplier}%)`}
                      value={proposedStats.damageMultiplier}
                      onChange={(val) =>
                        setProposedStats((prev) => ({
                          ...prev,
                          damageMultiplier: Number(val ?? 0),
                        }))
                      }
                      width="100%"
                    />
                    <NumberInput
                      label={`Damage Reduction % (Current: ${currentStats.damageReduction}%)`}
                      value={proposedStats.damageReduction}
                      onChange={(val) =>
                        setProposedStats((prev) => ({
                          ...prev,
                          damageReduction: Number(val ?? 0),
                        }))
                      }
                      width="100%"
                    />
                  </Grid>
                </VStack>
              </Card>

              {/* TIER 3: HIGH-RISK HP */}
              <Card padding={3}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center">
                    <Icon icon={ShieldAlert} size="sm" />
                    <Text size="sm" weight="semibold">
                      Tier 3 · Core Survivability (Use Sparingly)
                    </Text>
                    <Badge label="HIGH-RISK HP" variant="yellow" />
                  </HStack>
                  <NumberInput
                    label={`Max HP (Current: ${currentStats.maxHP})`}
                    value={proposedStats.maxHP}
                    onChange={(val) =>
                      setProposedStats((prev) => ({ ...prev, maxHP: Number(val ?? 0) }))
                    }
                    width="100%"
                  />
                  {hpChanged && (
                    <Banner
                      status="warning"
                      title="Fairness Guardrail: Max HP Modified"
                      description="Altering Max HP directly changes the core value of heroes/items players paid for. Prefer Speed/SP tuning first, or explain clearly in the rationale below."
                    />
                  )}
                </VStack>
              </Card>

              {diffSummary.length > 0 && (
                <Card variant="muted" padding={3}>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Icon icon={hpChanged ? AlertTriangle : CheckCircle2} size="sm" />
                    <Text size="sm" weight="semibold">
                      Staged Diff:
                    </Text>
                    <Text type="code" size="sm">
                      {diffSummary.join(' · ')}
                    </Text>
                  </HStack>
                </Card>
              )}

              <TextArea
                label={hpChanged ? 'Balance Rationale (Required for HP Changes)' : 'Balance Rationale'}
                value={rationale}
                onChange={setRationale}
                placeholder="Explain why this adjustment is needed based on post-update winrate/pickrate telemetry..."
                rows={3}
                width="100%"
              />
            </VStack>
          )}

          <HStack gap={2} hAlign="end">
            <Button
              variant="secondary"
              size="sm"
              label="Cancel"
              isDisabled={saving}
              onClick={onClose}
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              label={saving ? 'Staging...' : 'Save to Patch Draft'}
              icon={<Icon icon={FileEdit} />}
              isLoading={saving}
              isDisabled={loadingDef || !hasAnyChange}
            />
          </HStack>
        </VStack>
      </form>
    </Dialog>
  );
};
