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
const OrderPage = lazy(() =>
  import("@/pages/profile/OrderPage").then((m) => ({ default: m.OrderPage }))
);
const CatalogRoutePage = lazy(() =>
  import("@/pages/catalog/CatalogRoutePage").then((m) => ({ default: m.CatalogRoutePage }))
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

  // App Layout (Catalog is public unless guest access is off in admin, Profile is protected)
  {
    path: "/",
    element: (
      <CatalogRoute>
        <AppLayout />
      </CatalogRoute>
    ),
    children: [
      {
        index: true,
        element: <Navigate to="/catalog" replace />,
      },
      {
        path: "catalog",
        element: (
          <Suspense fallback={<PageLoader />}>
            <CatalogRoutePage />
          </Suspense>
        ),
      },
      {
        path: "catalog/*",
        element: (
          <Suspense fallback={<PageLoader />}>
            <CatalogRoutePage />
          </Suspense>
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
        path: "profile/order",
        element: (
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}>
              <OrderPage />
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
