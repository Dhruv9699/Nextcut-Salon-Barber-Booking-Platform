// Demo salons for Nextcut — fictional businesses with made-up names and addresses
// These never mix with real database data

export const DEMO_SALONS = [
  {
    id: 'demo-1',
    name: 'The Sharp Edge',
    description: "Premium men's grooming with classic cuts and modern styles",
    address: 'Shop 12, Silver Plaza, Station Road',
    city: 'Virar West',
    phone: null,
    map_link: 'https://maps.google.com/?q=Virar+West+Mumbai',
    photo_url: '/demo-photos/the-sharp-edge.webp',
    type: 'Barber Shop',
    services: [
      { id: 'demo-1-s1', name: 'Classic Haircut', duration_minutes: 30, price: 250, is_active: true },
      { id: 'demo-1-s2', name: 'Beard Trim & Shape', duration_minutes: 20, price: 150, is_active: true },
      { id: 'demo-1-s3', name: 'Hot Towel Shave', duration_minutes: 25, price: 200, is_active: true },
      { id: 'demo-1-s4', name: 'Hair + Beard Combo', duration_minutes: 45, price: 350, is_active: true },
    ],
    working_hours: [
      { weekday: 1, open_time: '09:00', close_time: '20:00' },
      { weekday: 2, open_time: '09:00', close_time: '20:00' },
      { weekday: 3, open_time: '09:00', close_time: '20:00' },
      { weekday: 4, open_time: '09:00', close_time: '20:00' },
      { weekday: 5, open_time: '09:00', close_time: '20:00' },
      { weekday: 6, open_time: '09:00', close_time: '21:00' },
      { weekday: 0, open_time: '10:00', close_time: '18:00' },
    ],
    days_off: [],
    // Simulate some busy slots (2026-12-18 and 2026-12-19)
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T10:00:00+05:30', slot_end: '2026-12-18T10:30:00+05:30' },
        { slot_start: '2026-12-18T14:00:00+05:30', slot_end: '2026-12-18T14:30:00+05:30' },
        { slot_start: '2026-12-18T16:30:00+05:30', slot_end: '2026-12-18T17:00:00+05:30' },
      ],
      '2026-12-19': [
        { slot_start: '2026-12-19T11:00:00+05:30', slot_end: '2026-12-19T11:30:00+05:30' },
        { slot_start: '2026-12-19T15:00:00+05:30', slot_end: '2026-12-19T15:45:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-1-r1', rating: 5, comment: "Best haircut I've had in years. Very professional and clean place.", customer_first_name: 'Rahul', created_at: '2026-12-10T14:30:00Z', is_sample: true },
      { id: 'demo-1-r2', rating: 4, comment: 'Good beard trim, reasonable prices. Will come again.', customer_first_name: 'Amit', created_at: '2026-12-08T11:00:00Z', is_sample: true },
      { id: 'demo-1-r3', rating: 5, comment: 'The hot towel shave was amazing! Highly recommend.', customer_first_name: 'Vikram', created_at: '2026-12-05T16:00:00Z', is_sample: true },
    ],
  },
  {
    id: 'demo-2',
    name: 'Glamour Studio',
    description: 'Full-service unisex salon with hair, skin and beauty treatments',
    address: 'First Floor, Sunrise Complex, Main Road',
    city: 'Vasai East',
    phone: null,
    map_link: 'https://maps.google.com/?q=Vasai+East+Mumbai',
    photo_url: '/demo-photos/glamour-studio.webp',
    type: 'Unisex Salon',
    services: [
      { id: 'demo-2-s1', name: "Women's Cut & Style", duration_minutes: 60, price: 800, is_active: true },
      { id: 'demo-2-s2', name: "Men's Haircut", duration_minutes: 30, price: 350, is_active: true },
      { id: 'demo-2-s3', name: 'Hair Spa Treatment', duration_minutes: 90, price: 1500, is_active: true },
      { id: 'demo-2-s4', name: 'Facial (Basic)', duration_minutes: 45, price: 600, is_active: true },
      { id: 'demo-2-s5', name: 'Manicure + Pedicure', duration_minutes: 75, price: 900, is_active: true },
    ],
    working_hours: [
      { weekday: 2, open_time: '10:00', close_time: '20:00' },
      { weekday: 3, open_time: '10:00', close_time: '20:00' },
      { weekday: 4, open_time: '10:00', close_time: '20:00' },
      { weekday: 5, open_time: '10:00', close_time: '20:00' },
      { weekday: 6, open_time: '10:00', close_time: '21:00' },
      { weekday: 0, open_time: '11:00', close_time: '19:00' },
    ],
    days_off: [],
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T11:00:00+05:30', slot_end: '2026-12-18T12:00:00+05:30' },
        { slot_start: '2026-12-18T15:00:00+05:30', slot_end: '2026-12-18T16:30:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-2-r1', rating: 5, comment: 'Loved the hair spa treatment! My hair feels so soft now.', customer_first_name: 'Priya', created_at: '2026-12-12T15:00:00Z', is_sample: true },
      { id: 'demo-2-r2', rating: 4, comment: 'Good facial, relaxing atmosphere. Staff was friendly.', customer_first_name: 'Neha', created_at: '2026-12-09T13:00:00Z', is_sample: true },
      { id: 'demo-2-r3', rating: 5, comment: 'Best manicure pedicure in Vasai. Very hygienic.', customer_first_name: 'Sneha', created_at: '2026-12-06T17:00:00Z', is_sample: true },
      { id: 'demo-2-r4', rating: 4, comment: 'Nice salon, got a good haircut. Slightly expensive but worth it.', customer_first_name: 'Karan', created_at: '2026-12-03T12:00:00Z', is_sample: true },
    ],
  },
  {
    id: 'demo-3',
    name: 'Quick Cuts',
    description: 'No-frills budget barber for fast, quality haircuts',
    address: 'Near Bus Depot, Opposite Canara Bank',
    city: 'Nalasopara West',
    phone: null,
    map_link: 'https://maps.google.com/?q=Nalasopara+West+Mumbai',
    photo_url: '/demo-photos/quick-cuts.webp',
    type: 'Budget Barber',
    services: [
      { id: 'demo-3-s1', name: 'Basic Haircut', duration_minutes: 20, price: 120, is_active: true },
      { id: 'demo-3-s2', name: 'Beard Trim', duration_minutes: 15, price: 80, is_active: true },
      { id: 'demo-3-s3', name: 'Buzz Cut', duration_minutes: 15, price: 100, is_active: true },
      { id: 'demo-3-s4', name: 'Kids Haircut (under 12)', duration_minutes: 20, price: 100, is_active: true },
    ],
    working_hours: [
      { weekday: 1, open_time: '08:00', close_time: '20:00' },
      { weekday: 2, open_time: '08:00', close_time: '20:00' },
      { weekday: 3, open_time: '08:00', close_time: '20:00' },
      { weekday: 4, open_time: '08:00', close_time: '20:00' },
      { weekday: 5, open_time: '08:00', close_time: '20:00' },
      { weekday: 6, open_time: '08:00', close_time: '21:00' },
      { weekday: 0, open_time: '09:00', close_time: '17:00' },
    ],
    days_off: [],
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T09:00:00+05:30', slot_end: '2026-12-18T09:20:00+05:30' },
        { slot_start: '2026-12-18T12:00:00+05:30', slot_end: '2026-12-18T12:20:00+05:30' },
        { slot_start: '2026-12-18T17:00:00+05:30', slot_end: '2026-12-18T17:20:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-3-r1', rating: 4, comment: 'Quick and cheap. Perfect for a basic cut.', customer_first_name: 'Raj', created_at: '2026-12-11T10:00:00Z', is_sample: true },
      { id: 'demo-3-r2', rating: 5, comment: 'Best budget barber in the area. No frills, just good cuts.', customer_first_name: 'Suresh', created_at: '2026-12-07T14:00:00Z', is_sample: true },
    ],
  },
  {
    id: 'demo-4',
    name: 'Bella Hair Lounge',
    description: 'Ladies-only salon specializing in bridal makeup and hair extensions',
    address: '2nd Floor, Crystal Tower, Link Road',
    city: 'Borivali West',
    phone: null,
    map_link: 'https://maps.google.com/?q=Borivali+West+Mumbai',
    photo_url: '/demo-photos/bella-hair-lounge.webp',
    type: "Women's Salon",
    services: [
      { id: 'demo-4-s1', name: 'Cut & Blow Dry', duration_minutes: 45, price: 700, is_active: true },
      { id: 'demo-4-s2', name: 'Hair Coloring (Full)', duration_minutes: 120, price: 2500, is_active: true },
      { id: 'demo-4-s3', name: 'Keratin Treatment', duration_minutes: 150, price: 3500, is_active: true },
      { id: 'demo-4-s4', name: 'Bridal Makeup Package', duration_minutes: 180, price: 8000, is_active: true },
      { id: 'demo-4-s5', name: 'Threading (Eyebrows)', duration_minutes: 15, price: 100, is_active: true },
      { id: 'demo-4-s6', name: 'Waxing (Full Arms)', duration_minutes: 30, price: 400, is_active: true },
    ],
    working_hours: [
      { weekday: 1, open_time: '10:00', close_time: '19:00' },
      { weekday: 2, open_time: '10:00', close_time: '19:00' },
      { weekday: 3, open_time: '10:00', close_time: '19:00' },
      { weekday: 4, open_time: '10:00', close_time: '19:00' },
      { weekday: 5, open_time: '10:00', close_time: '19:00' },
      { weekday: 6, open_time: '10:00', close_time: '20:00' },
      { weekday: 0, open_time: '11:00', close_time: '18:00' },
    ],
    days_off: [],
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T11:00:00+05:30', slot_end: '2026-12-18T11:45:00+05:30' },
        { slot_start: '2026-12-18T14:00:00+05:30', slot_end: '2026-12-18T16:00:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-4-r1', rating: 5, comment: 'Got my bridal makeup done here. Absolutely stunning work!', customer_first_name: 'Anjali', created_at: '2026-12-13T18:00:00Z', is_sample: true },
      { id: 'demo-4-r2', rating: 5, comment: 'The keratin treatment transformed my hair. Worth every rupee.', customer_first_name: 'Meera', created_at: '2026-12-10T11:00:00Z', is_sample: true },
      { id: 'demo-4-r3', rating: 4, comment: 'Great hair color, very professional stylists.', customer_first_name: 'Pooja', created_at: '2026-12-04T15:00:00Z', is_sample: true },
    ],
  },
  {
    id: 'demo-5',
    name: 'Fades & Blades',
    description: 'Modern barbershop with skilled fade specialists',
    address: 'Shop 7, Green Avenue, Next to Metro Station',
    city: 'Virar East',
    phone: null,
    map_link: 'https://maps.google.com/?q=Virar+East+Mumbai',
    photo_url: '/demo-photos/fades-and-blades.webp',
    type: 'Barber Shop',
    services: [
      { id: 'demo-5-s1', name: 'Skin Fade', duration_minutes: 40, price: 400, is_active: true },
      { id: 'demo-5-s2', name: 'Taper Fade', duration_minutes: 35, price: 350, is_active: true },
      { id: 'demo-5-s3', name: 'Beard Sculpting', duration_minutes: 25, price: 200, is_active: true },
      { id: 'demo-5-s4', name: 'Hair Design / Line Up', duration_minutes: 20, price: 150, is_active: true },
      { id: 'demo-5-s5', name: 'Complete Grooming Package', duration_minutes: 60, price: 550, is_active: true },
    ],
    working_hours: [
      { weekday: 1, open_time: '10:00', close_time: '21:00' },
      { weekday: 2, open_time: '10:00', close_time: '21:00' },
      { weekday: 3, open_time: '10:00', close_time: '21:00' },
      { weekday: 4, open_time: '10:00', close_time: '21:00' },
      { weekday: 5, open_time: '10:00', close_time: '21:00' },
      { weekday: 6, open_time: '10:00', close_time: '22:00' },
      { weekday: 0, open_time: '11:00', close_time: '20:00' },
    ],
    days_off: [],
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T12:00:00+05:30', slot_end: '2026-12-18T12:40:00+05:30' },
        { slot_start: '2026-12-18T16:00:00+05:30', slot_end: '2026-12-18T17:00:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-5-r1', rating: 5, comment: 'Best skin fade in Virar! These guys know their craft.', customer_first_name: 'Arjun', created_at: '2026-12-14T13:00:00Z', is_sample: true },
      { id: 'demo-5-r2', rating: 5, comment: 'The complete grooming package is excellent value.', customer_first_name: 'Rohan', created_at: '2026-12-11T16:00:00Z', is_sample: true },
      { id: 'demo-5-r3', rating: 4, comment: 'Great beard sculpting. Very detailed work.', customer_first_name: 'Siddharth', created_at: '2026-12-08T10:00:00Z', is_sample: true },
    ],
  },
  {
    id: 'demo-6',
    name: 'Style Street Salon',
    description: 'Trendy unisex salon with international styling techniques',
    address: 'Ground Floor, Paradise Residency',
    city: 'Vasai West',
    phone: null,
    map_link: 'https://maps.google.com/?q=Vasai+West+Mumbai',
    photo_url: '/demo-photos/style-street-salon.webp',
    type: 'Unisex Salon',
    services: [
      { id: 'demo-6-s1', name: 'Haircut (Men)', duration_minutes: 30, price: 400, is_active: true },
      { id: 'demo-6-s2', name: 'Haircut (Women)', duration_minutes: 50, price: 900, is_active: true },
      { id: 'demo-6-s3', name: 'Hair Straightening', duration_minutes: 120, price: 2000, is_active: true },
      { id: 'demo-6-s4', name: 'Global Color', duration_minutes: 90, price: 2200, is_active: true },
      { id: 'demo-6-s5', name: 'Blow Dry & Style', duration_minutes: 30, price: 500, is_active: true },
    ],
    working_hours: [
      { weekday: 1, open_time: '10:30', close_time: '20:30' },
      { weekday: 2, open_time: '10:30', close_time: '20:30' },
      { weekday: 3, open_time: '10:30', close_time: '20:30' },
      { weekday: 4, open_time: '10:30', close_time: '20:30' },
      { weekday: 5, open_time: '10:30', close_time: '20:30' },
      { weekday: 6, open_time: '10:30', close_time: '21:30' },
      { weekday: 0, open_time: '11:30', close_time: '19:30' },
    ],
    days_off: [],
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T13:00:00+05:30', slot_end: '2026-12-18T13:50:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-6-r1', rating: 4, comment: 'Good hair straightening, happy with the results.', customer_first_name: 'Kavita', created_at: '2026-12-09T14:00:00Z', is_sample: true },
      { id: 'demo-6-r2', rating: 5, comment: 'International styling techniques really show. Very modern cuts.', customer_first_name: 'Divya', created_at: '2026-12-05T11:00:00Z', is_sample: true },
    ],
  },
  {
    id: 'demo-7',
    name: 'The Clipper Zone',
    description: 'Walk-in barber with quick service and friendly staff',
    address: 'Corner Shop, Market Square',
    city: 'Nalasopara East',
    phone: null,
    map_link: 'https://maps.google.com/?q=Nalasopara+East+Mumbai',
    photo_url: '/demo-photos/the-clipper-zone.webp',
    type: 'Barber Shop',
    services: [
      { id: 'demo-7-s1', name: 'Standard Cut', duration_minutes: 25, price: 180, is_active: true },
      { id: 'demo-7-s2', name: 'Crew Cut', duration_minutes: 20, price: 150, is_active: true },
      { id: 'demo-7-s3', name: 'Shave', duration_minutes: 20, price: 120, is_active: true },
      { id: 'demo-7-s4', name: 'Cut + Shave Combo', duration_minutes: 40, price: 250, is_active: true },
    ],
    working_hours: [
      { weekday: 1, open_time: '09:00', close_time: '21:00' },
      { weekday: 2, open_time: '09:00', close_time: '21:00' },
      { weekday: 3, open_time: '09:00', close_time: '21:00' },
      { weekday: 4, open_time: '09:00', close_time: '21:00' },
      { weekday: 5, open_time: '09:00', close_time: '21:00' },
      { weekday: 6, open_time: '09:00', close_time: '22:00' },
      { weekday: 0, open_time: '10:00', close_time: '19:00' },
    ],
    days_off: [],
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T10:30:00+05:30', slot_end: '2026-12-18T10:50:00+05:30' },
        { slot_start: '2026-12-18T15:00:00+05:30', slot_end: '2026-12-18T15:40:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-7-r1', rating: 4, comment: 'Quick service, friendly staff. Good for walk-ins.', customer_first_name: 'Prashant', created_at: '2026-12-12T09:00:00Z', is_sample: true },
      { id: 'demo-7-r2', rating: 5, comment: 'Best value for money in Nalasopara. Clean and efficient.', customer_first_name: 'Nitin', created_at: '2026-12-08T17:00:00Z', is_sample: true },
    ],
  },
  {
    id: 'demo-8',
    name: 'Sapphire Beauty Bar',
    description: 'Premium ladies salon with luxury services',
    address: '3rd Floor, Elite Mall, Western Express Highway',
    city: 'Borivali East',
    phone: null,
    map_link: 'https://maps.google.com/?q=Borivali+East+Mumbai',
    photo_url: '/demo-photos/sapphire-beauty-bar.webp',
    type: "Women's Salon",
    services: [
      { id: 'demo-8-s1', name: 'Signature Haircut', duration_minutes: 60, price: 1200, is_active: true },
      { id: 'demo-8-s2', name: 'Balayage Highlights', duration_minutes: 150, price: 4500, is_active: true },
      { id: 'demo-8-s3', name: 'Luxury Facial', duration_minutes: 75, price: 2000, is_active: true },
      { id: 'demo-8-s4', name: 'Gel Nails (Full Set)', duration_minutes: 90, price: 1500, is_active: true },
      { id: 'demo-8-s5', name: 'Bridal Hair Trial', duration_minutes: 90, price: 1800, is_active: true },
      { id: 'demo-8-s6', name: 'Deep Conditioning Treatment', duration_minutes: 60, price: 1000, is_active: true },
      { id: 'demo-8-s7', name: 'Eyebrow Microblading Consultation', duration_minutes: 30, price: 500, is_active: true },
    ],
    working_hours: [
      { weekday: 2, open_time: '11:00', close_time: '20:00' },
      { weekday: 3, open_time: '11:00', close_time: '20:00' },
      { weekday: 4, open_time: '11:00', close_time: '20:00' },
      { weekday: 5, open_time: '11:00', close_time: '20:00' },
      { weekday: 6, open_time: '11:00', close_time: '21:00' },
      { weekday: 0, open_time: '12:00', close_time: '19:00' },
    ],
    days_off: [],
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T13:00:00+05:30', slot_end: '2026-12-18T14:00:00+05:30' },
        { slot_start: '2026-12-18T16:00:00+05:30', slot_end: '2026-12-18T17:30:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-8-r1', rating: 5, comment: 'Luxury experience! The balayage highlights are gorgeous.', customer_first_name: 'Ishita', created_at: '2026-12-13T16:00:00Z', is_sample: true },
      { id: 'demo-8-r2', rating: 5, comment: 'Best gel nails I have ever gotten. Lasted over 3 weeks!', customer_first_name: 'Tanvi', created_at: '2026-12-10T12:00:00Z', is_sample: true },
      { id: 'demo-8-r3', rating: 4, comment: 'Premium prices but premium quality. Great for special occasions.', customer_first_name: 'Ritu', created_at: '2026-12-06T14:00:00Z', is_sample: true },
    ],
  },
  {
    id: 'demo-9',
    name: 'Urban Trims',
    description: 'Contemporary barber with music and chill vibes',
    address: 'Shop 15, Central Plaza, Station Road',
    city: 'Andheri West',
    phone: null,
    map_link: 'https://maps.google.com/?q=Andheri+West+Mumbai',
    photo_url: '/demo-photos/urban-trims.webp',
    type: 'Barber Shop',
    services: [
      { id: 'demo-9-s1', name: 'Urban Cut', duration_minutes: 35, price: 500, is_active: true },
      { id: 'demo-9-s2', name: 'Pompadour Styling', duration_minutes: 45, price: 600, is_active: true },
      { id: 'demo-9-s3', name: 'Beard Trim & Oil', duration_minutes: 25, price: 300, is_active: true },
      { id: 'demo-9-s4', name: 'Head Massage', duration_minutes: 20, price: 250, is_active: true },
      { id: 'demo-9-s5', name: 'Full Service (Cut+Beard+Massage)', duration_minutes: 75, price: 900, is_active: true },
    ],
    working_hours: [
      { weekday: 1, open_time: '11:00', close_time: '22:00' },
      { weekday: 2, open_time: '11:00', close_time: '22:00' },
      { weekday: 3, open_time: '11:00', close_time: '22:00' },
      { weekday: 4, open_time: '11:00', close_time: '22:00' },
      { weekday: 5, open_time: '11:00', close_time: '23:00' },
      { weekday: 6, open_time: '11:00', close_time: '23:00' },
      { weekday: 0, open_time: '12:00', close_time: '21:00' },
    ],
    days_off: [],
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T14:00:00+05:30', slot_end: '2026-12-18T14:35:00+05:30' },
        { slot_start: '2026-12-18T18:00:00+05:30', slot_end: '2026-12-18T19:15:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-9-r1', rating: 5, comment: 'Love the vibe here! Good music, great cuts. Urban feel.', customer_first_name: 'Kunal', created_at: '2026-12-14T20:00:00Z', is_sample: true },
      { id: 'demo-9-r2', rating: 5, comment: 'The head massage after the cut is heavenly. Very relaxing.', customer_first_name: 'Harsh', created_at: '2026-12-11T15:00:00Z', is_sample: true },
      { id: 'demo-9-r3', rating: 4, comment: 'Trendy place, good stylists. Bit pricey for Andheri.', customer_first_name: 'Aditya', created_at: '2026-12-07T18:00:00Z', is_sample: true },
    ],
  },
  {
    id: 'demo-10',
    name: 'Spa Retreat',
    description: 'Full-service spa and salon for men and women',
    address: '1st Floor, Diamond Plaza, SV Road',
    city: 'Bandra West',
    phone: null,
    map_link: 'https://maps.google.com/?q=Bandra+West+Mumbai',
    photo_url: '/demo-photos/spa-retreat.webp',
    type: 'Unisex Salon',
    services: [
      { id: 'demo-10-s1', name: 'Cut & Style (Men)', duration_minutes: 40, price: 650, is_active: true },
      { id: 'demo-10-s2', name: 'Cut & Style (Women)', duration_minutes: 70, price: 1400, is_active: true },
      { id: 'demo-10-s3', name: 'Full Body Massage', duration_minutes: 90, price: 2500, is_active: true },
      { id: 'demo-10-s4', name: 'Aromatherapy Session', duration_minutes: 60, price: 1800, is_active: true },
      { id: 'demo-10-s5', name: 'Hair Spa + Massage Combo', duration_minutes: 120, price: 3000, is_active: true },
      { id: 'demo-10-s6', name: 'Nail Art (Both Hands)', duration_minutes: 60, price: 800, is_active: true },
    ],
    working_hours: [
      { weekday: 1, open_time: '10:00', close_time: '21:00' },
      { weekday: 2, open_time: '10:00', close_time: '21:00' },
      { weekday: 3, open_time: '10:00', close_time: '21:00' },
      { weekday: 4, open_time: '10:00', close_time: '21:00' },
      { weekday: 5, open_time: '10:00', close_time: '22:00' },
      { weekday: 6, open_time: '10:00', close_time: '22:00' },
      { weekday: 0, open_time: '11:00', close_time: '20:00' },
    ],
    days_off: [],
    busy_slots: {
      '2026-12-18': [
        { slot_start: '2026-12-18T12:00:00+05:30', slot_end: '2026-12-18T13:10:00+05:30' },
        { slot_start: '2026-12-18T15:30:00+05:30', slot_end: '2026-12-18T17:00:00+05:30' },
      ],
    },
    reviews: [
      { id: 'demo-10-r1', rating: 5, comment: 'Full body massage was incredibly relaxing. Best spa in Bandra.', customer_first_name: 'Shreya', created_at: '2026-12-15T14:00:00Z', is_sample: true },
      { id: 'demo-10-r2', rating: 4, comment: 'Good aromatherapy session. Staff is well trained.', customer_first_name: 'Varun', created_at: '2026-12-12T11:00:00Z', is_sample: true },
      { id: 'demo-10-r3', rating: 5, comment: 'The hair spa massage combo is amazing value. Highly recommend!', customer_first_name: 'Aisha', created_at: '2026-12-08T16:00:00Z', is_sample: true },
      { id: 'demo-10-r4', rating: 4, comment: 'Nice ambiance, professional service. A bit on the expensive side.', customer_first_name: 'Karan', created_at: '2026-12-04T13:00:00Z', is_sample: true },
    ],
  },
];


