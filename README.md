# Nextcut - Day 1

An appointment booking platform for salons and barber shops built with React, Vite, and Supabase.

## 🚀 Stack

- **Frontend**: React 18 with Vite
- **Routing**: React Router v6
- **Backend**: Supabase (Auth + PostgreSQL)
- **Styling**: Plain CSS with CSS variables
- **Deployment**: Vercel (ready)

## 🎨 Features (Day 1)

### ✅ Completed

- **Authentication System**
  - Sign up with role selection (Customer or Owner)
  - Login/Logout
  - Protected routes with role-based access control
  
- **Theme System**
  - Light theme (cream background #FFF8F1)
  - Dark theme (black background #0B0B0B)
  - Orange accent color (#F97316)
  - Persistent theme selection (localStorage)
  - Theme toggle in navbar

- **Database Schema**
  - Profiles with role validation
  - Businesses, Services, Working Hours, Time Off
  - Bookings with exclusion constraint (no overlaps)
  - Row Level Security (RLS) policies
  - Auto-trigger for profile creation

- **Pages**
  - Home page with hero section
  - Sign Up / Login pages
  - Customer Dashboard (protected)
  - Owner Dashboard (protected)

- **UI/UX**
  - Fully responsive design
  - Mobile-friendly navbar
  - Smooth transitions and hover effects

## 📋 Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Set Up Supabase

1. Go to [Supabase](https://supabase.com) and create a new project
2. Wait for the database to be ready (this may take a few minutes)

### 3. Run the Database Schema

1. In your Supabase project, go to the **SQL Editor**
2. Copy the entire contents of `database/schema.sql`
3. Paste it into the SQL Editor
4. Click **Run** to execute

This will create:
- All tables (profiles, businesses, services, working_hours, time_off, bookings)
- Triggers for automatic profile creation
- RLS policies for secure data access
- Exclusion constraint for non-overlapping bookings

### 4. Configure Environment Variables

1. In Supabase, go to **Settings** → **API**
2. Copy your **Project URL** and **anon public** key
3. Open `.env` in the project root
4. Replace the placeholder values:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key-here
```

⚠️ **Important**: NEVER use the `service_role` key in the frontend! Only use the `anon` (public) key.

### 5. Run the Development Server

```bash
npm run dev
```

The app will open at `http://localhost:5173`

## 🧪 Testing Instructions

### Test Authentication Flow

1. **Sign Up as a Customer**
   - Click "Sign Up" in the navbar
   - Fill in your details
   - Select "Customer" as your role
   - Submit the form
   - You should be redirected to `/customer/dashboard`

2. **Sign Out**
   - Click "Log Out" in the navbar
   - You should be redirected to the home page

3. **Sign Up as an Owner**
   - Click "Sign Up" again
   - Use a different email
   - Select "Business Owner" as your role
   - Submit the form
   - You should be redirected to `/owner/dashboard`

4. **Test Login**
   - Log out if you're logged in
   - Click "Log In"
   - Enter the credentials you just created
   - You should be redirected to your appropriate dashboard

### Test Protected Routes

1. **Without Authentication**
   - Log out (if logged in)
   - Try to visit `http://localhost:5173/customer/dashboard`
   - You should be redirected to `/login`

2. **With Wrong Role**
   - Log in as a **customer**
   - Try to visit `http://localhost:5173/owner/dashboard`
   - You should be redirected to `/customer/dashboard`
   - Now log in as an **owner**
   - Try to visit `/customer/dashboard`
   - You should be redirected to `/owner/dashboard`

### Test Theme Toggle

1. Click the theme toggle button (🌙/☀️) in the navbar
2. The theme should switch between light and dark
3. Refresh the page
4. The theme should persist (same as before refresh)

### Test Responsive Design

1. Open browser DevTools (F12)
2. Toggle device toolbar (Ctrl+Shift+M or Cmd+Shift+M)
3. Test various screen sizes:
   - Mobile (375px)
   - Tablet (768px)
   - Desktop (1200px+)
4. All elements should be readable and accessible

### Verify Database

1. Go to Supabase → **Table Editor**
2. Check the `profiles` table
3. You should see your test user(s) with their roles
4. Verify the role is either "customer" or "owner" (no other values allowed)

### Test RLS Policies

The database has Row Level Security enabled. To verify:

1. In Supabase, go to **SQL Editor**
2. Run this query to verify your profile:

```sql
SELECT * FROM profiles WHERE id = auth.uid();
```

You should see your own profile data.

## 🗂️ Project Structure

```
nextcut/
├── database/
│   └── schema.sql          # Complete database schema
├── src/
│   ├── components/
│   │   ├── Layout.jsx      # Main layout with navbar
│   │   ├── Navbar.jsx      # Navigation bar with theme toggle
│   │   └── ProtectedRoute.jsx  # Route protection HOC
│   ├── contexts/
│   │   ├── AuthContext.jsx     # Authentication state & methods
│   │   └── ThemeContext.jsx    # Theme state & toggle
│   ├── lib/
│   │   └── supabase.js         # Supabase client initialization
│   ├── pages/
│   │   ├── Home.jsx            # Landing page with hero
│   │   ├── Login.jsx           # Login page
│   │   ├── SignUp.jsx          # Sign up with role selection
│   │   ├── CustomerDashboard.jsx  # Customer dashboard
│   │   └── OwnerDashboard.jsx     # Owner dashboard
│   ├── App.jsx             # Router setup
│   ├── main.jsx            # App entry point
│   └── index.css           # Global styles & theme variables
├── .env.example            # Environment variables template
├── .gitignore              # Git ignore rules
└── package.json            # Dependencies
```

## 🎨 Theme Colors

### Light Theme
- Background: `#FFF8F1` (cream)
- Secondary Background: `#FFFFFF` (white)
- Text: `#1A1A1A` (near-black)
- Accent: `#F97316` (orange)

### Dark Theme
- Background: `#0B0B0B` (black)
- Secondary Background: `#1A1A1A` (dark gray)
- Text: `#FFFFFF` (white)
- Accent: `#F97316` (orange)

## 🔐 Security Features

- RLS policies on all tables
- Role validation (customer or owner only)
- Protected routes with role-based access control
- Secure authentication with Supabase Auth
- No service_role key exposure
- Role cannot be changed after account creation

## 📦 Database Schema Summary

### Tables
- `profiles` - User profiles with role
- `businesses` - Business listings (owner-owned)
- `services` - Services offered by businesses
- `working_hours` - Business operating hours
- `time_off` - Business holidays/closures
- `bookings` - Appointment bookings (with overlap prevention)

### Key Features
- Auto-create profile on signup with role metadata
- Exclusion constraint prevents double-booking
- RLS ensures data privacy
- Cascading deletes for data integrity

## 🚧 Coming in Future Days

- Browse businesses and services
- Real-time booking availability
- Appointment management
- Business profile creation
- Service and working hours management
- Payment integration
- Notifications and reminders
- Reviews and ratings

## 🛠️ Build for Production

```bash
npm run build
```

The production-ready files will be in the `dist/` folder.

## 📝 Deploy to Vercel

1. Push your code to GitHub
2. Go to [Vercel](https://vercel.com)
3. Import your repository
4. Add environment variables in Vercel settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Deploy!

## 📄 License

MIT License - feel free to use this project however you'd like!

---

**Day 1 Complete! 🎉**

You now have a fully functional authentication system with role-based access control, a beautiful theme system, and a solid database foundation. Ready to build the booking features next!
