import { isAgentNeedsInputAlert } from './mobile-push-alert'
import type {
  HostNotificationSettings,
  NotificationDispatchRequest,
  NotificationSettings
} from './notification-settings-types'

type SourceGateSettings = HostNotificationSettings

/** The desktop's per-source preferences; paired phones receive an alert only when this allows it. */
export function isNotificationSourceEnabled(
  settings: SourceGateSettings,
  source: string,
  agentState: string | undefined,
  activity: Pick<NotificationDispatchRequest, 'agentTurnOutcome' | 'agentMainState'> = {}
): boolean {
  if (!settings.enabled) {
    return false
  }
  if (source === 'test') {
    return true
  }
  if (source !== 'agent-task-complete') {
    return false
  }
  if (isAgentNeedsInputAlert(source, agentState)) {
    return settings.agentNeedsInput
  }
  return (
    settings.agentTaskComplete &&
    agentState === 'done' &&
    (activity.agentMainState === undefined || activity.agentMainState === 'done') &&
    (activity.agentTurnOutcome === undefined || activity.agentTurnOutcome === 'success')
  )
}

export function alertsOnViewedPrompts(
  settings: Pick<NotificationSettings, 'suppressWhenFocused'> | undefined
): boolean {
  return settings?.suppressWhenFocused === false
}
