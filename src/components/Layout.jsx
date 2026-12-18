import { Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import ScrollRail from './ScrollRail';
import DotField from './DotField';
import DemoBanner from './DemoBanner';

export default function Layout() {
  const location = useLocation();

  return (
    <>
      {/* Site-wide interactive dot background, behind all page content */}
      <DotField />
      <DemoBanner />
      <Navbar />
      {/* Keyed outlet so route changes replay entrance animations */}
      <main key={location.pathname} style={{ flex: 1, position: 'relative', zIndex: 1 }}>
        <Outlet />
      </main>
      <ScrollRail />
    </>
  );
}
