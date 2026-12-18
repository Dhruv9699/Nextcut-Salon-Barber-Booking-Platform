-- Nextcut Database Schema for Supabase
-- Run this in the Supabase SQL Editor

-- Enable the btree_gist extension for exclusion constraints
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ============================================================================
-- TABLES
-- ============================================================================

-- Profiles table (linked to auth.users)
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer', 'owner')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Businesses table
CREATE TABLE businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  map_link TEXT,
  photo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Services table
CREATE TABLE services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
  price DECIMAL(10, 2) NOT NULL CHECK (price >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Working hours table
CREATE TABLE working_hours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6), -- 0=Sunday, 6=Saturday
  open_time TIME NOT NULL,
  close_time TIME NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(business_id, weekday)
);

-- Time off table
CREATE TABLE time_off (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(business_id, date)
);

-- Bookings table
CREATE TABLE bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed')),
  payment_method TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Exclusion constraint: prevent overlapping non-cancelled bookings for the same business
  EXCLUDE USING gist (
    business_id WITH =,
    tstzrange(start_at, end_at) WITH &&
  ) WHERE (status != 'cancelled')
);

-- ============================================================================
-- INDEXES
-- ============================================================================

CREATE INDEX idx_businesses_owner_id ON businesses(owner_id);
CREATE INDEX idx_services_business_id ON services(business_id);
CREATE INDEX idx_working_hours_business_id ON working_hours(business_id);
CREATE INDEX idx_time_off_business_id ON time_off(business_id);
CREATE INDEX idx_bookings_business_id ON bookings(business_id);
CREATE INDEX idx_bookings_customer_id ON bookings(customer_id);
CREATE INDEX idx_bookings_start_at ON bookings(start_at);

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Function to create profile on user signup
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to create profile after user signup
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers for updated_at
CREATE TRIGGER set_updated_at_profiles
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION handle_updated_at();

CREATE TRIGGER set_updated_at_businesses
  BEFORE UPDATE ON businesses
  FOR EACH ROW EXECUTE FUNCTION handle_updated_at();

CREATE TRIGGER set_updated_at_services
  BEFORE UPDATE ON services
  FOR EACH ROW EXECUTE FUNCTION handle_updated_at();

CREATE TRIGGER set_updated_at_bookings
  BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION handle_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS POLICIES: PROFILES
-- ============================================================================

-- Users can read their own profile
CREATE POLICY "Users can view own profile"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

-- Users can update their own profile (but not role)
CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id 
    AND role = (SELECT role FROM profiles WHERE id = auth.uid())
  );

-- ============================================================================
-- RLS POLICIES: BUSINESSES
-- ============================================================================

-- Anyone can read businesses
CREATE POLICY "Anyone can view businesses"
  ON businesses FOR SELECT
  USING (true);

-- Only owners can create businesses
CREATE POLICY "Owners can create businesses"
  ON businesses FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles 
      WHERE id = auth.uid() 
      AND role = 'owner'
    )
    AND owner_id = auth.uid()
  );

-- Owners can update their own businesses
CREATE POLICY "Owners can update own businesses"
  ON businesses FOR UPDATE
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- Owners can delete their own businesses
CREATE POLICY "Owners can delete own businesses"
  ON businesses FOR DELETE
  USING (owner_id = auth.uid());

-- ============================================================================
-- RLS POLICIES: SERVICES
-- ============================================================================

-- Anyone can read services
CREATE POLICY "Anyone can view services"
  ON services FOR SELECT
  USING (true);

-- Owners can create services for their businesses
CREATE POLICY "Owners can create services for their businesses"
  ON services FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM businesses 
      WHERE id = business_id 
      AND owner_id = auth.uid()
    )
  );

-- Owners can update services for their businesses
CREATE POLICY "Owners can update services for their businesses"
  ON services FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM businesses 
      WHERE id = business_id 
      AND owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM businesses 
      WHERE id = business_id 
      AND owner_id = auth.uid()
    )
  );

-- Owners can delete services for their businesses
CREATE POLICY "Owners can delete services for their businesses"
  ON services FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM businesses 
      WHERE id = business_id 
      AND owner_id = auth.uid()
    )
  );

-- ============================================================================
-- RLS POLICIES: WORKING_HOURS
-- ============================================================================

-- Anyone can read working hours
CREATE POLICY "Anyone can view working hours"
  ON working_hours FOR SELECT
  USING (true);

-- Owners can manage working hours for their businesses
CREATE POLICY "Owners can manage working hours for their businesses"
  ON working_hours FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM businesses 
      WHERE id = business_id 
      AND owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM businesses 
      WHERE id = business_id 
      AND owner_id = auth.uid()
    )
  );

-- ============================================================================
-- RLS POLICIES: TIME_OFF
-- ============================================================================

-- Anyone can read time off
CREATE POLICY "Anyone can view time off"
  ON time_off FOR SELECT
  USING (true);

-- Owners can manage time off for their businesses
CREATE POLICY "Owners can manage time off for their businesses"
  ON time_off FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM businesses 
      WHERE id = business_id 
      AND owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM businesses 
      WHERE id = business_id 
      AND owner_id = auth.uid()
    )
  );

-- ============================================================================
-- RLS POLICIES: BOOKINGS
-- ============================================================================

-- Customers can view their own bookings
CREATE POLICY "Customers can view own bookings"
  ON bookings FOR SELECT
  USING (customer_id = auth.uid());

-- Owners can view bookings for their businesses
CREATE POLICY "Owners can view bookings for their businesses"
  ON bookings FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM businesses 
      WHERE id = business_id 
      AND owner_id = auth.uid()
    )
  );

-- No direct insert or update on bookings yet (Day 1 requirement)
-- These will be added in later days through stored procedures/functions
