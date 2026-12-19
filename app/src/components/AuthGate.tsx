import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { setUser } from '../lib/session';
import type { SessionUser } from '../lib/types';

type State = 'loading' | 'open' | 'login' | 'down';

/** 로그인 전에는 사번·비밀번호 화면만 보여준다 */
export default function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('loading');
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const enter = (u: SessionUser | null) => { setUser(u); setState(u ? 'open' : 'login'); };

  useEffect(() => {
    fetch('/api/me').then((r) => r.json()).then((m) => enter(m.user ?? null)).catch(() => setState('down'));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, password: pw }) });
      const body = await r.json().catch(() => ({}));
      if (r.ok && body.user) { enter(body.user); return; }
      setError(body.error ?? '로그인하지 못했습니다');
      setPw('');
    } catch { setError('서버에 연결하지 못했습니다'); }
    finally { setBusy(false); }
  }

  if (state === 'loading') return null;
  if (state === 'open') return <>{children}</>;
  return (
    <div className="home">
      <header className="home-top"><span className="brand">enscape</span></header>
      <main className="panel home-panel login-panel">
        <h1>영수증 관리</h1>
        <p className="muted">사내 계정으로 로그인하세요.</p>
        {state === 'down' ? <p className="field-error" role="alert">서버에 연결하지 못했습니다. 잠시 뒤 새로고침해 주세요.</p> : (
          <form className="form" onSubmit={submit}>
            <label htmlFor="uid">사번</label>
            <input id="uid" className="input" autoComplete="username" autoCapitalize="characters" autoFocus placeholder="예: E1005" value={id} onChange={(e) => setId(e.target.value)} />
            <label htmlFor="pw">비밀번호</label>
            <input id="pw" className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            {error && <p className="field-error" role="alert">{error}</p>}
            <button className="btn btn-primary" disabled={busy || !id || !pw}>{busy ? '확인 중' : '로그인'}</button>
          </form>
        )}
      </main>
    </div>
  );
}
