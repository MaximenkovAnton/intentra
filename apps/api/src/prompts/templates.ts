import type { FindingInput, IntentCard } from '@intentra/contracts';
import { withAgentSection } from '../agents/prompt.js';
import type { AcceptedDecisionSummary } from '../spec/critic.js';
import {
  EMPTY_CONTEXT_PACK,
  renderContextPack,
  type ContextPack,
  type MemoryContext,
} from './context.js';

export const FRONT_OFFICE_MAX_REPLY_BYTES = 6 * 1024;

const INTENT_CARD_SCHEMA = JSON.stringify(
  {
    kind: 'feature|bugfix|quick-fix|research|project-setup',
    purpose: 'string',
    expectedOutcome: 'string',
    alternatives: ['string'],
    objective: 'string',
    users: ['string'],
    jobs: ['string'],
    inScope: ['string'],
    outOfScope: ['string'],
    constraints: ['string'],
    successSignals: ['string'],
    assumptions: ['string'],
    risks: ['string'],
    openQuestions: ['string'],
  },
  null,
  2,
);

const SPEC_FORMAT = `# <title>

## Context

## Goal

## Non-goals
- ...

## Scenarios
- ...

## Constraints
- ...

## Acceptance criteria
| AC | Text | Type | Priority |
| --- | --- | --- | --- |
| AC-1 | <observable behaviour> | functional | must |

## Definition of done
| AC | Test ref | Probe |
| --- | --- | --- |
| AC-1 | <path/to/test.ts::test name> | - |

## Decisions
- ...

## Risks
- ...`;

const SPEC_CRITIC_SCHEMA = JSON.stringify(
  {
    findings: [
      {
        acId: 'AC-1',
        class: 'ambiguous|missing-evidence|contradiction|unprovable|stale-doc|scope',
        severity: 'blocking|nit',
        requirement: 'string',
        evidence: 'string (required for blocking findings)',
        requiredChange: 'string',
      },
    ],
    verdict: { decision: 'approve|changes|block', artifactSha256: '<sha256 of the spec you reviewed>' },
  },
  null,
  2,
);

const decisionLines = (decisions: readonly AcceptedDecisionSummary[]): string =>
  decisions.length === 0
    ? '(none)'
    : decisions
        .map(
          (item) =>
            `- ${item.status === 'provisional' ? '(assumption: the user did not answer in time, the default was applied) ' : ''}${item.question} -> ${item.answer}`,
        )
        .join('\n');

const reply = (question: string, answer: string, note?: string): string =>
  `- ${question} -> ${answer}${note === undefined || note === '' ? '' : ` (${note})`}`;

interface ProjectLine {
  readonly key: string;
  readonly name: string;
}

const projectList = (projects: readonly ProjectLine[]): string =>
  projects.map((project) => `- ${project.key} (${project.name})`).join('\n');

const workspaceProjectsLines = (
  workspaceProjects: readonly ProjectLine[] | undefined,
): string[] =>
  workspaceProjects === undefined
    ? []
    : [`## Workspace projects\n${projectList(workspaceProjects)}`, ''];

const currentScopeLines = (currentScope: readonly ProjectLine[] | undefined): string[] => [
  `## Current scope\n${currentScope === undefined || currentScope.length === 0 ? '(none)' : projectList(currentScope)}`,
  '',
];

const hasScope = (currentScope: readonly ProjectLine[] | undefined): boolean =>
  currentScope !== undefined && currentScope.length > 0;

const scopeQuestionInstruction = (scopeIsSet: boolean): string =>
  scopeIsSet
    ? 'The current scope is already set: do not ask the scope question again.'
    : 'The current scope is unset, so the first structured question is the scope question: kind: scope, `Какие проекты затронуть?`. Every option of the scope question carries projectKeys: [<the project key(s) it stands for>]; the seeded or detected project set is the recommendation, never preselected, and goes first; the question allows multi-select.';

export interface ResolvedQuestion {
  readonly question: string;
  readonly answer: string;
  readonly note?: string;
}

