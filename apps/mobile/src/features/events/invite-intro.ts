import type { EventVisibility } from '@touchgrass/shared';

/** Plans whose guests have to be asked in, so the host lands on the invite screen after saving (D-230). */
export type InviteIntro = 'invite_only' | 'approval';

export function inviteIntroFor(visibility: EventVisibility): InviteIntro | null {
  return visibility === 'invite_only' || visibility === 'approval' ? visibility : null;
}

export function isInviteIntro(value: unknown): value is InviteIntro {
  return value === 'invite_only' || value === 'approval';
}
