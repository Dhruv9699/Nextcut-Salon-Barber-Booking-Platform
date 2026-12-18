-- ============================================================================
-- NEXTCUT - team.sql (Barbers / team feature)  -- FIXED VERSION
-- Run ONCE in the Supabase SQL Editor, after day56.sql / fix-reviews.sql.
-- Everything runs in one transaction: if anything fails, nothing is changed.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ----------------------------------------------------------------------------
-- 0. Remove old versions of the functions this script replaces (all overloads),
--    so return-type changes and duplicate signatures cannot cause errors.
-- ----------------------------------------------------------------------------
DO $drop$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM   pg_proc p
    WHERE  p.pronamespace = 'public'::regnamespace
      AND  p.proname IN ('create_booking','get_my_bookings','owner_get_bookings',
                         'get_free_slots','get_staff_reviews','get_staff_review_stats',
                         'get_all_staff_review_stats','get_staff_reviewable_bookings',
                         'get_staff_for_business')
  LOOP
    EXECUTE 'DROP FUNCTION ' || r.sig;
  END LOOP;
END
$drop$;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  photo_url   TEXT,
  speciality  TEXT,
  bio         TEXT,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff_services (
  staff_id   UUID NOT NULL REFERENCES public.staff(id)    ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  PRIMARY KEY (staff_id, service_id)
);

CREATE TABLE IF NOT EXISTS public.staff_time_off (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id   UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  date       DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (staff_id, date)
);

CREATE TABLE IF NOT EXISTS public.staff_reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id    UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  booking_id  UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating      SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT CHECK (char_length(comment) <= 500),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT staff_reviews_booking_unique UNIQUE (booking_id)
);

CREATE INDEX IF NOT EXISTS idx_staff_business      ON public.staff(business_id);
CREATE INDEX IF NOT EXISTS idx_staff_services_svc  ON public.staff_services(service_id);
CREATE INDEX IF NOT EXISTS idx_staff_reviews_staff ON public.staff_reviews(staff_id);

-- ----------------------------------------------------------------------------
-- 2. bookings.staff_id + data migration (nothing is lost)
-- ----------------------------------------------------------------------------
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS staff_id UUID REFERENCES public.staff(id) ON DELETE RESTRICT;

DO $migrate$
DECLARE
  v_biz   RECORD;
  v_staff UUID;
  v_con   RECORD;
BEGIN
  -- One default barber per business (named after the owner) who performs every
  -- service and inherits every existing booking.
  FOR v_biz IN
    SELECT b.id AS biz_id, COALESCE(NULLIF(p.full_name, ''), 'Owner') AS owner_name
    FROM   public.businesses b
    JOIN   public.profiles p ON p.id = b.owner_id
  LOOP
    v_staff := NULL;
    SELECT s.id INTO v_staff
    FROM   public.staff s
    WHERE  s.business_id = v_biz.biz_id
    ORDER  BY s.created_at
    LIMIT  1;

    IF v_staff IS NULL THEN
      INSERT INTO public.staff (business_id, name, speciality, active)
      VALUES (v_biz.biz_id, v_biz.owner_name, 'Founder barber', true)
      RETURNING id INTO v_staff;

      INSERT INTO public.staff_services (staff_id, service_id)
      SELECT v_staff, sv.id FROM public.services sv WHERE sv.business_id = v_biz.biz_id
      ON CONFLICT DO NOTHING;
    END IF;

    UPDATE public.bookings
    SET    staff_id = v_staff
    WHERE  business_id = v_biz.biz_id AND staff_id IS NULL;
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.bookings WHERE staff_id IS NULL) THEN
    RAISE EXCEPTION 'Some bookings still have no barber - aborting so nothing is lost';
  END IF;

  ALTER TABLE public.bookings ALTER COLUMN staff_id SET NOT NULL;

  -- Overlap rule: per barber, not per shop. Two barbers may overlap in time.
  FOR v_con IN
    SELECT conname FROM pg_constraint
    WHERE  conrelid = 'public.bookings'::regclass AND contype = 'x'
  LOOP
    EXECUTE format('ALTER TABLE public.bookings DROP CONSTRAINT %I', v_con.conname);
  END LOOP;

  ALTER TABLE public.bookings
    ADD CONSTRAINT bookings_staff_no_overlap
    EXCLUDE USING gist (staff_id WITH =, tstzrange(start_at, end_at) WITH &&)
    WHERE (status <> 'cancelled');
