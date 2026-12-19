-- Remove unnecessary client privileges that are not protected by RLS.
REVOKE TRUNCATE, TRIGGER, REFERENCES
ON TABLE
    public.devices,
    public.device_events,
    public.device_sessions,
    public.device_pairing_tokens
FROM PUBLIC, anon, authenticated;