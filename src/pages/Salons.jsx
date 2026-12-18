import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Search, MapPin, Scissors, X, Store, Sparkles, Star } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useDemo } from '../contexts/DemoContext';
import FadeIn from '../components/FadeIn';

// Fetch salons that have at least one active service AND at least one
// working-hours row — i.e. they are genuinely ready to show customers.
async function fetchSalons() {
  const { data, error } = await supabase
    .from('businesses')
    .select(`
      id,
      name,
      description,
      city,
      photo_url,
      services!inner (
        id,
        name,
        price,
        is_active
      ),
      working_hours!inner (
        id
      )
    `)
    .eq('services.is_active', true)
    .order('name', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

// Derive the minimum active service price for a salon row
function minPrice(salon) {
  if (!salon.services?.length) return null;
  const actives = salon.services.filter(s => s.is_active);
  if (!actives.length) return null;
  return Math.min(...actives.map(s => Number(s.price)));
}

// De-duplicate the fetched list (the !inner join can produce multiple rows
// per business when it has multiple services / hours rows)
function dedupe(rows) {
  const seen = new Set();
  return rows.filter(r => {
    if (seen.has(r.id)) return false;
    seen.add(r.id);
    return true;
  });
}

function matches(salon, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  if (salon.name.toLowerCase().includes(q)) return true;
  if (salon.city?.toLowerCase().includes(q)) return true;
  if (salon.services?.some(s => s.name.toLowerCase().includes(q))) return true;
  return false;
}

export default function Salons() {
  const { user } = useAuth();
  const { demoMode, getDemoSalons, getDemoReviewStats, enableDemo } = useDemo();
  const [salons,  setSalons]  = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [ratingMap, setRatingMap] = useState({}); // businessId → {average_rating,total_reviews}
  const [ratingNote, setRatingNote] = useState(''); // real stats error, if any
  const [searchParams, setSearchParams] = useSearchParams();
  const [query,   setQuery]   = useState(searchParams.get('q') ?? '');
  const inputRef  = useRef(null);
  const reduce    = useReducedMotion();

  // Sync query into the URL so the page is shareable / back-navigable
  useEffect(() => {
    const params = query ? { q: query } : {};
    setSearchParams(params, { replace: true });
  }, [query, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    // If demo mode is active, use demo salons instead of database
    if (demoMode) {
      const demoSalons = getDemoSalons();
      setSalons(demoSalons);
      const demoMap = {};
      demoSalons.forEach(s => { demoMap[s.id] = getDemoReviewStats(s.id); });
      setRatingMap(demoMap);
      setLoading(false);
      return () => { cancelled = true; };
    }

    fetchSalons()
      .then(async rows => {
        if (cancelled) return;
        setSalons(dedupe(rows));
        // Real ratings for the cards — tolerant to either column naming, and
        // failures surface as a visible note instead of silent zeros.
        try {
          const { data: statsRows, error: statsErr } = await supabase.rpc('get_all_review_stats');
          if (statsErr) throw statsErr;
          if (!cancelled && Array.isArray(statsRows)) {
            const map = {};
            statsRows.forEach(r => {
              const bid = r.business_id ?? r.id;
              if (!bid) return;
              map[bid] = {
                average_rating: Number(r.average_rating ?? r.avg_rating ?? 0) || 0,
                total_reviews:  Number(r.total_reviews ?? r.review_count ?? r.count ?? 0) || 0,
              };
            });
            setRatingMap(map);
            setRatingNote('');
          }
        } catch (err) {
          if (!cancelled) setRatingNote(err.message || 'Ratings are unavailable right now.');
        }
      })
      .catch(err  => { if (!cancelled) setError(err.message || 'Could not load salons.'); })
      .finally(()  => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [demoMode, getDemoSalons]);

  const filtered = salons.filter(s => matches(s, query));

  const heroAnim = reduce ? {} : {
    initial: { opacity: 0, y: 24 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
  };

  return (
    <div className="browse-wrap">
      <div className="container">
        {/* Page header */}
        <motion.div {...heroAnim} style={{ marginBottom: '2.4rem' }}>
          <p className="eyebrow">Browse</p>
          <h1 style={{ fontSize: 'clamp(1.8rem, 4vw, 3rem)', marginBottom: '0.6rem' }}>
            Find your salon
          </h1>
          <p>Search by salon name, service type or city.</p>
        </motion.div>

        {/* Search bar */}
        <motion.div
          className="search-bar"
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="search-input-wrap">
            <Search size={16} />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Salon name, service or city…"
              aria-label="Search salons"
            />
            {query && (
              <button
                className="search-clear"
                onClick={() => { setQuery(''); inputRef.current?.focus(); }}
                aria-label="Clear search"
                type="button"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </motion.div>

        {/* Loading */}
        {loading && (
          <div className="loading-screen" style={{ minHeight: '40vh' }}>
            <span className="loading-dot" aria-label="Loading salons" />
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="alert-error">
            <Scissors size={16} />
            {error}
          </div>
        )}

        {/* Result count */}
        {!loading && !error && (
          <p className="result-count">
            {filtered.length === 0
              ? 'No salons found'
              : `${filtered.length} salon${filtered.length !== 1 ? 's' : ''}`}
            {query ? ` for "${query}"` : ''}
          </p>
        )}

        {/* Rating availability note — real error, never a silent 0 */}
        {!loading && ratingNote && (
          <p className="field-hint" style={{ marginBottom: '1rem' }}>{ratingNote}</p>
        )}

        {/* Empty state */}
        {!loading && !error && filtered.length === 0 && (
          <div className="empty-state">
            <Store size={28} />
            <h3>No results</h3>
            <p>
              {query
                ? `Nothing matched "${query}". Try a different name, service or city.`
                : 'No salons have set up their profiles yet. Check back soon.'}
            </p>
            {query ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ marginTop: '1rem' }}
                onClick={() => setQuery('')}
              >
                <span>Clear search</span>
              </button>
            ) : (
              !user && !demoMode && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: '1rem' }}
                  onClick={() => {
                    enableDemo();
                    window.location.reload();
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Sparkles size={15} />
                    Explore demo
                  </span>
                </button>
              )
            )}
          </div>
        )}

        {/* Grid */}
        {!loading && !error && filtered.length > 0 && (
          <div className="salon-grid">
            {filtered.map((salon, i) => {
              const price = minPrice(salon);
              const isDemo = salon.__isDemo;
              const stats = isDemo
                ? getDemoReviewStats(salon.id)
                : (ratingMap[salon.id] ?? null);
              return (
                <FadeIn key={salon.id} delay={Math.min(i * 0.06, 0.4)}>
                  <Link to={`/salons/${salon.id}`} className="salon-card">
                    {salon.photo_url ? (
                      <div style={{ position: 'relative' }}>
                        <img
                          src={salon.photo_url}
                          alt={salon.name}
                          className="salon-card-img"
                          loading="lazy"
                        />
                        {isDemo && <span className="demo-badge">Demo</span>}
                      </div>
                    ) : (
                      <div className="salon-card-img-placeholder">
                        <Scissors size={28} />
                        {isDemo && <span className="demo-badge">Demo</span>}
                      </div>
                    )}
                    <div className="salon-card-body">
                      <p className="salon-card-name">{salon.name}</p>
                      <span className="salon-card-city">
                        <MapPin size={13} />
                        {salon.city}
                      </span>
                      {stats && stats.total_reviews > 0 && (
                        <span className="salon-card-rating">
                          <Star size={12} fill="var(--accent)" stroke="var(--accent)" />
                          {stats.average_rating} ({stats.total_reviews})
                        </span>
                      )}
                      {price !== null && (
                        <span className="salon-card-price">
                          <Scissors size={12} />
                          From ₹{price.toFixed(0)}
                        </span>
                      )}
                    </div>
                  </Link>
                </FadeIn>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
