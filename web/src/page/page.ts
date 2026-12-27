/* The parts of the page that are plain HTML: downloads, tabs, copy buttons, the dialog and the dock. */
import { APPS } from '../content/demo.js';
import { play, toggle } from '../audio/sound.js';
import { $, $$ } from '../lib/dom.js';
import type { Release, System } from '../models/demo.js';
const REL = 'https://github.com/RaksaOC/Ground-Control/releases/latest';
const ua = navigator.userAgent,
  OS: System = /Windows/.test(ua) ? 'win' : /Mac/.test(ua) ? 'mac' : /Linux|X11|CrOS/.test(ua) && !/Android/.test(ua) ? 'linux' : 'mac',
  NAME: Record<System, string> = { mac: 'macOS', win: 'Windows', linux: 'Linux' };
const pick = (n: string) => {
  $$('[data-on]').forEach((e) => (e.hidden = !e.dataset.on!.split(' ').includes(n)));
  $$('#connect [role=tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.os === n));
};
/* On Intel Macs only the picture card tells: Apple silicon's graphics are named "Apple M…". */
const intel = () => {
  try {
    const g = document.createElement('canvas').getContext('webgl')!,
      i = g.getExtension('WEBGL_debug_renderer_info');
    return /Intel|AMD|Radeon/i.test(g.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : g.RENDERER));
  } catch {
    return false;
  }
};
export function page() {
  pick(OS);
  $$('#connect [role=tab]').forEach((b) => b.addEventListener('click', () => pick(b.dataset.os!)));
  $$('pre').forEach((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cp';
    b.textContent = 'Copy';
    b.setAttribute('aria-label', 'Copy the command');
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText($('code', p).textContent);
        b.textContent = 'Copied';
      } catch {
        b.textContent = 'Select it';
      }
      setTimeout(() => (b.textContent = 'Copy'), 1400);
    };
    p.append(b);
  });
  $('#dock').innerHTML = APPS.map(
    ([, n]) =>
      `<button type="button" aria-label="${n}"><img src="/assets/icons/${({ app: 'apps', map: 'sites' } as Record<string, string>)[n.toLowerCase()] || n.toLowerCase()}.svg" alt="" width="52" height="52"></button>`,
  ).join('');
  $('#mute').addEventListener('click', (e) => {
    const on = toggle(),
      b = e.currentTarget as HTMLElement;
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', on ? 'Turn the sounds off' : 'Turn the sounds on');
  });
  document.addEventListener('pointerover', (e) => {
    const b = (e.target as Element).closest?.('a,button,summary');
    if (b && !b.contains(e.relatedTarget as Node | null)) play('hover');
  });
  document.addEventListener('click', (e) => (e.target as Element).closest('a,button,summary') && play('press'));
  /* the dialog, with what to do when the file is there */
  const d = $<HTMLDialogElement>('#dlg'),
    tabs = $$('.dlg-tabs button', d),
    go = $<HTMLAnchorElement>('#dl-go'),
    note = $('#dl-note'),
    tab = (i: number) => {
      tabs.forEach((b, j) => {
        b.setAttribute('aria-selected', i === j);
        $('#dp' + j).hidden = i !== j;
      });
      $('.dlg-b').scrollTop = 0;
    },
    open = (i: number, a?: HTMLAnchorElement) => {
      tab(i);
      const now = !!a?.dataset.n;
      if (a) {
        go.href = a.href;
        note.textContent = a.dataset.n || 'Free, MIT licence';
      }
      $('#dlg-t').textContent = now ? 'It’s downloading' : 'Before you install';
      $('b', go).textContent = now ? 'Again' : 'Download';
      d.showModal();
      play(now ? 'ignite' : 'pop', 4);
      if (now) location.href = a.href;
    };
  tabs.forEach((b, i) => b.addEventListener('click', () => tab(i)));
  $('.dlg-tabs').addEventListener('keydown', (e) => {
    const s = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (s) {
      const i = (tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true') + s + 3) % 3;
      tab(i);
      tabs[i].focus();
    }
  });
  $('.dlg-x').addEventListener('click', () => d.close());
  d.addEventListener('click', (e) => e.target === d && d.close());
  go.addEventListener('click', () => setTimeout(() => d.close(), 300));
  $$('[data-dlg]').forEach((b) =>
    b.addEventListener('click', () => {
      pick(OS);
      mine();
      open(+b.dataset.dlg!);
    }),
  );
  const L = $$<HTMLAnchorElement>('.get a'),
    arm = /arm64|aarch64/i.test(ua);
  L.forEach((a) => {
    a.href = REL;
    a.addEventListener('click', (e) => {
      e.preventDefault();
      pick(a.closest<HTMLElement>('.get')!.dataset.os!);
      open(0, a);
    });
  });
  const best = () =>
      $<HTMLAnchorElement>(`.get[data-os=${OS}] a:nth-of-type(${(OS === 'mac' && intel()) || (OS === 'win' && arm) ? 2 : 1})`),
    mine = () => {
      const a = best();
      go.href = a.href;
      note.textContent = a.dataset.n || 'Free, MIT licence';
      $('.take b').textContent = 'Download for ' + NAME[OS];
      $('#take-s').textContent = [a.textContent, a.dataset.mb, 'free'].filter(Boolean).join(' · ');
    };
  $$('.get').forEach((c) => c.classList.toggle('mine', c.dataset.os === OS));
  best().classList.add('best');
  mine();
  $$('[data-get]').forEach((b) => {
    if (b.classList.contains('big')) $('b', b).textContent = 'Download for ' + NAME[OS];
    b.addEventListener('click', (e) => {
      if (/Android|iPhone|iPad/.test(ua)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      pick(OS);
      open(0, best());
    });
  });
  fetch('https://api.github.com/repos/RaksaOC/Ground-Control/releases/latest')
    .then((r) => (r.ok ? (r.json() as Promise<Release>) : null))
    .then((j) => {
      if (!j) return;
      L.forEach((a) => {
        const f = j.assets.find((x) => new RegExp(a.dataset.f!).test(x.name));
        if (f) {
          a.href = f.browser_download_url;
          a.dataset.mb = Math.round(f.size / 1e6) + ' MB';
          a.dataset.n = `${f.name}, ${a.dataset.mb}`;
        }
      });
      $('#ver').textContent = 'Version ' + j.tag_name.replace('v', '');
      mine();
    })
    .catch(() => {});
}
