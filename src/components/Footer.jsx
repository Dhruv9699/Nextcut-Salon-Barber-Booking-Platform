import { Link } from 'react-router-dom';
import { Scissors, Globe, AtSign, Send } from 'lucide-react';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { label: 'How it works', href: '#how-it-works' },
      { label: 'Services', href: '#services' },
      { label: 'Salons', href: '#salons' },
    ],
  },
  {
    title: 'For owners',
    links: [
      { label: 'List your salon', to: '/signup' },
      { label: 'Owner features', href: '#owners' },
      { label: 'Dashboard', to: '/owner/dashboard' },
    ],
  },
  {
    title: 'Account',
    links: [
      { label: 'Log in', to: '/login' },
      { label: 'Sign up', to: '/signup' },
      { label: 'My bookings', to: '/customer/dashboard' },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-col">
            <Link to="/" className="brand" style={{ marginBottom: '1rem' }}>
              <span className="brand-mark">
                <Scissors size={18} strokeWidth={2.5} />
              </span>
              Nextcut
            </Link>
            <p style={{ fontSize: '0.92rem', maxWidth: '20rem' }}>
              Book your next appointment in seconds. Built for salons, barber shops and the people who love them.
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1.4rem' }}>
              {[Globe, AtSign, Send].map((Icon, i) => (
                <span key={i} className="theme-toggle" style={{ width: 36, height: 36 }} role="presentation">
                  <Icon size={15} />
                </span>
              ))}
            </div>
          </div>

          {COLUMNS.map(col => (
            <div className="footer-col" key={col.title}>
              <p className="footer-title">{col.title}</p>
              <ul>
                {col.links.map(link => (
                  <li key={link.label}>
                    {link.href ? (
                      <a href={link.href}>{link.label}</a>
                    ) : (
                      <Link to={link.to}>{link.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Nextcut. All rights reserved.</span>
          <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.78rem' }}>
            CRAFTED FOR GREAT CUTS
          </span>
        </div>
      </div>
    </footer>
  );
}
