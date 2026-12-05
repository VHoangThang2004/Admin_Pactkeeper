import React, { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  SideNav,
  SideNavItem,
  SideNavSection,
} from '@astryxdesign/core/SideNav';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GripVertical,
  LogOut,
  Presentation,
  RotateCcw,
} from 'lucide-react';
import { getVisibleNavItems, type NavItemDef } from '../constants/navigation';
import { useWorkspacePrefs } from '../context/workspacePrefsStore';
import type { AdminPermissionKey } from '../types';
import {
  NAV_DEMO_PRESETS,
  NAV_GROUP_LABELS,
  applyNavPreset,
  isDefaultNavLayout,
  moveNavGroupStep,
  moveNavItem,
  moveNavItemStep,
  reorderNavGroup,
  toggleNavItemHidden,
  type NavGroupId,
} from '../utils/navLayout';

interface SidebarProps {
  role: string;
  permissions?: AdminPermissionKey[];
  onLogout: () => void;
}

type DragState =
  | { type: 'group'; groupId: NavGroupId }
  | { type: 'item'; path: string; fromGroup: NavGroupId }
  | null;

type DropTarget =
  | { type: 'group'; groupId: NavGroupId; position: 'before' | 'after' }
  | { type: 'item'; groupId: NavGroupId; path: string; position: 'before' | 'after' }
  | { type: 'group-end'; groupId: NavGroupId }
  | null;

function getRoleDeskLabel(role: string): string {
  const normalized = role.toLowerCase();
  if (normalized.includes('mod')) return 'Moderator';
  if (normalized.includes('tech') || normalized.includes('support')) return 'Tech Support';
  if (normalized.includes('finance') || normalized.includes('auditor')) return 'Finance';
  return 'Admin';
}

function getRoleBadgeVariant(role: string): 'yellow' | 'cyan' | 'purple' | 'blue' {
  const normalized = role.toLowerCase();
  if (normalized.includes('mod')) return 'cyan';
  if (normalized.includes('tech') || normalized.includes('support')) return 'purple';
  if (normalized.includes('finance')) return 'blue';
  return 'yellow';
}

