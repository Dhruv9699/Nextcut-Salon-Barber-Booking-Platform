-- ============================================================================
-- NEXTCUT — REVIEWS (self-contained, safe to run once)
-- Run AFTER schema.sql / day2.sql / day3.sql / day4.sql / day56.sql
-- (it depends on the bookings table existing).
--
-- Table reviews:
--   id, business_id, booking_id (unique — one review per booking),
--   customer_id, rating (1..5), comment (<= 500 chars), created_at.
--
-- RLS:
--   - anyone can read (public salon pages),
--   - a customer can INSERT only for their OWN COMPLETED booking,
--   - a customer can UPDATE / DELETE only their OWN review,
--   - owners can never write reviews (no owner policy, plus role + booking
--     ownership checks in policy and trigger).
-- ============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Table
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  booking_id  UUID NOT NULL REFERENCES public.bookings(id)   ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id)  ON DELETE CASCADE,
  rating      SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT CHECK (char_length(comment) <= 500),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- one review per booking
  CONSTRAINT reviews_booking_id_unique UNIQUE (booking_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_business_id ON public.reviews(business_id);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_id ON public.reviews(customer_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Row Level Security
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reviews_select_all"        ON public.reviews;
DROP POLICY IF EXISTS "reviews_insert_own_completed" ON public.reviews;
DROP POLICY IF EXISTS "reviews_update_own"       ON public.reviews;
DROP POLICY IF EXISTS "reviews_delete_own"        ON public.reviews;

-- Anyone (incl. anonymous visitors on salon pages) can read reviews.
CREATE POLICY "reviews_select_all"
  ON public.reviews FOR SELECT
  USING (true);

-- A CUSTOMER can insert a review only when:
--   • the row is theirs (customer_id = auth.uid()),
--   • their profile role is 'customer' (owners can never write),
--   • the referenced booking exists, is COMPLETED, belongs to the same
--     business, and belongs to the same customer.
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

-- A customer can edit only their own review.
CREATE POLICY "reviews_update_own"
  ON public.reviews FOR UPDATE
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

-- A customer can delete only their own review.
CREATE POLICY "reviews_delete_own"
  ON public.reviews FOR DELETE
  USING (auth.uid() = customer_id);

-- No INSERT/UPDATE/DELETE policy exists for owners, so owners cannot write.

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Server-side guards (defence in depth behind the policies)
-- ─────────────────────────────────────────────────────────────────────────────

-- 3a. Insert: the booking must be the reviewer's own completed booking at the
--     same business. Blocks anything the policy layer might miss.
CREATE OR REPLACE FUNCTION public.reviews_check_booking()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status  TEXT;
  v_cust    UUID;
  v_biz     UUID;
BEGIN
  SELECT status, customer_id, business_id
  INTO   v_status, v_cust, v_biz
  FROM   public.bookings
  WHERE  id = NEW.booking_id;

  IF v_status IS NULL THEN
    RAISE EXCEPTION 'Booking not found';
  END IF;
  IF v_status <> 'completed' THEN
    RAISE EXCEPTION 'Only completed bookings can be reviewed';
  END IF;
  IF v_cust IS DISTINCT FROM NEW.customer_id THEN
    RAISE EXCEPTION 'You can only review your own booking';
  END IF;
  IF v_biz IS DISTINCT FROM NEW.business_id THEN
    RAISE EXCEPTION 'Review business does not match the booking';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reviews_check_booking_trg ON public.reviews;
CREATE TRIGGER reviews_check_booking_trg
  BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.reviews_check_booking();

-- 3b. Update: identity columns are immutable — only rating/comment may change.
CREATE OR REPLACE FUNCTION public.reviews_immutable_keys()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.booking_id  IS DISTINCT FROM OLD.booking_id THEN
    RAISE EXCEPTION 'Review ownership cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reviews_immutable_keys_trg ON public.reviews;
CREATE TRIGGER reviews_immutable_keys_trg
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.reviews_immutable_keys();

-- 3c. updated_at maintenance (same helper the rest of the schema uses).
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reviews_set_updated_at ON public.reviews;
CREATE TRIGGER reviews_set_updated_at
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Read functions used by the website
-- ─────────────────────────────────────────────────────────────────────────────

-- 4a. Reviews list for a salon page.
--     Exposes the reviewer's FIRST NAME ONLY — never email, id stays internal
--     so the UI can mark the customer's own review for edit/delete.
CREATE OR REPLACE FUNCTION public.get_reviews_for_business(
  p_business_id UUID
)
RETURNS TABLE (
  id                 UUID,
  customer_id        UUID,
  customer_first_name TEXT,
  rating             SMALLINT,
  comment            TEXT,
  created_at         TIMESTAMPTZ,
  is_sample          BOOLEAN
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id,
    r.customer_id,
    COALESCE(split_part(p.full_name, ' ', 1), 'Customer') AS customer_first_name,
    r.rating,
    r.comment,
    r.created_at,
    false AS is_sample
  FROM public.reviews r
  JOIN public.profiles p ON p.id = r.customer_id
  WHERE r.business_id = p_business_id
  ORDER BY r.created_at DESC;
$$;

REVOKE ALL    ON FUNCTION public.get_reviews_for_business(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_reviews_for_business(UUID) TO anon;
GRANT EXECUTE ON FUNCTION public.get_reviews_for_business(UUID) TO authenticated;

-- 4b. Average rating + review count for a salon (cards + page header).
CREATE OR REPLACE FUNCTION public.get_review_stats(
  p_business_id UUID
)
RETURNS TABLE (
  average_rating NUMERIC,
  total_reviews  BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(ROUND(AVG(r.rating)::numeric, 1), 0) AS average_rating,
    COUNT(*)                                       AS total_reviews
  FROM public.reviews r
  WHERE r.business_id = p_business_id;
$$;

REVOKE ALL    ON FUNCTION public.get_review_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_review_stats(UUID) TO anon;
GRANT EXECUTE ON FUNCTION public.get_review_stats(UUID) TO authenticated;

-- 4c. Can the given customer review this salon right now?
--     (Same logic as day56.sql — identical body, so run order doesn't matter.)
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

REVOKE ALL    ON FUNCTION public.can_customer_review(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_customer_review(UUID, UUID) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Verify
-- ─────────────────────────────────────────────────────────────────────────────

SELECT column_name, data_type
FROM   information_schema.columns
WHERE  table_schema = 'public' AND table_name = 'reviews'
ORDER  BY ordinal_position;

SELECT policyname, cmd
FROM   pg_policies
WHERE  schemaname = 'public' AND tablename = 'reviews'
ORDER  BY cmd;

SELECT routine_name
FROM   information_schema.routines
WHERE  routine_schema = 'public'
  AND  routine_name IN ('get_reviews_for_business', 'get_review_stats',
                        'can_customer_review')
ORDER  BY routine_name;
