# Nextcut

A salon and barber booking platform where customers find shops, pick a barber, book a slot, and pay via UPI QR.

**Live demo:** [https://nextcut-salon-barber-booking-platfo-henna.vercel.app/](https://nextcut-salon-barber-booking-platfo-henna.vercel.app/)

Try it without signing up: click **Explore demo** on the home page.

---


## Screenshots

| Home | Salons list | Salon page |
|:---:|:---:|:---:|
| ![Home](docs/screenshots/home.png) | ![Salons](docs/screenshots/salons.png) | ![Salon page](docs/screenshots/salon-page.png) |

| Owner dashboard | My Bookings | UPI payment |
|:---:|:---:|:---:|
| ![Owner dashboard](docs/screenshots/owner-dashboard.png) | ![Bookings](docs/screenshots/bookings.png) | ![UPI payment](docs/screenshots/upi-payment.png) |

---

## Features

### Customers

- Search salons by name, service or city
- Salon page with map, hours, services, team and reviews
- Choose service, barber or "Any available", and date
- Live free slots in 15-minute steps
- Book and cancel up to 2 hours before the appointment
- My Bookings page with status and payment info
- Separate shop and barber reviews after a completed booking
- Pay at salon or UPI QR payment with a retry flow if the owner reports "not received"
- Demo mode with sample salons and no account needed

### Owners

- Business profile with name, description, address and photo
- Map pin picker for location
- Services with name, duration, price and active flag
- Working hours per weekday
- Days off calendar
- Team of barbers with their own calendars and service assignments
- Booking management: confirm, complete, cancel
- UPI payment confirmation: mark paid or "not received" (reopens payment)
- Stats: today's bookings, upcoming, monthly completed and revenue

### Platform

- Light and dark theme
- Animated dot background on public pages
- Responsive design

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React (Vite) |
| Routing | React Router |
| Backend | Supabase (Auth, PostgreSQL, Storage, RLS) |
| Maps | Leaflet with OpenStreetMap |
| QR codes | qrcode.react |
| Animations | framer-motion |
| Styling | Plain CSS |
| Hosting | Vercel |

---

## Engineering Highlights

- **Per-barber exclusion constraint** using `btree_gist` prevents double booking, including overlapping 30- and 60-minute appointments
- **Race-safe "Any available" barber assignment** loops through eligible barbers and retries on overlap conflict
- **Security definer SQL functions** with `SET search_path = public` for all booking, payment and owner operations
- **Row Level Security** on every table
- **Roles cannot be changed** after signup (RLS blocks `role` column updates)
- **Prices read from database only** — never trusted from the client
- **Reviews only after a completed booking** with one review per booking
- **UPI ID stored in a separate table** not publicly readable; only the booking's customer sees it via `get_payment_details`
- **Unpaid online bookings hold the slot** for 15 minutes, then auto-cancel
- **Asia/Kolkata timezone** for all date and time handling

---

## Getting Started

### Prerequisites

- Node.js 18+
- A Supabase account

### Install

```bash
git clone https://github.com/your-username/nextcut.git
cd nextcut
npm install
```

### Supabase Setup

1. Create a new project at [supabase.com](https://supabase.com)
2. Copy `.env.example` to `.env` and fill in your credentials:

```
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

3. Run the SQL files in the Supabase SQL Editor in this order:

```
database/schema.sql
database/day2.sql
database/day3.sql
database/day4.sql
database/day56.sql
database/location.sql
database/team.sql
database/reviews.sql
database/fix-reviews.sql
database/fix-rpc.sql
database/upi.sql
database/fix-upi.sql
database/upi-retry.sql
database/fix-booking.sql
database/security-fix.sql
```

After the last file, run:

```sql
NOTIFY pgrst, 'reload schema';
```

### Run

```bash
npm run dev
```

Open http://localhost:5173

### Try It

1. Sign up as **owner** — add a business, services, working hours and a barber
2. Sign up as **customer** — browse salons, book a slot
3. As owner, confirm the booking in the dashboard
4. As customer, review the shop and barber after the appointment

---

## Note on Obsolete Files

- `database/reviews.sql` is superseded by `database/fix-reviews.sql`
- `database/day56.sql` contains obsolete Razorpay columns (`razorpay_order_id`, `mark_booking_paid` with Razorpay parameters). Online payment now uses UPI; those columns and functions are unused.

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase anon/public key |

**Never use the `service_role` key in the frontend.**

---

## Demo Mode

Sample salons live in `src/data/demoSalons.js`. In demo mode:

- No database writes
- No real payments — the UPI screen shows a sample QR
- Works without signing up

---

## Project Structure

```
nextcut/
├── database/           # SQL migrations and fixes
├── docs/screenshots/   # README images
├── public/             # Static assets
├── src/
│   ├── components/     # React components
│   ├── contexts/       # Auth, theme, demo contexts
│   ├── data/           # Demo salon data
│   ├── lib/            # Utilities and Supabase client
│   ├── pages/          # Route components
│   └── index.css       # Global styles
├── .env.example
├── package.json
├── vercel.json
└── vite.config.js
```

---

## Limitations and Future Work

- UPI payments are confirmed manually by the owner; a payment gateway with webhooks could automate this
- For real salons, customers pay the owner's own UPI ID directly — Nextcut never holds or processes money
- No email or SMS notifications
- Barbers use shop-wide hours (no individual schedules)
- No refund flow

---

## Deployment on Vercel

1. Import the repository in Vercel
2. Framework preset: **Vite**
3. Build command: `npm run build`
4. Output directory: `dist`
5. Add environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
6. Deploy
7. Add your Vercel URL in Supabase: Authentication → URL Configuration → Site URL and Redirect URLs

---

## Author

**Dhruv Joshi** — Computer Engineering student

[Portfolio](https://myportfolio-dhruv-joshi-27.vercel.app/)
