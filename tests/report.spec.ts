// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// A run on main that fails opens an issue, so a regression is seen without anyone watching; the next run that passes closes it.
import { expect, test } from '@playwright/test'
import { report } from '../scripts/report.mjs'

const run = { WORKFLOW: 'CI', RUN_URL: 'https://example.test/run/1', SHA: 'abc1234' }
const title = 'Regression: CI fails on main'

// a stand-in for GitHub's command line: answers the issue search with `open`, and keeps what it was asked to do
function github(open: { number: number; title: string }[]) {
  const asked: string[][] = []
  const gh = (args: string[]) => {
    asked.push(args)
    return args[1] === 'list' ? JSON.stringify(open) : ''
  }
  const did = () => asked.filter((args) => args[1] !== 'list').map((args) => args.slice(0, 3).join(' '))
  return { gh, asked, did }
}

const results = (...states: string[]) => JSON.stringify(Object.fromEntries(states.map((result, i) => [`job${i}`, { result }])))

test.describe('the regression report', () => {
  test('opens an issue naming the failed jobs and the run', () => {
    const { gh, asked, did } = github([])
    report({ ...run, RESULTS: results('success', 'failure') }, gh)
    expect(did()).toEqual(['label create regression', 'issue create --title'])
    const created = asked.find((args) => args[1] === 'create' && args[0] === 'issue')!
    expect(created).toContain(title)
    expect(created.join(' ')).toContain('job1')
    expect(created.join(' ')).toContain(run.RUN_URL)
  })

  test('adds to the open issue rather than opening another', () => {
    const { gh, did } = github([{ number: 7, title }])
    report({ ...run, RESULTS: results('cancelled') }, gh)
    expect(did()).toEqual(['issue comment 7'])
  })

  test('closes the open issue when the run passes again', () => {
    const { gh, did } = github([{ number: 7, title }])
    report({ ...run, RESULTS: results('success', 'skipped') }, gh)
    expect(did()).toEqual(['issue close 7'])
  })

  test('does nothing when a run passes and nothing is open, and leaves another workflow’s issue alone', () => {
    const { gh, did } = github([{ number: 9, title: 'Regression: Release fails on main' }])
    report({ ...run, RESULTS: results('success') }, gh)
    expect(did()).toEqual([])
  })
})
