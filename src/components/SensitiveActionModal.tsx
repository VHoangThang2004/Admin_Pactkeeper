import React, { useState } from 'react';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { AlertTriangle, ShieldAlert } from 'lucide-react';

export interface SensitiveActionModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onConfirm: (rationale: string) => Promise<void> | void;
  title: string;
  description: string;
  targetSummary?: string;
  targetLabel?: string;
  targetValue?: string;
  actionLabel?: string;
  severity?: 'HIGH' | 'CRITICAL';
  requireKeyword?: string;
  loading?: boolean;
  error?: string | null;
  externalError?: string | null;
}

export const SensitiveActionModal: React.FC<SensitiveActionModalProps> = ({
  isOpen,
  onClose,
  onCancel,
  onConfirm,
  title,
  description,
  targetSummary,
  targetLabel = 'Target',
  targetValue,
  actionLabel = 'Confirm Action',
  severity = 'HIGH',
  loading: externalLoading = false,
  error: propError,
  externalError,
}) => {
  const [internalLoading, setInternalLoading] = useState(false);
  const [internalError, setInternalError] = useState<string | null>(null);

  const isCritical = severity === 'CRITICAL';
  const busy = externalLoading || internalLoading;

  const closeHandler = () => {
    if (busy) return;
    setInternalError(null);
    onCancel?.();
    onClose?.();
  };

  const displayTarget = targetSummary || targetValue;

  const confirmLabel = (() => {
    const cleaned = actionLabel.replace(/^confirm\s+/i, '').trim();
    if (!cleaned || /^action$/i.test(cleaned)) return 'Yes';
    if (/^yes\b/i.test(cleaned)) return cleaned;
    return `Yes, ${cleaned}`;
  })();

  const handleConfirm = async () => {
    setInternalError(null);
    setInternalLoading(true);
    try {
      const autoRationale = `Confirmed: ${title}${displayTarget ? ` (${displayTarget})` : ''}`;
      await onConfirm(autoRationale);
    } catch (err: unknown) {
      const errObj = err as { response?: { data?: { message?: string } }; message?: string };
      setInternalError(
        errObj?.response?.data?.message || errObj?.message || 'Action execution failed.'
      );
    } finally {
      setInternalLoading(false);
    }
  };

  const activeError = internalError || propError || externalError;

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) closeHandler();
      }}
      purpose="info"
      width={440}
      maxHeight="85dvh"
    >
      <VStack gap={3}>
        <DialogHeader
          title={title}
          startContent={
            isCritical ? (
              <ShieldAlert className="w-5 h-5 text-[var(--color-icon-error)]" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-[var(--color-icon-warning)]" />
            )
          }
          onOpenChange={(open) => {
            if (!open) closeHandler();
          }}
        />

        {activeError && (
          <Banner status="error" title="Action Failed" description={activeError} collapsible={false} />
        )}

        <Text size="sm" color="secondary">
          {description}
        </Text>

        {displayTarget && (
          <Card variant="muted" padding={3}>
            <HStack justify="between" vAlign="center" gap={2} wrap="wrap">
              <Text type="supporting" size="xsm" color="secondary">
                {targetLabel}
              </Text>
              <Text type="code" size="xsm" weight="bold" color="primary">
                {displayTarget}
              </Text>
            </HStack>
          </Card>
        )}

        <HStack gap={2} justify="end" wrap="wrap" className="pt-2 border-t border-[var(--color-border-subtle)]">
          <Button
            variant="secondary"
            label="No"
            onClick={closeHandler}
            isDisabled={busy}
          />
          <Button
            variant="destructive"
            label={busy ? 'Processing...' : confirmLabel}
            isLoading={busy}
            onClick={() => void handleConfirm()}
          />
        </HStack>
      </VStack>
    </Dialog>
  );
};

export default SensitiveActionModal;
