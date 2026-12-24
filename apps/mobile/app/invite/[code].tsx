import { InviteCodeInput } from '@touchgrass/shared';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useAuthFlowStore } from '../../src/stores/auth-flow-store';
import { appArea, useAuthStore } from '../../src/stores/auth-store';

/**
 * Universal link for an invite (F-GRW-01, D-239): signed out, the code is filled in on the invite step of
 * sign-up; signed in, there is nothing to redeem, so it opens Explore.
 */
export default function InviteLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.session?.user);
  const signedIn = appArea(status, user) === 'app';
  const parsed = InviteCodeInput.safeParse(code);
  useEffect(() => {
    if (!signedIn && status !== 'loading' && parsed.success)
      useAuthFlowStore.getState().setInvite(parsed.data, null);
  }, [signedIn, status, parsed.success, parsed.data]);
  if (status === 'loading') return null;
  return <Redirect href={signedIn ? '/discover' : '/'} />;
}
