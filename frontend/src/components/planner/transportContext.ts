import { createContext, useContext } from 'react';
import type { TransportWorkspaceState } from './TransportOptionsPanel';
export const TransportContext = createContext<TransportWorkspaceState | null>(null);
export function useTransportState() {
  const value = useContext(TransportContext);
  if (!value) throw new Error('TransportWorkspaceProvider is required');
  return value;
}
