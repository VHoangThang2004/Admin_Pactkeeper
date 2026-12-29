import React from 'react';
import { Loader2 } from 'lucide-react';
import { SkeletonBlock } from './SkeletonBlock';

interface InlineLoadingStateProps {
  label?: string;
  description?: string;
  className?: string;
}

/**
 * Compact centered spinner with optional caption for inline panels and modals.
 */
export const InlineLoadingState: React.FC<InlineLoadingStateProps> = ({
  label = 'Loading data...',
  description,
  className = 'py-10',
}) => (
  <div
    className={`flex flex-col items-center justify-center gap-2.5 text-center px-4 ${className}`}
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <Loader2
      size={22}
      className="animate-spin text-[var(--color-accent-primary)]"
      aria-hidden="true"
    />
    <div className="text-sm font-medium text-[var(--color-text-primary)]">{label}</div>
    {description && (
      <div className="text-xs text-[var(--color-text-secondary)] max-w-md">{description}</div>
    )}
  </div>
);

interface TableLoadingSkeletonProps {
  rows?: number;
  label?: string;
  className?: string;
}

/**
 * Standardized table skeleton with header bar and staggered shimmer rows.
 */
export const TableLoadingSkeleton: React.FC<TableLoadingSkeletonProps> = ({
  rows = 6,
  label = 'Loading records...',
  className = '',
}) => (
  <div
    className={`rounded-lg border border-[var(--color-border-subtle)] p-4 flex flex-col gap-3 ${className}`}
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <div className="flex items-center justify-between gap-3 pb-2 border-b border-[var(--color-border-subtle)]">
      <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--color-text-secondary)]">
        <Loader2
          size={14}
          className="animate-spin text-[var(--color-accent-primary)]"
          aria-hidden="true"
        />
        <span>{label}</span>
      </div>
      <SkeletonBlock className="h-4 w-24 rounded-md" />
    </div>
    <SkeletonBlock className="h-9 w-full rounded-md" count={rows} />
  </div>
);

interface CardGridLoadingSkeletonProps {
  cards?: number;
  columnsClassName?: string;
  cardHeightClassName?: string;
  label?: string;
}

/**
 * Standardized responsive card grid shimmer for LiveOps catalogs (Gacha, Shops, Events, Rewards, Top-Up).
 */
export const CardGridLoadingSkeleton: React.FC<CardGridLoadingSkeletonProps> = ({
  cards = 6,
  columnsClassName = 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3',
  cardHeightClassName = 'h-44',
  label = 'Loading items...',
}) => (
  <div className="flex flex-col gap-3" role="status" aria-live="polite" aria-busy="true">
    <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--color-text-secondary)] px-1">
      <Loader2
        size={14}
        className="animate-spin text-[var(--color-accent-primary)]"
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
    <div className={`grid ${columnsClassName} gap-4`}>
      {Array.from({ length: cards }).map((_, idx) => (
        <div
          key={idx}
          className={`rounded-xl border border-[var(--color-border-subtle)] p-4 flex flex-col justify-between gap-3 ${cardHeightClassName}`}
        >
          <div className="flex items-center justify-between gap-2">
            <SkeletonBlock className="h-5 w-2/3 rounded-md" />
            <SkeletonBlock className="h-5 w-16 rounded-full" />
          </div>
          <SkeletonBlock className="h-4 w-full rounded-md" count={2} />
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--color-border-subtle)]">
            <SkeletonBlock className="h-4 w-24 rounded-md" />
            <SkeletonBlock className="h-7 w-20 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

interface SupportQueueSkeletonProps {
  items?: number;
  label?: string;
}

/**
 * Shimmer queue loader for Live Support inquiries and Support Tickets left sidebar.
 */
export const SupportQueueSkeleton: React.FC<SupportQueueSkeletonProps> = ({
  items = 5,
  label = 'Loading support queue...',
}) => (
  <div
    className="flex-1 min-h-0 flex flex-col overflow-hidden"
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <div className="px-3.5 py-2.5 border-b border-[var(--color-border-subtle)] inline-flex items-center gap-2 text-xs font-medium text-[var(--color-text-secondary)]">
      <Loader2
        size={13}
        className="animate-spin text-[var(--color-accent-primary)]"
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
    <div className="flex-1 overflow-hidden divide-y divide-[var(--color-border-subtle)]">
      {Array.from({ length: items }).map((_, idx) => (
        <div key={idx} className="p-3.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <SkeletonBlock className="h-4 w-32 rounded-md" />
            <SkeletonBlock className="h-4 w-14 rounded-full" />
          </div>
          <SkeletonBlock className="h-3.5 w-4/5 rounded-md" />
          <div className="flex items-center justify-between gap-2">
            <SkeletonBlock className="h-3 w-24 rounded-md" />
            <SkeletonBlock className="h-3 w-12 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

interface ChatTranscriptSkeletonProps {
  label?: string;
}

/**
 * Alternating left/right chat bubble shimmer while fetching player chat history.
 */
export const ChatTranscriptSkeleton: React.FC<ChatTranscriptSkeletonProps> = ({
  label = 'Loading chat history...',
}) => (
  <div
    className="flex-1 flex flex-col gap-4 py-3 px-2"
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <div className="self-center inline-flex items-center gap-2 text-xs font-medium text-[var(--color-text-secondary)]">
      <Loader2
        size={14}
        className="animate-spin text-[var(--color-accent-primary)]"
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
    <div className="flex flex-col gap-3.5">
      <div className="flex justify-start">
        <SkeletonBlock className="h-12 w-3/5 max-w-sm rounded-2xl" />
      </div>
      <div className="flex justify-end">
        <SkeletonBlock className="h-14 w-2/3 max-w-md rounded-2xl" />
      </div>
      <div className="flex justify-start">
        <SkeletonBlock className="h-10 w-1/2 max-w-xs rounded-2xl" />
      </div>
      <div className="flex justify-end">
        <SkeletonBlock className="h-12 w-3/5 max-w-sm rounded-2xl" />
      </div>
    </div>
  </div>
);
