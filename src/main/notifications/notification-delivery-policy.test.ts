import { expect, it } from 'vitest'
import { createNotificationDeliveryService } from './notification-delivery-service'
import { getDefaultNotificationSettings } from '../../shared/notifications/notification-settings-defaults'
import type { NotificationDispatchRequest } from '../../shared/notifications/notification-settings-types'

it('delivers distinct input requests independently of completion cooldown', () => {
  const settings = {
    ...getDefaultNotificationSettings(),
    enabled: true,
    agentTaskComplete: true,
    agentNeedsInput: true,
    suppressWhenFocused: false
  }
  const service = createNotificationDeliveryService({
    readNotificationSettings: () => settings,
    findActiveWindow: () => null,
    isWindowVisible: () => false,
    setTrayAttention: () => {},
    isNotificationSupported: () => true,
    dispatchMobileNotification: null,
    readAuthorizationStatus: async () => 'authorized',
    recordDeliveryOutcome: () => {},
    deliverNative: () => ({ delivered: true }),
    platform: 'linux',
    now: () => 60_000
  })
  const request = (notificationId: string, agentState: NotificationDispatchRequest['agentState']) =>
    ({
      source: 'agent-task-complete',
      worktreeId: 'workspace',
      notificationId,
      agentState
    }) as const
  expect(service.dispatch(request('finish', 'done'))).toEqual({ delivered: true })
  expect(service.dispatch(request('question-1', 'waiting'))).toEqual({ delivered: true })
  expect(service.dispatch(request('question-2', 'waiting'))).toEqual({ delivered: true })
  expect(service.dispatch(request('question-2', 'waiting'))).toEqual({
    delivered: false,
    reason: 'cooldown'
  })
})
