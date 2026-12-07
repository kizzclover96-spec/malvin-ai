import { authenticatedUser } from '../_shared/rpc.ts';
import { fail, json, requirePost } from '../_shared/http.ts';
Deno.serve(async (request) => {
  try {
    const early = requirePost(request); if (early) return early;
    const user = await authenticatedUser(request, { allowRestricted: true, markSignIn: true });
    return json(request, { ok: true, account: user.account, created: user.account.created === true });
  } catch (error) { return fail(request, error); }
});
