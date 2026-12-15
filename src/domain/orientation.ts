export const rotations = ['normal', '90', '270', '180'] as const;
export type Rotation = typeof rotations[number];
export const rotationNames: Record<Rotation, string> = {
  normal: 'Landscape', '90': 'Portrait left (90°)', '270': 'Portrait right (270°)', '180': 'Inverted landscape (180°)',
};
export function isRotation(value: unknown): value is Rotation {
  return rotations.some((rotation) => rotation === value);
}

export const displayIssues = {
  offline: 'Waiting for the updated kiosk launcher. Log out of the Pi desktop and back in to start it.',
  idle: 'Checking the wall display…',
  missing: 'Install wlr-randr on the Pi to control rotation.',
  restoring: 'Restoring the previous orientation…',
  disconnected: 'Waiting for the wall display to wake or reconnect.',
  multiple: 'Connect a single wall display to set its orientation.',
  unsupported: 'The current display transform is unsupported.',
  failed: 'Could not read or rotate the display. Check the Pi’s Wayland session.',
} as const;
export type OrientationStatus = {
  revision: number;
  lock?: { output: string; rotation: Rotation };
  display?: { output: string; rotation: Rotation };
  issue?: keyof typeof displayIssues;
  preview?: { rotation: Rotation; seconds: number; id: string };
};
