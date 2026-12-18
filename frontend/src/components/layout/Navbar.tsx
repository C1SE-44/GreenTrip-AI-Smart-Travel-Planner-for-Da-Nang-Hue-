import { useState, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Home, Compass, CalendarCheck, Heart, MessageCircle, LogIn, LogOut } from 'lucide-react';
import Logo from '@/components/ui/Logo';
import LoginModal from '@/components/auth/LoginModal';
import OnboardingModal from '@/components/auth/OnboardingModal';
import { clearAuthSession, getMe } from '@/services/auth';
import { cancelGuestSaveIntent, readGuestSaveIntent } from '@/services/guestSaveIntent';
import { loadGuestTrips } from '@/utils/accountTrips';
import { markOnboardingCompleted, shouldLaunchOnboardingOnNewAccount } from '@/utils/onboardingProfile';
import '@/styles/greentrip-tokens.css';
import '@/styles/home-presentation.css';

const navItems = [
  { to: '/home', label: 'Trang chủ', icon: Home },
  { to: '/explore', label: 'Khám phá', icon: Compass },
  { to: '/chat', label: 'Trợ lý AI', icon: MessageCircle },
  { to: '/planner', label: 'Lịch trình', icon: CalendarCheck },
  { to: '/saved', label: 'Đã lưu', icon: Heart },
];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const getReturnTo = () => {
    const candidate = (location.state as { returnTo?: unknown } | null)?.returnTo;
    return typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//')
      ? candidate
      : readGuestSaveIntent()?.returnTo || '/explore';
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
    window.addEventListener('scroll', onScroll, { passive: true });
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

  const handleLoginSuccess = async () => {
    setAuthModal((prev) => ({ ...prev, isOpen: false }));
    localStorage.setItem('greentrip_onboarding_completed', 'true');
    const explicitCandidate = (location.state as { returnTo?: unknown } | null)?.returnTo;
    if (typeof explicitCandidate === 'string' && explicitCandidate.startsWith('/') && !explicitCandidate.startsWith('//')) {
      navigate(explicitCandidate);
      return;
    }
    const guestReturnTo = readGuestSaveIntent()?.returnTo;
    if (guestReturnTo) {
      navigate(guestReturnTo);
      return;
    }
    try {
      const me = await getMe();
      if (me.role === 'ADMIN') {
        navigate('/admin');
        return;
      }
    } catch {
      // Fallback to default explore route if profile lookup fails
    }
    navigate('/explore');
  };

  const handleRegisterSuccess = () => {
    setAuthModal((prev) => ({ ...prev, isOpen: false }));
    const returnTo = getReturnTo();
    const shouldOnboard = shouldLaunchOnboardingOnNewAccount({
      pathname: returnTo === '/explore' ? location.pathname : returnTo,
      hasGuestTrips: loadGuestTrips(localStorage).length > 0,
      hasGuestSaveIntent: Boolean(readGuestSaveIntent()),
    });
    if (shouldOnboard) {
      setIsOnboardingOpen(true);
      return;
    }
    markOnboardingCompleted();
    navigate(returnTo);
  };

  const handleCloseOnboarding = () => {
    setIsOnboardingOpen(false);
    markOnboardingCompleted();
    if (location.pathname === '/onboarding' || location.pathname === '/register' || location.pathname === '/login') {
      navigate(getReturnTo());
    }
  };

  return (
    <>
      <div className={`fixed top-0 left-0 right-0 z-40 transition-all duration-500 ease-out flex justify-center ${scrolled ? 'pt-2 px-4' : 'pt-0 px-0'}`}>
        <header data-landing-navbar="true"
          className={`
            w-full transition-all duration-500 ease-out
            ${scrolled
              ? 'max-w-[1400px] gt-home-composer-pill rounded-full'
              : 'max-w-full bg-transparent rounded-none border-transparent'
            }
          `}
        >
          <nav className={`mx-auto w-full max-w-[1400px] flex items-center justify-between transition-all duration-500 ${scrolled ? 'h-[52px]' : 'h-[60px]'} px-6 lg:px-8`}>
            <Link to="/" aria-label="GreenTrip — về trang giới thiệu" className="flex items-center min-h-[40px] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">
              <Logo size="md" />
            </Link>

            {/* Desktop nav */}
            <div className="hidden items-center gap-1 lg:flex">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `rounded-full px-3.5 min-h-[38px] inline-flex items-center text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                      isActive
                        ? 'text-neutral-950 bg-neutral-950/[0.06] font-semibold'
                        : 'text-neutral-700 hover:text-neutral-950 hover:bg-neutral-950/[0.04] font-medium'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>

            {/* Right side - Unified primary pill */}
            <div className="hidden items-center gap-2.5 lg:flex">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-4 min-h-[38px] inline-flex items-center text-[13px] text-neutral-600 hover:text-red-600 hover:bg-red-50 font-semibold rounded-full transition-colors active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                >
                  Đăng xuất
                </button>
              ) : (
                <Link
                  to="/login"
                  className="px-4 min-h-[38px] inline-flex items-center text-[13px] font-semibold bg-neutral-950 text-white hover:bg-neutral-800 rounded-full active:scale-[0.97] transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 cursor-pointer"
                >
                  Đăng nhập
                </Link>
              )}
            </div>

            {/* Mobile toggle */}
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              className="flex items-center justify-center min-w-[40px] min-h-[40px] rounded-full p-2 text-neutral-950 hover:bg-neutral-950/[0.05] lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
              aria-expanded={mobileOpen}
              aria-controls="landing-mobile-menu"
            >
              {mobileOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </nav>
        </header>
      </div>

      {/* Mobile menu (renders below the sticky pill) */}
      {mobileOpen && (
        <div id="landing-mobile-menu" data-landing-menu="true" className="fixed top-20 left-4 right-4 z-40 rounded-3xl lg:hidden overflow-hidden">
          <div className="space-y-1 px-4 py-4">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-2xl px-4 py-3 text-[14px] transition-colors ${
                    isActive
                      ? 'bg-neutral-950/[0.06] text-neutral-950 font-semibold'
                      : 'text-neutral-700 hover:bg-neutral-950/[0.04] hover:text-neutral-950 font-medium'
                  }`
                }
              >
                <item.icon size={18} strokeWidth={2.2} />
                {item.label}
              </NavLink>
            ))}

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  handleLogout();
                }}
                className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-[14px] text-red-600 hover:bg-red-50 font-semibold transition-colors cursor-pointer"
              >
                <LogOut size={18} strokeWidth={2.2} />
                Đăng xuất
              </button>
            ) : (
              <div className="pt-2 flex flex-col gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-neutral-950 text-white hover:bg-neutral-800 px-4 py-2.5 text-[14px] font-semibold transition-colors cursor-pointer"
                >
                  <LogIn size={18} strokeWidth={2.2} />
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
        onStartTripFromOnboarding={(prompt) => {
          setIsOnboardingOpen(false);
          markOnboardingCompleted();
          navigate(`/explore?onboardingPrompt=${encodeURIComponent(prompt)}`);
        }}
      />
    </>
  );
}
