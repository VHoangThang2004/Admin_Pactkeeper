import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileEdit, Gauge, ShieldAlert, Sparkles } from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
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
            if (!cancelled) setError(`Unit #${numericEntityId} not found.`);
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
            if (!cancelled) setError(`Weapon #${numericEntityId} not found.`);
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
            if (!cancelled) setError(`Trinket #${numericEntityId} not found.`);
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
          setError('Could not load current stats from server.');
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
    if (spD) parts.push(`SP ${spD}`);
    if (dmgD) parts.push(`Damage ${dmgD}`);
    if (redD) parts.push(`Defense ${redD}`);
    if (hpD) parts.push(`Max HP ${hpD}`);
    return parts;
  }, [currentStats, proposedStats]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metric) return;
    if (!hasAnyChange) {
      setError('Change at least one stat before saving.');
      return;
    }
    if (hpChanged && !rationale.trim()) {
      setError('A short note is required when changing Max HP.');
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
      setError(res.error || 'Failed to save change.');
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
      width={560}
      maxHeight="88dvh"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col">
        <div className="shrink-0">
          <DialogHeader
            title={`Adjust Stats · ${metric?.name ?? ''}`}
            subtitle="Saved to Pending Changes — applied only during Maintenance."
            startContent={<Icon icon={FileEdit} size="md" color="accent" />}
            onOpenChange={(open) => {
              if (!open && !saving) onClose();
            }}
          />
        </div>

        <div className="max-h-[54dvh] overflow-y-auto pr-1.5 my-3 flex flex-col gap-3">
          {metric && (
            <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
              <HStack gap={1.5} vAlign="center">
                <Badge label={entityTypeUpper} variant="cyan" />
                <Text size="sm" weight="semibold">
                  {metric.name} #{metric.entityId}
                </Text>
              </HStack>
              <HStack gap={1.5} vAlign="center">
                <Badge
                  label={`WR ${metric.winRate.toFixed(1)}%`}
                  variant={metric.winRate >= 60 ? 'error' : metric.winRate <= 40 ? 'yellow' : 'success'}
                />
                <Text type="code" size="xsm" color="secondary">
                  {metric.pickCount} picks
                </Text>
              </HStack>
            </HStack>
          )}

          {error && <Banner status="error" title="Could not save" description={error} />}

          {loadingDef ? (
            <Card variant="muted" padding={3}>
              <Text size="sm" color="secondary">
                Loading current stats...
              </Text>
            </Card>
          ) : (
            <VStack gap={2}>
              {entityTypeUpper === 'UNIT' && gradeOptions.length > 0 && (
                <Selector
                  label="Hero Grade"
                  options={gradeOptions}
                  value={String(selectedGrade)}
                  onChange={handleGradeChange}
                  size="sm"
                  width={160}
                />
              )}

              <Card padding={3}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                    <HStack gap={1.5} vAlign="center">
                      <Icon icon={Gauge} size="sm" color="accent" />
                      <Text size="sm" weight="semibold">
                        1. Speed &amp; SP
                      </Text>
                    </HStack>
                    <Badge label="First Choice" variant="success" />
                  </HStack>
                  <div className="grid grid-cols-2 gap-2.5">
                    <NumberInput
                      label={`Speed (${currentStats.speed})`}
                      value={proposedStats.speed}
                      onChange={(val) =>
                        setProposedStats((prev) => ({ ...prev, speed: Number(val ?? 0) }))
                      }
                      width="100%"
                    />
                    <NumberInput
                      label={`Max SP (${currentStats.maxSkillPoint})`}
                      value={proposedStats.maxSkillPoint}
                      onChange={(val) =>
                        setProposedStats((prev) => ({ ...prev, maxSkillPoint: Number(val ?? 0) }))
                      }
                      width="100%"
                    />
                  </div>
                </VStack>
              </Card>

              <Card padding={3}>
                <VStack gap={2}>
                  <HStack gap={1.5} vAlign="center">
                    <Icon icon={Sparkles} size="sm" />
                    <Text size="sm" weight="semibold">
                      2. Damage &amp; Defense
                    </Text>
                  </HStack>
                  <div className="grid grid-cols-2 gap-2.5">
                    <NumberInput
                      label={`Damage % (${currentStats.damageMultiplier}%)`}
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
                      label={`Defense % (${currentStats.damageReduction}%)`}
                      value={proposedStats.damageReduction}
                      onChange={(val) =>
                        setProposedStats((prev) => ({
                          ...prev,
                          damageReduction: Number(val ?? 0),
                        }))
                      }
                      width="100%"
                    />
                  </div>
                </VStack>
              </Card>

              <Card padding={3}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                    <HStack gap={1.5} vAlign="center">
                      <Icon icon={ShieldAlert} size="sm" />
                      <Text size="sm" weight="semibold">
                        3. Max HP
                      </Text>
                    </HStack>
                    <Badge label="High Impact" variant="yellow" />
                  </HStack>
                  <NumberInput
                    label={`Max HP (Now: ${currentStats.maxHP})`}
                    value={proposedStats.maxHP}
                    onChange={(val) =>
                      setProposedStats((prev) => ({ ...prev, maxHP: Number(val ?? 0) }))
                    }
                    width="100%"
                  />
                  {hpChanged && (
                    <Banner
                      status="warning"
                      title="Max HP Changed"
                      description="Prefer Speed/SP first to protect paid hero value. Add a short note below."
                    />
                  )}
                </VStack>
              </Card>

              {diffSummary.length > 0 && (
                <Card variant="muted" padding={3}>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Icon icon={hpChanged ? AlertTriangle : CheckCircle2} size="sm" />
                    <Text type="code" size="xsm">
                      {diffSummary.join(' · ')}
                    </Text>
                  </HStack>
                </Card>
              )}

              <TextArea
                label={hpChanged ? 'Reason (Required)' : 'Reason (Optional)'}
                value={rationale}
                onChange={setRationale}
                placeholder="e.g. Winrate 66.7%, reduce Speed by 1"
                rows={2}
                width="100%"
              />
            </VStack>
          )}
        </div>

        <div className="shrink-0 border-t border-[var(--color-border-subtle)] pt-3">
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
              label={saving ? 'Saving...' : 'Save Change'}
              icon={<Icon icon={FileEdit} />}
              isLoading={saving}
              isDisabled={loadingDef || !hasAnyChange}
            />
          </HStack>
        </div>
      </form>
    </Dialog>
  );
};
