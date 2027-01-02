import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import type { UserDto } from '@jellyfin/sdk/lib/generated-client/models/user-dto.js';
import type { UserPolicy } from '@jellyfin/sdk/lib/generated-client/models/user-policy.js';
import { json, succeeded } from '../wait.ts';

export interface User {
  id: string;
  name: string;
  password: string;
}

/**
 * Creates a user of its own for a test: what the server remembers per user and item (resume points, favourites,
 * played state, the tracks last chosen) and what it tells a user's sessions never reach another test. An
 * administrator by default, with every library. Users are not removed: their server is removed at the end of the run. They are hidden, so the public users list
 * the sign-in page requests stays empty however many a run creates
 * @param api - The administrator's API
 */
export async function createUser(api: APIRequestContext, policy: Partial<UserPolicy> = {}): Promise<User> {
  const name = `e2e-${randomUUID()}`;
  const password = randomUUID();
  const created = await json<UserDto>(api.post('/Users/New', { data: { Name: name, Password: password } }));

  if (!created.Id || !created.Policy) {
    throw new Error('The server created a user without an id or a policy');
  }

  await succeeded(api.post(`/Users/${created.Id}/Policy`, {
    data: { ...created.Policy, IsAdministrator: true, EnableAllFolders: true, IsHidden: true, ...policy }
  }));

  return { id: created.Id, name, password };
}
