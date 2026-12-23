// Loader self-recovery.
//
// The branded loader in index.html is replaced as soon as the app bundle
// runs. If it is still on screen after a generous timeout — or a module
// script fails to load outright — the device is almost certainly holding a
// stale shell/cache from a previous deploy whose hashed bundles no longer
// exist. Clear the caches, drop the service worker, and reload once into
// the current deploy instead of leaving the loader spinning. A
// sessionStorage timestamp guard makes a genuinely broken deploy stop
// after one retry instead of looping.
(function () {
  var KEY = 'mt_loader_recovery_at';
  var WINDOW_MS = 2 * 60 * 1000;
  var TIMEOUT_MS = 15000;

  function loaderStillShown() {
    return Boolean(document.querySelector('.app-loader'));
  }

  function recover() {
    if (!loaderStillShown()) return;
    try {
      var last = Number(window.sessionStorage.getItem(KEY));
      if (Number.isFinite(last) && last > 0 && Date.now() - last < WINDOW_MS) return;
      window.sessionStorage.setItem(KEY, String(Date.now()));
    } catch (e) {
      /* storage unavailable: still recover once for this page load */
    }
    var done = function () { window.location.reload(); };
    var jobs = [];
    if ('caches' in window) {
      jobs.push(
        caches.keys()
          .then(function (keys) {
            return Promise.all(keys.map(function (key) { return caches.delete(key); }));
          })
          .catch(function () {})
      );
    }
    if ('serviceWorker' in navigator) {
      jobs.push(
        navigator.serviceWorker.getRegistrations()
          .then(function (registrations) {
            return Promise.all(registrations.map(function (r) { return r.unregister(); }));
          })
          .catch(function () {})
      );
    }
    Promise.all(jobs).then(done, done);
  }

  window.addEventListener('error', function (event) {
    var target = event && event.target;
    if (target && target.tagName === 'SCRIPT') recover();
  }, true);

  window.setTimeout(recover, TIMEOUT_MS);
})();
