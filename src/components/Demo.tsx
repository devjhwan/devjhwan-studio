/**
 * /demo: the /work screens fed by a MAO simulated in the browser, and the bar
 * that controls the simulation. Nothing here reaches the network.
 */

import { useState, useSyncExternalStore } from 'react';
import { createDemo, type Demo } from '../lib/demo/demo';
import { TEMPLATES, type Speed } from '../lib/demo/sim';
import { Button } from './Button';
import WorkBoard from './WorkBoard';
import WorkDetailPage from './WorkDetailPage';
import { WorkIssues, WorkJobs } from './WorkLists';
import { SourceContext, type PageTarget, type WorkSource } from './WorkParts';
import WorkProjects from './WorkProjects';
import WorkRevisionPage from './WorkRevision';
import WorkStats from './WorkStats';

let shared: Demo | null = null;

/** This page's demo, kept in the tab's sessionStorage so it goes on across /demo pages and reloads. */
export function pageDemo(): Demo {
  if (!shared) {
    let storage: Storage | null = null;
    try {
      storage = window.sessionStorage;
    } catch {
      // Blocked: the demo lasts as long as the page.
    }
    shared = createDemo({ storage });
  }
  return shared;
}

/** How often /demo views load again, so progress shows. */
export const DEMO_REFRESH_MS = 1_000;

/** Where /demo views load from and link to. The demo is made on the first request, in the browser. */
export const DEMO_SOURCE: WorkSource = {
  fetch: (input, init) => pageDemo().fetch(input, init),
  base: '/demo',
  refreshMs: DEMO_REFRESH_MS,
};

export type DemoScreen =
  | { view: 'board' | 'jobs' | 'issues' | 'projects' | 'stats' }
  | ({ view: 'detail' } & PageTarget)
  | { view: 'revision'; id: string; rev: string };

function Screen(props: DemoScreen) {
  switch (props.view) {
    case 'board':
      return <WorkBoard />;
    case 'jobs':
      return <WorkJobs />;
    case 'issues':
      return <WorkIssues />;
    case 'projects':
      return <WorkProjects />;
    case 'stats':
      return <WorkStats />;
    case 'detail':
      return <WorkDetailPage kind={props.kind} id={props.id} />;
    case 'revision':
      return <WorkRevisionPage id={props.id} rev={props.rev} />;
  }
}

/** A /work screen on the simulated data, with /demo links and a refresh every second. */
export function DemoView({ source = DEMO_SOURCE, ...screen }: DemoScreen & { source?: WorkSource }) {
  return (
    <SourceContext.Provider value={source}>
      <Screen {...(screen as DemoScreen)} />
    </SourceContext.Provider>
  );
}

const SERVER_CONTROLS = 'true/1';

/** The demo's controls as text, so that an unchanged state reads the same. */
function useControls(demo: () => Demo) {
  const snapshot = useSyncExternalStore(
    (onChange) => demo().subscribe(onChange),
    () => {
      const { autopilot, speed } = demo().controls();
      return `${autopilot}/${speed}`;
    },
    () => SERVER_CONTROLS,
  );
  const [autopilot, speed] = snapshot.split('/');
  return { autopilot: autopilot === 'true', speed: Number(speed) as Speed };
}

const SPEEDS: Speed[] = [1, 4];

/**
 * The banner on every /demo page: what the demo is, Autopilot, the speed and
 * Reset; with `scenarios` (the Overview) also a button per template.
 */
export function DemoBar({ scenarios = false, demo = pageDemo }: { scenarios?: boolean; demo?: () => Demo }) {
  const { autopilot, speed } = useControls(demo);
  const [said, say] = useState('');
  return (
    <div className="demo-bar">
      <section className="demo-banner" aria-label="Demo">
        <p className="demo-banner-text">
          <strong>Simulated demo</strong> — runs in your browser, no real server. Projects, issues and jobs are sample data.
        </p>
        <div className="demo-controls">
          <Button variant="secondary" className="demo-toggle" aria-pressed={autopilot} onClick={() => demo().setAutopilot(!autopilot)}>
            Autopilot
          </Button>
          <div className="demo-speed" role="group" aria-label="Speed">
            {SPEEDS.map((value) => (
              <Button
                key={value}
                variant="secondary"
                className="demo-toggle"
                aria-pressed={speed === value}
                onClick={() => demo().setSpeed(value)}
              >
                {value}x
              </Button>
            ))}
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              demo().reset();
              say('The demo started over.');
            }}
          >
            Reset
          </Button>
        </div>
      </section>
      {scenarios && (
        <section className="demo-scenarios" aria-labelledby="demo-scenarios">
          <h2 id="demo-scenarios">Start a scenario</h2>
          <ul>
            {TEMPLATES.map((template) => (
              <li key={template.id}>
                <Button
                  variant="secondary"
                  className="demo-scenario"
                  onClick={() => {
                    demo().startTemplate(template.id);
                    say(`${template.name}: a new issue and job were registered.`);
                  }}
                >
                  <span className="demo-scenario-name">{template.name}</span>
                  <span className="demo-scenario-note">{template.description}</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="visually-hidden" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
