import type { ReactNode } from 'react';

export const dynamic = 'force-dynamic';

export default function AdminLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
