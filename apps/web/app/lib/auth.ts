import { cookies } from 'next/headers';

import { getActorFromSessionToken, requireSurfaceAccess, SESSION_COOKIE_NAME, type PlatformSurface } from '@saasflix/runtime';
import type { UserAccount } from '@saasflix/domain-identity';

export async function getAuthorizedActor(surface: PlatformSurface): Promise<UserAccount | null> {
  const cookieStore = await cookies();
  const actor = await getActorFromSessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  return requireSurfaceAccess(actor, surface);
}