export const Sidebar: React.FC<SidebarProps> = ({ role, permissions, onLogout }) => {
  const location = useLocation();
  const { navLayout, setNavLayout, resetNavLayout, demoStepperOpen, toggleDemoStepper } =
    useWorkspacePrefs();
  const [isEditingOrder, setIsEditingOrder] = useState(false);
  const [dragState, setDragState] = useState<DragState>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);

  const visibleItems = useMemo(() => getVisibleNavItems(role, permissions), [role, permissions]);

  const hiddenSet = useMemo(() => new Set(navLayout.hiddenPaths), [navLayout.hiddenPaths]);
  const hasVisibleUnhidden = useMemo(
    () => visibleItems.some((item) => !hiddenSet.has(item.path)),
    [visibleItems, hiddenSet],
  );

  const sections = useMemo(() => {
    const visibleItemMap = new Map(visibleItems.map((item) => [item.path, item]));
    const permittedDefaultGroups = new Set(visibleItems.map((item) => item.group));

    return navLayout.groupOrder
      .map((groupId) => ({
        groupId,
        title: NAV_GROUP_LABELS[groupId],
        items: navLayout.groupItems[groupId]
          .map((path) => visibleItemMap.get(path))
          .filter((item): item is NavItemDef => {
            if (!item) return false;
            if (!isEditingOrder && hasVisibleUnhidden && hiddenSet.has(item.path)) {
              return false;
            }
            return true;
          }),
      }))
      .filter(
        (section) =>
          section.items.length > 0 || (isEditingOrder && permittedDefaultGroups.has(section.groupId)),
      );
  }, [navLayout, visibleItems, isEditingOrder, hiddenSet, hasVisibleUnhidden]);

  const visibleGroupIds = useMemo(() => sections.map((s) => s.groupId), [sections]);
  const isDefaultOrder = isDefaultNavLayout(navLayout);

  const isRouteActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  const clearDrag = () => {
    setDragState(null);
    setDropTarget(null);
  };

  const toggleEditMode = () => {
    setIsEditingOrder((prev) => !prev);
    clearDrag();
  };

  return (
    <SideNav
      aria-label="Admin Portal Navigation"
      topContent={
        <VStack gap={2} className="px-1 py-0.5">
          <HStack vAlign="center" justify="between" gap={2}>
            <HStack vAlign="center" gap={2}>
              <Text type="supporting" size="sm" weight="medium" color="secondary">
                Role
              </Text>
              <Badge variant={getRoleBadgeVariant(role)} label={getRoleDeskLabel(role)} />
            </HStack>
            <IconButton
              icon={<ArrowUpDown size={14} />}
              label={isEditingOrder ? 'Done reordering tabs' : 'Customize & reorder sidebar tabs'}
              tooltip={isEditingOrder ? 'Done' : 'Customize & Reorder'}
              variant={isEditingOrder ? 'primary' : 'ghost'}
              size="sm"
              onClick={toggleEditMode}
            />
          </HStack>

          {isEditingOrder && (
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-background-card)] p-2">
              <VStack gap={2}>
                <Text type="supporting" size="xsm" color="secondary">
                  Drag, use arrows, or hide tabs for demo
                </Text>

                <div className="flex flex-wrap gap-1">
                  {NAV_DEMO_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.description}
                      onClick={() => setNavLayout(applyNavPreset(preset.id))}
                      className="rounded px-2 py-0.5 text-[11px] font-medium border border-[var(--color-border)] bg-[var(--color-surface-subtle)] text-[var(--color-text-primary)] hover:border-[var(--color-accent)] cursor-pointer transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <Button
                  variant={demoStepperOpen ? 'primary' : 'secondary'}
                  size="sm"
                  width="100%"
                  label={demoStepperOpen ? 'Demo Bar: On' : 'Demo Bar'}
                  icon={<Presentation size={13} />}
                  onClick={toggleDemoStepper}
                />

                <HStack gap={1.5} justify="between" vAlign="center">
                  <Button
                    variant="ghost"
                    size="sm"
                    label="Reset"
                    icon={<RotateCcw size={13} />}
                    isDisabled={isDefaultOrder}
                    onClick={resetNavLayout}
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    label="Done"
                    icon={<Check size={13} />}
                    onClick={() => {
                      setIsEditingOrder(false);
                      clearDrag();
                    }}
                  />
                </HStack>
              </VStack>
            </div>
          )}
        </VStack>
      }
      footer={
        <VStack gap={2}>
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-background-card)] px-3 py-2.5">
            <HStack gap={2} vAlign="center" justify="between">
              <HStack gap={1.5} vAlign="center">
                <StatusDot variant="success" label="Game server online" isPulsing />
                <Text type="supporting" size="sm" weight="semibold" color="primary">
                  Server Online
                </Text>
              </HStack>
              <Text type="code" size="sm" color="secondary">
                Live
              </Text>
            </HStack>
          </div>

          <Button
            variant="ghost"
            size="sm"
            width="100%"
            label="Sign Out"
            icon={<Icon icon={LogOut} />}
            onClick={onLogout}
          />
        </VStack>
      }
    >
      {!isEditingOrder
        ? sections.map((section) => (
            <SideNavSection key={section.groupId} title={section.title}>
              {section.items.map((item) => (
                <SideNavItem
                  key={item.path}
                  label={item.label}
                  icon={item.icon}
                  href={item.path}
                  isSelected={isRouteActive(item.path)}
                />
              ))}
            </SideNavSection>
          ))
        : sections.map((section, groupIdx) => {
            const isGroupDragged =
              dragState?.type === 'group' && dragState.groupId === section.groupId;
            const groupDropPos =
              dropTarget?.type === 'group' && dropTarget.groupId === section.groupId
                ? dropTarget.position
                : null;
            const isGroupEndTarget =
              dropTarget?.type === 'group-end' && dropTarget.groupId === section.groupId;
            const visiblePathsInGroup = section.items.map((item) => item.path);

            return (
              <div
                key={section.groupId}
                className="py-1 transition-opacity"
                style={{
                  opacity: isGroupDragged ? 0.45 : 1,
                  boxShadow:
                    groupDropPos === 'before'
                      ? 'inset 0 2px 0 0 var(--color-accent)'
                      : groupDropPos === 'after'
                        ? 'inset 0 -2px 0 0 var(--color-accent)'
                        : undefined,
                }}
                onDragOver={(e) => {
                  if (dragState?.type !== 'group' || dragState.groupId === section.groupId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  setDropTarget({ type: 'group', groupId: section.groupId, position });
                }}
                onDrop={(e) => {
                  if (dragState?.type !== 'group' || dragState.groupId === section.groupId) return;
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  setNavLayout((prev) =>
                    reorderNavGroup(prev, dragState.groupId, section.groupId, position),
                  );
                  clearDrag();
                }}
              >
                <div
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', `group:${section.groupId}`);
                    setDragState({ type: 'group', groupId: section.groupId });
                  }}
                  onDragEnd={clearDrag}
                  onDragOver={(e) => {
                    if (dragState?.type !== 'item') return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'move';
                    setDropTarget({ type: 'group-end', groupId: section.groupId });
                  }}
                  onDrop={(e) => {
                    if (dragState?.type !== 'item') return;
                    e.preventDefault();
                    e.stopPropagation();
                    setNavLayout((prev) => moveNavItem(prev, dragState.path, section.groupId));
                    clearDrag();
                  }}
                  className={`flex items-center gap-1.5 rounded-md px-2 py-1 select-none cursor-grab active:cursor-grabbing ${
                    isGroupEndTarget
                      ? 'bg-[color-mix(in_srgb,var(--color-accent)_14%,transparent)] ring-1 ring-[var(--color-accent)]'
                      : 'hover:bg-[var(--color-overlay-hover)]'
                  }`}
                >
                  <GripVertical
                    size={13}
                    className="shrink-0 text-[var(--color-text-secondary)] opacity-75"
                  />
                  <span className="flex-1 truncate text-xs font-semibold text-[var(--color-text-secondary)]">
                    {section.title}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Move ${section.title} group up`}
                      disabled={groupIdx === 0}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setNavLayout((prev) =>
                          moveNavGroupStep(prev, section.groupId, 'up', visibleGroupIds),
                        );
                      }}
                      className="p-0.5 rounded text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-background-card)] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronUp size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${section.title} group down`}
                      disabled={groupIdx === sections.length - 1}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setNavLayout((prev) =>
                          moveNavGroupStep(prev, section.groupId, 'down', visibleGroupIds),
                        );
                      }}
                      className="p-0.5 rounded text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-background-card)] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronDown size={13} />
                    </button>
                  </div>
                </div>

                <div className="mt-0.5 flex flex-col gap-0.5">
                  {section.items.length === 0 ? (
                    <div
                      onDragOver={(e) => {
                        if (dragState?.type !== 'item') return;
                        e.preventDefault();
                        e.stopPropagation();
                        e.dataTransfer.dropEffect = 'move';
                        setDropTarget({ type: 'group-end', groupId: section.groupId });
                      }}
                      onDrop={(e) => {
                        if (dragState?.type !== 'item') return;
                        e.preventDefault();
                        e.stopPropagation();
                        setNavLayout((prev) => moveNavItem(prev, dragState.path, section.groupId));
                        clearDrag();
                      }}
                      className={`mx-1 rounded-md border border-dashed px-2.5 py-2 text-center text-xs text-[var(--color-text-secondary)] ${
                        isGroupEndTarget
                          ? 'border-[var(--color-accent)] bg-[color-mix(in_srgb,var(--color-accent)_12%,transparent)]'
                          : 'border-[var(--color-border)]'
                      }`}
                    >
                      Drop tab here
                    </div>
                  ) : (
                    section.items.map((item, itemIdx) => {
                      const ItemIcon = item.icon;
                      const isItemDragged =
                        dragState?.type === 'item' && dragState.path === item.path;
                      const itemDropPos =
                        dropTarget?.type === 'item' &&
                        dropTarget.groupId === section.groupId &&
                        dropTarget.path === item.path
                          ? dropTarget.position
                          : null;
                      const isActive = isRouteActive(item.path);
                      const isHidden = hiddenSet.has(item.path);

                      return (
                        <div
                          key={item.path}
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', `item:${item.path}`);
                            setDragState({
                              type: 'item',
                              path: item.path,
                              fromGroup: section.groupId,
                            });
                          }}
                          onDragEnd={clearDrag}
                          onDragOver={(e) => {
                            if (dragState?.type !== 'item' || dragState.path === item.path) return;
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'move';
                            const rect = e.currentTarget.getBoundingClientRect();
                            const position =
                              e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                            setDropTarget({
                              type: 'item',
                              groupId: section.groupId,
                              path: item.path,
                              position,
                            });
                          }}
                          onDrop={(e) => {
                            if (dragState?.type !== 'item' || dragState.path === item.path) return;
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const position =
                              e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                            setNavLayout((prev) =>
                              moveNavItem(prev, dragState.path, section.groupId, item.path, position),
                            );
                            clearDrag();
                          }}
                          style={{
                            opacity: isItemDragged ? 0.45 : isHidden ? 0.5 : 1,
                            boxShadow:
                              itemDropPos === 'before'
                                ? 'inset 0 2px 0 0 var(--color-accent)'
                                : itemDropPos === 'after'
                                  ? 'inset 0 -2px 0 0 var(--color-accent)'
                                  : undefined,
                          }}
                          className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 select-none cursor-grab active:cursor-grabbing transition-colors ${
                            isActive
                              ? 'bg-[color-mix(in_srgb,var(--color-accent)_14%,transparent)] text-[var(--color-text-primary)]'
                              : 'text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]'
                          }`}
                        >
                          <GripVertical
                            size={13}
                            className="shrink-0 text-[var(--color-text-secondary)] opacity-70"
                          />
                          <ItemIcon
                            size={15}
                            className="shrink-0 text-[var(--color-text-secondary)]"
                          />
                          <span
                            className={`flex-1 truncate text-sm ${
                              isHidden ? 'line-through text-[var(--color-text-secondary)]' : ''
                            }`}
                          >
                            {item.label}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              aria-label={
                                isHidden ? `Show ${item.label} in sidebar` : `Hide ${item.label} from sidebar`
                              }
                              title={isHidden ? 'Show tab in sidebar' : 'Hide tab from sidebar'}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setNavLayout((prev) => toggleNavItemHidden(prev, item.path));
                              }}
                              className="p-0.5 rounded text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-background-card)] cursor-pointer"
                            >
                              {isHidden ? <EyeOff size={13} /> : <Eye size={13} />}
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${item.label} up`}
                              disabled={itemIdx === 0}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setNavLayout((prev) =>
                                  moveNavItemStep(
                                    prev,
                                    section.groupId,
                                    item.path,
                                    'up',
                                    visiblePathsInGroup,
                                  ),
                                );
                              }}
                              className="p-0.5 rounded text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-background-card)] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            >
                              <ChevronUp size={13} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${item.label} down`}
                              disabled={itemIdx === section.items.length - 1}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setNavLayout((prev) =>
                                  moveNavItemStep(
                                    prev,
                                    section.groupId,
                                    item.path,
                                    'down',
                                    visiblePathsInGroup,
                                  ),
                                );
                              }}
                              className="p-0.5 rounded text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-background-card)] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            >
                              <ChevronDown size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
    </SideNav>
  );
};

export default Sidebar;
