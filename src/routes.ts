export interface Route {
  path: string;
  label: string;
}

/** Every page of the site, in header order. */
export const routes: readonly Route[] = [
  { path: '/', label: 'Profile' },
  { path: '/projects', label: 'Projects' },
  { path: '/blog', label: 'Blog' },
  { path: '/work', label: 'Work' },
];
