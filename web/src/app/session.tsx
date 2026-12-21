import { createContext, useContext, type ReactNode } from 'react';
import type { Me } from '../api/types';

const SessionContext = createContext<Me | null>(null);

export function SessionProvider({ me, children }: { me: Me; children: ReactNode }) {
  return <SessionContext.Provider value={me}>{children}</SessionContext.Provider>;
}

/** The signed-in user. Only usable below `<RequireSession>`. */
export function useSession(): Me {
  const me = useContext(SessionContext);
  if (!me) throw new Error('useSession must be used inside a signed-in route');
  return me;
}

export const TENANT_NAMES: Record<string, string> = { sunny: 'Sunny TV', orbit: 'Orbit Maths' };
export const tenantName = (slug: string) => TENANT_NAMES[slug] ?? slug;
