import { clients, isRecord } from './http.ts';
import { firebaseIdentityFromRequest, type FirebaseIdentity } from './firebase-auth.ts';
import { createInternalSupabaseToken } from './internal-jwt.ts';

export type MalvinAccount = {
  firebase_uid: string;
  email: string | null;
  email_verified: boolean;
  display_name: string | null;
  account_created_at: string;
  last_sign_in_at: string;
  account_status: 'active' | 'restricted' | 'disabled';
  restrictions: string[];
  created: boolean;
};

type AuthContext = {
  identity: FirebaseIdentity;
  account: MalvinAccount;
  user: ReturnType<typeof clients>['user'];
  admin: ReturnType<typeof clients>['admin'];
};

const contexts = new WeakMap<Request, Promise<AuthContext>>();

function isProvisionedAccount(value: unknown, uid: string): value is MalvinAccount {
  return isRecord(value) && value.firebase_uid === uid
    && (value.account_status === 'active' || value.account_status === 'restricted' || value.account_status === 'disabled')
    && (value.email === null || typeof value.email === 'string') && typeof value.email_verified === 'boolean'
    && (value.display_name === null || typeof value.display_name === 'string')
    && typeof value.account_created_at === 'string' && Number.isFinite(Date.parse(value.account_created_at))
    && typeof value.last_sign_in_at === 'string' && Number.isFinite(Date.parse(value.last_sign_in_at))
    && Array.isArray(value.restrictions) && value.restrictions.every((item: unknown) => typeof item === 'string')
    && typeof value.created === 'boolean';
}

function accountError(account: MalvinAccount) {
  return Object.assign(new Error('This Malvin account is restricted from protected services.'), { status: 403, code: 'ACCOUNT_RESTRICTED', accountStatus: account.account_status });
}

async function createContext(request: Request): Promise<AuthContext> {
  const identity = await firebaseIdentityFromRequest(request);
  const internalToken = await createInternalSupabaseToken(identity);
  const dbClients = clients(internalToken);
  const { data, error } = await dbClients.admin.rpc('malvin_ensure_account', {
    p_user_id: identity.uid,
    p_email: identity.email,
    p_email_verified: identity.emailVerified,
    p_display_name: identity.displayName,
  });
  if (error || !isProvisionedAccount(data, identity.uid)) {
    throw Object.assign(new Error('Malvin account service is not ready.'), { status: 503, code: 'MALVIN_ACCOUNT_UNAVAILABLE' });
  }
  return { identity, account: data, ...dbClients };
}

async function contextFor(request: Request): Promise<AuthContext> {
  let context = contexts.get(request);
  if (!context) {
    context = createContext(request);
    contexts.set(request, context);
  }
  return context;
}

export async function authenticatedUser(request: Request, options: { allowRestricted?: boolean; markSignIn?: boolean } = {}) {
  const context = await contextFor(request);
  if (!options.allowRestricted && context.account.account_status !== 'active') throw accountError(context.account);
  if (options.markSignIn) {
    const { error } = await context.admin.rpc('malvin_record_account_signin', { p_user_id: context.identity.uid });
    if (error) throw Object.assign(new Error('Malvin could not update the account sign-in record.'), { status: 503, code: 'MALVIN_ACCOUNT_UNAVAILABLE' });
    context.account.last_sign_in_at = new Date().toISOString();
  }
  return {
    id: context.identity.uid,
    email: context.identity.email,
    emailVerified: context.identity.emailVerified,
    displayName: context.identity.displayName,
    account: context.account,
  };
}

export async function clientsForRequest(request: Request) {
  const context = await contextFor(request);
  if (context.account.account_status !== 'active') throw accountError(context.account);
  return context;
}

export async function callRpc(request: Request, name: string, args: Record<string, unknown> = {}, service = false) {
  const context = await clientsForRequest(request);
  const { data, error } = await (service ? context.admin : context.user).rpc(name, args);
  if (error) throw Object.assign(new Error(error.message), { status: error.code === '42501' ? 403 : 400, code: error.code ?? 'DATABASE_REQUEST_FAILED' });
  return data;
}
