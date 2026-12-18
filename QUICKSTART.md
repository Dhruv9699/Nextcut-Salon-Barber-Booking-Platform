# Nextcut - Quick Start Guide

Get up and running in 5 minutes!

## Step 1: Install Dependencies (30 seconds)

```bash
npm install
```

## Step 2: Set Up Supabase (2 minutes)

1. Go to [https://supabase.com](https://supabase.com) and create a new project
2. Wait for your database to initialize
3. Go to **SQL Editor** in the Supabase dashboard
4. Open `database/schema.sql` from this project
5. Copy the entire file contents
6. Paste into the SQL Editor
7. Click **Run** (or press Ctrl+Enter)
8. Wait for "Success. No rows returned" message

## Step 3: Get Your API Keys (1 minute)

1. In Supabase, go to **Settings** → **API**
2. Find these two values:
   - **Project URL** (looks like: `https://xxxxx.supabase.co`)
   - **anon public** key (long string starting with `eyJ...`)

## Step 4: Configure Environment (30 seconds)

1. Open the `.env` file in your project root
2. Replace the placeholder values:

```env
VITE_SUPABASE_URL=https://your-actual-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.your-actual-key-here
```

⚠️ Make sure to use the **anon** key, NOT the service_role key!

## Step 5: Run the App (10 seconds)

```bash
npm run dev
```

Open your browser to `http://localhost:5173`

## Step 6: Test It Out! (1 minute)

1. Click **Sign Up**
2. Create an account (choose "Customer" or "Business Owner")
3. You'll be automatically logged in and redirected to your dashboard
4. Try the theme toggle (🌙/☀️ button in the navbar)
5. Log out and log back in to verify everything works

## 🎉 You're Done!

You now have a fully functional authentication system with:
- ✅ User registration with role selection
- ✅ Login/logout
- ✅ Protected dashboards
- ✅ Light/dark theme toggle
- ✅ Secure database with RLS

## Need Help?

Check `README.md` for detailed testing instructions and troubleshooting.

## Common Issues

### "Invalid API key"
- Double-check you copied the **anon public** key (not service_role)
- Make sure there are no extra spaces in your `.env` file

### "Relation 'profiles' does not exist"
- Run the `database/schema.sql` file in Supabase SQL Editor
- Make sure the query completed successfully

### "Cannot read properties of undefined"
- Clear your browser cache and localStorage
- Restart the dev server

### Port already in use
- Vite will automatically try port 5174, 5175, etc.
- Or kill the process using port 5173

---

**Happy coding! 🚀**
