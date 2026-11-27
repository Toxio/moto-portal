import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useAuth } from './AuthContext';

export function SignOutButton({ disabled = false }: { disabled?: boolean }) {
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setBusy(true);
    setFailed(false);
    try {
      await logout();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button variant="ghost" size="sm" disabled={disabled || busy} onClick={() => void signOut()}>
        Выйти
      </Button>
      {failed && (
        <p role="alert" className="text-xs text-red-300">
          Не удалось выйти. Повторите попытку.
        </p>
      )}
    </div>
  );
}
