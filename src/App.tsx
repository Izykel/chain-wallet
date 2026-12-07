import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { PageLoader } from './components/Spinner';
import { useAppState, useCurrentUser } from './hooks/useAppState';

const Home = lazy(() => import('./pages/Home'));
const Wallet = lazy(() => import('./pages/Wallet'));
const Card = lazy(() => import('./pages/Card'));
const Profile = lazy(() => import('./pages/Profile'));
const Earn = lazy(() => import('./pages/Earn'));
const AddBalance = lazy(() => import('./pages/AddBalance'));
const Withdraw = lazy(() => import('./pages/Withdraw'));
const Verify = lazy(() => import('./pages/Verify'));
const Markets = lazy(() => import('./pages/Markets'));
const Coin = lazy(() => import('./pages/Coin'));
const Activity = lazy(() => import('./pages/Activity'));
const Admin = lazy(() => import('./pages/Admin'));
const SignIn = lazy(() => import('./pages/SignIn'));
const Register = lazy(() => import('./pages/Register'));
const Refer = lazy(() => import('./pages/Refer'));
const NotFound = lazy(() => import('./pages/NotFound'));

/** Sign-in and sign-up are only for signed-out visitors. */
function GuestRoute({ children }: { children: JSX.Element }) {
  const user = useCurrentUser();
  const booting = useAppState().session.booting;
  if (booting) return <PageLoader />;
  return user ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/signin" element={<GuestRoute><SignIn /></GuestRoute>} />
        <Route path="/register" element={<GuestRoute><Register /></GuestRoute>} />
        <Route path="/admin" element={<Admin />} />
        <Route element={<AppLayout />}>
          <Route index element={<Home />} />
          <Route path="wallet" element={<Wallet />} />
          <Route path="card" element={<Card />} />
          <Route path="profile" element={<Profile />} />
          <Route path="earn" element={<Earn />} />
          <Route path="add-balance" element={<AddBalance />} />
          <Route path="withdraw" element={<Withdraw />} />
          <Route path="verify" element={<Verify />} />
          <Route path="markets" element={<Markets />} />
          <Route path="coin/:id" element={<Coin />} />
          <Route path="activity" element={<Activity />} />
          <Route path="refer" element={<Refer />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
