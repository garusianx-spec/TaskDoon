import type {
  PublishedSiteDocument,
  SiteAuditEntry,
  SiteDocument,
  SiteDocumentInput,
  SiteDocumentKind,
  SiteMedia,
  SiteRedirect,
  SiteRevision,
  SiteSubmission,
  SiteSubmissionKind,
} from '@taskin/contracts';
import { http, query } from '@/lib/api-client';
import { adminWrites } from './admin-writes';

const BASE = '/admin/site';
const documentPath = (id: string) => `${BASE}/documents/${encodeURIComponent(id)}`;
export interface SubmissionFilters {
  kind?: SiteSubmissionKind;
  status?: string;
  q?: string;
  page?: number;
  limit?: number;
}
export interface SubmissionPage {
  items: SiteSubmission[];
  total: number;
  page: number;
  limit: number;
}

/** All requests reuse the existing administrator bearer session and password step-up. */
export const siteApi = {
  publicDocuments: () =>
    http.get<PublishedSiteDocument[]>('/public/site/documents', { authenticated: false }),
  documents: (filters: { kind?: SiteDocumentKind; q?: string } = {}) =>
    http.get<SiteDocument[]>(`${BASE}/documents${query(filters)}`),
  document: (id: string) => http.get<SiteDocument>(documentPath(id)),
  create: (body: SiteDocumentInput) => adminWrites.post<SiteDocument>(`${BASE}/documents`, body),
  save: (id: string, body: SiteDocumentInput) => adminWrites.put<SiteDocument>(documentPath(id), body),
  publish: (id: string) => adminWrites.post<SiteDocument>(`${documentPath(id)}/publish`),
  unpublish: (id: string) => adminWrites.post<SiteDocument>(`${documentPath(id)}/unpublish`),
  archive: (id: string) => adminWrites.post<SiteDocument>(`${documentPath(id)}/archive`),
  preview: (id: string) => http.get<SiteDocument>(`${documentPath(id)}/preview`),
  revisions: (id: string) => http.get<SiteRevision[]>(`${documentPath(id)}/revisions`),
  restore: (id: string, revisionId: string) =>
    adminWrites.post<SiteDocument>(`${documentPath(id)}/restore`, { revisionId }),
  submissions: (filters: SubmissionFilters) =>
    http.get<SubmissionPage>(`${BASE}/submissions${query({ ...filters })}`),
  submission: (id: string) => http.get<SiteSubmission>(`${BASE}/submissions/${encodeURIComponent(id)}`),
  updateSubmission: (id: string, body: { status?: SiteSubmission['status']; notes?: string }) =>
    adminWrites.patch<SiteSubmission>(`${BASE}/submissions/${encodeURIComponent(id)}`, body),
  redirects: () => http.get<SiteRedirect[]>(`${BASE}/redirects`),
  createRedirect: (body: { fromPath: string; toPath: string }) =>
    adminWrites.post<SiteRedirect>(`${BASE}/redirects`, body),
  deleteRedirect: (id: string) => adminWrites.delete<void>(`${BASE}/redirects/${encodeURIComponent(id)}`),
  activity: () => http.get<SiteAuditEntry[]>(`${BASE}/activity`),
  media: (q?: string) => http.get<SiteMedia[]>(`${BASE}/media${query({ q })}`),
  mediaUpload: (body: { filename: string; contentType: string; size: number; alt: string }) =>
    adminWrites.post<{ media: SiteMedia; upload: { url: string; fields: Record<string, string> } }>(
      `${BASE}/media`,
      body,
    ),
  mediaComplete: (id: string) =>
    adminWrites.post<SiteMedia>(`${BASE}/media/${encodeURIComponent(id)}/complete`),
  updateMedia: (id: string, body: { alt?: string; archive?: boolean }) =>
    adminWrites.patch<SiteMedia>(`${BASE}/media/${encodeURIComponent(id)}`, body),
};
