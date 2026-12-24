import { app } from './qa-parity-lib.mjs';
for (const which of ['old', 'new']) {
  const t = await app(which);
  const out = [];
  for (const r of which === 'old' ? ['settings', 'goals', 'data'] : ['profile']) {
    await t.go(r);
    out.push(...await t.page.evaluate(() => [...document.querySelectorAll('input, select, textarea, [role="switch"]')].map(el => { let row = el; for (let i = 0; i < 4 && row.parentElement; i++) { row = row.parentElement; if ((row.innerText || '').trim().length > 3) break; } return (el.getAttribute('data-change') || el.getAttribute('data-act') || el.type) + ' = ' + (el.type === 'checkbox' ? el.checked : el.value) + ' :: ' + (row.innerText || '').replace(/\s+/g, ' ').slice(0, 60); })));
  }
  console.log('=====', which); console.log(out.join('\n'));
  // old routes: where does each land and what is at the top of the viewport
  if (which === 'new') for (const r of ['settings', 'data', 'tools', 'goals', 'achievements', 'about']) {
    await t.go('home'); await t.go(r); await t.page.waitForTimeout(600);
    console.log('route', r, '->', await t.page.evaluate(() => { const y = 70; const els = [...document.querySelectorAll('h1,h2,h3,.sec-hd,.eyebrow,[class*="sec"]')].filter(e => { const b = e.getBoundingClientRect(); return b.height > 0 && b.bottom > 56 && b.top < 844; }); return Router.cur().name + ' | first visible headings: ' + els.slice(0, 4).map(e => e.innerText.replace(/\s+/g, ' ').slice(0, 30) + '@' + Math.round(e.getBoundingClientRect().top)).join(' / '); }));
  }
  await t.close();
}