END
$migrate$;

CREATE INDEX IF NOT EXISTS idx_bookings_staff ON public.bookings(staff_id);

-- ----------------------------------------------------------------------------
-- 3. Row Level Security
-- ----------------------------------------------------------------------------
ALTER TABLE public.staff          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_reviews  ENABLE ROW LEVEL SECURITY;

-- staff: anyone sees ACTIVE barbers; the owner sees and manages all of theirs.
DROP POLICY IF EXISTS "staff_select_public" ON public.staff;
DROP POLICY IF EXISTS "staff_select_owner"  ON public.staff;
DROP POLICY IF EXISTS "staff_write_owner"   ON public.staff;
CREATE POLICY "staff_select_public" ON public.staff FOR SELECT USING (active);
CREATE POLICY "staff_select_owner" ON public.staff FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.businesses b
          WHERE b.id = staff.business_id AND b.owner_id = auth.uid()));
CREATE POLICY "staff_write_owner" ON public.staff FOR ALL
  USING (EXISTS (SELECT 1 FROM public.businesses b
                 WHERE b.id = staff.business_id AND b.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b
                      WHERE b.id = staff.business_id AND b.owner_id = auth.uid()));

-- staff_services
DROP POLICY IF EXISTS "staff_services_select" ON public.staff_services;
DROP POLICY IF EXISTS "staff_services_write"  ON public.staff_services;
CREATE POLICY "staff_services_select" ON public.staff_services FOR SELECT USING (true);
CREATE POLICY "staff_services_write" ON public.staff_services FOR ALL
  USING (EXISTS (SELECT 1 FROM public.staff s
                 JOIN public.businesses b ON b.id = s.business_id
                 WHERE s.id = staff_services.staff_id AND b.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.staff s
                      JOIN public.businesses b ON b.id = s.business_id
                      WHERE s.id = staff_services.staff_id AND b.owner_id = auth.uid()));

-- staff_time_off
DROP POLICY IF EXISTS "staff_time_off_select" ON public.staff_time_off;
DROP POLICY IF EXISTS "staff_time_off_write"  ON public.staff_time_off;
CREATE POLICY "staff_time_off_select" ON public.staff_time_off FOR SELECT USING (true);
CREATE POLICY "staff_time_off_write" ON public.staff_time_off FOR ALL
  USING (EXISTS (SELECT 1 FROM public.staff s
                 JOIN public.businesses b ON b.id = s.business_id
                 WHERE s.id = staff_time_off.staff_id AND b.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.staff s
                      JOIN public.businesses b ON b.id = s.business_id
                      WHERE s.id = staff_time_off.staff_id AND b.owner_id = auth.uid()));

-- staff_reviews: public read; only the booking's customer writes; owners never.
DROP POLICY IF EXISTS "staff_reviews_select" ON public.staff_reviews;
DROP POLICY IF EXISTS "staff_reviews_insert" ON public.staff_reviews;
DROP POLICY IF EXISTS "staff_reviews_update" ON public.staff_reviews;
DROP POLICY IF EXISTS "staff_reviews_delete" ON public.staff_reviews;
CREATE POLICY "staff_reviews_select" ON public.staff_reviews FOR SELECT USING (true);
CREATE POLICY "staff_reviews_insert" ON public.staff_reviews FOR INSERT TO authenticated
  WITH CHECK (
    staff_reviews.customer_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.profiles p
                WHERE p.id = auth.uid() AND p.role = 'customer')
    AND EXISTS (SELECT 1 FROM public.bookings b
                WHERE b.id          = staff_reviews.booking_id
                  AND b.customer_id = staff_reviews.customer_id
                  AND b.business_id = staff_reviews.business_id
                  AND b.staff_id    = staff_reviews.staff_id
                  AND b.status      = 'completed'));
