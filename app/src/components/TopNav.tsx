import { NavLink, Link } from 'react-router-dom';
import { getUser, signOut } from '../lib/session';

/** 메뉴는 로그인한 사람의 권한으로 정한다. 재무팀은 관리자 메뉴 + 내 사용내역 */
export function TopNav(_props: { role?: 'employee' | 'admin' }) {
  const user = getUser();
  const links = user.role === 'admin'
    ? [['/admin/audit', '전표 검증'], ['/admin', '모바일 영수증'], ['/admin/monthly', '월말 정리'], ['/admin/erp', 'ERP 전표'], ['/admin/master', '기준정보'], ['/me', '내 사용내역']]
    : [['/me', '내 사용내역'], ['/m', '영수증 등록']];
  return (
    <header className="topnav">
      <Link to="/" className="brand">enscape <span>영수증 관리</span></Link>
      <nav>
        {links.map(([to, label]) => <NavLink key={to} to={to} end className={({ isActive }) => (isActive ? 'on' : '')}>{label}</NavLink>)}
      </nav>
      <div className="who">
        {user.name} · {user.dept}{user.role === 'admin' ? ' · 관리자' : ''} · {user.id}
        <button type="button" className="link small" onClick={signOut}>로그아웃</button>
      </div>
    </header>
  );
}
