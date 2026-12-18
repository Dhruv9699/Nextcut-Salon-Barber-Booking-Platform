-- ============================================================================
-- NEXTCUT — upi.sql  (UPI QR payment)
-- Run ONCE after day56.sql / fix-rpc.sql / team.sql.
-- Everything is in one transaction; a failure rolls back completely.
-- ============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. business_payment table
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.business_payment (
  business_id UUID PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  upi_id      TEXT NOT NULL
    CHECK (upi_id ~ '^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$'),
  upi_name    TEXT NOT NULL
    CHECK (char_length(upi_name) BETWEEN 1 AND 60),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS: only the owner of that business can read or write.
ALTER TABLE public.business_payment ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bpay_owner_all" ON public.business_payment;
CREATE POLICY "bpay_owner_all"
  ON public.business_payment FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_id AND b.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_id AND b.owner_id = auth.uid()
    )
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. bookings: widen payment_method / payment_status, add paid_at
-- ─────────────────────────────────────────────────────────────────────────────

-- payment_method: allow 'upi' alongside existing values
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_payment_method_check'
  ) THEN
    ALTER TABLE public.bookings DROP CONSTRAINT bookings_payment_method_check;
  END IF;
END $$;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_payment_method_check
  CHECK (payment_method IN ('pay_at_salon', 'pay_online', 'upi'));

-- payment_status: allow 'verifying' alongside existing values
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_payment_status_check'
  ) THEN
    ALTER TABLE public.bookings DROP CONSTRAINT bookings_payment_status_check;
  END IF;
END $$;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_payment_status_check
  CHECK (payment_status IN ('unpaid', 'verifying', 'paid', 'refunded'));

-- paid_at column
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. business_accepts_upi — anonymous + authenticated callable
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.business_accepts_upi(UUID);
CREATE FUNCTION public.business_accepts_upi(p_business_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.business_payment
    WHERE business_id = p_business_id
  );
