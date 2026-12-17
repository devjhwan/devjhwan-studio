import Nav from './Nav';

interface HeaderProps {
  currentPath: string;
}

export default function Header({ currentPath }: HeaderProps) {
  return (
    <header className="site-header">
      <a href="/" className="site-name">
        devjhwan studio
      </a>
      <Nav currentPath={currentPath} />
    </header>
  );
}
