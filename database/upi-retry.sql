-- ============================================================================
-- NEXTCUT — upi-retry.sql
-- UPI "payment not received" recovery flow.
-- Safe to run once, in one transaction.
-- ============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. New columns on bookings
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS payment_rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_attempts    INT NOT NULL DEFAULT 0;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. owner_set_payment_status — updated rules
--    verifying → unpaid:  sets payment_rejected_at = now(), expires_at = +30 min
--    * / verifying → paid: sets paid_at
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.owner_set_payment_status(UUID, TEXT);
CREATE FUNCTION public.owner_set_payment_status(p_booking_id UUID, p_status TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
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

  IF p_status = 'paid' THEN
    IF v_pstatus NOT IN ('unpaid','verifying') THEN
      RAISE EXCEPTION 'Cannot mark as paid from status %', v_pstatus; END IF;
    UPDATE public.bookings SET
      payment_status = 'paid',
      paid_at        = now(),
      expires_at     = NULL,
      updated_at     = now()
    WHERE id = p_booking_id;

  ELSIF p_status = 'unpaid' THEN
    -- "Payment not received": only from verifying
    IF v_pstatus <> 'verifying' THEN
      RAISE EXCEPTION 'Can only revert to unpaid from verifying'; END IF;
    UPDATE public.bookings SET
      payment_status       = 'unpaid',
      payment_rejected_at  = now(),
      expires_at           = now() + INTERVAL '30 minutes',
      updated_at           = now()
    WHERE id = p_booking_id;

  ELSE
    RAISE EXCEPTION 'Invalid payment status: %', p_status;
  END IF;
END;
$$;
REVOKE ALL  ON FUNCTION public.owner_set_payment_status(UUID,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_set_payment_status(UUID,TEXT) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. customer_mark_payment_sent — allow retries after rejection; cap at 3
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.customer_mark_payment_sent(UUID);
CREATE FUNCTION public.customer_mark_payment_sent(p_booking_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_customer UUID := auth.uid();
  v_pstatus  TEXT;
  v_exp      TIMESTAMPTZ;
  v_attempts INT;
BEGIN
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT bk.payment_status, bk.expires_at, bk.payment_attempts
  INTO   v_pstatus, v_exp, v_attempts
  FROM   public.bookings bk
  WHERE  bk.id = p_booking_id AND bk.customer_id = v_customer
    AND  bk.payment_method = 'upi';

  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF v_pstatus <> 'unpaid' THEN RAISE EXCEPTION 'Booking is already %', v_pstatus; END IF;
  IF v_exp IS NOT NULL AND v_exp < now() THEN
    RAISE EXCEPTION 'The payment hold has expired. Please book again.'; END IF;
  IF v_attempts >= 3 THEN
    RAISE EXCEPTION 'Too many payment attempts. Please pay at the salon.'; END IF;

  UPDATE public.bookings SET
    payment_status = 'verifying',
    payment_attempts = payment_attempts + 1,
    expires_at     = NULL,
    updated_at     = now()
  WHERE id = p_booking_id;
END;
$$;
REVOKE ALL  ON FUNCTION public.customer_mark_payment_sent(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.customer_mark_payment_sent(UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. customer_switch_to_pay_at_salon
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.customer_switch_to_pay_at_salon(UUID);
CREATE FUNCTION public.customer_switch_to_pay_at_salon(p_booking_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_customer UUID := auth.uid();
  v_method   TEXT;
  v_pstatus  TEXT;
  v_status   TEXT;
  v_exp      TIMESTAMPTZ;
BEGIN
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT bk.payment_method, bk.payment_status, bk.status, bk.expires_at
  INTO   v_method, v_pstatus, v_status, v_exp
  FROM   public.bookings bk
  WHERE  bk.id = p_booking_id AND bk.customer_id = v_customer;

  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF v_method <> 'upi' THEN RAISE EXCEPTION 'Booking is not a UPI booking'; END IF;
  IF v_pstatus IN ('paid','verifying') THEN
    RAISE EXCEPTION 'Cannot switch a % booking to pay at salon', v_pstatus; END IF;
  IF v_pstatus <> 'unpaid' THEN
    RAISE EXCEPTION 'Booking payment status is %; cannot switch', v_pstatus; END IF;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending bookings can be switched'; END IF;
  IF v_exp IS NOT NULL AND v_exp < now() THEN
    RAISE EXCEPTION 'The hold has expired. Please book again.'; END IF;

  UPDATE public.bookings SET
    payment_method = 'pay_at_salon',
    expires_at     = NULL,
    updated_at     = now()
  WHERE id = p_booking_id;
END;
$$;
REVOKE ALL  ON FUNCTION public.customer_switch_to_pay_at_salon(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.customer_switch_to_pay_at_salon(UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. get_payment_details — works after rejection (unpaid, not expired)
--    (also carries #variable_conflict from fix-upi.sql; recreated here so it
--    is in sync and uses the latest column set)
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.get_payment_details(UUID);
CREATE FUNCTION public.get_payment_details(p_booking_id UUID)
RETURNS TABLE (
  upi_id           TEXT,
  upi_name         TEXT,
  amount           NUMERIC,
  reference        TEXT,
  expires_at       TIMESTAMPTZ,
  payment_attempts INT
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_customer UUID := auth.uid();
BEGIN
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  RETURN QUERY
  SELECT
    bp.upi_id              AS upi_id,
    bp.upi_name            AS upi_name,
    svc.price              AS amount,
    LEFT(bk.id::TEXT, 8)   AS reference,
    bk.expires_at          AS expires_at,
    bk.payment_attempts    AS payment_attempts
  FROM public.bookings bk
  JOIN public.services         svc ON svc.id = bk.service_id
  JOIN public.business_payment bp  ON bp.business_id = bk.business_id
  WHERE bk.id             = p_booking_id
    AND bk.customer_id    = v_customer
    AND bk.payment_method = 'upi'
    AND bk.payment_status IN ('unpaid','verifying')
    AND (bk.expires_at IS NULL OR bk.expires_at > now());

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found, already expired or not a UPI booking';
  END IF;
END;
$$;
REVOKE ALL  ON FUNCTION public.get_payment_details(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_payment_details(UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. get_my_bookings — add payment_rejected_at, payment_attempts
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.get_my_bookings();
CREATE FUNCTION public.get_my_bookings()
RETURNS TABLE (
  id                   UUID,
  status               TEXT,
  start_at             TIMESTAMPTZ,
  end_at               TIMESTAMPTZ,
  payment_method       TEXT,
  payment_status       TEXT,
  payment_id           TEXT,
  paid_at              TIMESTAMPTZ,
  expires_at           TIMESTAMPTZ,
  payment_rejected_at  TIMESTAMPTZ,
  payment_attempts     INT,
  staff_id             UUID,
  staff_name           TEXT,
  staff_photo_url      TEXT,
  created_at           TIMESTAMPTZ,
  salon_name           TEXT,
  salon_address        TEXT,
  salon_city           TEXT,
  photo_url            TEXT,
  service_name         TEXT,
  service_duration     INT,
  service_price        NUMERIC,
  business_id          UUID
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT bk.id, bk.status, bk.start_at, bk.end_at,
         bk.payment_method, bk.payment_status, bk.payment_id,
         bk.paid_at, bk.expires_at,
         bk.payment_rejected_at, bk.payment_attempts,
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
-- 7. owner_get_bookings — add payment_rejected_at, payment_attempts
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.owner_get_bookings(TIMESTAMPTZ, TIMESTAMPTZ, TEXT, UUID);
CREATE FUNCTION public.owner_get_bookings(
  p_from     TIMESTAMPTZ DEFAULT NULL,
  p_to       TIMESTAMPTZ DEFAULT NULL,
  p_status   TEXT        DEFAULT NULL,
  p_staff_id UUID        DEFAULT NULL
)
RETURNS TABLE (
  id                  UUID,
  status              TEXT,
  start_at            TIMESTAMPTZ,
  end_at              TIMESTAMPTZ,
  payment_method      TEXT,
  payment_status      TEXT,
  paid_at             TIMESTAMPTZ,
  payment_rejected_at TIMESTAMPTZ,
  payment_attempts    INT,
  staff_id            UUID,
  staff_name          TEXT,
  staff_photo_url     TEXT,
  created_at          TIMESTAMPTZ,
  service_name        TEXT,
  service_duration    INT,
  service_price       NUMERIC,
  customer_name       TEXT,
  business_id         UUID,
  business_name       TEXT
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT bk.id, bk.status, bk.start_at, bk.end_at,
         bk.payment_method, bk.payment_status, bk.paid_at,
         bk.payment_rejected_at, bk.payment_attempts,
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
    AND NOT (bk.payment_status = 'unpaid'
             AND bk.expires_at IS NOT NULL AND bk.expires_at < now())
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

SELECT routine_name FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
    'owner_set_payment_status','customer_mark_payment_sent',
    'customer_switch_to_pay_at_salon','get_payment_details',
    'get_my_bookings','owner_get_bookings'
  )
ORDER BY routine_name;
