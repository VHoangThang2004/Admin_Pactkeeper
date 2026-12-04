import { createContext, useContext } from 'react';
import type { NavLayoutConfig } from '../utils/navLayout';

export type WorkspaceDensity = 'comfortable' | 'compact';

export interface WorkspacePrefsContextValue {
  density: WorkspaceDensity;
  setDensity: (next: WorkspaceDensity) => void;
  toggleDensity: () => void;
  ambientFx: boolean;
  setAmbientFx: (next: boolean) => void;
  toggleAmbientFx: () => void;
  navLayout: NavLayoutConfig;
  setNavLayout: (updater: NavLayoutConfig | ((prev: NavLayoutConfig) => NavLayoutConfig)) => void;
  resetNavLayout: () => void;
  demoStepperOpen: boolean;
  setDemoStepperOpen: (next: boolean) => void;
  toggleDemoStepper: () => void;
}

export const WorkspacePrefsContext = createContext<WorkspacePrefsContextValue | null>(null);

export function useWorkspacePrefs(): WorkspacePrefsContextValue {
  const ctx = useContext(WorkspacePrefsContext);
  if (!ctx) {
    throw new Error('useWorkspacePrefs must be used inside WorkspacePrefsProvider');
  }
  return ctx;
}
