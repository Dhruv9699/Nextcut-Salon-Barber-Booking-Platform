-- ============================================================================
-- NEXTCUT — location.sql
-- Adds owner-set shop coordinates to businesses.
-- Safe to run once: guarded adds only, no policy or RLS changes.
-- ============================================================================

-- Optional columns (nullable so existing rows and old map links keep working)
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS latitude  NUMERIC,
  ADD COLUMN IF NOT EXISTS longitude NUMERIC;

-- Value guards (added only when missing)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'businesses_latitude_range'
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_latitude_range CHECK (latitude BETWEEN -90 AND 90);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'businesses_longitude_range'
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_longitude_range CHECK (longitude BETWEEN -180 AND 180);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'businesses_lat_lon_both_or_none'
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT businesses_lat_lon_both_or_none
      CHECK ((latitude IS NULL AND longitude IS NULL)
          OR (latitude IS NOT NULL AND longitude IS NOT NULL));
  END IF;
END;
$$;

-- map_link is intentionally untouched; the owner UPDATE policies already
-- cover the new columns because they whitelist no column list.

CREATE INDEX IF NOT EXISTS idx_businesses_location
  ON public.businesses (latitude, longitude);

NOTIFY pgrst, 'reload schema';

-- Verify
SELECT column_name, data_type
FROM   information_schema.columns
WHERE  table_schema = 'public' AND table_name = 'businesses'
  AND  column_name IN ('latitude', 'longitude', 'map_link')
ORDER  BY column_name;
