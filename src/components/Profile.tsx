import type { Profile as ProfileData } from '../content/profile';

interface ProfileProps {
  profile: ProfileData;
}

/** The Profile page (/), rendered at build time from src/content/profile.ts. */
export default function Profile({ profile }: ProfileProps) {
  return (
    <>
      <h1>{profile.name}</h1>
      <p className="profile-role">{profile.role}</p>
      <p>{profile.intro}</p>
      <ul className="profile-stack" aria-label="Main stack">
        {profile.stack.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className="profile-location">{profile.location}</p>
      <ul className="profile-links">
        {profile.links.map((link) => (
          <li key={link.href}>
            <a href={link.href}>{link.label}</a>
          </li>
        ))}
      </ul>
      <h2>Featured projects</h2>
      <ul className="profile-projects">
        {profile.projects.map((project) => (
          <li key={project.repository} className="profile-project">
            <h3>
              <a href={project.repository}>{project.name}</a>
            </h3>
            <p>{project.description}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
