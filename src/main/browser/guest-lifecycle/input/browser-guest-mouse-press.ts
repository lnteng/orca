import type { ResolveRenderer } from '../browser-guest-renderer-target'
import { isAgentInjectingInput } from '../../cdp/input/agent-input-injection'
import { forwardWorkspacePageMouseButton } from '../../../window/main-window/workspace-page-mouse-button'

/**
 * A press in a page is the desktop user's signal for two things the embedder never sees: the
 * page's split becomes active (#22144), and the side buttons step Orca workspace pages on release.
 */
export function forwardGuestMousePress(
  guest: Electron.WebContents,
  browserTabId: string,
  resolveRenderer: ResolveRenderer,
  mouse: Electron.MouseInputEvent,
  event?: Electron.Event
): boolean {
  if (mouse.type !== 'mouseDown' && mouse.type !== 'mouseUp') {
    return false
  }
  // Why: agent tools click and press X1/X2 as page input; neither may move the user's split or history.
  if (isAgentInjectingInput(guest)) {
    return true
  }
  if (
    forwardWorkspacePageMouseButton(event ?? { preventDefault: () => {} }, mouse, () =>
      resolveRenderer(browserTabId)
    )
  ) {
    return true
  }
  if (mouse.type === 'mouseDown') {
    resolveRenderer(browserTabId)?.send('ui:browserPagePointerDown', {
      browserPageId: browserTabId
    })
    return true
  }
  return true
}
