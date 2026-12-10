import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { GuestRoute } from "@/components/auth/GuestRoute";
import { CatalogRoute } from "@/components/auth/CatalogRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Skeleton } from "@/components/motion/Skeleton";

// Lazy-loaded pages
const AuthPage = lazy(() =>
  import("@/pages/auth/AuthPage").then((m) => ({ default: m.AuthPage }))
);
const ProfilePage = lazy(() =>
  import("@/pages/profile/ProfilePage").then((m) => ({ default: m.ProfilePage }))
);
const OrderCatalogPage = lazy(() =>
  import("@/pages/catalog/OrderCatalogPage").then((m) => ({ default: m.OrderCatalogPage }))
);
const ProductDetailPage = lazy(() =>
  import("@/pages/catalog/ProductDetailPage").then((m) => ({ default: m.ProductDetailPage }))
);
const NotFoundPage = lazy(() =>
  import("@/pages/errors/NotFoundPage").then((m) => ({ default: m.NotFoundPage }))
);

const PageLoader = () => (
  <div style={{ maxWidth: 1360, margin: "0 auto", padding: "36px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
    <Skeleton height={48} rounded="lg" />
    <Skeleton height={200} rounded="lg" />
    <Skeleton height={120} rounded="lg" />
  </div>
);

export const router = createBrowserRouter([
  // Guest-only auth routes
  {
    path: "/login",
    element: (
      <GuestRoute>
        <Suspense fallback={<PageLoader />}>
          <AuthPage initialMode="login" />
        </Suspense>
      </GuestRoute>
    ),
  },
  {
    path: "/register",
    element: (
      <GuestRoute>
        <Suspense fallback={<PageLoader />}>
          <AuthPage initialMode="register" />
        </Suspense>
      </GuestRoute>
    ),
  },
  {
    path: "/claim",
    element: (
      <GuestRoute>
        <Suspense fallback={<PageLoader />}>
          <AuthPage initialMode="claim" />
        </Suspense>
      </GuestRoute>
    ),
  },

  // App Layout (Catalog is public unless guest access is off in admin, Profile is protected)
  {
    path: "/",
    element: <AppLayout />,
    children: [
      {
        index: true,
        element: (
          <CatalogRoute>
            <Navigate to="/catalog" replace />
          </CatalogRoute>
        ),
      },
      {
        path: "catalog",
        element: (
          <CatalogRoute>
            <Suspense fallback={<PageLoader />}>
              <OrderCatalogPage />
            </Suspense>
          </CatalogRoute>
        ),
      },
      {
        path: "catalog/:id",
        element: (
          <CatalogRoute>
            <Suspense fallback={<PageLoader />}>
              <ProductDetailPage />
            </Suspense>
          </CatalogRoute>
        ),
      },
      {
        path: "profile",
        element: (
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}>
              <ProfilePage />
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "profile/services",
        element: (
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}>
              <ProfilePage />
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "profile/services/:serviceOrderId",
        element: (
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}>
              <ProfilePage />
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "profile/payments",
        element: (
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}>
              <ProfilePage />
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "profile/referral",
        element: (
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}>
              <ProfilePage />
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "referral",
        element: <Navigate to="/profile/referral" replace />,
      },
      {
        path: "dashboard",
        element: <Navigate to="/profile" replace />,
      },
      {
        path: "*",
        element: (
          <Suspense fallback={<PageLoader />}>
            <NotFoundPage />
          </Suspense>
        ),
      },
    ],
  },
]);
