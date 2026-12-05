import { CalendarDays, MapPin, Users } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { ProjectDto } from '@site/shared';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '@/components/ui';
import { formatCurrency } from '@/lib/format';
import { formatDay } from '../dates';
import { ProjectStatusBadge } from './StatusBadges';

interface ProjectsListProps {
  projects: ProjectDto[];
  /** True on screens wide enough for the table; narrower screens get stacked cards. */
  wide: boolean;
  /** Dims the rows while the next page loads. */
  stale?: boolean;
}

export function ProjectsList({ projects, wide, stale }: ProjectsListProps) {
  // The API leaves `budget` out for roles without budget access, so the column only appears when
  // the data has it.
  const showBudget = projects.some((project) => project.budget !== undefined);
  const dim = stale ? 'opacity-60 transition-opacity' : 'transition-opacity';
  return wide ? (
    <div className={dim}>
      <ProjectsTable projects={projects} showBudget={showBudget} />
    </div>
  ) : (
    <ul className={`flex flex-col gap-3 ${dim}`}>
      {projects.map((project) => (
        <li key={project.id}>
          <ProjectCard project={project} showBudget={showBudget} />
        </li>
      ))}
    </ul>
  );
}

function ProjectsTable({ projects, showBudget }: { projects: ProjectDto[]; showBudget: boolean }) {
  const navigate = useNavigate();
  return (
    <Table label="Projects">
      <TableHead>
        <tr>
          <TableHeaderCell>Code</TableHeaderCell>
          <TableHeaderCell>Name</TableHeaderCell>
          <TableHeaderCell>City</TableHeaderCell>
          <TableHeaderCell>Status</TableHeaderCell>
          <TableHeaderCell>Start</TableHeaderCell>
          <TableHeaderCell>End</TableHeaderCell>
          <TableHeaderCell className="text-right">Team</TableHeaderCell>
          {showBudget && <TableHeaderCell className="text-right">Budget</TableHeaderCell>}
        </tr>
      </TableHead>
      <TableBody>
        {projects.map((project) => (
          // The name is a real link for keyboard and screen reader users; the row click is a
          // convenience for the mouse.
          <TableRow
            key={project.id}
            className="cursor-pointer"
            onClick={() => navigate(`/projects/${project.id}`)}
          >
            <TableCell className="font-mono text-xs text-ink-muted">{project.code}</TableCell>
            <TableCell className="max-w-xs font-medium">
              <Link
                to={`/projects/${project.id}`}
                onClick={(event) => event.stopPropagation()}
                className="rounded-sm hover:text-brand-strong hover:underline"
              >
                {project.name}
              </Link>
            </TableCell>
            <TableCell className="text-ink-muted">{project.location.city}</TableCell>
            <TableCell>
              <ProjectStatusBadge status={project.status} />
            </TableCell>
            <TableCell className="whitespace-nowrap text-ink-muted">
              {formatDay(project.startDate)}
            </TableCell>
            <TableCell className="whitespace-nowrap text-ink-muted">
              {formatDay(project.expectedEndDate)}
            </TableCell>
            <TableCell className="text-right tabular-nums">{project.team.length}</TableCell>
            {showBudget && (
              <TableCell className="text-right whitespace-nowrap tabular-nums">
                {project.budget === undefined
                  ? '—'
                  : formatCurrency(project.budget, { compact: true })}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ProjectCard({ project, showBudget }: { project: ProjectDto; showBudget: boolean }) {
  return (
    <Link
      to={`/projects/${project.id}`}
      className="block rounded-card border bg-surface-raised p-4 shadow-card transition-colors hover:bg-surface-sunken/60"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs text-ink-muted">{project.code}</span>
        <ProjectStatusBadge status={project.status} />
      </div>
      <h3 className="mt-2 text-base font-semibold text-ink">{project.name}</h3>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
        <MapPin aria-hidden="true" className="size-4 shrink-0" />
        {project.location.city}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-sm text-ink-muted">
        <span className="flex items-center gap-1.5">
          <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
          {formatDay(project.startDate)} – {formatDay(project.expectedEndDate)}
        </span>
        <span className="flex items-center gap-1.5">
          <Users aria-hidden="true" className="size-4 shrink-0" />
          {project.team.length}
          <span className="sr-only">team members</span>
        </span>
        {showBudget && project.budget !== undefined && (
          <span className="ml-auto font-medium text-ink tabular-nums">
            {formatCurrency(project.budget, { compact: true })}
          </span>
        )}
      </div>
    </Link>
  );
}
