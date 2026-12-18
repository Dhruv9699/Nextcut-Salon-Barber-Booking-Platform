-- ============================================================================
-- NEXTCUT — DAY 5 + 6 MIGRATION
-- Run ONCE in Supabase SQL Editor AFTER day4.sql.
-- Idempotent: safe to re-run.
-- ============================================================================

-- ============================================================================
-- 1. ADD PAYMENT COLUMNS TO BOOKINGS
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bookings'
    AND column_name = 'payment_status'
  ) THEN
    ALTER TABLE public.bookings
      ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'unpaid'
        CHECK (payment_status IN ('unpaid', 'paid', 'refunded'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bookings'
    AND column_name = 'payment_id'
  ) THEN
    ALTER TABLE public.bookings ADD COLUMN payment_id TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bookings'
    AND column_name = 'razorpay_order_id'
  ) THEN
    ALTER TABLE public.bookings ADD COLUMN razorpay_order_id TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bookings'
    AND column_name = 'expires_at'
  ) THEN
    -- unpaid online bookings hold the slot for 10 min; NULL = no expiry
    ALTER TABLE public.bookings ADD COLUMN expires_at TIMESTAMPTZ;
  END IF;
END;
$$;

-- ============================================================================
-- 2. EXPIRY: treat "unpaid + past expires_at" as expired inside every
--    function that checks for active/busy bookings.
--    We update get_busy_slots so expired unpaid bookings no longer block slots.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_busy_slots(
  p_business_id UUID,
  p_date        DATE
)
RETURNS TABLE (slot_start TIMESTAMPTZ, slot_end TIMESTAMPTZ)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.start_at, b.end_at
  FROM   public.bookings b
  WHERE  b.business_id = p_business_id
    AND  b.status <> 'cancelled'
    -- exclude expired unpaid bookings
    AND  NOT (b.payment_status = 'unpaid'
              AND b.expires_at IS NOT NULL
              AND b.expires_at < NOW())
    AND  (b.start_at AT TIME ZONE 'Asia/Kolkata')::date = p_date;
$$;

