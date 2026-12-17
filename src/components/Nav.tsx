import { navRoutes } from '../routes';

interface NavProps {
  currentPath: string;
}

export default function Nav({ currentPath }: NavProps) {
  return (
    <nav aria-label="Main" className="site-nav">
      <ul>
        {navRoutes.map((route) => (
          <li key={route.path}>
            <a href={route.path} aria-current={route.path === currentPath ? 'page' : undefined}>
              {route.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
