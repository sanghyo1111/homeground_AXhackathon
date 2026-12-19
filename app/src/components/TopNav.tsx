import { NavLink, Link } from 'react-router-dom';
import { ADMIN_NAME, getUser } from '../lib/session';

export function TopNav({ role }: { role: 'employee' | 'admin' }) {
  const user = getUser();
  const links = role === 'employee'
    ? [['/me', '내 사용내역']]
    : [['/admin', '영수증 검증'], ['/admin/erp', 'ERP 전표']];
  return (
    <header className="topnav">
      <Link to="/" className="brand">enscape <span>영수증 관리</span></Link>
      <nav>
        {links.map(([to, label]) => <NavLink key={to} to={to} end className={({ isActive }) => (isActive ? 'on' : '')}>{label}</NavLink>)}
      </nav>
      <div className="who">
        {role === 'employee' ? `${user.name} · ${user.dept} · ${user.id}` : `${ADMIN_NAME} · 재무팀 · 관리자`}
        <Link to="/" className="link small">역할 변경</Link>
      </div>
    </header>
  );
}
