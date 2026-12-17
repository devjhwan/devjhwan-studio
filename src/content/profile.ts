/**
 * Everything shown on the Profile page (/). Change the text, the stack, the
 * links or the featured projects here; the page markup reads this file.
 */

export interface ProfileLink {
  label: string;
  href: string;
}

export interface FeaturedProject {
  name: string;
  description: string;
  repository: string;
}

export interface Profile {
  name: string;
  role: string;
  intro: string;
  stack: string[];
  location: string;
  links: ProfileLink[];
  projects: FeaturedProject[];
}

export const profile: Profile = {
  name: 'JungHwan Lee',
  role: 'Software Engineer · Backend & Test Automation',
  intro:
    'I build backend services and the test automation that lets teams ship them with confidence. As a QA Engineer, I run automated tests for internal applications through CI pipelines on Jenkins and Kubernetes, across dev, staging and production.',
  stack: ['TypeScript', 'Python', 'Playwright', 'Cucumber', 'FastAPI', 'Jenkins', 'Kubernetes', 'Docker'],
  location: 'Madrid, Spain · Open to remote · Open to relocating to Austin, TX',
  links: [
    { label: 'GitHub', href: 'https://github.com/devjhwan' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/devjhwan818' },
    { label: 'Email', href: 'mailto:devjhwan818@gmail.com' },
  ],
  projects: [
    {
      name: 'mao-server',
      repository: 'https://github.com/devjhwan/mao-server',
      description:
        'Orchestration server that hands development work to Claude cloud sessions. It tracks issues and jobs, starts an implementation session for each job, checks the resulting pull request with CI and QA, and collects passing work on a staging branch for a person to release.',
    },
    {
      name: 'mao-qa',
      repository: 'https://github.com/devjhwan/mao-qa',
      description:
        'External QA repository shared by MAO projects. It keeps regression, integration and security tests outside the project repositories, and MAO runs them against each job\'s pull request.',
    },
    {
      name: 'mao-booking',
      repository: 'https://github.com/devjhwan/mao-booking',
      description:
        'Facility booking API built through MAO. Rooms are booked in 15-minute steps within opening hours, with holidays, closures, cancellations and an activity log. Includes a demo mode for the public portfolio demo.',
    },
  ],
};
