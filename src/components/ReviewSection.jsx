import { useCallback, useEffect, useState } from 'react';
import { Star, Edit3, Trash2, AlertCircle, CheckCircle, Info } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useDemo } from '../contexts/DemoContext';
import FadeIn from './FadeIn';
import { scrollToReviewForm, prefersReducedMotion as prefersReducedMotionSafe, SALON_REVIEW_ID, barberReviewId, REVIEW_SUCCESS_ID } from '../lib/reviewScroll';

// Star rating display component
function StarRating({ rating, size = 18, interactive = false, onChange }) {
  const [hover, setHover] = useState(0);
  
  return (
    <div className="star-rating" style={{ display: 'inline-flex', gap: '2px' }}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = interactive ? (hover || rating) >= star : rating >= star;
        return (
          <button
            key={star}
            type="button"
            className={`star-btn ${filled ? 'filled' : ''}`}
            style={{ 
              background: 'none', 
              border: 'none', 
              padding: 0, 
              cursor: interactive ? 'pointer' : 'default',
              lineHeight: 1
            }}
            onClick={() => interactive && onChange?.(star)}
            onMouseEnter={() => interactive && setHover(star)}
            onMouseLeave={() => interactive && setHover(0)}
            disabled={!interactive}
            aria-label={`${star} star${star > 1 ? 's' : ''}`}
          >
            <Star 
              size={size} 
              fill={filled ? 'var(--accent)' : 'none'} 
              stroke={filled ? 'var(--accent)' : 'var(--text-dim)'}
            />
          </button>
        );
      })}
    </div>
  );
}

