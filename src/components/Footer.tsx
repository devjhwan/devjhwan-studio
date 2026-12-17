/** Rendered when the page is built, so the year is the build year. */
export default function Footer() {
  return (
    <footer className="site-footer">
      <p>© {new Date().getFullYear()} devjhwan</p>
      <p>
        <a href="https://github.com/devjhwan">GitHub</a>
      </p>
    </footer>
  );
}
