import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import BackButton from '../BackButton';

/**
 * Title block used at the top of every page.
 *   breadcrumbs: [{ label, to? }]  trail above the title
 *   back:        fallback path; shows a back arrow beside the title
 *   actions:     buttons on the right
 */
const PageHeader = ({ title, description, breadcrumbs, back, actions }) => (
  <div className="mb-8">
    {breadcrumbs?.length > 0 && (
      <nav className="mb-3 flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground" aria-label="Breadcrumb">
        {breadcrumbs.map((crumb, i) => (
          <span key={`${crumb.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <ChevronRight size={13} className="shrink-0" />}
            {crumb.to ? (
              <Link to={crumb.to} className="shrink-0 transition-colors hover:text-foreground">
                {crumb.label}
              </Link>
            ) : (
              <span className="truncate text-foreground">{crumb.label}</span>
            )}
          </span>
        ))}
      </nav>
    )}

    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        {back && (
          <div className="pt-0.5">
            <BackButton fallback={back} />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  </div>
);

export default PageHeader;
