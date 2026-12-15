import { Directory } from '@/components/directory';
import './directory.css';
export default async function DirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  return <Directory initialQuery={typeof q === 'string' ? q.slice(0, 120) : ''} />;
}
