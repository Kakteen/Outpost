---
description: Opt in to sequential local implementation, verification, independent review, and improvement cycles
model: strata/qwen4-35b-a3b-compact#medium
---

Run the opt-in local development and review workflow for this task:

**Original task:** $ARGUMENTS

Use the local Strata model selected above. Keep all inference sequential: launch one child agent, wait for its completed report, and only then launch the next. Do not run reviewer and architect concurrently. Use the `developer`, `senior-reviewer`, and (when appropriate) `product-architect` subagents. If a named subagent cannot be launched, stop and explain the setup issue; do not silently substitute a cloud model.

## Safety and scope

1. Before implementation, inspect the project root, applicable `AGENTS.md` instructions, and `git status --short`. Preserve all existing changes. Identify which files are already modified or untracked. Never reset, overwrite, commit, or push.
2. Keep the requested work inside the original project scope. Do not use any global hooks or configuration.
3. If the task is ambiguous or blocked by a destructive choice, ask the user before proceeding with that choice.
4. Optional features and subjective suggestions are never implemented without explicit user approval. Collect them in a separate approval-needed list and continue required work independently.

## Workflow

1. Send the original task and project context to the Developer. Wait for its report.
2. Independently identify the project's relevant test, lint, and build commands. Run safe applicable checks after implementation. Never report a successful review as a successful build, or vice versa.
3. Start the Senior Reviewer with the original task, task-owned changed paths, current Git status, and request for a fresh inspection of the actual diff. Wait for the full structured report. The reviewer must inspect files and diff itself.
4. Start the Product Architect when the task has user-facing behavior, product choices, cross-cutting architecture, or explicit product/architecture requirements. Pass the original task and scope. Wait for its report before the next Developer pass.
5. Classify every finding as one of: actual bug/security defect; missing original requirement; justified code-quality improvement; subjective suggestion; optional feature. Preserve reviewer severity and evidence. Treat disagreement separately and require concrete evidence before rejecting an actionable finding.
6. If actionable required findings remain, create a precise improvement prompt that quotes each finding's category, severity, file/line, evidence, and expected outcome. Send it to the Developer. Include explicit instructions to address each valid finding or provide evidence-based reasoning for any disputed item. Exclude optional and subjective items unless the user has approved them.
7. After each Developer pass, rerun relevant checks and repeat the independent Senior Reviewer inspection of the updated actual diff. Run the Product Architect again when the update changes product behavior or architecture.
8. Allow at most five review iterations after the initial implementation (five Developer improvement passes and corresponding fresh reviews). Stop earlier when no required actionable findings remain. At the limit, report unresolved items and their evidence; do not imply approval.
9. Finish with separate summaries for implementation, tests/lint/build (each command and outcome), latest review status, unresolved required findings, and optional items awaiting user approval. State clearly if any check or review could not run.

Do not launch parallel agents or claim that this workflow guarantees unattended completion: report any approval, permission, context, or tool limitation that requires the user.
