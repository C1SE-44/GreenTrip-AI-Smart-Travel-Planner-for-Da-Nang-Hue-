import { useState, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Compass, CalendarCheck, Heart, Sparkles, LogIn, LogOut } from 'lucide-react';
import Logo from '@/components/ui/Logo';
import LoginModal from '@/components/auth/LoginModal';
import OnboardingModal from '@/components/auth/OnboardingModal';
import { clearAuthSession, getMe } from '@/services/auth';
import { cancelGuestSaveIntent, readGuestSaveIntent } from '@/services/guestSaveIntent';

const navItems = [
  { to: '/explore', label: 'Khám Phá', icon: Compass },
  { to: '/chat', label: 'Trợ Lý AI', icon: Sparkles },
  { to: '/planner', label: 'Lịch Trình', icon: CalendarCheck },
  { to: '/saved', label: 'Đã Lưu', icon: Heart },
];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const getReturnTo = () => {
    const candidate = (location.state as { returnTo?: unknown } | null)?.returnTo;
    const isAdminPath = (path: string) => path === '/admin' || path.startsWith('/admin/');
    if (typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//') && !isAdminPath(candidate)) {
      return candidate;
    }
    const guestReturnTo = readGuestSaveIntent()?.returnTo;
    return guestReturnTo && !isAdminPath(guestReturnTo) ? guestReturnTo : '/explore';
  };

  const [authModal, setAuthModal] = useState<{
    isOpen: boolean;
    mode: 'login' | 'register';
  }>({
    isOpen: location.pathname === '/login' || location.pathname === '/register',
    mode: location.pathname === '/register' ? 'register' : 'login',
  });

  const [isOnboardingOpen, setIsOnboardingOpen] = useState(
    () => location.pathname === '/onboarding'
  );

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return !!(localStorage.getItem('access_token') || sessionStorage.getItem('access_token'));
  });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Sync auth modal and onboarding modal with URL routes
  useEffect(() => {
    if (location.pathname === '/login') {
      setAuthModal({ isOpen: true, mode: 'login' });
      setIsOnboardingOpen(false);
    } else if (location.pathname === '/register') {
      setAuthModal({ isOpen: true, mode: 'register' });
      setIsOnboardingOpen(false);
    } else if (location.pathname === '/onboarding') {
      setAuthModal((prev) => ({ ...prev, isOpen: false }));
      setIsOnboardingOpen(true);
    } else if (location.pathname === '/') {
      setAuthModal((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
      setIsOnboardingOpen(false);
    }
  }, [location.pathname]);

  // Synchronize authentication status
  useEffect(() => {
    const checkAuth = () => {
      const token = localStorage.getItem('access_token') || sessionStorage.getItem('access_token');
      setIsAuthenticated(!!token);
    };
    checkAuth();
    window.addEventListener('auth-change', checkAuth);
    window.addEventListener('storage', checkAuth);
    return () => {
      window.removeEventListener('auth-change', checkAuth);
      window.removeEventListener('storage', checkAuth);
    };
  }, [location.pathname]);

  const handleLogout = () => {
    clearAuthSession();
    setIsAuthenticated(false);
    navigate('/');
  };

  const handleCloseModal = () => {
    cancelGuestSaveIntent();
    setAuthModal((prev) => ({ ...prev, isOpen: false }));
    if (location.pathname === '/login' || location.pathname === '/register') {
      navigate('/', { replace: true });
    }
  };

  const redirectAfterAuthentication = async () => {
    try {
      const user = await getMe();
      const isActiveAdmin = user.role === 'ADMIN' && user.status.trim().toUpperCase() === 'ACTIVE';
      navigate(isActiveAdmin ? '/admin' : getReturnTo());
    } catch {
      navigate(getReturnTo());
    }
  };

  const handleLoginSuccess = () => {
    setAuthModal((prev) => ({ ...prev, isOpen: false }));
    localStorage.setItem('greentrip_onboarding_completed', 'true');
    void redirectAfterAuthentication();
  };

  const handleRegisterSuccess = () => {
    setAuthModal((prev) => ({ ...prev, isOpen: false }));
    localStorage.setItem('greentrip_onboarding_completed', 'true');
    void redirectAfterAuthentication();
  };

  const handleCloseOnboarding = () => {
    setIsOnboardingOpen(false);
    localStorage.setItem('greentrip_onboarding_completed', 'true');
    if (location.pathname === '/onboarding' || location.pathname === '/register' || location.pathname === '/login') {
      navigate(getReturnTo());
    }
  };

  return (
    <>
      <div className={`fixed top-0 left-0 right-0 z-40 transition-all duration-500 ease-out flex justify-center ${scrolled ? 'pt-[7px] px-4' : 'pt-0 px-0'}`}>
        <header
          className={`
            w-full transition-all duration-500 ease-out
            ${scrolled 
              ? 'max-w-[1400px] bg-white/95 backdrop-blur-md shadow-card border border-gray-100 rounded-full' 
              : 'max-w-full bg-transparent rounded-none border-transparent'
            }
          `}
        >
          <nav className={`mx-auto w-full max-w-[1400px] flex items-center justify-between transition-all duration-500 ${scrolled ? 'h-[50px]' : 'h-[60px]'} px-6 lg:px-8`}>
            <Link to="/" className="flex items-center min-h-[40px] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">
              <Logo size="md" />
            </Link>

            {/* Desktop nav */}
            <div className="hidden items-center gap-1.5 md:flex">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `rounded-full px-4 min-h-[40px] inline-flex items-center text-[14px] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                      isActive
                        ? 'text-black bg-black/5 font-medium'
                        : 'text-black hover:bg-black/5 font-normal'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>

            {/* Right side - Wanderlog style pill buttons */}
            <div className="hidden items-center gap-2.5 md:flex">
              {isAuthenticated ? (
                <button
                  onClick={handleLogout}
                  className="px-4 min-h-[40px] inline-flex items-center text-[14px] text-charcoal/60 hover:text-red-600 hover:bg-red-50 font-medium rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                >
                  Đăng xuất
                </button>
              ) : (
                <Link
                  to="/login"
                  className="px-4 min-h-[40px] inline-flex items-center text-[14px] border border-black/20 hover:border-black/50 text-black hover:bg-black/5 font-medium rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 cursor-pointer"
                >
                  Đăng nhập
                </Link>
              )}
            </div>

            {/* Mobile toggle */}
            <button
              onClick={() => setMobileOpen((o) => !o)}
              className="flex items-center justify-center min-w-[40px] min-h-[40px] rounded-full p-2 text-charcoal hover:bg-black/5 md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </nav>
        </header>
      </div>

      {/* Mobile menu (renders below the sticky pill) */}
      {mobileOpen && (
        <div className="fixed top-24 left-4 right-4 z-40 rounded-3xl border border-beige bg-cream shadow-2xl md:hidden animate-fadeIn overflow-hidden">
          <div className="space-y-1 px-4 py-4">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-2xl px-4 py-3 text-[15px] transition-colors ${isActive
                    ? 'bg-black/5 text-black font-medium'
                    : 'text-black hover:bg-black/5 font-normal'
                  }`
                }
              >
                <item.icon size={18} strokeWidth={2.5} />
                {item.label}
              </NavLink>
            ))}

            {isAuthenticated ? (
              <button
                onClick={() => {
                  setMobileOpen(false);
                  handleLogout();
                }}
                className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-[15px] text-red-600 hover:bg-red-50 font-medium transition-colors cursor-pointer"
              >
                <LogOut size={18} strokeWidth={2.5} />
                Đăng xuất
              </button>
            ) : (
              <div className="pt-2 flex flex-col gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-black/20 text-black hover:bg-black/5 px-4 py-2.5 text-[15px] font-medium transition-colors cursor-pointer"
                >
                  <LogIn size={18} strokeWidth={2.5} />
                  Đăng nhập
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Wanderlog Style Popup Modal */}
      <LoginModal
        isOpen={authModal.isOpen}
        initialMode={authModal.mode}
        onClose={handleCloseModal}
        onLoginSuccess={handleLoginSuccess}
        onRegisterSuccess={handleRegisterSuccess}
      />

      {/* Onboarding Survey Flow Modal */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={handleCloseOnboarding}
      />
    </>
  );
}
