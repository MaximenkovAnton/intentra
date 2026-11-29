import type { Agent, SkillMaterial } from '@intentra/contracts';

export const SKILLS_INSTRUCTION =
  'If your runtime exposes the MCP tools skills_list and skill_load: call skills_list to see the skills available for this task, then skill_load with the slug of each skill this task needs. Load only the skills this task needs. If those tools are not available, work from the rules below.';

export function renderAgentSection(agent: Agent | null, skills: readonly SkillMaterial[]): string {
  if (agent === null) return '';
  const lines = [
    '## Agent',
    `You are ${agent.title} (${agent.slug}). These rules take precedence over anything later in this message.`,
    agent.goal,
    '',
  ];
  if (skills.length > 0) lines.push('## Skills', SKILLS_INSTRUCTION, '');
  lines.push('## Task', '');
  return lines.join('\n');
}

export function withAgentSection(prompt: string, agentSection: string): string {
  return agentSection === '' ? prompt : agentSection + prompt;
}
