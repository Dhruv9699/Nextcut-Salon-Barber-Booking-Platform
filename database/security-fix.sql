-- ============================================================================
-- NEXTCUT — security-fix.sql
-- Security hardening: search_path, REVOKE from PUBLIC, customer_id removal.
-- Safe to run once, in one transaction, with DROP FUNCTION IF EXISTS before
-- any return type change, ending with NOTIFY pgrst, 'reload schema';
-- ============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Remove customer_id from public review results (privacy)
--    The UI uses customer_first_name only and matches via auth.uid() for edits.
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.get_reviews_for_business(UUID);
CREATE FUNCTION public.get_reviews_for_business(p_business_id UUID)
RETURNS TABLE (
  id                  UUID,
  customer_first_name TEXT,
  rating              SMALLINT,
  comment             TEXT,
  created_at          TIMESTAMPTZ,
  is_sample           BOOLEAN
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id,
         COALESCE(NULLIF(split_part(p.full_name, ' ', 1), ''), 'Customer'),
         r.rating, r.comment, r.created_at, false
  FROM public.reviews r
  JOIN public.profiles p ON p.id = r.customer_id
  WHERE r.business_id = p_business_id
  ORDER BY r.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_reviews_for_business(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_reviews_for_business(UUID) TO anon, authenticated;

-- Staff reviews: also remove customer_id
DROP FUNCTION IF EXISTS public.get_staff_reviews(UUID);
CREATE FUNCTION public.get_staff_reviews(p_staff_id UUID)
RETURNS TABLE (id UUID, customer_first_name TEXT, rating SMALLINT, comment TEXT,
               created_at TIMESTAMPTZ, is_sample BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id,
         COALESCE(NULLIF(split_part(p.full_name, ' ', 1), ''), 'Customer'),
         r.rating, r.comment, r.created_at, false
  FROM public.staff_reviews r
  JOIN public.profiles p ON p.id = r.customer_id
  WHERE r.staff_id = p_staff_id
  ORDER BY r.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_staff_reviews(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_reviews(UUID) TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Ensure all SECURITY DEFINER functions have fixed search_path
--    (Most already do, but this guarantees it.)
-- ─────────────────────────────────────────────────────────────────────────────

-- Helper function: must have SET search_path
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'role', 'customer')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Reviews trigger function
CREATE OR REPLACE FUNCTION public.reviews_check_booking()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_status  TEXT;
  v_cust    UUID;
  v_biz     UUID;
BEGIN
  SELECT status, customer_id, business_id
  INTO   v_status, v_cust, v_biz
  FROM   public.bookings
  WHERE  id = NEW.booking_id;

  IF v_status IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF v_status <> 'completed' THEN RAISE EXCEPTION 'Only completed bookings can be reviewed'; END IF;
  IF v_cust IS DISTINCT FROM NEW.customer_id THEN RAISE EXCEPTION 'You can only review your own booking'; END IF;
  IF v_biz IS DISTINCT FROM NEW.business_id THEN RAISE EXCEPTION 'Review business does not match the booking'; END IF;
  RETURN NEW;
END;
$$;

-- Staff reviews trigger function
CREATE OR REPLACE FUNCTION public.staff_reviews_check_booking()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status TEXT; v_cust UUID; v_biz UUID; v_staff UUID;
BEGIN
  SELECT b.status, b.customer_id, b.business_id, b.staff_id
  INTO   v_status, v_cust, v_biz, v_staff
  FROM   public.bookings b WHERE b.id = NEW.booking_id;

  IF v_status IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF v_status <> 'completed' THEN RAISE EXCEPTION 'Only completed bookings can be reviewed'; END IF;
  IF v_cust IS DISTINCT FROM NEW.customer_id THEN RAISE EXCEPTION 'You can only review your own booking'; END IF;
  IF v_biz IS DISTINCT FROM NEW.business_id OR v_staff IS DISTINCT FROM NEW.staff_id THEN
    RAISE EXCEPTION 'Review barber/business does not match the booking'; END IF;
  RETURN NEW;
END;
$$;

-- Staff keep-one-active trigger
CREATE OR REPLACE FUNCTION public.staff_keep_one_active()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_others INT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NOT (OLD.active AND (NOT NEW.active OR NEW.business_id <> OLD.business_id)) THEN
      RETURN NEW;
    END IF;
  ELSE
    IF NOT OLD.active THEN RETURN OLD; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = OLD.business_id) THEN
      RETURN OLD;
    END IF;
  END IF;

  SELECT count(*) INTO v_others
  FROM   public.staff
  WHERE  business_id = OLD.business_id AND active AND id <> OLD.id;

  IF v_others = 0 THEN
    RAISE EXCEPTION 'A business must keep at least one active barber';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- Updated_at trigger (not security definer, but add search_path for consistency)
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. REVOKE EXECUTE from PUBLIC on any remaining functions that should be restricted
--    and ensure correct grants.
-- ─────────────────────────────────────────────────────────────────────────────

-- Public read functions (anon + authenticated)
-- get_reviews_for_business, get_review_stats, get_all_review_stats, get_staff_review_stats,
-- get_staff_reviews, get_staff_for_business, get_free_slots, get_busy_slots,
-- business_accepts_upi

-- Already done above for reviews. Ensure others:

-- get_review_stats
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

-- get_all_review_stats (no args - shop ratings)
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

-- get_all_review_stats (UUID arg - barber ratings)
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

-- get_staff_review_stats
DROP FUNCTION IF EXISTS public.get_staff_review_stats(UUID);
CREATE FUNCTION public.get_staff_review_stats(p_staff_id UUID)
RETURNS TABLE (average_rating NUMERIC, total_reviews BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0), COUNT(*)
  FROM public.staff_reviews r
  WHERE r.staff_id = p_staff_id;
$$;
REVOKE ALL ON FUNCTION public.get_staff_review_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_review_stats(UUID) TO anon, authenticated;

-- get_staff_for_business
DROP FUNCTION IF EXISTS public.get_staff_for_business(UUID);
CREATE FUNCTION public.get_staff_for_business(p_business_id UUID)
RETURNS TABLE (id UUID, name TEXT, speciality TEXT, bio TEXT, photo_url TEXT,
               service_ids UUID[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT st.id, st.name, st.speciality, st.bio, st.photo_url,
         COALESCE(ARRAY_AGG(ss.service_id) FILTER (WHERE ss.service_id IS NOT NULL), '{}')
  FROM   public.staff st
  LEFT JOIN public.staff_services ss ON ss.staff_id = st.id
  WHERE  st.business_id = p_business_id AND st.active
  GROUP  BY st.id, st.name, st.speciality, st.bio, st.photo_url
  ORDER  BY st.created_at;
$$;
REVOKE ALL ON FUNCTION public.get_staff_for_business(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_for_business(UUID) TO anon, authenticated;

-- get_free_slots
DROP FUNCTION IF EXISTS public.get_free_slots(UUID,UUID,DATE,UUID);
CREATE OR REPLACE FUNCTION public.get_free_slots(
  p_business_id UUID,
  p_service_id  UUID,
  p_date        DATE,
  p_staff_id    UUID DEFAULT NULL
)
RETURNS TABLE (slot_minute INT, free_count INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH svc AS (
    SELECT s.duration_minutes AS dur
    FROM   public.services s
    WHERE  s.id = p_service_id AND s.business_id = p_business_id AND s.is_active
  ),
  wh AS (
    SELECT
      (EXTRACT(HOUR FROM w.open_time)::INT  * 60 + EXTRACT(MINUTE FROM w.open_time)::INT)  AS open_min,
      (EXTRACT(HOUR FROM w.close_time)::INT * 60 + EXTRACT(MINUTE FROM w.close_time)::INT) AS close_min
    FROM   public.working_hours w
    WHERE  w.business_id = p_business_id
      AND  w.weekday = EXTRACT(DOW FROM p_date)::INT
  ),
  pool AS (
    SELECT st.id
    FROM   public.staff st
    JOIN   public.staff_services ss ON ss.staff_id = st.id AND ss.service_id = p_service_id
    WHERE  st.business_id = p_business_id
      AND  st.active
      AND  NOT EXISTS (SELECT 1 FROM public.staff_time_off t
                       WHERE t.staff_id = st.id AND t.date = p_date)
      AND  (p_staff_id IS NULL OR st.id = p_staff_id)
  ),
  mins AS (
    SELECT g AS slot_minute
    FROM   wh, svc,
           generate_series(ceil(wh.open_min / 15.0)::INT * 15,
                           wh.close_min - svc.dur,
                           15) AS g
  )
  SELECT m.slot_minute,
         (SELECT COUNT(*)
          FROM   pool p
          WHERE  NOT EXISTS (
                   SELECT 1 FROM public.bookings b
                   WHERE  b.staff_id = p.id
                     AND  b.status <> 'cancelled'
                     AND  NOT (b.payment_status = 'unpaid'
                               AND b.expires_at IS NOT NULL
                               AND b.expires_at < now())
                     AND  tstzrange(b.start_at, b.end_at) &&
                          tstzrange(
                            (p_date::timestamp + make_interval(mins => m.slot_minute))
                              AT TIME ZONE 'Asia/Kolkata',
                            (p_date::timestamp + make_interval(mins => m.slot_minute + (SELECT dur FROM svc)))
                              AT TIME ZONE 'Asia/Kolkata')
                 ))::INT AS free_count
  FROM   mins m
  WHERE  NOT EXISTS (SELECT 1 FROM public.time_off t
                     WHERE t.business_id = p_business_id AND t.date = p_date)
    AND  (p_date::timestamp + make_interval(mins => m.slot_minute))
           AT TIME ZONE 'Asia/Kolkata' > now()
  ORDER  BY m.slot_minute;
$$;
REVOKE ALL ON FUNCTION public.get_free_slots(UUID,UUID,DATE,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_free_slots(UUID,UUID,DATE,UUID) TO anon, authenticated;

-- get_busy_slots
DROP FUNCTION IF EXISTS public.get_busy_slots(UUID, DATE);
CREATE OR REPLACE FUNCTION public.get_busy_slots(
  p_business_id UUID,
  p_date        DATE
)
RETURNS TABLE (slot_start TIMESTAMPTZ, slot_end TIMESTAMPTZ)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT b.start_at, b.end_at
  FROM   public.bookings b
  WHERE  b.business_id = p_business_id
    AND  b.status <> 'cancelled'
    AND  NOT (b.payment_status = 'unpaid'
              AND b.expires_at IS NOT NULL
              AND b.expires_at < now())
    AND  (b.start_at AT TIME ZONE 'Asia/Kolkata')::date = p_date;
$$;
REVOKE ALL ON FUNCTION public.get_busy_slots(UUID, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_busy_slots(UUID, DATE) TO anon, authenticated;

-- business_accepts_upi
DROP FUNCTION IF EXISTS public.business_accepts_upi(UUID);
CREATE FUNCTION public.business_accepts_upi(p_business_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.business_payment
    WHERE business_id = p_business_id
  );
$$;
REVOKE ALL ON FUNCTION public.business_accepts_upi(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.business_accepts_upi(UUID) TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Authenticated-only functions (no anon)
-- ─────────────────────────────────────────────────────────────────────────────

-- can_customer_review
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

-- get_reviewable_bookings
DROP FUNCTION IF EXISTS public.get_reviewable_bookings(UUID);
CREATE FUNCTION public.get_reviewable_bookings(p_business_id UUID)
RETURNS TABLE (booking_id UUID, completed_at TIMESTAMPTZ, service_name TEXT)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT b.id, b.updated_at, svc.name
  FROM   public.bookings b
  JOIN   public.services svc ON svc.id = b.service_id
  WHERE  b.business_id = p_business_id
    AND  b.customer_id = auth.uid()
    AND  b.status = 'completed'
    AND  NOT EXISTS (SELECT 1 FROM public.reviews r WHERE r.booking_id = b.id)
  ORDER BY b.updated_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_reviewable_bookings(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_reviewable_bookings(UUID) TO authenticated;

-- get_staff_reviewable_bookings
DROP FUNCTION IF EXISTS public.get_staff_reviewable_bookings(UUID);
CREATE FUNCTION public.get_staff_reviewable_bookings(p_business_id UUID)
RETURNS TABLE (booking_id UUID, staff_id UUID, staff_name TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.id, st.id, st.name
  FROM   public.bookings b
  JOIN   public.staff st ON st.id = b.staff_id
  WHERE  b.business_id = p_business_id
    AND  b.customer_id = auth.uid()
    AND  b.status = 'completed'
    AND  NOT EXISTS (SELECT 1 FROM public.staff_reviews r WHERE r.booking_id = b.id)
  ORDER  BY b.updated_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_staff_reviewable_bookings(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_reviewable_bookings(UUID) TO authenticated;

-- get_my_bookings (already defined in team.sql, ensure revoke/grant)
-- No need to recreate - already has correct security in team.sql

-- cancel_booking
DROP FUNCTION IF EXISTS public.cancel_booking(UUID);
CREATE OR REPLACE FUNCTION public.cancel_booking(p_booking_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_customer_id UUID;
  v_start_at    TIMESTAMPTZ;
  v_status      TEXT;
BEGIN
  v_customer_id := auth.uid();
  IF v_customer_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT start_at, status INTO v_start_at, v_status
  FROM   public.bookings
  WHERE  id = p_booking_id AND customer_id = v_customer_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found or does not belong to you'; END IF;
  IF v_status NOT IN ('pending', 'confirmed') THEN
    RAISE EXCEPTION 'Only pending or confirmed bookings can be cancelled';
  END IF;
  IF v_start_at <= now() + INTERVAL '2 hours' THEN
    RAISE EXCEPTION 'Bookings can only be cancelled at least 2 hours before the start time';
  END IF;

  UPDATE public.bookings SET status = 'cancelled', updated_at = now() WHERE id = p_booking_id;
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_booking(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_booking(UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Owner-only functions (authenticated, but verify owner inside)
-- ─────────────────────────────────────────────────────────────────────────────

-- owner_get_stats
DROP FUNCTION IF EXISTS public.owner_get_stats();
CREATE FUNCTION public.owner_get_stats()
RETURNS TABLE (
  today_count     BIGINT,
  upcoming_count  BIGINT,
  completed_month BIGINT,
  revenue_month   NUMERIC
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH biz AS (
    SELECT id FROM public.businesses WHERE owner_id = auth.uid()
  ),
  now_ist AS (
    SELECT now() AT TIME ZONE 'Asia/Kolkata' AS t
  )
  SELECT
    COUNT(*) FILTER (
      WHERE bk.status IN ('pending','confirmed')
        AND (bk.start_at AT TIME ZONE 'Asia/Kolkata')::date = (SELECT t FROM now_ist)::date
    ),
    COUNT(*) FILTER (
      WHERE bk.status IN ('pending','confirmed') AND bk.start_at > now()
    ),
    COUNT(*) FILTER (
      WHERE bk.status = 'completed'
        AND date_trunc('month', bk.start_at AT TIME ZONE 'Asia/Kolkata')
            = date_trunc('month', (SELECT t FROM now_ist))
    ),
    COALESCE(SUM(svc.price) FILTER (
      WHERE bk.status = 'completed'
        AND date_trunc('month', bk.start_at AT TIME ZONE 'Asia/Kolkata')
            = date_trunc('month', (SELECT t FROM now_ist))
    ), 0)
  FROM   public.bookings bk
  JOIN   public.services svc ON svc.id = bk.service_id
  WHERE  bk.business_id IN (SELECT id FROM biz);
$$;
REVOKE ALL ON FUNCTION public.owner_get_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_get_stats() TO authenticated;

-- owner_set_booking_status
DROP FUNCTION IF EXISTS public.owner_set_booking_status(UUID, TEXT);
CREATE OR REPLACE FUNCTION public.owner_set_booking_status(p_booking_id UUID, p_status TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner_id  UUID;
  v_cur       TEXT;
  v_start_at  TIMESTAMPTZ;
BEGIN
  v_owner_id := auth.uid();
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT bk.status, bk.start_at INTO v_cur, v_start_at
  FROM   public.bookings bk
  JOIN   public.businesses biz ON biz.id = bk.business_id
  WHERE  bk.id = p_booking_id AND biz.owner_id = v_owner_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found or you do not own this business'; END IF;
  IF v_cur IN ('cancelled','completed') THEN
    RAISE EXCEPTION 'Booking is already % and cannot be changed', v_cur;
  END IF;
  IF p_status = 'confirmed' AND v_cur <> 'pending' THEN
    RAISE EXCEPTION 'Only pending bookings can be confirmed';
  END IF;
  IF p_status = 'cancelled' AND v_cur NOT IN ('pending','confirmed') THEN
    RAISE EXCEPTION 'Only pending or confirmed bookings can be cancelled';
  END IF;
  IF p_status = 'completed' THEN
    IF v_cur <> 'confirmed' THEN RAISE EXCEPTION 'Only confirmed bookings can be marked completed'; END IF;
    IF v_start_at > now() THEN RAISE EXCEPTION 'Cannot mark a booking completed before its start time'; END IF;
  END IF;
  IF p_status NOT IN ('confirmed','cancelled','completed') THEN
    RAISE EXCEPTION 'Invalid target status: %', p_status;
  END IF;

  UPDATE public.bookings SET status = p_status, updated_at = now() WHERE id = p_booking_id;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_set_booking_status(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_set_booking_status(UUID, TEXT) TO authenticated;

-- owner_get_bookings is already correctly defined in team.sql
-- owner_set_payment_status is already correctly defined in upi.sql
-- create_booking is already correctly defined in upi.sql
-- get_payment_details is already correctly defined in upi.sql
-- customer_mark_payment_sent is already correctly defined in upi.sql

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Ensure RLS is enabled on all tables
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_payment ENABLE ROW LEVEL SECURITY;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ─────────────────────────────────────────────────────────────────────────────
-- Verify: all functions should have SET search_path = public
-- ─────────────────────────────────────────────────────────────────────────────
SELECT routine_name
FROM   information_schema.routines
WHERE  routine_schema = 'public'
  AND  routine_type = 'FUNCTION'
  AND  security_type = 'DEFINER'
  AND  (routine_definition NOT ILIKE '%SET search_path%' OR routine_definition IS NULL)
ORDER BY routine_name;
