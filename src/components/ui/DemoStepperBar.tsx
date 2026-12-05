import React, { useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Badge } from '@astryxdesign/core/Badge';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Text } from '@astryxdesign/core/Text';
import { ChevronLeft, ChevronRight, Presentation, X } from 'lucide-react';
import { getOrderedVisibleNavItems } from '../../constants/navigation';
import { useWorkspacePrefs } from '../../context/workspacePrefsStore';
import type { AdminPermissionKey } from '../../types';

interface DemoStepperBarProps {
  role: string;
  permissions?: AdminPermissionKey[];
}

export const DemoStepperBar: React.FC<DemoStepperBarProps> = ({ role, permissions }) => {
  const { navLayout, demoStepperOpen, setDemoStepperOpen } = useWorkspacePrefs();
  const location = useLocation();
  const navigate = useNavigate();

  const steps = useMemo(
    () => getOrderedVisibleNavItems(role, permissions, navLayout),
    [role, permissions, navLayout],
  );

  const currentIndex = useMemo(() => {
    const idx = steps.findIndex((item) =>
      item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path),
    );
    return idx >= 0 ? idx : 0;
  }, [steps, location.pathname]);

  useEffect(() => {
    if (!demoStepperOpen || steps.length <= 1) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = (currentIndex + 1) % steps.length;
        navigate(steps[nextIdx].path);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx = (currentIndex - 1 + steps.length) % steps.length;
        navigate(steps[prevIdx].path);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [demoStepperOpen, steps, currentIndex, navigate]);

  if (!demoStepperOpen || steps.length <= 1) {
    return null;
  }

  const activeStep = steps[currentIndex];
  const goPrev = () => {
    const prevIdx = (currentIndex - 1 + steps.length) % steps.length;
    navigate(steps[prevIdx].path);
  };
  const goNext = () => {
    const nextIdx = (currentIndex + 1) % steps.length;
    navigate(steps[nextIdx].path);
  };

  return (
    <div
      role="region"
      aria-label="Demo quick navigation bar"
      className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-xl border border-[var(--color-border-emphasized)] bg-[var(--color-background-card)] px-3 py-2 shadow-lg backdrop-blur-md"
    >
      <Icon icon={Presentation} size="sm" color="accent" />
      <Badge label={`Demo ${currentIndex + 1}/${steps.length}`} variant="yellow" />
      <Text size="sm" weight="semibold" className="max-w-[140px] truncate">
        {activeStep.label}
      </Text>
      <div className="flex items-center gap-0.5 pl-1 border-l border-[var(--color-border-subtle)]">
        <IconButton
          variant="ghost"
          size="sm"
          icon={<Icon icon={ChevronLeft} />}
          label="Previous demo step"
          tooltip="Previous step (Alt+←)"
          onClick={goPrev}
        />
        <IconButton
          variant="ghost"
          size="sm"
          icon={<Icon icon={ChevronRight} />}
          label="Next demo step"
          tooltip="Next step (Alt+→)"
          onClick={goNext}
        />
        <IconButton
          variant="ghost"
          size="sm"
          icon={<Icon icon={X} />}
          label="Close demo bar"
          tooltip="Close Demo Bar"
          onClick={() => setDemoStepperOpen(false)}
        />
      </div>
    </div>
  );
};
