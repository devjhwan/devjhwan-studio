import { currentWorkTab, workSectionOf, workTabs } from '../routes';
import Nav from './Nav';

interface HeaderProps {
  currentPath: string;
}

/** The site name and menu; on /work and /demo pages a compact version with the section's tabs under it. */
export default function Header({ currentPath }: HeaderProps) {
  const site = (
    <>
      <a href="/" className="site-name">
        devjhwan studio
      </a>
      <Nav currentPath={currentPath} />
    </>
  );
  const section = workSectionOf(currentPath);
  if (!section) return <header className="site-header">{site}</header>;

  const current = currentWorkTab(currentPath);
  return (
    <header className="site-header site-header--work">
      <div className="site-header-top">{site}</div>
      <nav aria-label={section.label} className="work-tabs">
        <span className="work-tabs-name">{section.label}</span>
        <ul>
          {workTabs(section.path).map((tab) => (
            <li key={tab.path}>
              <a href={tab.path} aria-current={tab.path === current ? 'page' : undefined}>
                {tab.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
