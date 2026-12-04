import { usesRedesignedHome } from '@/features/marketing/home/default-home';
import { resolveSiteDocument } from '@/lib/site-route';
import { getSiteDocuments, getSitePage, siteMetadata } from '@/lib/site-public';
import { TaskDoonHome } from '@/features/marketing/home/TaskDoonHome';
import { DocumentPage } from '@/features/marketing/components/DocumentPage';

export async function generateMetadata() {
  return siteMetadata(await getSitePage('home'));
}

export default async function Homepage() {
  const [document, documents] = await Promise.all([resolveSiteDocument('page', 'home'), getSiteDocuments()]);
  const home = (await usesRedesignedHome()) ? (
    <TaskDoonHome faqs={documents.filter((item) => item.kind === 'faq')} />
  ) : undefined;
  return <DocumentPage document={document} documents={documents} home={home} />;
}
