-- ============================================================================
-- NEXTCUT — DAY 2 MIGRATION (owner side)
-- Run ONCE in the Supabase SQL Editor AFTER database/schema.sql has been run.
-- Safe on a fresh Day 1 database; every change is guarded so re-running the
-- whole file will not duplicate objects (constraint adds are still guarded by
-- drop-if-exists so this file is idempotent in practice).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. COLUMNS
-- ----------------------------------------------------------------------------

-- Contact phone for the business listing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'phone'
  ) THEN
    ALTER TABLE public.businesses ADD COLUMN phone TEXT;
  END IF;
END
$$;

-- Active/inactive flag for services. A service with bookings must be
-- deactivated instead of deleted so booking history is never lost.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'services' AND column_name = 'is_active'
  ) THEN
    ALTER TABLE public.services ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 2. CHECK CONSTRAINTS
-- ----------------------------------------------------------------------------

-- Duration must be a realistic appointment length (5 minutes to 8 hours)
ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_duration_minutes_check;
ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_duration_minutes_range;
ALTER TABLE public.services
  ADD CONSTRAINT services_duration_minutes_range
  CHECK (duration_minutes BETWEEN 5 AND 480);

-- Price must be zero or more
ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_price_check;
ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_price_nonneg;
ALTER TABLE public.services
  ADD CONSTRAINT services_price_nonneg
  CHECK (price >= 0);

-- Close time must be after open time
ALTER TABLE public.working_hours DROP CONSTRAINT IF EXISTS wh_close_after_open;
ALTER TABLE public.working_hours
  ADD CONSTRAINT wh_close_after_open
  CHECK (close_time > open_time);

-- ----------------------------------------------------------------------------
-- 3. ONE BUSINESS PER OWNER
-- ----------------------------------------------------------------------------

DROP INDEX IF EXISTS public.businesses_one_per_owner;
CREATE UNIQUE INDEX businesses_one_per_owner ON public.businesses (owner_id);

-- ----------------------------------------------------------------------------
-- 4. BLOCK SERVICE DELETION WHEN BOOKINGS EXIST (database-level)
--    Booking history must survive; owners deactivate instead.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.block_service_delete_with_bookings()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.service_id = OLD.id) THEN
    RAISE EXCEPTION
      'This service has bookings and cannot be deleted. Set it to inactive instead.'
      USING ERRCODE = '23503';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS services_block_delete_with_bookings ON public.services;
CREATE TRIGGER services_block_delete_with_bookings
  BEFORE DELETE ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.block_service_delete_with_bookings();

-- ----------------------------------------------------------------------------
-- 5. STORAGE BUCKET FOR BUSINESS PHOTOS
--    Public read; owners write only inside their own folder:
--      business-photos/<auth.uid()>/<filename>
--    JPG/PNG/WebP only, max 2 MB (enforced through object metadata).
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public)
VALUES ('business-photos', 'business-photos', TRUE)
ON CONFLICT (id) DO UPDATE SET public = TRUE;

DROP POLICY IF EXISTS "business photos are publicly readable" ON storage.objects;
CREATE POLICY "business photos are publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'business-photos');

DROP POLICY IF EXISTS "owners insert photos in own folder" ON storage.objects;
CREATE POLICY "owners insert photos in own folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'business-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND COALESCE((metadata->>'size')::bigint, 0) <= 2097152
    AND COALESCE(metadata->>'mimetype', '') IN ('image/jpeg', 'image/png', 'image/webp')
  );

DROP POLICY IF EXISTS "owners update photos in own folder" ON storage.objects;
CREATE POLICY "owners update photos in own folder"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'business-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'business-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND COALESCE((metadata->>'size')::bigint, 0) <= 2097152
    AND COALESCE(metadata->>'mimetype', '') IN ('image/jpeg', 'image/png', 'image/webp')
  );

DROP POLICY IF EXISTS "owners delete photos in own folder" ON storage.objects;
CREATE POLICY "owners delete photos in own folder"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'business-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 6. NOTES
--    - Row Level Security from Day 1 already covers the owner-side rules used
--      by this dashboard:
--        * businesses insert requires role 'owner' and owner_id = auth.uid()
--        * businesses/services/working_hours/time_off updates are limited to
--          rows belonging to the signed-in owner's business
--        * customers and anonymous visitors have read-only access and cannot
--          write any of these tables
--    - The unique index above assumes the owner has at most one existing
--      business row (true on any Day 1 database where no owner UI existed).
-- ============================================================================