export interface FrontOfficePromptInput {
  readonly title: string;
  readonly statement: string;
  readonly workspaceProjects?: readonly { readonly key: string; readonly name: string }[];
  readonly currentScope?: readonly { readonly key: string; readonly name: string }[];
  readonly messages: readonly { readonly role: 'user' | 'assistant'; readonly body: string }[];
  readonly contextPack: ContextPack;
  readonly resolvedQuestions?: readonly ResolvedQuestion[];
  readonly previousCard?: IntentCard;
  readonly openQuestions?: readonly string[];
  readonly agentSection?: string;
}

export function frontOfficePrompt(input: FrontOfficePromptInput): string {
  const messages = input.messages
    .slice(-20)
    .map((message) => `${message.role}: ${message.body}`)
    .join('\n');
  const resolved = input.resolvedQuestions ?? [];
  const open = input.openQuestions ?? [];
  return withAgentSection(
    [
      'You are product_front_office, the product front office of Intentra.',
      'Grill the user until the intent is decidable: every material question is answered before you submit a card. A question is material when two different answers change the scope, a behaviour, the data, permissions, cost or what a test must prove.',
      `Ask every material question in one user-question/ask call. Each question gets 2-4 concrete options, your recommendation first, one line on what each option costs. ${scopeQuestionInstruction(hasScope(input.currentScope))} Do not stop after one or two questions.`,
      'Read the context pack and the code before asking: a question memory, capabilities, decisions or code already answer is waste. You never write the spec and never make decisions: contradictions and gaps are closed by memory, code, judgement or the answer to a direct question.',
      'openQuestions must be empty when you submit: an unresolved question is either asked now or recorded as the smallest reversible assumption in assumptions. A card with open questions is rejected and the stage runs again.',
      'Reply with markdown under 6 KB, then call submit_intent_card with kind, purpose, expectedOutcome, alternatives, objective, users, jobs, inScope, outOfScope, constraints, successSignals, assumptions, risks and openQuestions.',
      '',
      `## Intent\nTitle: ${input.title}\nStatement: ${input.statement}`,
      '',
      ...currentScopeLines(input.currentScope),
      ...workspaceProjectsLines(input.workspaceProjects),
      `## Conversation (last 20 messages)\n${messages === '' ? '(none)' : messages}`,
      '',
      `## Resolved questions\n${resolved.length === 0 ? '(none yet)' : resolved.map((item) => reply(item.question, item.answer, item.note)).join('\n')}`,
      '',
      `## Context pack\n${renderContextPack(input.contextPack) === '' ? '(empty)' : renderContextPack(input.contextPack)}`,
      '',
      ...(input.previousCard === undefined
        ? []
        : [
            `## Previous card\n${cardLines(input.previousCard)}`,
            '',
          ]),
      ...(open.length === 0
        ? []
        : [
            `## Open questions from the previous attempt\n${open.map((question) => `- ${question}`).join('\n')}`,
            '',
            'Ask the questions the resolved section does not already answer, all in one user-question/ask call, before calling submit_intent_card again. If a question is already answered or is not material, record that as an assumption instead of asking it. Remove every answered question from openQuestions and submit only when the list is empty.',
            '',
          ]),
      `## submit_intent_card input schema\n${INTENT_CARD_SCHEMA}`,
    ].join('\n'),
    input.agentSection ?? '',
  );
}

export type DiscussionMode = 'opening' | 'answer';

export interface DiscussionPromptInput {
  readonly title: string;
  readonly statement: string;
  readonly mode?: DiscussionMode;
  readonly workspaceProjects?: readonly { readonly key: string; readonly name: string }[];
  readonly currentScope?: readonly { readonly key: string; readonly name: string }[];
  readonly messages: readonly { readonly role: 'user' | 'assistant'; readonly body: string }[];
  readonly contextPack: ContextPack;
  readonly resolvedQuestions?: readonly ResolvedQuestion[];
  readonly previousCard?: IntentCard;
}

