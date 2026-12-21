import { getAuthorizedActor } from '../lib/auth';

export async function AdminSurfacePage({ label }: { readonly label: string }) {
  const actor = await getAuthorizedActor('admin');
  return <main>{actor === null ? 'Admin access denied.' : `Admin surface: ${label} (staging auth).`}</main>;
}

