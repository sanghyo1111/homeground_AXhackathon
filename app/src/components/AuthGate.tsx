import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

type State = 'loading' | 'open' | 'login';

/** 서버에 APP_PASSWORD 가 설정된 경우에만 비밀번호 화면을 보여준다 */
export default function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('loading');
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/me').then((r) => r.json())
      .then((m) => setState(!m.authEnabled || m.authed ? 'open' : 'login'))
      .catch(() => setState('open')); // 서버가 꺼져 있으면 각 화면이 오류를 보여준다
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) });
      if (r.ok) { setState('open'); return; }
      setError((await r.json().catch(() => ({}))).error ?? '로그인하지 못했습니다');
    } catch { setError('서버에 연결하지 못했습니다'); }
    finally { setBusy(false); }
  }

  if (state === 'loading') return null;
  if (state === 'open') return <>{children}</>;
  return (
    <div className="home">
      <header className="home-top"><span className="brand">enscape</span></header>
      <main className="panel home-panel">
        <h1>영수증 관리</h1>
        <form className="form" onSubmit={submit}>
          <label htmlFor="pw">접속 비밀번호</label>
          <input id="pw" className="input" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
          {error && <p className="field-error" role="alert">{error}</p>}
          <button className="btn btn-primary" disabled={busy || !pw}>{busy ? '확인 중' : '들어가기'}</button>
        </form>
      </main>
    </div>
  );
}
