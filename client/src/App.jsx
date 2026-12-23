import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import PageTransition from './components/PageTransition';
import ProtectedRoute from './components/ProtectedRoute';
import LoadingScreen from './components/LoadingScreen';
import HomePage from './pages/HomePage';

// Public pages are split into small lazy chunks; dashboard and checkout pages
// never ship in the initial bundle (and never include the 3D hero).
const AboutPage = lazy(() => import('./pages/AboutPage'));
const ProductsPage = lazy(() => import('./pages/ProductsPage'));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage'));
const ShopPage = lazy(() => import('./pages/ShopPage'));
const ShopsPage = lazy(() => import('./pages/ShopsPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterBuyerPage = lazy(() => import('./pages/RegisterBuyerPage'));
const ApplySellerPage = lazy(() => import('./pages/ApplySellerPage'));
const BuyerDashboardPage = lazy(() => import('./pages/BuyerDashboardPage'));
const CartPage = lazy(() => import('./pages/CartPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const BuyerOrdersPage = lazy(() => import('./pages/BuyerOrdersPage'));
const PaymentDemoPage = lazy(() => import('./pages/PaymentDemoPage'));
const SellerDashboardPage = lazy(() => import('./pages/SellerDashboardPage'));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage'));
const UnauthorizedPage = lazy(() => import('./pages/UnauthorizedPage'));

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <PageTransition key={location.pathname}>
      <Suspense fallback={<LoadingScreen label="Chargement de la page..." />}>
        <Routes location={location}>
          <Route path="/" element={<HomePage />} />
          <Route path="/a-propos" element={<AboutPage />} />
          <Route path="/catalogue" element={<ProductsPage />} />
          <Route path="/produit/:id" element={<ProductDetailPage />} />
          <Route path="/boutiques" element={<ShopsPage />} />
          <Route path="/boutiques/:slug" element={<ShopPage />} />
          <Route path="/connexion" element={<LoginPage />} />
          <Route path="/inscription" element={<RegisterBuyerPage />} />
          <Route path="/devenir-vendeur" element={<ApplySellerPage />} />
          <Route path="/non-autorise" element={<UnauthorizedPage />} />

          <Route
            path="/acheteur"
            element={
              <ProtectedRoute allowedRoles={['BUYER']}>
                <BuyerDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/panier"
            element={
              <ProtectedRoute allowedRoles={['BUYER']}>
                <CartPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/commander"
            element={
              <ProtectedRoute allowedRoles={['BUYER']}>
                <CheckoutPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/commandes"
            element={
              <ProtectedRoute allowedRoles={['BUYER']}>
                <BuyerOrdersPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/paiement/:id"
            element={
              <ProtectedRoute allowedRoles={['BUYER']}>
                <PaymentDemoPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/vendeur"
            element={
              <ProtectedRoute allowedRoles={['SELLER_INDIVIDUAL', 'SELLER_BUSINESS']}>
                <SellerDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<HomePage />} />
        </Routes>
      </Suspense>
    </PageTransition>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
      <AuthProvider>
        <div className="flex min-h-screen flex-col bg-cream-100">
          <Navbar />
          <main className="flex-1">
            <AnimatedRoutes />
          </main>
          <Footer />
        </div>
      </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
