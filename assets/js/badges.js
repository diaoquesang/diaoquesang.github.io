/* Stat badges (his ask 2026-12-16): fill the local pill badges in the About Me
   row from their JSON APIs. The pills are fully usable without JS — the
   number span simply stays hidden when a request fails. */
document.addEventListener('DOMContentLoaded', () => {
  const badges = document.querySelectorAll('.stat-badge[data-api]');
  if (!badges.length) return;

  badges.forEach((badge) => {
    const value = badge.querySelector('.stat-value');
    if (!value) return;
    fetch(badge.getAttribute('data-api'))
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.status))))
      .then((data) => {
        let text = String((data && (data.message != null ? data.message : data.value)) || '').trim();
        if (!text || /^(no result|invalid|error)/i.test(text)) return;
        // visitorbadge formats thousands with a dot ("11.779"); normalize to a
        // comma so it reads the same way as the other counts
        if (badge.getAttribute('data-key') === 'visitors') text = text.replace(/\./g, ',');
        value.textContent = text;
      })
      .catch(() => {});
  });
});
