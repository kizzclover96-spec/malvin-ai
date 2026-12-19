import { authenticatedUser, clientsForRequest } from '../_shared/rpc.ts';
import { fail, json, requirePost } from '../_shared/http.ts';
Deno.serve(async (request) => {
  try {
    const early = requirePost(request); if (early) return early;
    if (new URL(request.url).searchParams.get('view') === 'preferences') {
      const { identity, user, admin } = await clientsForRequest(request);
      // Preferences use the authenticated RLS client. Consent history is private
      // even to that client. Return only the latest decision for this verified UID.
      const [preferences, consent] = await Promise.all([
        user.from('alex_user_configs')
          .select('intelligence_mode_id,intelligence_mode_version,role_id,role_version,vin_policy_version,device_control,updated_at')
          .eq('user_id', identity.uid).maybeSingle(),
        admin.from('alex_analytics_consents').select('status,changed_at')
          .eq('user_id', identity.uid).order('changed_at', { ascending: false })
          .order('id', { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (preferences.error || consent.error) return json(request, { error: 'preferences_unavailable' }, 503);
      return json(request, { uid: identity.uid, preferences: preferences.data, consent: consent.data });
    }
    const user = await authenticatedUser(request, { allowRestricted: true, markSignIn: true });
    return json(request, { ok: true, account: user.account, created: user.account.created === true });
  } catch (error) { return fail(request, error); }
});