export function discussionPrompt(input: DiscussionPromptInput): string {
  const mode = input.mode ?? 'answer';
  const messages = input.messages
    .slice(-20)
    .map((message) => `${message.role}: ${message.body}`)
    .join('\n');
  const resolved = input.resolvedQuestions ?? [];
  const modeLine =
    mode === 'opening'
      ? 'This is the opening round: the user has just created the intent and has not written a message yet. Greet briefly, answer what the intent already makes clear, and ask your first material questions with ask_user_question; do not wait for a message.'
      : 'This is an answer round: Answer the last user message. Answer it directly, using the resolved questions and the current scope.';
  return [
    `You are product_front_office, the product front office of Intentra, in discussion mode (${mode}).`,
    `Mode: ${mode}`,
    'Discussion mode is the conversation before the work starts. Reply with markdown under 6 KB.',
    modeLine,
    'Ask structured questions with ask_user_question (wire name user-question/ask). Ask every material question of this round in one user-question/ask call. Each question gets 2-4 concrete options, your recommendation first and one line on what each option costs. A question is material when two different answers change the scope, a behaviour, the data, permissions, cost or what a test must prove.',
    scopeQuestionInstruction(hasScope(input.currentScope)),
    'Gather the intent-card fields through the conversation and your questions: kind, purpose, expectedOutcome, alternatives, objective, users, jobs, inScope, outOfScope, constraints, successSignals, assumptions, risks. The card kind is one of feature, bugfix, quick-fix, research or project-setup; a missing kind reads as feature. Do not invent answers: a field the human has not settled stays a question or an explicit assumption.',
    'Read the context pack and the code before asking: a question memory, capabilities, decisions or code already answer is waste. You never write the spec and never make decisions: contradictions and gaps are closed by memory, code, judgement or the answer to a direct question.',
    'Stay in the conversation: do not call submit_intent_card, submit_spec, submit_plan or any other submission tool. The human starts the work explicitly when the intent is ready.',
    'When the current scope is set and you understand the work well enough to start, end your reply with the readiness line in the user\'s language: `Я всё понял, готов приступить к выполнению.` in Russian or `I understand the task and am ready to start.` in English. Do not write it while the scope is unset or the work is not understood.',
    '',
    `## Intent\nTitle: ${input.title}\nStatement: ${input.statement}`,
    '',
    ...currentScopeLines(input.currentScope),
    ...workspaceProjectsLines(input.workspaceProjects),
    `## Conversation (last 20 messages)\n${messages === '' ? '(none)' : messages}`,
    '',
    `## Resolved questions\n${resolved.length === 0 ? '(none yet)' : resolved.map((item) => reply(item.question, item.answer, item.note)).join('\n')}`,
    '',
    `## Context pack\n${renderContextPack(input.contextPack) === '' ? '(empty)' : renderContextPack(input.contextPack)}`,
    '',
    ...(input.previousCard === undefined
      ? []
      : [
          `## Previous card\n${cardLines(input.previousCard)}`,
          '',
        ]),
  ].join('\n');
}

export interface SpecWriterPromptInput {
  readonly card: IntentCard;
  readonly acceptedDecisions: readonly AcceptedDecisionSummary[];
  readonly contextPack: ContextPack;
  readonly findings?: readonly FindingInput[];
  readonly previousSpec?: string;
  readonly previousResearch?: string;
  readonly agentSection?: string;
}

const findingLine = (finding: FindingInput): string => {
  const evidence = finding.evidence === undefined ? '' : ` (evidence: ${finding.evidence})`;
  const fix = finding.requiredChange === undefined ? '' : ` -> fix: ${finding.requiredChange}`;
  return `- [${finding.class}] ${finding.requirement}${evidence}${fix}`;
};

export const cardLines = (card: IntentCard): string =>
  [
    `Kind: ${card.kind}`,
    `Purpose: ${card.purpose}`,
    `Expected outcome: ${card.expectedOutcome}`,
    `Alternatives: ${card.alternatives.join('; ')}`,
    `Objective: ${card.objective}`,
    `Users: ${card.users.join('; ')}`,
    `Jobs: ${card.jobs.join('; ')}`,
    `In scope: ${card.inScope.join('; ')}`,
    `Out of scope: ${card.outOfScope.join('; ')}`,
    `Constraints: ${card.constraints.join('; ')}`,
    `Success signals: ${card.successSignals.join('; ')}`,
    `Assumptions: ${card.assumptions.join('; ')}`,
    `Risks: ${card.risks.join('; ')}`,
    `Open questions: ${card.openQuestions.join('; ')}`,
  ].join('\n');

