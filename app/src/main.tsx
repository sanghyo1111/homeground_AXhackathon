import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import './styles/tokens.css';
import './index.css';
import { ToastHost } from './components/Toast';
import AuthGate from './components/AuthGate';
import { getUser, homeOf } from './lib/session';
import MyExpenses from './pages/web/MyExpenses';
import AdminList from './pages/web/AdminList';
import AdminDetail from './pages/web/AdminDetail';
import AdminErp from './pages/web/AdminErp';
import AdminMonthly from './pages/web/AdminMonthly';
import AdminAudit from './pages/web/AdminAudit';
import MobileHome from './pages/m/MobileHome';
import { MobileBulk } from './pages/m/MobileBulk';
import Register from './pages/m/Register';
import MobileReceipt from './pages/m/MobileReceipt';
import AdminMaster from './pages/web/AdminMaster';

// 로그인 뒤 권한별 첫 화면 (AuthGate 안에서만 그려진다)
const Home = () => <Navigate to={homeOf(getUser())} replace />;
// 재무팀이 아니면 관리자 화면 대신 본인 화면으로
const Admin = ({ children }: { children: ReactNode }) => (getUser().role === 'admin' ? <>{children}</> : <Navigate to="/" replace />);

createRoot(document.getElementById('root')!).render(
  <>
    <AuthGate>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/me" element={<MyExpenses />} />
        <Route path="/admin" element={<Admin><AdminList /></Admin>} />
        <Route path="/admin/erp" element={<Admin><AdminErp /></Admin>} />
        <Route path="/admin/monthly" element={<Admin><AdminMonthly /></Admin>} />
        <Route path="/admin/audit" element={<Admin><AdminAudit /></Admin>} />
        <Route path="/admin/:id" element={<Admin><AdminDetail /></Admin>} />
        <Route path="*" element={<Navigate to="/" replace />} />
        <Route path="/m" element={<MobileHome />} />
        <Route path="/m/register" element={<Register />} />
        <Route path="/m/bulk" element={<MobileBulk />} />
        <Route path="/m/receipts/:id" element={<MobileReceipt />} />
        <Route path="/m/receipts/:id/edit" element={<Register />} />
        <Route path="/admin/master" element={<Admin><AdminMaster /></Admin>} />
      </Routes>
    </BrowserRouter>
    </AuthGate>
    <ToastHost />
  </>,
);
