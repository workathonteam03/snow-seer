const $ = (id) => document.getElementById(id);

function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

export function renderBestWeek(view, { href }) {
  $('best-week').hidden = view.hidden;
  setText($('best-week-lead'), view.lead);
  setText($('best-week-tail'), view.tail);

  const link = $('best-week-link');
  link.hidden = !view.link;
  setText(link, view.link?.text ?? '');
  if (!view.link) return;
  const target = href(view.link.resortId, view.link.date);
  if (link.getAttribute('href') !== target) link.setAttribute('href', target);
}
