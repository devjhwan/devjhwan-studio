export interface Route {
  path: string;
  label: string;
}

/** Pages linked from the header menu, in order. /work is not listed; it is reached by its address. */
export const navRoutes: readonly Route[] = [
  { path: '/', label: 'Profile' },
  { path: '/projects', label: 'Projects' },
  { path: '/blog', label: 'Blog' },
];

/** The tabs of the menu on every /work page, in order. */
export const workTabs: readonly Route[] = [
  { path: '/work', label: 'Overview' },
  { path: '/work/jobs', label: 'Jobs' },
  { path: '/work/issues', label: 'Issues' },
  { path: '/work/projects', label: 'Projects' },
  { path: '/work/stats', label: 'Stats' },
];

export const isWorkPath = (path: string) => path === '/work' || path.startsWith('/work/');

/** The tab a /work page marks: its own, or for a job, issue or project page the tab of its kind. */
export function currentWorkTab(path: string): string | null {
  if (path === '/work') return '/work';
  return workTabs.find((tab) => tab.path !== '/work' && (path === tab.path || path.startsWith(`${tab.path}/`)))?.path ?? null;
}
