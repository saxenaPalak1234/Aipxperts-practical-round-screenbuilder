import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../api/client';
import { useLogin, useMe } from '../../api/hooks';
import { Alert, Field, Spinner } from '../../components/ui';

interface LocationState {
  from?: string;
  expired?: boolean;
}

export function LoginPage() {
  const me = useMe();
  const login = useLogin();
  const navigate = useNavigate();
  const state = (useLocation().state ?? {}) as LocationState;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState<{ email?: string; password?: string }>({});

  if (me.data) return <Navigate to={state.from ?? '/content'} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const m = {
      email: email.trim() ? undefined : 'Enter your email.',
      password: password ? undefined : 'Enter your password.',
    };
    setMissing(m);
    if (m.email || m.password) return;
    login.mutate(
      { email: email.trim(), password },
      { onSuccess: () => navigate(state.from && state.from !== '/login' ? state.from : '/content', { replace: true }) },
    );
  };

  const serverError =
    login.error instanceof ApiError && login.error.code === 'INVALID_CREDENTIALS'
      ? 'Email or password is incorrect.'
      : login.error?.message;

  return (
    <div className="login">
      <main className="login__card">
        <div className="login__brand">
          <span className="brand__logo" aria-hidden="true">▦</span>
          <div>
            <h1>Screen Builder</h1>
            <p className="muted">Build and publish your app's home screen.</p>
          </div>
        </div>
        <form className="card card__body stack" onSubmit={submit} noValidate aria-label="Sign in">
          <h2>Sign in</h2>
          {state.expired && !login.error && (
            <Alert tone="info">Your session ended. Please sign in again.</Alert>
          )}
          {serverError && <Alert tone="error">{serverError}</Alert>}
          <Field label="Email" error={missing.email}>
            {(a) => (
              <input
                {...a}
                className="input"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus
              />
            )}
          </Field>
          <Field label="Password" error={missing.password}>
            {(a) => (
              <input
                {...a}
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </Field>
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={login.isPending}>
            {login.isPending && <Spinner small label="Signing in" />}
            Sign in
          </button>
        </form>
        <p className="login__hint">
          Test accounts: editor@sunny.test · publisher@sunny.test · publisher@orbit.test
        </p>
      </main>
    </div>
  );
}
