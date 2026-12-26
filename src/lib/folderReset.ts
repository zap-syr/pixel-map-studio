import type { DesktopBridge, FoldersState } from '../types/desktop';

/**
 * Forgets the folders of the settings. `hadFolders` says whether there is something to restore; while the desktop
 * has not said what is set (`known` is null), it is asked first, or the folders would be lost for Undo.
 */
export async function resetFolders(
  folders: DesktopBridge['folders'],
  known: FoldersState | null,
): Promise<{ state: FoldersState; hadFolders: boolean }> {
  const before = known ?? (await folders({ action: 'get' }));
  const hadFolders = before.project !== null || before.export !== null;
  return { state: await folders({ action: 'reset' }), hadFolders };
}