CREATE POLICY "staff_reviews_update" ON public.staff_reviews FOR UPDATE TO authenticated
  USING (customer_id = auth.uid()) WITH CHECK (customer_id = auth.uid());
CREATE POLICY "staff_reviews_delete" ON public.staff_reviews FOR DELETE TO authenticated
  USING (customer_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 4. Guards
-- ----------------------------------------------------------------------------
-- A business always keeps at least one ACTIVE barber. Editing a barber's name,
-- photo etc. is always allowed. Barbers with bookings can't be deleted
-- (the RESTRICT foreign key), only deactivated.
CREATE OR REPLACE FUNCTION public.staff_keep_one_active()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_others INT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NOT (OLD.active AND (NOT NEW.active OR NEW.business_id <> OLD.business_id)) THEN
      RETURN NEW;
    END IF;
  ELSE
    IF NOT OLD.active THEN RETURN OLD; END IF;
    -- the whole business is being deleted: allow the cascade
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
END
$$;

DROP TRIGGER IF EXISTS staff_keep_one_active_trg ON public.staff;
CREATE TRIGGER staff_keep_one_active_trg
  BEFORE UPDATE OR DELETE ON public.staff
  FOR EACH ROW EXECUTE FUNCTION public.staff_keep_one_active();

-- Barber review guard (defence in depth behind RLS).
CREATE OR REPLACE FUNCTION public.staff_reviews_check_booking()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status TEXT; v_cust UUID; v_biz UUID; v_staff UUID;
BEGIN
  SELECT b.status, b.customer_id, b.business_id, b.staff_id
  INTO   v_status, v_cust, v_biz, v_staff
  FROM   public.bookings b WHERE b.id = NEW.booking_id;

  IF v_status IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF v_status <> 'completed' THEN RAISE EXCEPTION 'Only completed bookings can be reviewed'; END IF;
  IF v_cust IS DISTINCT FROM NEW.customer_id THEN
    RAISE EXCEPTION 'You can only review your own booking';
  END IF;
  IF v_biz IS DISTINCT FROM NEW.business_id OR v_staff IS DISTINCT FROM NEW.staff_id THEN
    RAISE EXCEPTION 'Review barber/business does not match the booking';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS staff_reviews_check_trg ON public.staff_reviews;
CREATE TRIGGER staff_reviews_check_trg
  BEFORE INSERT ON public.staff_reviews
  FOR EACH ROW EXECUTE FUNCTION public.staff_reviews_check_booking();

-- ----------------------------------------------------------------------------
-- 5. Free slots: start minutes (from midnight, Asia/Kolkata) and how many
--    eligible barbers are free. p_staff_id NULL = "any available barber".
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_free_slots(
  p_business_id UUID,
  p_service_id  UUID,
  p_date        DATE,
  p_staff_id    UUID DEFAULT NULL
)
RETURNS TABLE (slot_minute INT, free_count INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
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

-- ----------------------------------------------------------------------------
-- 6. create_booking with barber assignment (race-safe: the per-barber
--    exclusion constraint is the final judge).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_booking(
  p_business_id    UUID,
  p_service_id     UUID,
  p_start_at       TIMESTAMPTZ,
  p_payment_method TEXT DEFAULT 'pay_at_salon',
  p_staff_id       UUID DEFAULT NULL
)
RETURNS TABLE (id UUID, staff_name TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $fn$
#variable_conflict use_column
DECLARE
  v_customer_id   UUID;
  v_customer_role TEXT;
  v_duration      INT;
  v_end_at        TIMESTAMPTZ;
  v_now_ist       TIMESTAMP;
  v_start_ist     TIMESTAMP;
  v_start_date    DATE;
  v_start_dow     INT;
  v_start_min     INT;
  v_end_min       INT;
  v_wh_open       INT;
  v_wh_close      INT;
  v_active_count  INT;
  v_expires_at    TIMESTAMPTZ;
  v_booking_id    UUID;
  v_cand          RECORD;
BEGIN
  -- Free the slots held by expired, unpaid online bookings.
  UPDATE public.bookings
  SET    status = 'cancelled', updated_at = now()
  WHERE  payment_status = 'unpaid'
    AND  expires_at IS NOT NULL
    AND  expires_at < now()
    AND  status = 'pending';

  v_customer_id := auth.uid();
  IF v_customer_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT role INTO v_customer_role FROM public.profiles WHERE id = v_customer_id;
  IF v_customer_role IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Only customer accounts can make bookings';
  END IF;

  IF p_payment_method NOT IN ('pay_at_salon','pay_online') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  SELECT duration_minutes INTO v_duration
  FROM   public.services
  WHERE  id = p_service_id AND business_id = p_business_id AND is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service not found, inactive or does not belong to this business';
  END IF;

  v_end_at    := p_start_at + make_interval(mins => v_duration);
  v_now_ist   := now() AT TIME ZONE 'Asia/Kolkata';
  v_start_ist := p_start_at AT TIME ZONE 'Asia/Kolkata';

  IF v_start_ist <= v_now_ist THEN RAISE EXCEPTION 'Cannot book a slot in the past'; END IF;
  IF v_start_ist > v_now_ist + INTERVAL '14 days' THEN
    RAISE EXCEPTION 'Cannot book more than 14 days in advance';
  END IF;
  IF EXTRACT(EPOCH FROM p_start_at)::BIGINT % (15*60) <> 0 THEN
    RAISE EXCEPTION 'Start time must be on a 15-minute boundary';
  END IF;

  v_start_date := v_start_ist::DATE;
  v_start_dow  := EXTRACT(DOW FROM v_start_ist)::INT;
  v_start_min  := EXTRACT(HOUR FROM v_start_ist)::INT * 60 + EXTRACT(MINUTE FROM v_start_ist)::INT;
  v_end_min    := v_start_min + v_duration;

  IF EXISTS (SELECT 1 FROM public.time_off
             WHERE business_id = p_business_id AND date = v_start_date) THEN
    RAISE EXCEPTION 'The salon is closed on that date';
  END IF;

  SELECT EXTRACT(HOUR FROM open_time)::INT  * 60 + EXTRACT(MINUTE FROM open_time)::INT,
         EXTRACT(HOUR FROM close_time)::INT * 60 + EXTRACT(MINUTE FROM close_time)::INT
  INTO   v_wh_open, v_wh_close
  FROM   public.working_hours
  WHERE  business_id = p_business_id AND weekday = v_start_dow;
  IF NOT FOUND THEN RAISE EXCEPTION 'The salon is closed on that day of the week'; END IF;
  IF v_start_min < v_wh_open OR v_end_min > v_wh_close THEN
    RAISE EXCEPTION 'The booking falls outside the salon''s working hours';
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM   public.bookings
  WHERE  customer_id = v_customer_id
    AND  status IN ('pending','confirmed')
    AND  start_at > now()
    AND  NOT (payment_status = 'unpaid' AND expires_at IS NOT NULL AND expires_at < now());
  IF v_active_count >= 5 THEN
    RAISE EXCEPTION 'You already have 5 upcoming bookings. Cancel one first.';
  END IF;

  v_expires_at := CASE WHEN p_payment_method = 'pay_online'
                       THEN now() + INTERVAL '10 minutes' ELSE NULL END;

  -- Try candidate barbers one by one. A chosen barber is the only candidate;
  -- "any available" tries the least busy barber first, then the next one if
  -- somebody else grabbed the slot at the same moment.
  FOR v_cand IN
    SELECT st.id AS cand_id, st.name AS cand_name
    FROM   public.staff st
    JOIN   public.staff_services ss ON ss.staff_id = st.id AND ss.service_id = p_service_id
    WHERE  st.business_id = p_business_id
      AND  st.active
      AND  (p_staff_id IS NULL OR st.id = p_staff_id)
      AND  NOT EXISTS (SELECT 1 FROM public.staff_time_off t
                       WHERE t.staff_id = st.id AND t.date = v_start_date)
    ORDER  BY (SELECT COUNT(*) FROM public.bookings b
               WHERE b.staff_id = st.id AND b.status <> 'cancelled'
                 AND (b.start_at AT TIME ZONE 'Asia/Kolkata')::DATE = v_start_date) ASC,
              st.name ASC
  LOOP
    BEGIN
      INSERT INTO public.bookings (
        business_id, service_id, customer_id, staff_id,
        start_at, end_at, status, payment_method, payment_status, expires_at
      ) VALUES (
        p_business_id, p_service_id, v_customer_id, v_cand.cand_id,
        p_start_at, v_end_at, 'pending', p_payment_method, 'unpaid', v_expires_at
      ) RETURNING bookings.id INTO v_booking_id;

      RETURN QUERY SELECT v_booking_id, v_cand.cand_name;
      RETURN;
    EXCEPTION WHEN exclusion_violation THEN
      NULL; -- this barber is busy: try the next one
    END;
  END LOOP;

  IF p_staff_id IS NOT NULL THEN
    RAISE EXCEPTION 'That barber is not available at that time';
  END IF;
  RAISE EXCEPTION 'That slot was just taken';
END
$fn$;

REVOKE ALL ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_booking(UUID,UUID,TIMESTAMPTZ,TEXT,UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Booking lists now carry the barber's name and photo.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_bookings()
RETURNS TABLE (
  id UUID, status TEXT, start_at TIMESTAMPTZ, end_at TIMESTAMPTZ,
  payment_method TEXT, payment_status TEXT, payment_id TEXT,
  staff_id UUID, staff_name TEXT, staff_photo_url TEXT,
  created_at TIMESTAMPTZ,
  salon_name TEXT, salon_address TEXT, salon_city TEXT, photo_url TEXT,
  service_name TEXT, service_duration INT, service_price NUMERIC,
  business_id UUID
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT bk.id, bk.status, bk.start_at, bk.end_at,
         bk.payment_method, bk.payment_status, bk.payment_id,
         st.id, st.name, st.photo_url,
         bk.created_at,
         biz.name, biz.address, biz.city, biz.photo_url,
         svc.name, svc.duration_minutes, svc.price,
         bk.business_id
  FROM   public.bookings bk
  JOIN   public.businesses biz ON biz.id = bk.business_id
  JOIN   public.services   svc ON svc.id = bk.service_id
  LEFT JOIN public.staff   st  ON st.id  = bk.staff_id
  WHERE  bk.customer_id = auth.uid()
  ORDER  BY bk.start_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_bookings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_bookings() TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_get_bookings(
  p_from     TIMESTAMPTZ DEFAULT NULL,
  p_to       TIMESTAMPTZ DEFAULT NULL,
  p_status   TEXT        DEFAULT NULL,
  p_staff_id UUID        DEFAULT NULL
)
RETURNS TABLE (
  id UUID, status TEXT, start_at TIMESTAMPTZ, end_at TIMESTAMPTZ,
  payment_method TEXT, payment_status TEXT,
  staff_id UUID, staff_name TEXT, staff_photo_url TEXT,
  created_at TIMESTAMPTZ,
  service_name TEXT, service_duration INT, service_price NUMERIC,
  customer_name TEXT, business_id UUID, business_name TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT bk.id, bk.status, bk.start_at, bk.end_at,
         bk.payment_method, bk.payment_status,
         st.id, st.name, st.photo_url,
         bk.created_at,
         svc.name, svc.duration_minutes, svc.price,
         CASE WHEN p.full_name ~ '\s'
              THEN split_part(p.full_name, ' ', 1) || ' ' ||
                   left(split_part(p.full_name, ' ', 2), 1) || '.'
              ELSE p.full_name END,
         biz.id, biz.name
  FROM   public.bookings bk
  JOIN   public.businesses biz ON biz.id = bk.business_id
  JOIN   public.services   svc ON svc.id = bk.service_id
  JOIN   public.profiles   p   ON p.id   = bk.customer_id
  LEFT JOIN public.staff   st  ON st.id  = bk.staff_id
  WHERE  biz.owner_id = auth.uid()
    AND  NOT (bk.payment_status = 'unpaid' AND bk.expires_at IS NOT NULL
              AND bk.expires_at < now())
    AND  (p_from     IS NULL OR bk.start_at >= p_from)
    AND  (p_to       IS NULL OR bk.start_at <= p_to)
    AND  (p_status   IS NULL OR bk.status    = p_status)
    AND  (p_staff_id IS NULL OR bk.staff_id  = p_staff_id)
  ORDER  BY bk.start_at ASC;
$$;

REVOKE ALL ON FUNCTION public.owner_get_bookings(TIMESTAMPTZ,TIMESTAMPTZ,TEXT,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_get_bookings(TIMESTAMPTZ,TIMESTAMPTZ,TEXT,UUID) TO authenticated;

-- (owner_set_booking_status is NOT redefined here: it does not depend on
--  barbers, so the Day 5-6 version stays as it is.)

-- ----------------------------------------------------------------------------
-- 8. Barber review reads + team list for the public salon page.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_staff_reviews(p_staff_id UUID)
RETURNS TABLE (id UUID, customer_first_name TEXT, rating SMALLINT, comment TEXT,
               created_at TIMESTAMPTZ, is_sample BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT r.id,
         COALESCE(NULLIF(split_part(p.full_name, ' ', 1), ''), 'Customer'),
         r.rating, r.comment, r.created_at, false
  FROM   public.staff_reviews r
  JOIN   public.profiles p ON p.id = r.customer_id
  WHERE  r.staff_id = p_staff_id
  ORDER  BY r.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_staff_reviews(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_reviews(UUID) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_staff_review_stats(p_staff_id UUID)
RETURNS TABLE (average_rating NUMERIC, total_reviews BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(ROUND(AVG(r.rating)::NUMERIC, 1), 0), COUNT(*)
  FROM   public.staff_reviews r WHERE r.staff_id = p_staff_id;
$$;
REVOKE ALL ON FUNCTION public.get_staff_review_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_review_stats(UUID) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_all_staff_review_stats(p_business_id UUID)
RETURNS TABLE (staff_id UUID, average_rating NUMERIC, total_reviews BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT r.staff_id, ROUND(AVG(r.rating)::NUMERIC, 1), COUNT(*)
  FROM   public.staff_reviews r
  WHERE  r.business_id = p_business_id
  GROUP  BY r.staff_id;
$$;
REVOKE ALL ON FUNCTION public.get_all_staff_review_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_all_staff_review_stats(UUID) TO anon, authenticated;

-- Completed bookings whose barber can still be reviewed (one review per booking).
CREATE OR REPLACE FUNCTION public.get_staff_reviewable_bookings(p_business_id UUID)
RETURNS TABLE (booking_id UUID, staff_id UUID, staff_name TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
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

CREATE OR REPLACE FUNCTION public.get_staff_for_business(p_business_id UUID)
RETURNS TABLE (id UUID, name TEXT, speciality TEXT, bio TEXT, photo_url TEXT,
               service_ids UUID[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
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

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Quick check (run after the script): each should return a number, and the
-- last query should show bookings_staff_no_overlap.
SELECT count(*) AS staff_rows FROM public.staff;
SELECT count(*) AS bookings_missing_staff FROM public.bookings WHERE staff_id IS NULL;
SELECT conname FROM pg_constraint
WHERE conrelid = 'public.bookings'::regclass AND contype = 'x';
