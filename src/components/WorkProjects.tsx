/** /work/projects: one card per project with its counts; a card opens the project's page. */

import { projectCards, type ProjectCard } from '../lib/work/board';
import { createLoader, type WorkData } from '../lib/work/load';
import type { WorkState } from '../lib/work/refresh';
import { Banner, Empty, hrefOf, useRefresh, useSource, type Tone } from './WorkParts';

/** The count tags of a card, in order, with their pill colours. */
const COUNTS: [keyof Omit<ProjectCard, 'project'>, string, Tone][] = [
  ['staged', 'staged', 'ok'],
  ['blocked', 'blocked', 'blocked'],
  ['inProgress', 'in progress', 'progress'],
  ['openIssues', 'open issues', 'neutral'],
];

function Card({ card }: { card: ProjectCard }) {
  const { project } = card;
  const counts = COUNTS.filter(([key]) => card[key] > 0);
  const { base } = useSource();
  return (
    <li className="work-card work-row work-project">
      <div className="work-row-head">
        <a className="work-row-link" href={hrefOf(base, { kind: 'project', id: project.id })}>
          {project.name}
        </a>
        <a className="work-project-repo" href={`https://github.com/${project.repo}`}>
          {project.repo}
        </a>
      </div>
      {project.description && <p className="work-meta work-project-description">{project.description}</p>}
      <p className="work-row-meta">
        {counts.length === 0 ? (
          <span>All clear</span>
        ) : (
          counts.map(([key, text, tone]) => (
            <span
              key={key}
              className={`work-pill work-pill--${tone}`}
              title={key === 'staged' ? 'Ready to merge' : undefined}
            >
              {card[key]} {text}
            </span>
          ))
        )}
      </p>
    </li>
  );
}

/** The project cards for one state of the data. */
export function ProjectsView({ state }: { state: WorkState<WorkData> }) {
  const banner = state.failed && <Banner lastSuccess={state.lastSuccess} />;
  if (!state.data) return banner || <Empty>Loading…</Empty>;
  const { projects, jobs, issues } = state.data;
  return (
    <>
      {banner}
      {projects.length === 0 ? (
        <Empty>No projects</Empty>
      ) : (
        <ul className="work-projects">
          {projectCards(projects, jobs, issues).map((card) => (
            <Card key={card.project.id} card={card} />
          ))}
        </ul>
      )}
    </>
  );
}

/** The projects screen, loaded in the browser and refreshed while the tab is visible. */
export default function WorkProjects() {
  const state = useRefresh('projects', createLoader);
  return <ProjectsView state={state} />;
}
