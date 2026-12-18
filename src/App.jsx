import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { DemoProvider } from './contexts/DemoContext';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import Home from './pages/Home';
import SignUp from './pages/SignUp';
import Login from './pages/Login';
import CustomerDashboard from './pages/CustomerDashboard';
import OwnerDashboard from './pages/OwnerDashboard';
import Salons from './pages/Salons';
import SalonPage from './pages/SalonPage';
import NotFound from './pages/NotFound';
import ErrorBoundary from './components/ErrorBoundary';

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <DemoProvider>
          <BrowserRouter>
            <ErrorBoundary hint="The page hit an unexpected error.">
            <Routes>
              <Route element={<Layout />}>
                {/* Public routes */}
                <Route path="/" element={<Home />} />
                <Route path="/signup" element={<SignUp />} />
                <Route path="/login" element={<Login />} />
                <Route path="/salons" element={<Salons />} />
                <Route path="/salons/:id" element={<SalonPage />} />

                {/* Customer protected routes */}
                <Route
                  path="/customer/dashboard"
                  element={
                    <ProtectedRoute requiredRole="customer">
                      <CustomerDashboard />
                    </ProtectedRoute>
                  }
                />

                {/* Owner protected routes */}
                <Route
                  path="/owner/dashboard"
                  element={
                    <ProtectedRoute requiredRole="owner">
                      <OwnerDashboard />
                    </ProtectedRoute>
                  }
                />

                {/* Catch-all */}
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
            </ErrorBoundary>
          </BrowserRouter>
        </DemoProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
