export function forwardWorkspacePageMouseButton(
  event: Pick<Electron.Event, 'preventDefault'>,
  mouse: { type: Electron.MouseInputEvent['type']; button?: string },
  receiver: () => Pick<Electron.WebContents, 'send' | 'isDestroyed'> | null | undefined
): boolean {
  if (mouse.type !== 'mouseDown' && mouse.type !== 'mouseUp') {
    return false
  }
  const button = mouse.button
  if (button !== 'back' && button !== 'forward') {
    return false
  }
  const renderer = receiver()
  if (!renderer || renderer.isDestroyed()) {
    return false
  }
  event.preventDefault()
  if (mouse.type === 'mouseUp') {
    renderer.send('ui:cycleWorkspacePage', button)
  }
  return true
}
