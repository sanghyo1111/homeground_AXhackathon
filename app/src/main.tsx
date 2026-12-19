import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './styles/tokens.css';
import './index.css';
import { ToastHost } from './components/Toast';
import Home from './pages/web/Home';
import MyExpenses from './pages/web/MyExpenses';
import AdminList from './pages/web/AdminList';
import AdminDetail from './pages/web/AdminDetail';
import AdminErp from './pages/web/AdminErp';
import MobileHome from './pages/m/MobileHome';
import Register from './pages/m/Register';

createRoot(document.getElementById('root')!).render(
  <>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/me" element={<MyExpenses />} />
        <Route path="/admin" element={<AdminList />} />
        <Route path="/admin/erp" element={<AdminErp />} />
        <Route path="/admin/:id" element={<AdminDetail />} />
        <Route path="/m" element={<MobileHome />} />
        <Route path="/m/register" element={<Register />} />
      </Routes>
    </BrowserRouter>
    <ToastHost />
  </>,
);
