import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Scissors, Home, Search, ArrowRight } from 'lucide-react';

export default function NotFound() {
  const reduce = useReducedMotion();

  return (
    <div className="dash-wrap" style={{ minHeight: '70vh', display: 'grid', placeItems: 'center' }}>
      <div className="container" style={{ textAlign: 'center', padding: '4rem 1.25rem' }}>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}
        >
          <span className="booking-confirmed-icon" style={{ width: 72, height: 72 }}>
            <Scissors size={34} />
          </span>

          <p className="eyebrow" style={{ justifyContent: 'center' }}>404</p>
          <h1 style={{ margin: 0 }}>This page got trimmed off</h1>
          <p style={{ color: 'var(--text-dim)', maxWidth: '34rem' }}>
            The link you followed may be old, or the listing was removed.
            Everything else is still here though.
          </p>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center', marginTop: '1rem' }}>
            <Link to="/" className="btn btn-primary btn-lg">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                <Home size={16} /> Back to home
              </span>
            </Link>
            <Link to="/salons" className="btn btn-ghost btn-lg">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                <Search size={16} /> Browse salons <ArrowRight size={15} />
              </span>
            </Link>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
