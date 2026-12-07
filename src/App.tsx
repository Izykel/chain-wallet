import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { PageLoader } from './components/Spinner';
import { useCurrentUser } from './hooks/useAppState';

const Home = lazy(() => import('./pages/Home'));
const Wallet = lazy(() => import('./pages/Wallet'));
const Card = lazy(() => import('./pages/Card'));
const Profile = lazy(() => import('./pages/Profile'));
const Earn = lazy(() => import('./pages/Earn'));
const AddBalance = lazy(() => import('./pages/AddBalance'));
const Withdraw = lazy(() => import('./pages/Withdraw'));
const Verify = lazy(() => import('./pages/Verify'));
const Markets = lazy(() => import('./pages/Markets'));
const Activity = lazy(() => import('./pages/Activity'));
const Admin = lazy(() => import('./pages/Admin'));
const SignIn = lazy(() => import('./pages/SignIn'));
const NotFound = lazy(() => import('./pages/NotFound'));

function SignInRoute() {
  const user = useCurrentUser();
  return user ? <Navigate to="/" replace /> : <SignIn />;
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/signin" element={<SignInRoute />} />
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
          <Route path="activity" element={<Activity />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
