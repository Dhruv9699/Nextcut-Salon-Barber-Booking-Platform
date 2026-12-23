import InstallButton from './InstallButton'
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Scissors, LogIn, LogOut, LayoutDashboard, CalendarDays, Sun, Moon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

export default function Navbar() {
  const { user, profile, loading, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const navLinkClass = ({ isActive }) => `nav-link${isActive ? ' active' : ''}`;

  // Don't show role-specific nav items until auth is done loading
  const isOwner = !loading && user && profile?.role === 'owner';
  const isCustomer = !loading && user && profile?.role === 'customer';

  return (
    <nav className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand">
          <span className="brand-mark">
            <Scissors size={18} strokeWidth={2.5} />
          </span>
          Nextcut
        </Link>

        <ul className="navbar-nav">
          {loading ? (
            // Show minimal nav while loading to prevent flash
            <>
              <li>
                <NavLink to="/" end className={navLinkClass}>
                  Home
                </NavLink>
              </li>
            </>
          ) : !user ? (
            // Logged out
            <>
              <li>
                <NavLink to="/" end className={navLinkClass}>
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/login" className={navLinkClass}>
                  <LogIn size={15} />
                  Log In
                </NavLink>
              </li>
              <li>
                <NavLink to="/signup" className={navLinkClass}>
                  Sign Up
                </NavLink>
              </li>
            </>
          ) : isOwner ? (
            // Owner logged in
            <>
              <li>
                <NavLink to="/" end className={navLinkClass}>
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/owner/dashboard" className={navLinkClass}>
                  <LayoutDashboard size={15} />
                  Dashboard
                </NavLink>
              </li>
              <li>
                <span className="nav-user" title="Owner">
                  {profile?.full_name || user.email}
                </span>
              </li>
              <li>
                <button
                  onClick={handleSignOut}
                  className="nav-link"
                  style={{ background: 'none', border: '1px solid transparent', cursor: 'pointer', font: 'inherit' }}
                >
                  <LogOut size={15} />
                  Log Out
                </button>
              </li>
            </>
          ) : (
            // Customer logged in
            <>
              <li>
                <NavLink to="/" end className={navLinkClass}>
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/customer/dashboard" className={navLinkClass}>
                  <CalendarDays size={15} />
                  My Bookings
                </NavLink>
              </li>
              <li>
                <NavLink to="/salons" className={navLinkClass}>
                  Browse Salons
                </NavLink>
              </li>
              <li>
                <span className="nav-user" title="Customer">
                  {profile?.full_name || user.email}
                </span>
              </li>
              <li>
                <button
                  onClick={handleSignOut}
                  className="nav-link"
                  style={{ background: 'none', border: '1px solid transparent', cursor: 'pointer', font: 'inherit' }}
                >
                  <LogOut size={15} />
                  Log Out
                </button>
              </li>
            </>
          )}
          <li>
            <InstallButton />
          </li>
          <li>
            <button
              onClick={toggleTheme}
              className="theme-toggle"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </li>
        </ul>
      </div>
    </nav>
  );
}