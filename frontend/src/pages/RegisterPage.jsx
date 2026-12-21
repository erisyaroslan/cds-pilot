import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle,
  Layers3,
  ShieldCheck,
  Building2,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authAPI } from '../lib/auth';
import PasswordInput from '../components/PasswordInput';

const RegisterPage = () => {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    name: '',
    department: '',
    department_code: '',
  });

  const [departments, setDepartments] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isFetchingDepts, setIsFetchingDepts] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');

  // Only flag a mismatch once the user has started re-typing.
  const mismatch = confirmPassword.length > 0 && confirmPassword !== formData.password;
  const passwordsMatch = confirmPassword.length > 0 && !mismatch;

  const { register } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    authAPI
      .getDepartments()
      .then(setDepartments)
      .catch(() => setError('Failed to load departments. Please try again.'))
      .finally(() => setIsFetchingDepts(false));
  }, []);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (formData.password !== confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }
    setIsLoading(true);
    setError(null);

    try {
      const result = await register(formData);

      if (result.success) {
        setSuccess(true);
        setTimeout(() => {
          navigate('/login');
        }, 2000);
      } else {
        setError(result.error);
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (success) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-10 text-center shadow-sm">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-hover">
            <CheckCircle className="h-8 w-8 text-foreground" />
          </div>

          <h1 className="mb-2 text-2xl font-semibold tracking-tight">
            Registration Successful!
          </h1>

          <p className="text-sm text-muted-foreground">
            Your account has been created. Redirecting you to login...
          </p>
        </div>
      </div>
    );
  }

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
            One workspace.
            <br />
            Better organization.
          </h1>

          <p className="mb-10 max-w-md text-base leading-7 text-gray-300">
            Join your department and experience a smarter way to
            manage, organize and retrieve organizational documents.
          </p>

          <div className="space-y-5">
            {[
              { icon: ShieldCheck, label: 'Secure Document Management' },
              { icon: Building2, label: 'Department-Based Access' },
              { icon: Sparkles, label: 'AI-Powered Document Insights' },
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

      {/* Right registration panel */}
      <div className="flex flex-1 items-center justify-center px-6 py-10 lg:px-12">
        <div className="w-full max-w-md">

          <div className="mb-7">
            <h2 className="mb-3 text-3xl font-semibold tracking-tight">
              Create account
            </h2>

            <p className="text-sm text-muted-foreground">
              Register to access your department's document workspace.
            </p>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />

              <p className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">

            {/* Full name */}
            <div>
              <label htmlFor="name" className="mb-2 block text-sm font-medium">
                Full Name
              </label>

              <input
                id="name"
                name="name"
                type="text"
                value={formData.name}
                onChange={handleChange}
                required
                autoComplete="name"
                placeholder="John Doe"
                className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
            </div>

            {/* Email */}
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-medium">
                Email Address
              </label>

              <input
                id="email"
                name="email"
                type="email"
                value={formData.email}
                onChange={handleChange}
                required
                autoComplete="email"
                placeholder="you@example.com"
                className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
            </div>

            {/* Password */}
            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-medium">
                Password
              </label>

              <PasswordInput
                id="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Enter your password"
              />

              <p className="mt-1.5 text-xs text-muted-foreground">
                Minimum 8 characters
              </p>
            </div>

            {/* Re-type password */}
            <div>
              <label htmlFor="confirm_password" className="mb-2 block text-sm font-medium">
                Re-type Password
              </label>

              <PasswordInput
                id="confirm_password"
                name="confirm_password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
                placeholder="Enter your password again"
                invalid={mismatch}
                aria-describedby="confirm_password_hint"
              />

              <p
                id="confirm_password_hint"
                className={`mt-1.5 flex items-center gap-1.5 text-xs ${
                  mismatch
                    ? 'text-red-600 dark:text-red-400'
                    : passwordsMatch
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-muted-foreground'
                }`}
              >
                {mismatch ? (
                  <>
                    <AlertCircle size={13} /> Passwords do not match
                  </>
                ) : passwordsMatch ? (
                  <>
                    <Check size={13} /> Passwords match
                  </>
                ) : (
                  'Type the same password again to confirm it'
                )}
              </p>
            </div>

            {/* Department */}
            <div>
              <label htmlFor="department" className="mb-2 block text-sm font-medium">
                Department
              </label>

              <select
                id="department"
                name="department"
                value={formData.department}
                onChange={handleChange}
                required
                disabled={isFetchingDepts}
                className="w-full cursor-pointer rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">Select your department</option>

                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>

              {isFetchingDepts && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Loading departments...
                </p>
              )}
            </div>

            {/* Department code */}
            <div>
              <label htmlFor="department_code" className="mb-2 block text-sm font-medium">
                Department Access Code
              </label>

              <PasswordInput
                id="department_code"
                name="department_code"
                value={formData.department_code}
                onChange={handleChange}
                required
                autoComplete="off"
                placeholder="Enter department access code"
              />

              <p className="mt-1.5 text-xs text-muted-foreground">
                Contact your department administrator for the access code.
              </p>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={isLoading || isFetchingDepts || mismatch}
              className="btn-gradient mt-2 w-full rounded-xl px-4 py-3 text-sm font-semibold shadow-sm transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? 'Creating account...' : 'Create account'}
            </button>
          </form>

          <div className="mt-7 border-t border-border pt-6 text-center">
            <p className="text-sm text-muted-foreground">
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-semibold text-foreground underline-offset-4 hover:underline"
              >
                Sign in
              </Link>
            </p>
          </div>

        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
