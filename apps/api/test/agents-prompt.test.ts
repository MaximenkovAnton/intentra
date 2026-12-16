import { describe, expect, it } from 'vitest';
import type { Agent, SkillMaterial } from '@intentra/contracts';
import { SKILLS_INSTRUCTION, renderAgentSection, withAgentSection } from '../src/agents/prompt.js';

const AGENT: Agent = {
  id: '00000000-0000-0000-0000-000000000001',
  slug: 'react-dev',
  title: 'React dev',
  role: 'Implementer',
  description: 'React 19 SPA implementation.',
  goal: 'You implement exactly the specification in React.',
  stages: ['build'],
  stacks: ['react'],
  skillSlugs: ['react-19'],
  enabled: true,
  builtin: true,
  fallback: false,
  runs: 5,
  sortOrder: 30,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const SKILL: SkillMaterial = {
  slug: 'react-19',
  title: 'React 19 SPA',
  description: '',
  body: 'React rules',
};

const HEAD =
  '## Agent\nYou are React dev (react-dev). These rules take precedence over anything later in this message.\n';

interface SectionCase {
  readonly name: string;
  readonly agent: Agent | null;
  readonly skills: readonly SkillMaterial[];
  readonly expected: string;
}

const SECTION_CASES: readonly SectionCase[] = [
  {
    name: 'a named agent without skills',
    agent: AGENT,
    skills: [],
    expected: `${HEAD}You implement exactly the specification in React.\n\n## Task\n`,
  },
  {
    name: 'a named agent with its skills',
    agent: AGENT,
    skills: [SKILL],
    expected: `${HEAD}You implement exactly the specification in React.\n\n## Skills\n${SKILLS_INSTRUCTION}\n\n## Task\n`,
  },
  {
    name: 'no agent',
    agent: null,
    skills: [SKILL],
    expected: '',
  },
];

describe('agent prompt section', () => {
  it.each(SECTION_CASES)('renders $name', ({ agent, skills, expected }) => {
    expect(renderAgentSection(agent, skills)).toBe(expected);
  });

  it('prepends the section only when it is not empty', () => {
    expect(withAgentSection('body', '')).toBe('body');
    expect(withAgentSection('body', '## Agent\n')).toBe('## Agent\nbody');
  });
});
