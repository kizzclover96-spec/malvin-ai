/** The compiled Windows input primitive is exercised only by its explicit owned-window fixture.
 * Network activation requires native owner integration, which is deliberately unavailable in Phase 8.
 * macOS Accessibility and Linux Wayland/X11 adapters are not misreported as implemented.
 */
export function platformAdapter(platform=process.platform){return {domain:'live',platform:platform==='win32'?'windows':platform,capabilities:[],preparedCapabilities:platform==='win32'?['keyboard','mouse','shortcut']:[],async execute(){throw Error('PHASE1_AUTHENTICATION_UNAVAILABLE');},async release(){/* No network path can press inputs while the native owner host is unavailable. */}};}
