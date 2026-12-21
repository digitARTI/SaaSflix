import { getAuthorizedActor } from '../lib/auth';

export async function MemberSurfacePage({ label }: { readonly label: string }) {
  const actor = await getAuthorizedActor('member');
  return <main>{actor === null ? 'Sign-in required.' : `Member surface: ${label} (staging auth).`}</main>;
}

