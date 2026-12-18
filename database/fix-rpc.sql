-- ============================================================================
-- NEXTCUT — fix-rpc.sql
-- Reconciles every supabase.rpc() call in src/ with the database.
-- Safe to run once: DROP IF EXISTS before every CREATE so return-type changes
-- and missing functions are both handled cleanly.
-- ============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Shop review reads
--    Missing on databases that never ran reviews.sql / fix-reviews.sql.
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.get_reviews_for_business(UUID);
CREATE FUNCTION public.get_reviews_for_business(p_business_id UUID)
RETURNS TABLE (
  id                  UUID,
  customer_id         UUID,
  customer_first_name TEXT,
  rating              SMALLINT,
  comment             TEXT,
  created_at          TIMESTAMPTZ,
  is_sample           BOOLEAN
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id, r.customer_id,
         COALESCE(NULLIF(split_part(p.full_name, ' ', 1), ''), 'Customer'),
         r.rating, r.comment, r.created_at, false
  FROM public.reviews r
  JOIN public.profiles p ON p.id = r.customer_id
  WHERE r.business_id = p_business_id
  ORDER BY r.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_reviews_for_business(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_reviews_for_business(UUID) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.get_review_stats(UUID);
CREATE FUNCTION public.get_review_stats(p_business_id UUID)
RETURNS TABLE (average_rating NUMERIC, total_reviews BIGINT)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0), COUNT(*)
  FROM public.reviews r
  WHERE r.business_id = p_business_id;
$$;
REVOKE ALL ON FUNCTION public.get_review_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_review_stats(UUID) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.can_customer_review(UUID, UUID);
CREATE FUNCTION public.can_customer_review(p_business_id UUID, p_customer_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.business_id = p_business_id
      AND b.customer_id = p_customer_id
      AND b.status = 'completed'
      AND NOT EXISTS (SELECT 1 FROM public.reviews r WHERE r.booking_id = b.id)
  );
$$;
REVOKE ALL ON FUNCTION public.can_customer_review(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_customer_review(UUID, UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. get_all_review_stats  — two overloads
--    • No args  → used by Salons.jsx (card rating chips for every shop).
--    • UUID arg → used by SalonPage.jsx (per-barber stats for one shop,
--      reading from staff_reviews).
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.get_all_review_stats();
CREATE FUNCTION public.get_all_review_stats()
RETURNS TABLE (business_id UUID, average_rating NUMERIC, total_reviews BIGINT)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT r.business_id, ROUND(AVG(r.rating)::numeric, 1), COUNT(*)
  FROM public.reviews r
  GROUP BY r.business_id;
$$;
REVOKE ALL ON FUNCTION public.get_all_review_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_all_review_stats() TO anon, authenticated;

DROP FUNCTION IF EXISTS public.get_all_review_stats(UUID);
CREATE FUNCTION public.get_all_review_stats(p_business_id UUID)
RETURNS TABLE (staff_id UUID, average_rating NUMERIC, total_reviews BIGINT)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT r.staff_id, ROUND(AVG(r.rating)::numeric, 1), COUNT(*)
  FROM public.staff_reviews r
  WHERE r.business_id = p_business_id
  GROUP BY r.staff_id;
$$;
REVOKE ALL ON FUNCTION public.get_all_review_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_all_review_stats(UUID) TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. get_staff_review_stats(p_staff_id)
--    Per-barber average + count from staff_reviews — used by barber detail
--    views and StaffCard. Created in team.sql but may be absent on some DBs.
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.get_staff_review_stats(UUID);
CREATE FUNCTION public.get_staff_review_stats(p_staff_id UUID)
RETURNS TABLE (average_rating NUMERIC, total_reviews BIGINT)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0), COUNT(*)
  FROM public.staff_reviews r
  WHERE r.staff_id = p_staff_id;
$$;
REVOKE ALL ON FUNCTION public.get_staff_review_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_review_stats(UUID) TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verify: every function the frontend calls should appear below.
SELECT routine_name
FROM   information_schema.routines
WHERE  routine_schema = 'public'
  AND  routine_name IN (
    'get_reviews_for_business', 'get_review_stats', 'can_customer_review',
    'get_all_review_stats', 'get_staff_review_stats', 'get_staff_for_business',
    'get_staff_reviews', 'get_staff_reviewable_bookings', 'get_reviewable_bookings',
    'get_my_bookings', 'cancel_booking', 'create_booking', 'get_free_slots',
    'owner_get_stats', 'owner_get_bookings', 'owner_set_booking_status'
  )
ORDER  BY routine_name;
