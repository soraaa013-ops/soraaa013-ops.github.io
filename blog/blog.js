// Search is an enhancement to the complete, server-rendered article list.
const form = document.querySelector('.search');
if (form) {
  form.hidden = false;
  const input = form.elements.q;
  const guides = document.querySelector('.guides');
  const status = document.querySelector('.result');
  const rows = [...document.querySelectorAll('[data-search]')];
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase();
  const texts = rows.map(row => normalize(row.dataset.search));

  const more = document.querySelector('.load-more');
  const pageSize = 12;
  let limit = pageSize;

  function filter(updateUrl) {
    const query = input.value.trim();
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    let count = 0;
    rows.forEach((row, i) => {
      const match = terms.every(term => texts[i].includes(term));
      row.hidden = !match || count >= limit;
      if (match) count++;
    });
    if (guides) guides.hidden = Boolean(query);
    more.hidden = count <= limit;
    status.hidden = !query;
    status.textContent = count ? `找到 ${count} 篇文章` : '没有匹配的文章，试试其他关键词。';
    if (updateUrl) {
      const url = new URL(location.href);
      if (query) url.searchParams.set('q', query);
      else url.searchParams.delete('q');
      history.replaceState(null, '', url);
    }
  }

  input.value = new URL(location.href).searchParams.get('q') || '';
  filter(false);
  input.addEventListener('input', () => { limit = pageSize; filter(true); });
  more.addEventListener('click', () => {
    const firstNew = rows.find(row => row.hidden && normalize(input.value.trim()).split(/\s+/).every(term => normalize(row.dataset.search).includes(term)));
    limit += pageSize;
    filter(false);
    firstNew?.querySelector('.headline').focus();
  });
  form.addEventListener('submit', event => { event.preventDefault(); filter(true); });
  document.addEventListener('keydown', event => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === '/' && document.activeElement !== input) {
      event.preventDefault();
      input.focus();
    } else if (event.key === 'Escape' && document.activeElement === input) {
      if (input.value) {
        input.value = '';
        limit = pageSize;
        filter(true);
      } else {
        input.blur();
      }
    }
  });
}