// Format date for display
function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// Single review card
function ReviewCard({ review, isOwn, onEdit, onDelete }) {
  return (
    <div className="review-card">
      <div className="review-card-header">
        <div>
          <span className="review-customer-name">{review.customer_first_name}</span>
          {review.is_sample && (
            <span className="review-sample-tag">Sample review</span>
          )}
        </div>
        <div className="review-meta">
          <StarRating rating={review.rating} size={14} />
          <span className="review-date">{formatDate(review.created_at)}</span>
        </div>
      </div>
      {review.comment && (
        <p className="review-comment">{review.comment}</p>
      )}
      {isOwn && (
        <div className="review-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onEdit(review)}
          >
            <Edit3 size={14} />
            Edit
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onDelete(review.id)}
          >
            <Trash2 size={14} />
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

// Write review form
function WriteReviewForm({ businessId, formId, title, existingReview, onSubmit, onCancel }) {
  const [rating, setRating] = useState(existingReview?.rating || 0);
  const [comment, setComment] = useState(existingReview?.comment || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (rating === 0) {
      setError('Please select a rating');
      return;
    }
    setSubmitting(true);
    setError('');
    // onSubmit returns { error } on failure — keep the form open with the message.
    const result = await onSubmit({ rating, comment });
    if (result && result.error) {
      setError(result.error);
    }
    setSubmitting(false);
  };

  const remainingChars = 500 - comment.length;

  return (
    <form id={formId} className="write-review-form" onSubmit={handleSubmit}>
      <h4 style={{ marginBottom: '1rem' }}>{title}</h4>
      
      <div className="form-group">
        <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>
          Rating
        </label>
        <StarRating rating={rating} size={24} interactive onChange={setRating} />
      </div>

      <div className="form-group" style={{ marginTop: '1rem' }}>
        <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>
          Comment (optional)
        </label>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value.slice(0, 500))}
          placeholder="Share your experience..."
          rows={4}
          className="form-textarea"
        />
        <p className="field-hint" style={{ textAlign: 'right', marginTop: '0.25rem' }}>
          {remainingChars} characters remaining
        </p>
      </div>

      {error && (
        <div className="alert-error" style={{ marginTop: '1rem' }}>
          <AlertCircle size={15} />
          {error}
        </div>
      )}

      <div className="form-actions" style={{ marginTop: '1rem', display: 'flex', gap: '0.75rem' }}>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={submitting || rating === 0}
        >
          {submitting ? 'Submitting...' : (existingReview ? 'Update review' : 'Submit review')}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onCancel}
          disabled={submitting}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function ReviewSection({
  businessId, isDemo, onStatsChange, onBarberStatsChange,
  autoOpenShop = false, autoOpenStaffId = null, onOpenHandled,
}) {
  const { user, profile } = useAuth();
  const { getDemoReviews, getDemoReviewStats } = useDemo();
  const [reviews, setReviews] = useState([]);
  const [stats, setStats] = useState({ average_rating: 0, total_reviews: 0 });
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [canReview, setCanReview] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingReview, setEditingReview] = useState(null);
  const [reviewBookingId, setReviewBookingId] = useState(null);
  const [activeBarber, setActiveBarber] = useState(null);   // { staffId, staffName, bookingId }
  const [barberTargets, setBarberTargets] = useState([]);   // reviewable barber bookings here
  const [reviewedStaffIds, setReviewedStaffIds] = useState([]); // hides a barber button post-submit
  const [successMsg, setSuccessMsg] = useState('');

  // Load reviews + stats. Returns the stats it loaded so callers (and the
  // salon page header) can stay in sync after a review is posted.
  const reload = useCallback(async () => {
    setLoading(true);
    setListError('');
    let loadedStats = { average_rating: 0, total_reviews: 0 };
    try {
      if (isDemo) {
        setReviews(getDemoReviews(businessId));
        loadedStats = getDemoReviewStats(businessId) ?? loadedStats;
        setStats(loadedStats);
        return loadedStats;
      }
      const [reviewsRes, statsRes] = await Promise.all([
        supabase.rpc('get_reviews_for_business', { p_business_id: businessId }),
        supabase.rpc('get_review_stats', { p_business_id: businessId }),
      ]);
      if (reviewsRes.error) throw reviewsRes.error;
      if (statsRes.error) throw statsRes.error;

      // Normalize review rows: live functions may expose reviewer_first_name
      // instead of customer_first_name, and may omit customer_id/is_sample.
      setReviews((reviewsRes.data || []).map((r, i) => ({
        id: r.id ?? `${i}`,
        customer_id: r.customer_id ?? null,
        customer_first_name: r.customer_first_name
          ?? r.reviewer_first_name
          ?? r.first_name
          ?? 'Customer',
        rating: Number(r.rating ?? 0),
        comment: r.comment ?? null,
        created_at: r.created_at ?? null,
        is_sample: Boolean(r.is_sample),
      })));

      // Stats may arrive as one object or a single-row array, and the columns
      // are named differently across environments.
      const s = Array.isArray(statsRes.data) ? statsRes.data[0] : statsRes.data;
      loadedStats = {
        average_rating: Number(s?.average_rating ?? s?.avg_rating ?? 0) || 0,
        total_reviews: Number(s?.total_reviews ?? s?.review_count ?? s?.count ?? 0) || 0,
      };
      setStats(loadedStats);
      return loadedStats;
    } catch (err) {
      setListError(err.message || 'Could not load reviews.');
      return loadedStats;
    } finally {
      setLoading(false);
    }
  }, [businessId, isDemo, getDemoReviews, getDemoReviewStats]);

  useEffect(() => {
    let cancelled = false;
    reload().then(s => { if (!cancelled) onStatsChange?.(s); });
    return () => { cancelled = true; };
  }, [reload, onStatsChange]);

  // ── scroll behaviour ────────────────────────────────────────────────────────
  // After a form opens (button click or hash auto-open), scroll straight to it,
  // focus the stars and flash the glow. Runs after React commits the form.
  useEffect(() => {
    if (!showForm) return undefined;
    const formId = activeBarber
      ? barberReviewId(activeBarber.staffId)
      : SALON_REVIEW_ID;
    const raf = window.requestAnimationFrame(() => {
      scrollToReviewForm(document.getElementById(formId));
    });
    return () => window.cancelAnimationFrame(raf);
  }, [showForm, activeBarber?.staffId]);

  // After submitting, scroll to the success message beside the new review.
  useEffect(() => {
    if (!successMsg) return undefined;
    const raf = window.requestAnimationFrame(() => {
      const el = document.getElementById(REVIEW_SUCCESS_ID);
      if (el) el.scrollIntoView({
        behavior: prefersReducedMotionSafe() ? 'auto' : 'smooth',
        block: 'start',
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [successMsg]);

  // Hash-driven auto-open (#review-salon / #review-barber-<staffId>).
  // Waits until reviewability data has settled, then opens the matching form.
  useEffect(() => {
    if (!autoOpenShop && !autoOpenStaffId) return;
    if (user == null || isDemo) return;          // auth/data still loading
    if (barberTargets === null) return;
    if (autoOpenShop && (canReview || ownReview)) {
      openWriteForm();
      onOpenHandled?.();
      return;
    }
    if (autoOpenStaffId) {
      const target = barberTargets.find(t => t.staffId === autoOpenStaffId);
      if (target) {
        openBarberReview(target);
        onOpenHandled?.();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenShop, autoOpenStaffId, user, canReview, barberTargets, isDemo]);

  // Reviewable barber bookings for this shop — refetchable so a successful
  // barber review removes its button immediately.
  const refreshBarberTargets = useCallback(async () => {
    if (!user || isDemo || profile?.role === 'owner') {
      setBarberTargets([]);
      return;
    }
    const { data, error } = await supabase.rpc('get_staff_reviewable_bookings', {
      p_business_id: businessId,
    });
    if (error) return;
    const byStaff = new Map();
    (data ?? []).forEach(r => {
      const prev = byStaff.get(r.staff_id);
      if (!prev || String(r.booking_id) > String(prev.booking_id)) {
        byStaff.set(r.staff_id, {
          staffId: r.staff_id, staffName: r.staff_name, bookingId: r.booking_id,
        });
      }
    });
    setBarberTargets([...byStaff.values()]);
  }, [user, profile?.role, businessId, isDemo]);

  // Check if customer can review; also load barber-reviewable bookings so the
  // salon page can host the barber review form next to the shop one.
  useEffect(() => {
    if (!user || isDemo || profile?.role === 'owner') {
      setCanReview(false);
      setBarberTargets([]);
      return;
    }

    let cancelled = false;
    supabase.rpc('can_customer_review', {
      p_business_id: businessId,
      p_customer_id: user.id,
    }).then(({ data }) => { if (!cancelled) setCanReview(Boolean(data)); });

    refreshBarberTargets();

    return () => { cancelled = true; };
  }, [user, profile, businessId, isDemo, refreshBarberTargets]);

  // Find user's own review
  const ownReview = reviews.find(r => r.customer_id === user?.id);

  // Open the form, resolving a completed booking to attach the review to
  const openWriteForm = async () => {
    setActiveBarber(null);
    setSuccessMsg('');
    try {
      const { data, error } = await supabase.rpc('get_reviewable_bookings', {
        p_business_id: businessId,
      });
      if (error) throw error;
      const first = (data ?? [])[0];
      if (!first) {
        setSuccessMsg('');
        setCanReview(false);
        return;
      }
      setReviewBookingId(first.booking_id);
      setEditingReview(null);
      setShowForm(true);
    } catch (err) {
      console.error('Error loading reviewable bookings:', err);
    }
  };

  // Open the barber review form for one reviewable barber booking
  const openBarberReview = (target) => {
    setActiveBarber(target);
    setEditingReview(null);
    setSuccessMsg('');
    setShowForm(true);
  };

  // Handle submit — returns { error } so the form can display the real cause
  // (RLS denial, duplicate booking review, check constraint, missing function…).
  const handleSubmit = async ({ rating, comment }) => {
    try {
      if (activeBarber && !editingReview) {
        // Barber review — separate table, separate rating, one per booking.
        const { error } = await supabase.from('staff_reviews').insert({
          staff_id:     activeBarber.staffId,
          business_id:  businessId,
          booking_id:   activeBarber.bookingId,
          customer_id: user.id,
          rating,
          comment: comment.trim() || null,
        });
        if (error) throw error;
        // Hide this barber's button instantly, before any refetch lands.
        setReviewedStaffIds(prev =>
          prev.includes(activeBarber.staffId) ? prev : [...prev, activeBarber.staffId]);
        setSuccessMsg('Barber review submitted — thank you!');
      } else if (editingReview) {
        const { error } = await supabase
          .from('reviews')
          .update({ rating, comment })
          .eq('id', editingReview.id);
        if (error) throw error;
        setSuccessMsg('Review updated successfully!');
      } else {
        const { error } = await supabase.from('reviews').insert({
          business_id: businessId,
          booking_id: reviewBookingId,
          customer_id: user.id,
          rating,
          comment: comment.trim() || null,
        });
        if (error) throw error;
        setSuccessMsg('Review submitted — thank you!');
      }
      setShowForm(false);
      setEditingReview(null);
      setActiveBarber(null);
      setReviewBookingId(null);
      const loadedStats = await reload();
      onStatsChange?.(loadedStats);
      await refreshBarberTargets(); // drop submitted barbers' buttons
      onBarberStatsChange?.();      // refresh barber rating chips above
      return { error: null };
    } catch (err) {
      setSuccessMsg('');
      const raw = String(err?.message || '');
      const duplicate = /duplicate key/i.test(raw)
        || raw.includes('staff_reviews_booking_unique')
        || raw.includes('reviews_booking_id_unique');
      return { error: duplicate ? 'You already reviewed this' : (raw || 'Could not submit the review.') };
    }
  };

  // Handle delete
  const handleDelete = async (reviewId) => {
    try {
      const { error } = await supabase.from('reviews').delete().eq('id', reviewId);
      if (error) throw error;
      const loadedStats = await reload();
      onStatsChange?.(loadedStats);
    } catch (err) {
      setListError(err.message || 'Could not delete the review.');
    }
  };

  return (
    <FadeIn>
      <div className="review-section">
        <h3 style={{ marginBottom: '1.25rem' }}>Reviews</h3>

        {/* Rating summary */}
        <div className="rating-summary">
          <div className="rating-big">
            <Star size={28} fill="var(--accent)" stroke="var(--accent)" />
            <span className="rating-number">{stats.average_rating || '0.0'}</span>
          </div>
          <div className="rating-details">
            <p className="rating-count">
              {stats.total_reviews === 0
                ? 'No reviews yet'
                : `${stats.total_reviews} review${stats.total_reviews !== 1 ? 's' : ''}`}
            </p>
            {stats.total_reviews > 0 && (
              <StarRating rating={Math.round(parseFloat(stats.average_rating))} size={16} />
            )}
          </div>
        </div>

        {/* Success message — the post-submit scroll target */}
        {successMsg && (
          <div id={REVIEW_SUCCESS_ID} className="alert-success" style={{ marginBottom: '1rem' }}>
            <CheckCircle size={15} />
            {successMsg}
          </div>
        )}

        {/* Load/delete errors are surfaced, never silently ignored */}
        {listError && (
          <div className="alert-error" style={{ marginBottom: '1rem' }}>
            <AlertCircle size={15} />
            {listError}
          </div>
        )}

        {/* Review CTAs — shop form and each barber's form scroll to their own target */}
        {!isDemo && user && profile?.role !== 'owner' && (
          (canReview || barberTargets.length > 0) ? (
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
              {canReview && !showForm && !ownReview && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={openWriteForm}
                >
                  <Edit3 size={15} />
                  Review the salon
                </button>
              )}
              {!showForm && barberTargets
                .filter(t => !reviewedStaffIds.includes(t.staffId))
                .map(t => (
                <button
                  key={t.staffId}
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => openBarberReview(t)}
                >
                  <Edit3 size={15} />
                  Review {t.staffName}
                </button>
              ))}
            </div>
          ) : (
            <div className="review-notice" style={{ marginBottom: '1.5rem' }}>
              <Info size={16} />
              <p>
                Only customers with completed bookings can write reviews. 
                Book an appointment to share your experience.
              </p>
            </div>
          )
        )}

        {/* Owner notice */}
        {profile?.role === 'owner' && (
          <div className="review-notice" style={{ marginBottom: '1.5rem' }}>
            <Info size={16} />
            <p>Owners cannot write reviews for salons.</p>
          </div>
        )}

        {/* Demo notice */}
        {isDemo && (
          <div className="review-notice" style={{ marginBottom: '1.5rem' }}>
            <Info size={16} />
            <p>Reviews shown are sample data for demo purposes.</p>
          </div>
        )}

        {/* Write/Edit form — salon and barber variants carry distinct ids */}
        {showForm && !isDemo && (
          <WriteReviewForm
            businessId={businessId}
            formId={activeBarber ? barberReviewId(activeBarber.staffId) : SALON_REVIEW_ID}
            title={activeBarber
              ? `Review ${activeBarber.staffName}`
              : (editingReview ? 'Edit your review' : 'Review the salon')}
            existingReview={editingReview}
            onSubmit={handleSubmit}
            onCancel={() => {
              setShowForm(false);
              setEditingReview(null);
              setActiveBarber(null);
            }}
          />
        )}

        {/* Loading */}
        {loading && (
          <p className="field-hint" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className="loading-dot" style={{ width: 8, height: 8 }} />
            Loading reviews...
          </p>
        )}

        {/* No reviews */}
        {!loading && reviews.length === 0 && (
          <div className="empty-state" style={{ padding: '2rem 1rem' }}>
            <Star size={28} />
            <h3 style={{ fontSize: '1rem' }}>No reviews yet</h3>
            <p style={{ fontSize: '0.9rem' }}>Be the first to review this salon after your appointment.</p>
          </div>
        )}

        {/* Review list */}
        {!loading && reviews.length > 0 && (
          <div className="review-list">
            {reviews.map((review) => (
              <ReviewCard
                key={review.id}
                review={review}
                isOwn={review.customer_id === user?.id && !isDemo}
                onEdit={(r) => {
                  setEditingReview(r);
                  setShowForm(true);
                }}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </div>
    </FadeIn>
  );
}
