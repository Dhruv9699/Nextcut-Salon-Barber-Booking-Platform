// Scrolls a review form into view, focuses its star rating, and flashes a
// short orange glow. Respects prefers-reduced-motion for the scroll itself.

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function scrollToReviewForm(el) {
  if (!el) return;

  el.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  });

  // Restart the glow animation if it is still running.
  el.classList.remove('review-glow');
  void el.offsetWidth; // flush so the class re-add restarts the animation
  el.classList.add('review-glow');
  window.setTimeout(() => el.classList.remove('review-glow'), 1500);

  const star = el.querySelector('.star-btn');
  if (star) {
    star.focus({ preventScroll: true });
  } else {
    el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  }
}

export const SALON_REVIEW_ID  = 'review-salon-form';
export const barberReviewId   = (staffId) => `review-barber-${staffId}`;
export const REVIEW_SUCCESS_ID = 'review-success';
