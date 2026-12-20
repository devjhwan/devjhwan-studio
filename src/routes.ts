export interface Route {
  path: string;
  label: string;
}

/** Pages linked from the header menu, in order. /work is not listed; it is reached by its address. */
export const navRoutes: readonly Route[] = [
  { path: '/', label: 'Profile' },
  { path: '/projects', label: 'Projects' },
  { path: '/blog', label: 'Blog' },
  { path: '/demo', label: 'Demo' },
];

/** The sections whose pages have the work tabs: /work (MAO itself) and /demo (MAO simulated in the browser). */
export const workSections: readonly Route[] = [
  { path: '/work', label: 'Work' },
  { path: '/demo', label: 'Demo' },
];

/** The section a page belongs to, or null for any other page. */
export const workSectionOf = (path: string): Route | null =>
  workSections.find((section) => path === section.path || path.startsWith(`${section.path}/`)) ?? null;

/** The tabs of the menu on every page of a section, in order. */
export const workTabs = (base: string): Route[] => [
  { path: base, label: 'Overview' },
  { path: `${base}/jobs`, label: 'Jobs' },
  { path: `${base}/issues`, label: 'Issues' },
  { path: `${base}/projects`, label: 'Projects' },
  { path: `${base}/stats`, label: 'Stats' },
];

/** The tab a /work or /demo page marks: its own, or for a job, issue or project page the tab of its kind. */
export function currentWorkTab(path: string): string | null {
  const section = workSectionOf(path);
  if (!section) return null;
  if (path === section.path) return section.path;
  return (
    workTabs(section.path).find((tab) => tab.path !== section.path && (path === tab.path || path.startsWith(`${tab.path}/`)))
      ?.path ?? null
  );
}
