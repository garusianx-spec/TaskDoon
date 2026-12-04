import 'server-only';

import { isDeepStrictEqual } from 'node:util';
import { TASKDOON_HOME_SECTIONS } from '@taskin/contracts';
import { getSitePage } from '@/lib/site-public';

export async function usesRedesignedHome() {
  const page = await getSitePage('home');
  // Existing published edits stay authoritative. The redesign replaces the stock template.
  return Boolean(page && isDeepStrictEqual(page.sections, TASKDOON_HOME_SECTIONS));
}