// ============================================================================
// DEMO TEAM (barbers) — invented, first names only, clearly sample data.
// Generated deterministically from the salon list so every service is covered
// by at least one barber and each barber has a few busy slots.
// ============================================================================

const STAFF_NAME_POOL = [
  'Rajesh', 'Imran', 'Salman', 'Farhan', 'Kabir',
  'Nikhil', 'Arjun', 'Sameer', 'Vivek', 'Tarun',
  'Prakash', 'Deepak', 'Irfan', 'Yash', 'Omkar',
  'Manoj', 'Sahil', 'Rizwan', 'Ganesh', 'Akash',
  'Paresh', 'Nitin', 'Zaid', 'Rakesh', 'Dinesh',
  'Karan', 'Faizan', 'Rohit', 'Sujay', 'Milind',
];

const SPECIALITIES = [
  'Classic cuts', 'Fades & tapers', 'Beard sculpting', 'Kids haircuts',
  'Styling & blowouts', 'Colour & highlights', 'Shaves & grooming',
];

function buildDemoStaff() {
  const map = {};
  let nameCursor = 0;

  DEMO_SALONS.forEach((salon, idx) => {
    const count = 2 + (idx % 3); // 2..4 barbers per salon
    const svcIds = salon.services.map(s => s.id);

    const staff = [];
    for (let s = 0; s < count; s++) {
      const id = `${salon.id}-st${s + 1}`;
      // Every staff performs a rotating slice; slice 0 also takes everything,
      // so all services stay covered even for single-service salons.
      const sliceCount = Math.max(1, Math.ceil(svcIds.length / count));
      const start = (s * sliceCount) % Math.max(1, svcIds.length);
      const service_ids = s === 0
        ? [...svcIds]
        : Array.from({ length: sliceCount }, (_, k) => svcIds[(start + k) % svcIds.length]);

      // Busy slots: reuse the salon's sample busy ranges, split across barbers
      // so different barbers are busy at different times.
      const busy = {};
      Object.entries(salon.busy_slots || {}).forEach(([date, ranges]) => {
        busy[date] = ranges.filter((_, r) => r % count === s);
      });

      staff.push({
        id,
        salon_id: salon.id,
        name: STAFF_NAME_POOL[nameCursor++ % STAFF_NAME_POOL.length],
        speciality: SPECIALITIES[(idx + s) % SPECIALITIES.length],
        bio: 'Sample barber profile for the demo.',
        photo_url: null,
        avatar_hue: (idx * 40 + s * 90) % 360,
        service_ids: [...new Set(service_ids)],
        busy_slots: busy,
        __isDemo: true,
      });
    }

    map[salon.id] = staff;
  });

  return map;
}