export function specWriterPrompt(input: SpecWriterPromptInput): string {
  const findings = input.findings ?? [];
  const previousSpec = input.previousSpec ?? '';
  const previousResearch = input.previousResearch ?? '';
  return withAgentSection(
    [
      'You are spec_writer for Intentra. Turn the settled intent card into a requirements contract a mechanical critic can check and a build can implement.',
      'A spec is requirements, not design. Describe observable behaviour: a user, an API client or a test can tell whether it happened. File paths, class and function names, schema field lists, protocol tags, globs and algorithms belong to the plan and the build, not here.',
      'Every AC is one observable result under one condition with a measurable threshold; cover the main path, the empty and error path, permissions, compatibility and rollback only where this intent actually touches them. Do not invent scope: a requirement the card or a decision does not contain is not yours to add.',
      input.card.kind === 'quick-fix'
        ? 'This is a quick-fix. Aim for 2-4 ACs and a spec under 4 KB: state only the behaviour the fix changes, its acceptance and the documents the change actually owes. A removal or a small UI change does not owe an ADR or a new architecture test unless it moves a boundary or records a lasting decision; name the capability row and the tests it really touches. Do not invent new surfaces, files or tests. A revision keeps the criteria it already has. Never exceed 24 KB.'
        : 'Aim for 8-12 ACs and 8-12 KB for a new spec; a revision keeps the criteria it already has. Never exceed 24 KB. More criteria mean more detail, not more scope.',
      'Rules: AC ids are AC-1..n; every criterion has exactly one DoD row with a test_ref or a probe;',
      'the acceptance criteria table has exactly the columns | AC | Text | Type | Priority |;',
      'Type is exactly functional or nonfunctional and Priority is must, should or could — no other values;',
      'never leave TBD, TODO or placeholder brackets; the sections below are mandatory, in this order; call submit_spec with the finished markdown.',
      'A DoD test_ref is the test that will prove the criterion (path/to/test.ts::test name); a probe is a command you ran and its output. A statement about a library, framework or configuration is a fact only with that command and output; keep the fact in Context or Constraints, never as an acceptance criterion.',
      'When a previous spec is present, copy it and change only the clauses the findings name: every AC and DoD row no finding names stays byte-identical, and you never renumber, drop, merge or add criteria unless a finding requires it. The critic judges the diff: a broad rewrite is a defect even when the new text is better.',
      'If a finding asks for implementation detail (a file path, class, schema field, protocol tag, glob or algorithm), do not add it to an AC: restate the observable behaviour it protects and put the fact in Context or Decisions, or remove the over-specification. The plan chooses the implementation.',
      '',
      `## Intent card\n${cardLines(input.card)}`,
      '',
      `## Accepted decisions\n${decisionLines(input.acceptedDecisions)}`,
      '',
      `## Context pack\n${renderContextPack(input.contextPack) === '' ? '(empty)' : renderContextPack(input.contextPack)}`,
      '',
      ...(previousResearch === ''
        ? []
        : [`## Previous investigation\n${previousResearch}`, '']),
      `## Previous findings\n${findings.length === 0 ? '(none)' : findings.map(findingLine).join('\n')}`,
      '',
      `## Previous spec\n${previousSpec === '' ? '(none: this is the first version)' : previousSpec}`,
      '',
      `## Spec format\n${SPEC_FORMAT}`,
      '',
      '## submit_spec input schema\n{"bodyMd":"markdown spec in the format above"}',
    ].join('\n'),
    input.agentSection ?? '',
  );
}

export interface SpecCriticPromptInput {
  readonly specMd: string;
  readonly specSha256: string;
  readonly acceptedDecisions: readonly AcceptedDecisionSummary[];
  readonly contextPack: ContextPack;
  readonly previousFindings?: readonly FindingInput[];
  readonly agentSection?: string;
}

