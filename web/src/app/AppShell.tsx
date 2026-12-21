import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { onSessionEnded } from '../api/client';
import { qk, useLogout, useMe } from '../api/hooks';
import { LoadingState } from '../components/ui';
import { SessionProvider, tenantName, useSession } from './session';

/** Guards every admin page: no session → /login. A 401 later (expiry) does the same. */
export function RequireSession() {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(
    () =>
      onSessionEnded(() => {
        qc.clear();
        qc.setQueryData(qk.me, undefined);
        navigate('/login', { replace: true, state: { from: location.pathname, expired: true } });
      }),
    [qc, navigate, location.pathname],
  );

  if (me.isPending) return <LoadingState label="Checking your session…" />;
  if (!me.data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  return (
    <SessionProvider me={me.data}>
      <AppShell />
    </SessionProvider>
  );
}

function AppShell() {
  const me = useSession();
  const logout = useLogout();
  const navigate = useNavigate();

  const signOut = () => logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) });

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar__inner">
          <NavLink to="/content" className="brand" aria-label="Screen Builder home">
            <span className="brand__logo" aria-hidden="true">▦</span>
            Screen Builder
          </NavLink>
          <nav className="nav" aria-label="Main">
            <NavLink to="/content">Content</NavLink>
            <NavLink to="/screen">Screen builder</NavLink>
            <NavLink to="/preview">Preview</NavLink>
            <NavLink to="/publish">Publish</NavLink>
          </nav>
          <div className="who">
            <div className="who__card">
              <div className="who__email">{me.email}</div>
              <div className="who__meta">
                <span>{tenantName(me.tenant)}</span>
                <span aria-hidden="true">·</span>
                <span className={`badge badge--plain ${me.role === 'publisher' ? 'badge--accent' : 'badge--archived'}`}>
                  {me.role}
                </span>
              </div>
            </div>
            <span className="avatar" aria-hidden="true">
              {me.email[0]}
            </span>
            <button type="button" className="btn btn--secondary btn--sm" onClick={signOut} disabled={logout.isPending}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="page" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
