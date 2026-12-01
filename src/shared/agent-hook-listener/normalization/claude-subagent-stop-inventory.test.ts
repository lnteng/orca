import { expect, it } from 'vitest'
import { createHookListenerState } from '../listener-state'
import { normalizeHookPayload } from './normalize-hook-payload'
import { PANE_KEY } from './agent-hook-listener-test-harness'

it.each([
  ['a drained parent inventory', 'parent', [], [], { state: 'done' }],
  [
    'a surviving monitor',
    'parent',
    [{ id: 'monitor-1', type: 'monitor', status: 'running' }],
    [],
    { state: 'working', workingMode: 'monitoring' }
  ],
  [
    'an outstanding scheduled wakeup',
    'parent',
    [],
    [{ id: 'cron-1' }],
    { state: 'working', workingMode: 'monitoring' }
  ],
  [
    'a missing parent inventory',
    'parent',
    undefined,
    undefined,
    { state: 'working', workingMode: 'monitoring' }
  ],
  [
    'an inventory for a different session',
    'old-session',
    [],
    [],
    { state: 'working', workingMode: 'monitoring' }
  ]
])('reconciles SubagentStop with %s', (_description, sessionId, tasks, crons, expected) => {
  const state = createHookListenerState()
  normalizeHookPayload(
    state,
    'claude',
    {
      paneKey: PANE_KEY,
      payload: {
        hook_event_name: 'Stop',
        session_id: 'parent',
        background_tasks: [
          { id: 'shell-1', type: 'shell', status: 'running', command: 'sleep 15' }
        ],
        session_crons: [{ id: 'cron-1' }]
      }
    },
    'production'
  )
  const result = normalizeHookPayload(
    state,
    'claude',
    {
      paneKey: PANE_KEY,
      payload: {
        hook_event_name: 'SubagentStop',
        session_id: sessionId,
        agent_id: 'child-1',
        background_tasks: tasks,
        session_crons: crons
      }
    },
    'production'
  )
  expect(result?.payload).toMatchObject(expected)
})
