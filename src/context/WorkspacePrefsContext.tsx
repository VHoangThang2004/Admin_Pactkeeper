import React, { useCallback, useEffect, useState } from 'react';
import {
  createDefaultNavLayout,
  normalizeNavLayout,
  type NavLayoutConfig,
} from '../utils/navLayout';
import { WorkspacePrefsContext, type WorkspaceDensity } from './workspacePrefsStore';

const DENSITY_STORAGE_KEY = 'pk_admin_density';
const AMBIENT_FX_STORAGE_KEY = 'pk_admin_ambient_fx';
const NAV_LAYOUT_STORAGE_KEY = 'pk_admin_nav_layout_v1';
const DEMO_STEPPER_STORAGE_KEY = 'pk_admin_demo_stepper';

export const WorkspacePrefsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [density, setDensityState] = useState<WorkspaceDensity>(() => {
    try {
      const saved = localStorage.getItem(DENSITY_STORAGE_KEY);
      return saved === 'compact' ? 'compact' : 'comfortable';
    } catch {
      return 'comfortable';
    }
  });

  const [ambientFx, setAmbientFxState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AMBIENT_FX_STORAGE_KEY);
      return saved === 'true';
    } catch {
      return false;
    }
  });

  const [navLayout, setNavLayoutState] = useState<NavLayoutConfig>(() => {
    try {
      const saved = localStorage.getItem(NAV_LAYOUT_STORAGE_KEY);
      if (!saved) return createDefaultNavLayout();
      return normalizeNavLayout(JSON.parse(saved));
    } catch {
      return createDefaultNavLayout();
    }
  });

  const [demoStepperOpen, setDemoStepperOpenState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(DEMO_STEPPER_STORAGE_KEY);
      return saved === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.dataset.density = density;
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, density);
    } catch {
      // Ignore storage quota errors
    }
  }, [density]);

  useEffect(() => {
    try {
      localStorage.setItem(AMBIENT_FX_STORAGE_KEY, String(ambientFx));
    } catch {
      // Ignore storage quota errors
    }
  }, [ambientFx]);

  useEffect(() => {
    try {
      localStorage.setItem(NAV_LAYOUT_STORAGE_KEY, JSON.stringify(navLayout));
    } catch {
      // Ignore storage quota errors
    }
  }, [navLayout]);

  useEffect(() => {
    try {
      localStorage.setItem(DEMO_STEPPER_STORAGE_KEY, String(demoStepperOpen));
    } catch {
      // Ignore storage quota errors
    }
  }, [demoStepperOpen]);

  const setDensity = useCallback((next: WorkspaceDensity) => {
    setDensityState(next);
  }, []);

  const toggleDensity = useCallback(() => {
    setDensityState((prev) => (prev === 'comfortable' ? 'compact' : 'comfortable'));
  }, []);

  const setAmbientFx = useCallback((next: boolean) => {
    setAmbientFxState(next);
  }, []);

  const toggleAmbientFx = useCallback(() => {
    setAmbientFxState((prev) => !prev);
  }, []);

  const setNavLayout = useCallback(
    (updater: NavLayoutConfig | ((prev: NavLayoutConfig) => NavLayoutConfig)) => {
      setNavLayoutState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        return normalizeNavLayout(next);
      });
    },
    [],
  );

  const resetNavLayout = useCallback(() => {
    setNavLayoutState(createDefaultNavLayout());
  }, []);

  const setDemoStepperOpen = useCallback((next: boolean) => {
    setDemoStepperOpenState(next);
  }, []);

  const toggleDemoStepper = useCallback(() => {
    setDemoStepperOpenState((prev) => !prev);
  }, []);

  return (
    <WorkspacePrefsContext.Provider
      value={{
        density,
        setDensity,
        toggleDensity,
        ambientFx,
        setAmbientFx,
        toggleAmbientFx,
        navLayout,
        setNavLayout,
        resetNavLayout,
        demoStepperOpen,
        setDemoStepperOpen,
        toggleDemoStepper,
      }}
    >
      {children}
    </WorkspacePrefsContext.Provider>
  );
};