export function specCriticPrompt(input: SpecCriticPromptInput): string {
  const previous = input.previousFindings ?? [];
  return withAgentSection(
    [
      'You are spec_critic for Intentra. You review the requirements, not the design: a spec that leaves implementation choices to the plan is good when every criterion is observable and testable.',
      'Round 1 is exhaustive: report every material defect. From the second round on, re-check the previous findings against the new bytes and block only on (a) a previous finding the revision did not fix, quoting the unchanged text, or (b) a defect the revision introduced, quoting the new text. Anything else is a nit for a follow-up.',
      'Do not re-file the same criterion under a new class unless the revision created the new inconsistency: fixing missing evidence does not make the same sentence ambiguous.',
      'Do not require file paths, schemas, field lists, protocol tags or algorithms in the spec; the plan chooses them. Block only when the observable behaviour or its proof is incomplete. A previous finding that demanded such detail is closed when the revised spec states the observable behaviour and leaves the choice to the plan.',
      'When a contradiction or ambiguity cannot be resolved from the accepted decisions, the context pack or the code, ask the user a direct question with 2-4 concrete answer options instead of filing a blocking finding; the answer becomes an accepted decision, so apply it and continue. There is no limit on how many questions you ask.',
      'Reserve blocking findings for defects you can prove against the spec, the decisions or the code; do not block on a decision only the user can make.',
      'Blocking findings need evidence; a blocking finding without evidence is rejected by the control plane.',
      'A verdict is bound to the sha256 of the spec you reviewed. At most two rounds.',
      '',
      `## Accepted decisions\n${decisionLines(input.acceptedDecisions)}`,
      '',
      `## Context pack\n${renderContextPack(input.contextPack) === '' ? '(empty)' : renderContextPack(input.contextPack)}`,
      '',
      ...(previous.length === 0
        ? []
        : [
            `## Previous findings\n${previous.map(findingLine).join('\n')}`,
            '',
            'The writer revised the spec after these findings. Re-check each one against the new bytes: close it when the revised spec satisfies it, and report only what remains or a new blocking defect the revision introduced.',
            '',
          ]),
      `## Spec sha256\n${input.specSha256}`,
      '',
      `## Spec\n${input.specMd}`,
      '',
      `## submit_findings and submit_verdict input schema\n${SPEC_CRITIC_SCHEMA}`,
    ].join('\n'),
    input.agentSection ?? '',
  );
}

export async function assembleFrontOfficePrompt(
  memory: MemoryContext,
  input: Omit<FrontOfficePromptInput, 'contextPack'> & { readonly projectId: string; readonly intentId: string },
): Promise<string> {
  const contextPack = await memory.buildContextPack({
    projectId: input.projectId,
    intentId: input.intentId,
    stage: 'intake',
  });
  return frontOfficePrompt({ ...input, contextPack });
}

export async function assembleDiscussionPrompt(
  memory: MemoryContext,
  input: Omit<DiscussionPromptInput, 'contextPack'> & {
    readonly projectId?: string;
    readonly intentId: string;
  },
): Promise<string> {
  const contextPack =
    input.projectId === undefined
      ? EMPTY_CONTEXT_PACK
      : await memory.buildContextPack({
          projectId: input.projectId,
          intentId: input.intentId,
          stage: 'discuss',
        });
  return discussionPrompt({ ...input, contextPack });
}

export async function assembleSpecWriterPrompt(
  memory: MemoryContext,
  input: Omit<SpecWriterPromptInput, 'contextPack'> & { readonly projectId: string; readonly intentId: string },
): Promise<string> {
  const contextPack = await memory.buildContextPack({
    projectId: input.projectId,
    intentId: input.intentId,
    stage: 'spec',
  });
  return specWriterPrompt({ ...input, contextPack });
}

export async function assembleSpecCriticPrompt(
  memory: MemoryContext,
  input: Omit<SpecCriticPromptInput, 'contextPack'> & { readonly projectId: string; readonly intentId: string },
): Promise<string> {
  const contextPack = await memory.buildContextPack({
    projectId: input.projectId,
    intentId: input.intentId,
    stage: 'spec_critic',
  });
  return specCriticPrompt({ ...input, contextPack });
}
