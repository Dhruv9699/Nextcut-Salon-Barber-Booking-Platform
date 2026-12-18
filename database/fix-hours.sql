-- ============================================================================
-- fix-hours.sql
-- Run the whole script in Supabase SQL Editor (paste → Run).
-- It is idempotent: safe to run more than once.
-- ============================================================================

-- 1. Ensure RLS is enabled
ALTER TABLE public.working_hours ENABLE ROW LEVEL SECURITY;

-- 2. Drop every existing policy on working_hours so we start clean
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT policyname
    FROM   pg_policies
    WHERE  schemaname = 'public'
    AND    tablename  = 'working_hours'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.working_hours', r.policyname);
  END LOOP;
END;
$$;

-- 3. Recreate policies with explicit, separate commands (FOR ALL is unreliable
--    on some Supabase versions; individual commands are always safe).

-- Everyone can read working hours (customers need availability)
CREATE POLICY "working_hours_select_all"
  ON public.working_hours
  FOR SELECT
  USING (true);

-- Owner can insert rows for their own business
CREATE POLICY "working_hours_insert_owner"
  ON public.working_hours
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE  id       = business_id
      AND    owner_id = auth.uid()
    )
  );

-- Owner can update rows for their own business
CREATE POLICY "working_hours_update_owner"
  ON public.working_hours
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE  id       = business_id
      AND    owner_id = auth.uid()
    )
  );

-- Owner can delete rows for their own business
CREATE POLICY "working_hours_delete_owner"
  ON public.working_hours
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE  id       = business_id
      AND    owner_id = auth.uid()
    )
  );

-- 4. Verify
SELECT policyname, cmd, qual, with_check
FROM   pg_policies
WHERE  schemaname = 'public'
AND    tablename  = 'working_hours'
ORDER  BY cmd;
