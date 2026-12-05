// Keeps installed copies of Parcelink on the newest version.
// A plain script, not a module, so it runs even if an older module file is
// still cached somewhere. Loaded by every page.
(function () {
  if (!('serviceWorker' in navigator)) return;

  var root = new URL('./', location.href);
  var hadController = Boolean(navigator.serviceWorker.controller);
  var reloading = false;

  // A new version took over this page: reload once so the new code runs.
  // Delivery and collection steps are saved in Firestore, so the page resumes.
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker.register(new URL('sw.js', root).href, {
    scope: root.pathname,
    updateViaCache: 'none',
  }).then(function (registration) {
    function check() {
      registration.update().catch(function () {});
    }
    check();
    // Installed apps are often resumed instead of reopened. Check again then.
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') check();
    });
  }).catch(function () {});
})();
