import { routes } from '../routes';

interface NavProps {
  currentPath: string;
}

export default function Nav({ currentPath }: NavProps) {
  return (
    <nav aria-label="Main">
      <ul>
        {routes.map((route) => (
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
