// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { profile } from '../content/profile';
import Profile from './Profile';

const html = renderToStaticMarkup(<Profile profile={profile} />);
const doc = new DOMParser().parseFromString(html, 'text/html');
const text = (selector: string) => [...doc.querySelectorAll(selector)].map((el) => el.textContent);
const links = (selector: string) =>
  [...doc.querySelectorAll<HTMLAnchorElement>(selector)].map((a) => [a.textContent, a.getAttribute('href')]);

describe('Profile', () => {
  it('shows the name as the only h1, then the role and the intro', () => {
    expect(text('h1')).toEqual(['JungHwan Lee']);
    expect(text('body > p').slice(0, 2)).toEqual([
      'Software Engineer · Backend & Test Automation',
      'I build backend services and the test automation that lets teams ship them with confidence. As a QA Engineer, I run automated tests for internal applications through CI pipelines on Jenkins and Kubernetes, across dev, staging and production.',
    ]);
  });

  it('shows the eight stack labels as text, in order', () => {
    expect(text('.profile-stack li')).toEqual([
      'TypeScript',
      'Python',
      'Playwright',
      'Cucumber',
      'FastAPI',
      'Jenkins',
      'Kubernetes',
      'Docker',
    ]);
  });

  it('shows the location line', () => {
    expect(text('.profile-location')).toEqual(['Madrid, Spain · Open to remote · Open to relocating to Austin, TX']);
  });

  it('links to GitHub, LinkedIn and Email in the same tab', () => {
    expect(links('.profile-links a')).toEqual([
      ['GitHub', 'https://github.com/devjhwan'],
      ['LinkedIn', 'https://www.linkedin.com/in/devjhwan818'],
      ['Email', 'mailto:devjhwan818@gmail.com'],
    ]);
    expect(html).not.toContain('target=');
  });

  it('shows the three featured projects, each with one link to its repository named after it', () => {
    expect(text('h2')).toEqual(['Featured projects']);
    const cards = [...doc.querySelectorAll('.profile-project')].map((card) => ({
      links: [...card.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]),
      description: card.querySelector('p')?.textContent,
    }));
    expect(cards).toEqual([
      {
        links: [['mao-server', 'https://github.com/devjhwan/mao-server']],
        description:
          'Orchestration server that hands development work to Claude cloud sessions. It tracks issues and jobs, starts an implementation session for each job, checks the resulting pull request with CI and QA, and collects passing work on a staging branch for a person to release.',
      },
      {
        links: [['mao-qa', 'https://github.com/devjhwan/mao-qa']],
        description:
          "External QA repository shared by MAO projects. It keeps regression, integration and security tests outside the project repositories, and MAO runs them against each job's pull request.",
      },
      {
        links: [['mao-booking', 'https://github.com/devjhwan/mao-booking']],
        description:
          'Facility booking API built through MAO. Rooms are booked in 15-minute steps within opening hours, with holidays, closures, cancellations and an activity log. Includes a demo mode for the public portfolio demo.',
      },
    ]);
  });

  it('shows the sections in the given order', () => {
    const order = [...doc.body.children].map((el) => el.tagName.toLowerCase() + (el.className ? `.${el.className}` : ''));
    expect(order).toEqual([
      'h1',
      'p.profile-role',
      'p',
      'ul.profile-stack',
      'p.profile-location',
      'ul.profile-links',
      'h2',
      'ul.profile-projects',
    ]);
  });

  it('has no resume link, visa text, open-to-work badge, photo or years of experience', () => {
    expect(doc.querySelectorAll('img, picture, svg, form')).toHaveLength(0);
    expect(doc.querySelectorAll('a')).toHaveLength(6);
    expect(html).not.toMatch(/resume|résumé|\bCV\b|visa|sponsor|open to work|years? of experience|\d+\+? years?/i);
  });
});