export const DEMO_STAFF = buildDemoStaff();

// A couple of sample barber reviews per salon (never on real salons).
function buildDemoStaffReviews() {
  const map = {};
  Object.values(DEMO_STAFF).flat().forEach((st, i) => {
    const n = i % 3; // 0..2 reviews each
    if (n === 0) { map[st.id] = []; return; }
    map[st.id] = Array.from({ length: n }, (_, k) => ({
      id: `${st.id}-r${k + 1}`,
      rating: k === 0 ? 5 : 4,
      comment: null,
      customer_first_name: ['Amit', 'Sana', 'Joy'][(i + k) % 3],
      created_at: '2026-12-10T10:00:00Z',
      is_sample: true,
    }));
  });
  return map;
}

export const DEMO_STAFF_REVIEWS = buildDemoStaffReviews();

// ============================================================================
// DEMO LOCATIONS — fixed coordinates near each demo salon's area.
// The customer map renders these without any geocoding call (tiles only).
// ============================================================================

const AREA_COORDS = {
  Virar:       [19.4560, 72.8034],
  Vasai:       [19.3910, 72.8397],
  Nalasopara:  [19.2374, 72.7608],
  Borivali:    [19.2307, 72.8567],
  Andheri:     [19.1136, 72.8697],
  Bandra:      [19.0596, 72.8295],
};

DEMO_SALONS.forEach((salon, i) => {
  const area = Object.keys(AREA_COORDS).find(k => salon.city.includes(k)) || 'Bandra';
  const [baseLat, baseLng] = AREA_COORDS[area];
  // Deterministic tiny offsets so demo pins don't stack on one point.
  const dLat = ((i % 5) - 2) * 0.0035;
  const dLng = (((i + 2) % 5) - 2) * 0.0035;
  salon.latitude  = Number((baseLat + dLat).toFixed(6));
  salon.longitude = Number((baseLng + dLng).toFixed(6));
});