REVOKE ALL    ON FUNCTION public.get_busy_slots(UUID,DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_busy_slots(UUID,DATE) TO anon;
GRANT EXECUTE ON FUNCTION public.get_busy_slots(UUID,DATE) TO authenticated;

-- ============================================================================
-- 3. UPDATE create_booking TO SUPPORT pay_online
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_booking(
  p_business_id    UUID,
  p_service_id     UUID,
  p_start_at       TIMESTAMPTZ,
  p_payment_method TEXT DEFAULT 'pay_at_salon'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id   UUID;
  v_customer_role TEXT;
  v_duration      INT;
  v_end_at        TIMESTAMPTZ;
  v_now_ist       TIMESTAMPTZ;
  v_start_ist     TIMESTAMPTZ;
  v_start_date    DATE;
  v_start_dow     INT;
  v_start_min     INT;
  v_end_min       INT;
  v_wh_open       INT;
  v_wh_close      INT;
  v_active_count  INT;
  v_expires_at    TIMESTAMPTZ;
  v_booking_id    UUID;
BEGIN
  v_customer_id := auth.uid();
  IF v_customer_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT role INTO v_customer_role FROM public.profiles WHERE id = v_customer_id;
  IF v_customer_role IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Only customer accounts can make bookings';
  END IF;

  IF p_payment_method NOT IN ('pay_at_salon', 'pay_online') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  SELECT duration_minutes INTO v_duration
  FROM   public.services
  WHERE  id = p_service_id AND business_id = p_business_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service not found, inactive or does not belong to this business';
  END IF;

  v_end_at    := p_start_at + (v_duration || ' minutes')::INTERVAL;
  v_now_ist   := NOW() AT TIME ZONE 'Asia/Kolkata';
  v_start_ist := p_start_at AT TIME ZONE 'Asia/Kolkata';

  IF v_start_ist <= v_now_ist THEN
    RAISE EXCEPTION 'Cannot book a slot in the past';
  END IF;
  IF v_start_ist > v_now_ist + INTERVAL '14 days' THEN
    RAISE EXCEPTION 'Cannot book more than 14 days in advance';
  END IF;
  IF EXTRACT(EPOCH FROM p_start_at)::BIGINT % (15*60) <> 0 THEN
    RAISE EXCEPTION 'Start time must be on a 15-minute boundary';
  END IF;

  v_start_date := v_start_ist::DATE;
  v_start_dow  := EXTRACT(DOW FROM v_start_ist)::INT;
  v_start_min  := EXTRACT(HOUR FROM v_start_ist)::INT * 60
                + EXTRACT(MINUTE FROM v_start_ist)::INT;
  v_end_min    := v_start_min + v_duration;

  IF EXISTS (SELECT 1 FROM public.time_off
             WHERE business_id = p_business_id AND date = v_start_date) THEN
    RAISE EXCEPTION 'The salon is closed on that date';
  END IF;

  SELECT EXTRACT(HOUR   FROM open_time)::INT*60 + EXTRACT(MINUTE FROM open_time)::INT,
         EXTRACT(HOUR   FROM close_time)::INT*60 + EXTRACT(MINUTE FROM close_time)::INT
  INTO   v_wh_open, v_wh_close
  FROM   public.working_hours
  WHERE  business_id = p_business_id AND weekday = v_start_dow;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The salon is closed on that day of the week';
  END IF;
  IF v_start_min < v_wh_open OR v_end_min > v_wh_close THEN
    RAISE EXCEPTION 'The booking falls outside the salon''s working hours';
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM   public.bookings
  WHERE  customer_id = v_customer_id
    AND  status IN ('pending','confirmed')
    AND  start_at > NOW()
    AND  NOT (payment_status = 'unpaid' AND expires_at IS NOT NULL AND expires_at < NOW());
  IF v_active_count >= 5 THEN
    RAISE EXCEPTION 'You already have 5 upcoming bookings. Cancel one first.';
  END IF;

  -- online bookings expire in 10 min if not paid
  v_expires_at := CASE p_payment_method
                    WHEN 'pay_online' THEN NOW() + INTERVAL '10 minutes'
                    ELSE NULL
                  END;

  BEGIN
    INSERT INTO public.bookings (
      business_id, service_id, customer_id,
      start_at, end_at, status, payment_method,
      payment_status, expires_at
    ) VALUES (
      p_business_id, p_service_id, v_customer_id,
      p_start_at, v_end_at, 'pending', p_payment_method,
      'unpaid', v_expires_at
    )
    RETURNING id INTO v_booking_id;
  EXCEPTION WHEN exclusion_violation THEN
    RAISE EXCEPTION 'That slot was just taken';
  END;

  RETURN v_booking_id;
END;
$$;

REVOKE ALL    ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT) TO authenticated;

-- ============================================================================
-- 4. mark_booking_paid  (called by verify-payment Edge Function)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.mark_booking_paid(
  p_booking_id       UUID,
  p_razorpay_payment_id TEXT,
  p_razorpay_order_id   TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.bookings
  SET payment_status    = 'paid',
      payment_id        = p_razorpay_payment_id,
      razorpay_order_id = p_razorpay_order_id,
      expires_at        = NULL,   -- slot is now firmly held
      updated_at        = NOW()
  WHERE id = p_booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found';
  END IF;
END;
$$;

-- Only the service_role (Edge Function) calls this — no anon/authenticated grant
REVOKE ALL ON FUNCTION public.mark_booking_paid(UUID,TEXT,TEXT) FROM PUBLIC;

-- ============================================================================
-- 5. get_my_bookings — add payment columns to result
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_my_bookings()
RETURNS TABLE (
  id               UUID,
  status           TEXT,
  start_at         TIMESTAMPTZ,
  end_at           TIMESTAMPTZ,
  payment_method   TEXT,
  payment_status   TEXT,
  payment_id       TEXT,
  created_at       TIMESTAMPTZ,
  salon_name       TEXT,
  salon_address    TEXT,
  salon_city       TEXT,
  photo_url        TEXT,
  service_name     TEXT,
  service_duration INT,
  service_price    NUMERIC,
  business_id      UUID
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT bk.id, bk.status, bk.start_at, bk.end_at,
         bk.payment_method, bk.payment_status, bk.payment_id,
         bk.created_at,
         biz.name, biz.address, biz.city, biz.photo_url,
         svc.name, svc.duration_minutes, svc.price,
         bk.business_id
  FROM   public.bookings bk
  JOIN   public.businesses biz ON biz.id = bk.business_id
  JOIN   public.services   svc ON svc.id = bk.service_id
  WHERE  bk.customer_id = auth.uid()
  ORDER  BY bk.start_at DESC;
$$;

REVOKE ALL    ON FUNCTION public.get_my_bookings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_bookings() TO authenticated;

-- ============================================================================
-- 6. OWNER FUNCTIONS
-- ============================================================================

-- 6a. owner_get_bookings
CREATE OR REPLACE FUNCTION public.owner_get_bookings(
  p_from   TIMESTAMPTZ DEFAULT NULL,
  p_to     TIMESTAMPTZ DEFAULT NULL,
  p_status TEXT        DEFAULT NULL
)
RETURNS TABLE (
  id               UUID,
  status           TEXT,
  start_at         TIMESTAMPTZ,
  end_at           TIMESTAMPTZ,
  payment_method   TEXT,
  payment_status   TEXT,
  created_at       TIMESTAMPTZ,
  service_name     TEXT,
  service_duration INT,
  service_price    NUMERIC,
  customer_name    TEXT,   -- first name + last initial only, e.g. "Rahul M."
  business_id      UUID,
  business_name    TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    bk.id, bk.status, bk.start_at, bk.end_at,
    bk.payment_method, bk.payment_status, bk.created_at,
    svc.name AS service_name,
    svc.duration_minutes AS service_duration,
    svc.price AS service_price,
    -- expose first name + last initial only, never full name or email
    CASE
      WHEN p.full_name ~ '\s' THEN
        split_part(p.full_name,' ',1)
        || ' ' || left(split_part(p.full_name,' ',2),1) || '.'
      ELSE p.full_name
    END AS customer_name,
    biz.id   AS business_id,
    biz.name AS business_name
  FROM   public.bookings bk
  JOIN   public.businesses biz ON biz.id = bk.business_id
  JOIN   public.services   svc ON svc.id = bk.service_id
  JOIN   public.profiles   p   ON p.id   = bk.customer_id
  WHERE  biz.owner_id = auth.uid()
    -- expire inline
    AND  NOT (bk.payment_status = 'unpaid'
              AND bk.expires_at IS NOT NULL
              AND bk.expires_at < NOW())
    AND  (p_from   IS NULL OR bk.start_at >= p_from)
    AND  (p_to     IS NULL OR bk.start_at <= p_to)
    AND  (p_status IS NULL OR bk.status   = p_status)
  ORDER  BY bk.start_at ASC;
$$;

REVOKE ALL    ON FUNCTION public.owner_get_bookings(TIMESTAMPTZ,TIMESTAMPTZ,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_get_bookings(TIMESTAMPTZ,TIMESTAMPTZ,TEXT) TO authenticated;

-- 6b. owner_set_booking_status
CREATE OR REPLACE FUNCTION public.owner_set_booking_status(
  p_booking_id UUID,
  p_status     TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found or you do not own this business';
  END IF;

  -- final states
  IF v_cur IN ('cancelled','completed') THEN
    RAISE EXCEPTION 'Booking is already % and cannot be changed', v_cur;
  END IF;

  -- allowed transitions
  IF p_status = 'confirmed' AND v_cur <> 'pending' THEN
    RAISE EXCEPTION 'Only pending bookings can be confirmed';
  END IF;
  IF p_status = 'cancelled' AND v_cur NOT IN ('pending','confirmed') THEN
    RAISE EXCEPTION 'Only pending or confirmed bookings can be cancelled';
  END IF;
  IF p_status = 'completed' THEN
    IF v_cur <> 'confirmed' THEN
      RAISE EXCEPTION 'Only confirmed bookings can be marked completed';
    END IF;
    IF v_start_at > NOW() THEN
      RAISE EXCEPTION 'Cannot mark a booking completed before its start time';
    END IF;
  END IF;
  IF p_status NOT IN ('confirmed','cancelled','completed') THEN
    RAISE EXCEPTION 'Invalid target status: %', p_status;
  END IF;

  UPDATE public.bookings
  SET    status = p_status, updated_at = NOW()
  WHERE  id = p_booking_id;
END;
$$;

REVOKE ALL    ON FUNCTION public.owner_set_booking_status(UUID,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_set_booking_status(UUID,TEXT) TO authenticated;

-- ============================================================================
-- 7. REVIEWS — wire booking_id properly
--    can_customer_review: customer has a *completed* booking with no review yet
-- ============================================================================

CREATE OR REPLACE FUNCTION public.can_customer_review(
  p_business_id UUID,
  p_customer_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE  b.business_id = p_business_id
      AND  b.customer_id = p_customer_id
      AND  b.status      = 'completed'
      AND  NOT EXISTS (
        SELECT 1 FROM public.reviews r WHERE r.booking_id = b.id
      )
  );
$$;

REVOKE ALL    ON FUNCTION public.can_customer_review(UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_customer_review(UUID,UUID) TO authenticated;

-- get_reviewable_bookings: returns completed bookings the customer can review
CREATE OR REPLACE FUNCTION public.get_reviewable_bookings(
  p_business_id UUID
)
RETURNS TABLE (booking_id UUID, completed_at TIMESTAMPTZ, service_name TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.id, b.updated_at, svc.name
  FROM   public.bookings b
  JOIN   public.services svc ON svc.id = b.service_id
  WHERE  b.business_id = p_business_id
    AND  b.customer_id = auth.uid()
    AND  b.status      = 'completed'
    AND  NOT EXISTS (SELECT 1 FROM public.reviews r WHERE r.booking_id = b.id)
  ORDER  BY b.updated_at DESC;
$$;

REVOKE ALL    ON FUNCTION public.get_reviewable_bookings(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_reviewable_bookings(UUID) TO authenticated;

-- ============================================================================
-- 8. OWNER BOOKING STATS (for OverviewTab)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.owner_get_stats()
RETURNS TABLE (
  today_count     BIGINT,
  upcoming_count  BIGINT,
  completed_month BIGINT,
  revenue_month   NUMERIC
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH biz AS (
    SELECT id FROM public.businesses WHERE owner_id = auth.uid()
  ),
  now_ist AS (
    SELECT NOW() AT TIME ZONE 'Asia/Kolkata' AS t
  )
  SELECT
    COUNT(*) FILTER (
      WHERE bk.status IN ('pending','confirmed')
        AND (bk.start_at AT TIME ZONE 'Asia/Kolkata')::date
            = (SELECT t FROM now_ist)::date
    ) AS today_count,
    COUNT(*) FILTER (
      WHERE bk.status IN ('pending','confirmed')
        AND bk.start_at > NOW()
    ) AS upcoming_count,
    COUNT(*) FILTER (
      WHERE bk.status = 'completed'
        AND date_trunc('month', bk.start_at AT TIME ZONE 'Asia/Kolkata')
            = date_trunc('month', (SELECT t FROM now_ist))
    ) AS completed_month,
    COALESCE(SUM(svc.price) FILTER (
      WHERE bk.status = 'completed'
        AND date_trunc('month', bk.start_at AT TIME ZONE 'Asia/Kolkata')
            = date_trunc('month', (SELECT t FROM now_ist))
    ), 0) AS revenue_month
  FROM   public.bookings bk
  JOIN   public.services  svc ON svc.id = bk.service_id
  WHERE  bk.business_id IN (SELECT id FROM biz);
$$;

REVOKE ALL    ON FUNCTION public.owner_get_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_get_stats() TO authenticated;

-- ============================================================================
-- 9. INDEX for expiry queries
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_bookings_expires_at
  ON public.bookings (expires_at)
  WHERE expires_at IS NOT NULL;

-- ============================================================================
-- Verify
-- ============================================================================
SELECT routine_name, security_type
FROM   information_schema.routines
WHERE  routine_schema = 'public'
  AND  routine_name IN (
    'get_busy_slots','create_booking','cancel_booking',
    'get_my_bookings','owner_get_bookings','owner_set_booking_status',
    'owner_get_stats','can_customer_review','get_reviewable_bookings',
    'mark_booking_paid'
  )
ORDER  BY routine_name;
