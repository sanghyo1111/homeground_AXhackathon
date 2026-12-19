import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { getUser, setUser } from '../../lib/session';
import type { Employee } from '../../lib/types';

export default function Home() {
  const nav = useNavigate();
  const [emps, setEmps] = useState<Employee[]>([]);
  const [me, setMe] = useState(getUser());
  useEffect(() => { api.employees().then(setEmps).catch(() => {}); }, []);

  return (
    <div className="home">
      <header className="home-top"><span className="brand">enscape</span></header>
      <main className="panel home-panel">
        <h1>영수증 관리</h1>
        <div className="role-grid">
          <section className="role">
            <h2>사원</h2>
            <label htmlFor="me">사용자</label>
            <select id="me" className="input" value={me.id} onChange={(e) => { const x = emps.find((p) => p.id === e.target.value); if (x) { setMe(x); setUser(x); } }}>
              {[me, ...emps.filter((e) => e.id !== me.id)].map((e) => <option key={e.id} value={e.id}>{e.name} · {e.dept} · {e.id}</option>)}
            </select>
            <div className="row gap">
              <button className="btn btn-primary" onClick={() => nav('/me')}>내 사용내역</button>
              <button className="btn btn-secondary" onClick={() => nav('/m')}>영수증 등록</button>
            </div>
          </section>
          <section className="role">
            <h2>관리자</h2>
            <div className="grow" />
            <button className="btn btn-primary" onClick={() => nav('/admin')}>영수증 검증</button>
          </section>
        </div>
      </main>
    </div>
  );
}
