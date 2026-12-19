import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './styles/tokens.css';
import './index.css';
import { ToastHost } from './components/Toast';
import AuthGate from './components/AuthGate';
import Home from './pages/web/Home';
import MyExpenses from './pages/web/MyExpenses';
import AdminList from './pages/web/AdminList';
import AdminDetail from './pages/web/AdminDetail';
import AdminErp from './pages/web/AdminErp';
import AdminMonthly from './pages/web/AdminMonthly';
import AdminAudit from './pages/web/AdminAudit';
import MobileHome from './pages/m/MobileHome';
import Register from './pages/m/Register';

createRoot(document.getElementById('root')!).render(
  <>
    <AuthGate>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/me" element={<MyExpenses />} />
        <Route path="/admin" element={<AdminList />} />
        <Route path="/admin/erp" element={<AdminErp />} />
        <Route path="/admin/monthly" element={<AdminMonthly />} />
        <Route path="/admin/audit" element={<AdminAudit />} />
        <Route path="/admin/:id" element={<AdminDetail />} />
        <Route path="/m" element={<MobileHome />} />
        <Route path="/m/register" element={<Register />} />
      </Routes>
    </BrowserRouter>
    </AuthGate>
    <ToastHost />
  </>,
);
