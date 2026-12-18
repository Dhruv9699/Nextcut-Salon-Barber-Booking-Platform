import { createContext, useContext, useState, useEffect } from 'react';
import { DEMO_SALONS, DEMO_STAFF, DEMO_STAFF_REVIEWS } from '../data/demoSalons';

const DemoContext = createContext();

export function DemoProvider({ children }) {
  const [demoMode, setDemoMode] = useState(() => {
    // Initialize from sessionStorage
    return sessionStorage.getItem('nextcut_demo_mode') === 'true';
  });

  // Persist demo mode to sessionStorage
  useEffect(() => {
    if (demoMode) {
      sessionStorage.setItem('nextcut_demo_mode', 'true');
    } else {
      sessionStorage.removeItem('nextcut_demo_mode');
    }
  }, [demoMode]);

  const enableDemo = () => setDemoMode(true);
  const disableDemo = () => setDemoMode(false);

  // Get demo salons (for browsing)
  const getDemoSalons = () => {
    if (!demoMode) return [];
    return DEMO_SALONS.map(salon => ({
      ...salon,
      __isDemo: true,
    }));
  };

  // Get a single demo salon by ID
  const getDemoSalon = (id) => {
    if (!demoMode) return null;
    const salon = DEMO_SALONS.find(s => s.id === id);
    if (!salon) return null;
    return {
      business: {
        id: salon.id,
        name: salon.name,
        description: salon.description,
        address: salon.address,
        city: salon.city,
        phone: salon.phone,
        map_link: salon.map_link,
        photo_url: salon.photo_url,
        latitude: salon.latitude ?? null,
        longitude: salon.longitude ?? null,
        __isDemo: true,
      },
      services: salon.services,
      workingHours: salon.working_hours,
      daysOff: salon.days_off,
      reviews: salon.reviews || [],
    };
  };

  // ── Demo staff (barbers) ──────────────────────────────────────────────────

  const getDemoStaff = (salonId) => {
    if (!demoMode) return [];
    return (DEMO_STAFF[salonId] || []).map(st => ({ ...st }));
  };

  const getDemoStaffReviews = (staffId) => {
    if (!demoMode) return [];
    return DEMO_STAFF_REVIEWS[staffId] || [];
  };

  const getDemoStaffReviewStats = (staffId) => {
    const reviews = getDemoStaffReviews(staffId);
    if (!reviews.length) return { average_rating: 0, total_reviews: 0 };
    const sum = reviews.reduce((a, r) => a + r.rating, 0);
    return {
      average_rating: (Math.round((sum / reviews.length) * 10) / 10).toFixed(1),
      total_reviews: reviews.length,
    };
  };

  // staffId → { average_rating, total_reviews } for a whole demo salon
  const getDemoStaffStatsMap = (salonId) => {
    const map = {};
    getDemoStaff(salonId).forEach(st => { map[st.id] = getDemoStaffReviewStats(st.id); });
    return map;
  };

  // Busy slots per barber on a date (same shape as the RPC ranges)
  const getDemoStaffBusy = (staffId, date) => {
    if (!demoMode) return [];
    const salonId = String(staffId).slice(0, String(staffId).lastIndexOf('-st'));
    const staff = (DEMO_STAFF[salonId] || []).find(s => s.id === staffId);
    return staff?.busy_slots?.[date] || [];
  };

  // ── Demo shop reviews ─────────────────────────────────────────────────────

  const getDemoReviews = (salonId) => {
    if (!demoMode) return [];
    const salon = DEMO_SALONS.find(s => s.id === salonId);
    return salon?.reviews || [];
  };

  const getDemoReviewStats = (salonId) => {
    const reviews = getDemoReviews(salonId);
    if (reviews.length === 0) return { average_rating: 0, total_reviews: 0 };
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return {
      average_rating: (Math.round((sum / reviews.length) * 10) / 10).toFixed(1),
      total_reviews: reviews.length,
    };
  };

  // Shop-wide busy slots (legacy helper, kept for compatibility)
  const getDemoBusySlots = (salonId, date) => {
    if (!demoMode) return [];
    const salon = DEMO_SALONS.find(s => s.id === salonId);
    if (!salon) return [];
    return salon.busy_slots[date] || [];
  };

  const value = {
    demoMode,
    enableDemo,
    disableDemo,
    getDemoSalons,
    getDemoSalon,
    getDemoBusySlots,
    getDemoReviews,
    getDemoReviewStats,
    getDemoStaff,
    getDemoStaffReviews,
    getDemoStaffReviewStats,
    getDemoStaffStatsMap,
    getDemoStaffBusy,
  };

  return (
    <DemoContext.Provider value={value}>
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo() {
  const context = useContext(DemoContext);
  if (!context) {
    throw new Error('useDemo must be used within DemoProvider');
  }
  return context;
}
