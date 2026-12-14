import { Outlet } from 'react-router-dom';
import Header from './Header.jsx';
import Footer from './Footer.jsx';

// Wraps every storefront route with the shared header + footer chrome so pages
// look complete. Admin uses its own minimal shell (no storefront chrome).
export default function Layout() {
  return (
    <>
      <Header />
      <Outlet />
      <Footer />
    </>
  );
}
