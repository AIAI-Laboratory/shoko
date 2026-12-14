export const isMacOS = navigator.platform.startsWith('Mac');
export const isWindows = navigator.platform.startsWith('Win');
export const shortcutModifier = isMacOS ? '⌘' : 'Ctrl+';
