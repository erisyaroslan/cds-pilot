import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, FileText, Layers3, Search, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login, error } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const result = await login(email, password);

      if (result.success) {
        navigate('/');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-background text-foreground">

      {/* Left visual panel */}
      <div className="relative hidden overflow-hidden bg-[#292D33] p-12 text-white lg:flex lg:w-1/2 lg:items-center lg:justify-center">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-white/5 blur-3xl" />
        <div className="absolute -bottom-40 -left-32 h-96 w-96 rounded-full bg-white/5 blur-3xl" />

        <div className="relative z-10 max-w-lg">
          <div className="mb-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
            <Layers3 size={28} strokeWidth={1.6} />
          </div>

          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.25em] text-gray-400">
            Intelligent Document Management
          </p>

          <h1 className="mb-6 text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
            Your documents.
            <br />
            Smarter and simpler.
          </h1>

          <p className="mb-10 max-w-md text-base leading-7 text-gray-300">
            Manage, organize and retrieve organizational documents
            through AI-powered search and automated data extraction.
          </p>

          <div className="space-y-5">
            {[
              { icon: Search, label: 'Semantic Document Search' },
              { icon: Sparkles, label: 'AI-Powered Question Answering' },
              { icon: FileText, label: 'Automated Data Extraction' },
            ].map((item) => {
              const Icon = item.icon;

              return (
                <div key={item.label} className="flex items-center gap-4">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10">
                    <Icon size={17} strokeWidth={1.7} />
                  </div>
                  <span className="text-sm text-gray-200">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="mt-20 text-xs text-gray-500">
            Cognitive Document System · Enterprise Edition
          </p>
        </div>
      </div>

      {/* Right login panel */}
      <div className="flex flex-1 items-center justify-center px-6 py-12 lg:px-12">
        <div className="w-full max-w-md">

          <div className="mb-10">
            <h2 className="mb-3 text-3xl font-semibold tracking-tight">
              Welcome back
            </h2>
            <p className="text-sm text-muted-foreground">
              Sign in to access your document workspace.
            </p>
          </div>

          {error && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
              <p className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">

            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium"
              >
                Email address
              </label>

              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="you@example.com"
                className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium"
              >
                Password
              </label>

              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="btn-gradient w-full rounded-xl px-4 py-3 text-sm font-semibold shadow-sm transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="mt-8 border-t border-border pt-6 text-center">
            <p className="text-sm text-muted-foreground">
              Don't have an account?{' '}
              <Link
                to="/register"
                className="font-semibold text-foreground underline-offset-4 hover:underline"
              >
                Create an account
              </Link>
            </p>
          </div>

        </div>
      </div>
    </div>
  );
};

export default LoginPage;