$$;
REVOKE ALL  ON FUNCTION public.business_accepts_upi(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.business_accepts_upi(UUID) TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. create_booking — replace previous version, now accepts 'upi'
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.create_booking(
  p_business_id    UUID,
  p_service_id     UUID,
  p_start_at       TIMESTAMPTZ,
  p_payment_method TEXT DEFAULT 'pay_at_salon',
  p_staff_id       UUID DEFAULT NULL
)
RETURNS TABLE (id UUID, staff_name TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_customer_id  UUID;
  v_customer_role TEXT;
  v_duration     INT;
  v_end_at       TIMESTAMPTZ;
  v_now_ist      TIMESTAMPTZ;
  v_start_ist    TIMESTAMPTZ;
  v_start_date   DATE;
  v_start_dow    INT;
  v_start_min    INT;
  v_end_min      INT;
  v_wh_open      INT;
  v_wh_close     INT;
  v_active_count INT;
  v_expires_at   TIMESTAMPTZ;
  v_booking_id   UUID;
  v_staff        RECORD;
BEGIN
  -- expire stale unpaid holds
  UPDATE public.bookings
  SET status = 'cancelled', updated_at = now()
  WHERE payment_status = 'unpaid'
    AND expires_at IS NOT NULL AND expires_at < now()
    AND status = 'pending';

  v_customer_id := auth.uid();
  IF v_customer_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT role INTO v_customer_role FROM public.profiles WHERE id = v_customer_id;
  IF v_customer_role IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Only customer accounts can make bookings';
  END IF;

  IF p_payment_method NOT IN ('pay_at_salon', 'upi') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  IF p_payment_method = 'upi' AND NOT EXISTS (
    SELECT 1 FROM public.business_payment WHERE business_id = p_business_id
  ) THEN
    RAISE EXCEPTION 'This salon does not accept UPI payments yet';
  END IF;

  SELECT duration_minutes INTO v_duration
  FROM public.services
  WHERE id = p_service_id AND business_id = p_business_id AND is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service not found, inactive or does not belong to this business';
  END IF;

  v_end_at    := p_start_at + (v_duration || ' minutes')::INTERVAL;
  v_now_ist   := now() AT TIME ZONE 'Asia/Kolkata';
  v_start_ist := p_start_at AT TIME ZONE 'Asia/Kolkata';

  IF v_start_ist <= v_now_ist THEN RAISE EXCEPTION 'Cannot book a slot in the past'; END IF;
  IF v_start_ist > v_now_ist + INTERVAL '14 days' THEN
    RAISE EXCEPTION 'Cannot book more than 14 days in advance'; END IF;
  IF EXTRACT(EPOCH FROM p_start_at)::BIGINT % (15*60) <> 0 THEN
    RAISE EXCEPTION 'Start time must be on a 15-minute boundary'; END IF;

  v_start_date := v_start_ist::DATE;
  v_start_dow  := EXTRACT(DOW FROM v_start_ist)::INT;
  v_start_min  := EXTRACT(HOUR FROM v_start_ist)::INT*60 + EXTRACT(MINUTE FROM v_start_ist)::INT;
  v_end_min    := v_start_min + v_duration;

  IF EXISTS (SELECT 1 FROM public.time_off
             WHERE business_id = p_business_id AND date = v_start_date) THEN
    RAISE EXCEPTION 'The salon is closed on that date'; END IF;

  SELECT EXTRACT(HOUR FROM open_time)::INT*60 + EXTRACT(MINUTE FROM open_time)::INT,
         EXTRACT(HOUR FROM close_time)::INT*60 + EXTRACT(MINUTE FROM close_time)::INT
  INTO v_wh_open, v_wh_close
  FROM public.working_hours
  WHERE business_id = p_business_id AND weekday = v_start_dow;
  IF NOT FOUND THEN RAISE EXCEPTION 'The salon is closed on that day of the week'; END IF;
  IF v_start_min < v_wh_open OR v_end_min > v_wh_close THEN
    RAISE EXCEPTION 'The booking falls outside the salon''s working hours'; END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.bookings
  WHERE customer_id = v_customer_id
    AND status IN ('pending','confirmed') AND start_at > now()
    AND NOT (payment_status = 'unpaid' AND expires_at IS NOT NULL AND expires_at < now());
  IF v_active_count >= 5 THEN
    RAISE EXCEPTION 'You already have 5 upcoming bookings. Cancel one first.'; END IF;

  -- UPI: hold for 15 minutes; pay_at_salon: no expiry
  v_expires_at := CASE p_payment_method
    WHEN 'upi' THEN now() + INTERVAL '15 minutes'
    ELSE NULL
  END;

  IF p_staff_id IS NOT NULL THEN
    SELECT st.id, st.name INTO v_staff
    FROM public.staff st
    JOIN public.staff_services ss ON ss.staff_id = st.id
    WHERE st.id = p_staff_id AND st.business_id = p_business_id AND st.active
      AND ss.service_id = p_service_id
      AND NOT EXISTS (SELECT 1 FROM public.staff_time_off t
                      WHERE t.staff_id = st.id AND t.date = v_start_date)
      AND NOT EXISTS (SELECT 1 FROM public.bookings b
                      WHERE b.staff_id = st.id AND b.status <> 'cancelled'
                        AND NOT (b.payment_status='unpaid' AND b.expires_at IS NOT NULL
                                 AND b.expires_at < now())
                        AND tstzrange(b.start_at,b.end_at) && tstzrange(p_start_at,v_end_at));
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That barber is not available for this service at that time'; END IF;
  END IF;

  <<assign>>
  BEGIN
    IF v_staff.id IS NOT NULL THEN
      BEGIN
        INSERT INTO public.bookings (
          business_id, service_id, customer_id, staff_id,
          start_at, end_at, status, payment_method, payment_status, expires_at
        ) VALUES (
          p_business_id, p_service_id, v_customer_id, v_staff.id,
          p_start_at, v_end_at, 'pending', p_payment_method, 'unpaid', v_expires_at
        ) RETURNING id INTO v_booking_id;
        RETURN QUERY SELECT v_booking_id, v_staff.name;
        RETURN;
      EXCEPTION WHEN exclusion_violation THEN
        RAISE EXCEPTION 'That slot was just taken';
      END;
    END IF;

    FOR v_staff IN
      SELECT st.id, st.name
      FROM public.staff st
      JOIN public.staff_services ss ON ss.staff_id = st.id
      WHERE st.business_id = p_business_id AND st.active AND ss.service_id = p_service_id
        AND NOT EXISTS (SELECT 1 FROM public.staff_time_off t
                        WHERE t.staff_id = st.id AND t.date = v_start_date)
      ORDER BY (
        SELECT COUNT(*) FROM public.bookings b
        WHERE b.staff_id = st.id AND b.status <> 'cancelled'
          AND (b.start_at AT TIME ZONE 'Asia/Kolkata')::date = v_start_date
      ) ASC, st.name ASC
    LOOP
      BEGIN
        INSERT INTO public.bookings (
          business_id, service_id, customer_id, staff_id,
          start_at, end_at, status, payment_method, payment_status, expires_at
        ) VALUES (
          p_business_id, p_service_id, v_customer_id, v_staff.id,
          p_start_at, v_end_at, 'pending', p_payment_method, 'unpaid', v_expires_at
        ) RETURNING id INTO v_booking_id;
        RETURN QUERY SELECT v_booking_id, v_staff.name;
        RETURN;
      EXCEPTION WHEN exclusion_violation THEN
        -- try next barber
      END;
    END LOOP;

    RAISE EXCEPTION 'That slot was just taken';
  END assign;
END;
$$;
REVOKE ALL  ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT,UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. get_payment_details — customer of this booking only
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.get_payment_details(UUID);
CREATE FUNCTION public.get_payment_details(p_booking_id UUID)
RETURNS TABLE (
  upi_id    TEXT,
  upi_name  TEXT,
  amount    NUMERIC,
  reference TEXT,
  expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_customer UUID := auth.uid();
BEGIN
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  RETURN QUERY
  SELECT
    bp.upi_id,
    bp.upi_name,
    svc.price AS amount,
    LEFT(bk.id::TEXT, 8) AS reference,
    bk.expires_at
  FROM public.bookings bk
  JOIN public.services        svc ON svc.id = bk.service_id
  JOIN public.business_payment bp  ON bp.business_id = bk.business_id
  WHERE bk.id          = p_booking_id
    AND bk.customer_id = v_customer
    AND bk.payment_method = 'upi'
    AND bk.payment_status IN ('unpaid', 'verifying')
    AND (bk.expires_at IS NULL OR bk.expires_at > now());

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found, already expired or not a UPI booking';
  END IF;
END;
$$;
REVOKE ALL  ON FUNCTION public.get_payment_details(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_payment_details(UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. customer_mark_payment_sent
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.customer_mark_payment_sent(UUID);
CREATE FUNCTION public.customer_mark_payment_sent(p_booking_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_customer UUID := auth.uid();
  v_pstatus  TEXT;
  v_exp      TIMESTAMPTZ;
BEGIN
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT payment_status, expires_at INTO v_pstatus, v_exp
  FROM public.bookings
  WHERE id = p_booking_id AND customer_id = v_customer
    AND payment_method = 'upi';

  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF v_pstatus <> 'unpaid' THEN RAISE EXCEPTION 'Booking is already %', v_pstatus; END IF;
  IF v_exp IS NOT NULL AND v_exp < now() THEN
    RAISE EXCEPTION 'The payment hold has expired. Please book again.'; END IF;

  UPDATE public.bookings
  SET payment_status = 'verifying',
      expires_at     = NULL,   -- slot is now firmly held
      updated_at     = now()
  WHERE id = p_booking_id;
END;
$$;
REVOKE ALL  ON FUNCTION public.customer_mark_payment_sent(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.customer_mark_payment_sent(UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. owner_set_payment_status
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.owner_set_payment_status(UUID, TEXT);
CREATE FUNCTION public.owner_set_payment_status(p_booking_id UUID, p_status TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner  UUID := auth.uid();
  v_pstatus TEXT;
BEGIN
  IF v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT bk.payment_status INTO v_pstatus
  FROM public.bookings bk
  JOIN public.businesses biz ON biz.id = bk.business_id
  WHERE bk.id = p_booking_id AND biz.owner_id = v_owner;

  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found or you do not own this business'; END IF;

  -- allowed: (unpaid|verifying) → paid; verifying → unpaid
  IF p_status = 'paid' THEN
    IF v_pstatus NOT IN ('unpaid', 'verifying') THEN
      RAISE EXCEPTION 'Cannot mark as paid from status %', v_pstatus; END IF;
    UPDATE public.bookings
    SET payment_status = 'paid', paid_at = now(), updated_at = now()
    WHERE id = p_booking_id;

  ELSIF p_status = 'unpaid' THEN
    IF v_pstatus <> 'verifying' THEN
      RAISE EXCEPTION 'Can only revert to unpaid from verifying'; END IF;
    UPDATE public.bookings
    SET payment_status = 'unpaid', updated_at = now()
    WHERE id = p_booking_id;

  ELSE
    RAISE EXCEPTION 'Invalid payment status: %', p_status;
  END IF;
END;
$$;
REVOKE ALL  ON FUNCTION public.owner_set_payment_status(UUID,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_set_payment_status(UUID,TEXT) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. get_my_bookings — add paid_at
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_my_bookings()
RETURNS TABLE (
  id UUID, status TEXT, start_at TIMESTAMPTZ, end_at TIMESTAMPTZ,
  payment_method TEXT, payment_status TEXT, payment_id TEXT,
  paid_at TIMESTAMPTZ, expires_at TIMESTAMPTZ,
  staff_id UUID, staff_name TEXT, staff_photo_url TEXT,
  created_at TIMESTAMPTZ,
  salon_name TEXT, salon_address TEXT, salon_city TEXT, photo_url TEXT,
  service_name TEXT, service_duration INT, service_price NUMERIC,
  business_id UUID
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT bk.id, bk.status, bk.start_at, bk.end_at,
         bk.payment_method, bk.payment_status, bk.payment_id,
         bk.paid_at, bk.expires_at,
         st.id, st.name, st.photo_url,
         bk.created_at,
         biz.name, biz.address, biz.city, biz.photo_url,
         svc.name, svc.duration_minutes, svc.price,
         bk.business_id
  FROM public.bookings bk
  JOIN public.businesses biz ON biz.id = bk.business_id
  JOIN public.services   svc ON svc.id = bk.service_id
  LEFT JOIN public.staff  st ON st.id  = bk.staff_id
  WHERE bk.customer_id = auth.uid()
  ORDER BY bk.start_at DESC;
$$;
REVOKE ALL  ON FUNCTION public.get_my_bookings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_bookings() TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. owner_get_bookings — add paid_at, p_staff_id filter kept
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.owner_get_bookings(
  p_from     TIMESTAMPTZ DEFAULT NULL,
  p_to       TIMESTAMPTZ DEFAULT NULL,
  p_status   TEXT        DEFAULT NULL,
  p_staff_id UUID        DEFAULT NULL
)
RETURNS TABLE (
  id UUID, status TEXT, start_at TIMESTAMPTZ, end_at TIMESTAMPTZ,
  payment_method TEXT, payment_status TEXT, paid_at TIMESTAMPTZ,
  staff_id UUID, staff_name TEXT, staff_photo_url TEXT,
  created_at TIMESTAMPTZ,
  service_name TEXT, service_duration INT, service_price NUMERIC,
  customer_name TEXT, business_id UUID, business_name TEXT
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT bk.id, bk.status, bk.start_at, bk.end_at,
         bk.payment_method, bk.payment_status, bk.paid_at,
         st.id, st.name, st.photo_url,
         bk.created_at,
         svc.name, svc.duration_minutes, svc.price,
         CASE WHEN p.full_name ~ '\s'
              THEN split_part(p.full_name,' ',1) || ' ' ||
                   left(split_part(p.full_name,' ',2),1) || '.'
              ELSE p.full_name END,
         biz.id, biz.name
  FROM public.bookings bk
  JOIN public.businesses biz ON biz.id = bk.business_id
  JOIN public.services   svc ON svc.id = bk.service_id
  JOIN public.profiles   p   ON p.id   = bk.customer_id
  LEFT JOIN public.staff  st ON st.id  = bk.staff_id
  WHERE biz.owner_id = auth.uid()
    AND NOT (bk.payment_status = 'unpaid' AND bk.expires_at IS NOT NULL
             AND bk.expires_at < now())
    AND (p_from     IS NULL OR bk.start_at  >= p_from)
    AND (p_to       IS NULL OR bk.start_at  <= p_to)
    AND (p_status   IS NULL OR bk.status    = p_status)
    AND (p_staff_id IS NULL OR bk.staff_id  = p_staff_id)
  ORDER BY bk.start_at ASC;
$$;
REVOKE ALL  ON FUNCTION public.owner_get_bookings(TIMESTAMPTZ,TIMESTAMPTZ,TEXT,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_get_bookings(TIMESTAMPTZ,TIMESTAMPTZ,TEXT,UUID) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verify
SELECT routine_name FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN ('business_accepts_upi','get_payment_details',
      'customer_mark_payment_sent','owner_set_payment_status',
      'create_booking','get_my_bookings','owner_get_bookings')
ORDER BY routine_name;
