import { useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { StoreProvider } from './context/StoreContext.jsx';
import Layout from './components/Layout.jsx';

function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname, search]);
  return null;
}

import IndexPage from './pages/IndexPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ProductsPage from './pages/ProductsPage.jsx';
import ProductDetailPage from './pages/ProductDetailPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import { CartPage } from './pages/CartPage.jsx';
import { CheckoutPage } from './pages/CheckoutPage.jsx';
import {
  OrderSuccessPage, RegisterPage,
  ComplaintsPage, HelpPage, AboutPage, AboutSwahPage,
  TermsPage, PrivacyPolicyPage, ShippingPolicyPage,
  AccessoriesPage, LighterCasesPage, CategoriesPage,
  CategoryPage, SubcategoriesPage
} from './pages/StaticPages.jsx';
import AdminPage from './pages/Admin.jsx';

export default function App() {
  return (
    <StoreProvider>
      <ScrollToTop />
      <Routes>
        {/* Storefront routes wrapped in Layout (Header + Footer) */}
        <Route element={<Layout />}>
          <Route index element={<IndexPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="order-success" element={<OrderSuccessPage />} />
          <Route path="products/:id" element={<ProductDetailPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="complaints" element={<ComplaintsPage />} />
          <Route path="help" element={<HelpPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="about-swah" element={<AboutSwahPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="privacy-policy" element={<PrivacyPolicyPage />} />
          <Route path="shipping-policy" element={<ShippingPolicyPage />} />
          <Route path="return-refund" element={<ShippingPolicyPage />} />
          <Route path="accessories" element={<AccessoriesPage />} />
          <Route path="lighter-cases" element={<LighterCasesPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="category" element={<CategoryPage />} />
          <Route path="subcategories" element={<SubcategoriesPage />} />
          <Route path="*" element={<IndexPage />} />
        </Route>

        {/* Admin has its own minimal shell (no storefront chrome) */}
        <Route path="admin" element={<AdminPage />} />
      </Routes>
    </StoreProvider>
  );
}