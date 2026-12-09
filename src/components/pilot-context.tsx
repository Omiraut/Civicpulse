'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { directory } from '@/lib/directory';

const Context = createContext(directory);
export function PilotProvider({ value, children }: { value: typeof directory; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePilot() { return useContext(Context); }

export function usePilotLabels() {
  const { areas, desks } = usePilot();
  return {
    areaLabel: (id: string | null) => areas.find((area) => area.id === id)?.label ?? 'Area pending review',
    deskLabel: (id: string | null) => desks.find((desk) => desk.id === id)?.label ?? 'Official filing channel',
  };
}
