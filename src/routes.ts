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
