// Inline <head> script (no imports, runs before React): Chromium can fire `beforeinstallprompt`
// before the app hydrates, so the event is caught here and picked up later by startInstallListener()
// in lib/install.ts. Kept in a plain module so the server layout can import the string.
export const INSTALL_EARLY_SCRIPT =
  'window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__blInstallEvent=e});' +
  'window.addEventListener("appinstalled",function(){window.__blInstallEvent=null;window.__blInstalled=true});';
