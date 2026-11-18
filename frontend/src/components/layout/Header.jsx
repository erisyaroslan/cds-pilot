import { useAuth } from '../../context/AuthContext';

const Header = () => {
  const { user } = useAuth();

  return (
    <header className="flex h-16 items-center justify-end border-b border-border bg-surface px-8">
      <div className="text-right">
        <p className="text-sm font-medium text-foreground">
          {user?.name || 'User'}
        </p>
        <p className="text-xs text-muted-foreground">
          {user?.email || ''}
        </p>
      </div>
    </header>
  );
};

export default Header;
