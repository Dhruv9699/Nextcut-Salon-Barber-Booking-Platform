-- ============================================================================
-- NEXTCUT — fix-reviews.sql
-- Repairs everything AROUND the manually created public.reviews table
-- (columns: id, business_id, booking_id, customer_id, rating, comment,
--  created_at). Safe to run once; every statement is idempotent.
-- ============================================================================

-- 1. Safety net in case the table is missing on a fresh project.
CREATE TABLE IF NOT EXISTS public.reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL,
  booking_id  UUID,
  customer_id UUID NOT NULL,
  rating      SMALLINT NOT NULL,
  comment     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. One review per booking: clear duplicates (keep the newest), then a
--    unique index so the rule is enforced from now on.
DELETE FROM public.reviews a
USING  public.reviews b
WHERE  a.booking_id IS NOT NULL
  AND  a.booking_id = b.booking_id
  AND  (a.created_at, a.id) < (b.created_at, b.id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_booking_unique
  ON public.reviews (booking_id);

CREATE INDEX IF NOT EXISTS idx_reviews_business_id ON public.reviews(business_id);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_id ON public.reviews(customer_id);

-- 3. Value guards (skipped silently if existing rows violate them).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reviews_rating_range'
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_rating_range CHECK (rating BETWEEN 1 AND 5);
  END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reviews_comment_length'
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_comment_length CHECK (char_length(comment) <= 500);
  END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END;
$$;

-- 4. Row Level Security: public reads; customers write only their own
--    completed booking's review; owners can never write.
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reviews_select_all"           ON public.reviews;
DROP POLICY IF EXISTS "reviews_insert_own_completed" ON public.reviews;
DROP POLICY IF EXISTS "reviews_update_own"           ON public.reviews;
DROP POLICY IF EXISTS "reviews_delete_own"           ON public.reviews;

CREATE POLICY "reviews_select_all"
  ON public.reviews FOR SELECT
  USING (true);

CREATE POLICY "reviews_insert_own_completed"
  ON public.reviews FOR INSERT
  WITH CHECK (
    auth.uid() = customer_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'customer'
    )
    AND EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND b.customer_id = customer_id
        AND b.business_id = business_id
        AND b.status = 'completed'
    )
  );

CREATE POLICY "reviews_update_own"
  ON public.reviews FOR UPDATE
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

CREATE POLICY "reviews_delete_own"
  ON public.reviews FOR DELETE
  USING (auth.uid() = customer_id);

-- 5. Insert guard behind the policies (defence in depth).
CREATE OR REPLACE FUNCTION public.reviews_check_booking()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status TEXT; v_cust UUID; v_biz UUID;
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

DROP TRIGGER IF EXISTS reviews_check_booking_trg ON public.reviews;
CREATE TRIGGER reviews_check_booking_trg
  BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.reviews_check_booking();

-- 6. Read functions the website calls (first name only — never email).

-- 6a. Review list for a salon page.
CREATE OR REPLACE FUNCTION public.get_reviews_for_business(p_business_id UUID)
RETURNS TABLE (
  id                  UUID,
  customer_id         UUID,
  customer_first_name TEXT,
  rating              SMALLINT,
  comment             TEXT,
  created_at          TIMESTAMPTZ,
  is_sample           BOOLEAN
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id,
    r.customer_id,
    COALESCE(NULLIF(split_part(p.full_name, ' ', 1), ''), 'Customer') AS customer_first_name,
    r.rating,
    r.comment,
    r.created_at,
    false AS is_sample
  FROM public.reviews r
  JOIN public.profiles p ON p.id = r.customer_id
  WHERE r.business_id = p_business_id
  ORDER BY r.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_reviews_for_business(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_reviews_for_business(UUID) TO anon, authenticated;

-- 6b. Average rating + count for one salon.
CREATE OR REPLACE FUNCTION public.get_review_stats(p_business_id UUID)
RETURNS TABLE (average_rating NUMERIC, total_reviews BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0),
         COUNT(*)
  FROM public.reviews r
  WHERE r.business_id = p_business_id;
$$;

REVOKE ALL ON FUNCTION public.get_review_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_review_stats(UUID) TO anon, authenticated;

-- 6c. NEW — stats for every salon at once, used by the salon cards page.
CREATE OR REPLACE FUNCTION public.get_all_review_stats()
RETURNS TABLE (business_id UUID, average_rating NUMERIC, total_reviews BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.business_id,
         ROUND(AVG(r.rating)::numeric, 1),
         COUNT(*)
  FROM public.reviews r
  GROUP BY r.business_id;
$$;

REVOKE ALL ON FUNCTION public.get_all_review_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_all_review_stats() TO anon, authenticated;

-- 6d. Can this customer review this salon right now?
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
    WHERE b.business_id = p_business_id
      AND b.customer_id = p_customer_id
      AND b.status = 'completed'
      AND NOT EXISTS (
        SELECT 1 FROM public.reviews r WHERE r.booking_id = b.id
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_customer_review(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_customer_review(UUID, UUID) TO authenticated;

-- 6e. Completed bookings the customer can still review (booking ids for inserts).
CREATE OR REPLACE FUNCTION public.get_reviewable_bookings(p_business_id UUID)
RETURNS TABLE (booking_id UUID, completed_at TIMESTAMPTZ, service_name TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.id, b.updated_at, svc.name
  FROM public.bookings b
  JOIN public.services svc ON svc.id = b.service_id
  WHERE b.business_id = p_business_id
    AND b.customer_id = auth.uid()
    AND b.status = 'completed'
    AND NOT EXISTS (SELECT 1 FROM public.reviews r WHERE r.booking_id = b.id)
  ORDER BY b.updated_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_reviewable_bookings(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_reviewable_bookings(UUID) TO authenticated;

-- 7. Verify.
SELECT policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'reviews' ORDER BY cmd;

SELECT routine_name FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN ('get_reviews_for_business', 'get_review_stats',
                       'get_all_review_stats', 'can_customer_review',
                       'get_reviewable_bookings')
ORDER BY routine_name;
