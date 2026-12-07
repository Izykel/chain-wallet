import { useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';

export default function NotFound() {
  const navigate = useNavigate();
  return (
    <main className="auth">
      <div className="auth__card center stack-16">
        <p className="t-heading">Page not found</p>
        <p className="t-body muted">The page you’re looking for doesn’t exist or has moved.</p>
        <Button onClick={() => navigate('/')}>Back to home</Button>
      </div>
    </main>
  );
}
