// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// Keeps one issue per workflow for a run on main that fails: opened with the failed jobs and the run, added to while it goes on
// failing, and closed by the next run that passes. The workflows call it through .github/workflows/report.yml.
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const command = (args) => execFileSync('gh', args, { encoding: 'utf8' })

/** `env`: WORKFLOW (its name), RESULTS (its jobs, as `toJSON(needs)` writes them), RUN_URL and SHA. */
export function report({ WORKFLOW, RESULTS, RUN_URL, SHA }, gh = command) {
  const title = `Regression: ${WORKFLOW} fails on main`
  const failed = Object.entries(JSON.parse(RESULTS))
    .filter(([, job]) => job.result === 'failure' || job.result === 'cancelled')
    .map(([name]) => name)
  const listed = gh(['issue', 'list', '--state', 'open', '--label', 'regression', '--limit', '100', '--json', 'number,title'])
  const open = JSON.parse(listed || '[]').find((issue) => issue.title === title)

  if (failed.length === 0) {
    if (open) gh(['issue', 'close', String(open.number), '--comment', `It passes again at ${SHA}: ${RUN_URL}`])
    return
  }
  const body = `Failed at ${SHA}: ${failed.join(', ')}.\n\nThe run: ${RUN_URL}`
  if (open) {
    gh(['issue', 'comment', String(open.number), '--body', body])
    return
  }
  gh(['label', 'create', 'regression', '--force', '--color', 'B60205', '--description', 'A check that passed now fails on main'])
  gh(['issue', 'create', '--title', title, '--label', 'regression', '--body', body])
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) report(process.env)
