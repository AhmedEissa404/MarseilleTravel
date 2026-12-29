// The register page already shows the current-term form (it is in the HTML,
// so it loads at Google-direct speed). This only checks, afterwards and
// without blocking anything, whether the owner saved a different form link
// in settings — and swaps only if it really differs, so the form never
// reloads for the normal case.
(function () {
  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  var url = document.body.dataset.supabaseUrl || '';
  var key = document.body.dataset.supabaseAnonKey || '';
  if (!/^https:\/\//.test(url) || !key || key.indexOf('%') !== -1) return;

  var superseded = [
    'https://forms.gle/WiwQg75gb8uwsXA17',
    'https://docs.google.com/forms/d/e/1FAIpQLScBnGyLeO92csIBsMnQdtQ0rOici62Qt8rwriDdSup7zhgtJw/viewform',
    'https://docs.google.com/forms/d/e/1FAIpQLScBnGyLeO92csIBsMnQdtQ0rOici62Qt8rwriDdSup7zhgtJw/viewform?embedded=true',
  ];

  fetch(url.replace(/\/$/, '').replace(/\/rest\/v1$/, '') + '/rest/v1/registration_settings?id=eq.default&select=form_url', {
    headers: { apikey: key, Authorization: 'Bearer ' + key },
  })
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(function (rows) {
      var raw = rows && rows[0] && rows[0].form_url;
      if (!raw || superseded.indexOf(raw) !== -1) return;
      var parsed;
      try { parsed = new URL(raw); } catch (e) { return; }
      var embed = null;
      var open = null;
      if (parsed.protocol === 'https:' && parsed.hostname === 'forms.gle' && /^\/[\w-]+$/.test(parsed.pathname)) {
        embed = raw;
        open = raw;
      } else if (
        parsed.protocol === 'https:' &&
        parsed.hostname === 'docs.google.com' &&
        /^\/forms\/d\/(e\/)?[\w-]+\/viewform$/.test(parsed.pathname)
      ) {
        var e = new URL(raw);
        e.searchParams.set('embedded', 'true');
        embed = e.toString();
        var o = new URL(raw);
        o.searchParams.delete('embedded');
        open = o.toString();
      }
      if (!embed) return;
      var frame = document.getElementById('register-form');
      if (frame && frame.src !== embed) frame.src = embed;
      var link = document.getElementById('open-form');
      if (link && open) link.href = open;
    })
    .catch(function () {});
})();
