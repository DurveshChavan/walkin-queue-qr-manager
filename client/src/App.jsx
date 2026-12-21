import { BrowserRouter, Route, Routes } from 'react-router-dom';
import CursorRing from './components/CursorRing.jsx';
import { useTheme } from './hooks/useTheme.js';
import AuthPage from './pages/AuthPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import PublicJoinPage from './pages/PublicJoinPage.jsx';
import VisitorPassPage from './pages/VisitorPassPage.jsx';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const themeProps = { theme, onToggleTheme: toggleTheme };

  return (
    <BrowserRouter>
      <CursorRing />
      <Routes>
        <Route path="/" element={<AuthPage {...themeProps} />} />
        <Route path="/dashboard" element={<DashboardPage {...themeProps} />} />
        <Route path="/q/:slug" element={<PublicJoinPage {...themeProps} />} />
        <Route path="/pass/:tokenId" element={<VisitorPassPage {...themeProps} />} />
        <Route path="*" element={<NotFoundPage {...themeProps} />} />
      </Routes>
    </BrowserRouter>
  );
}
