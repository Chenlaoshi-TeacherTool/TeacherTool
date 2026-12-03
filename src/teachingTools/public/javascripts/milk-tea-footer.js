(function () {
  'use strict';

  // Nav and footer links are injected from config/siteMap.js when app.js
  // serves this file. Edit sections there, not here.
  var SITE_NAV = /*SITE_NAV*/{ nav: [], footer: [] };

  var LABELS = {
    en: {
      brand: "Chen Laoshi's Teaching Toolkit",
      tagline: 'Practical tools for every classroom',
      copyright: '&copy; 2026 Chen Laoshi\'s Teaching Toolkit',
      milkTeaKicker: 'Optional support',
      milkTeaTitle: 'Enjoying the toolkit? Buy Chen Laoshi a milk tea.',
      milkTeaToggle: 'Buy me a milk tea 🧋',
      milkTeaHeading: 'Buy me a milk tea 🧋',
      milkTeaBody: 'A small, optional treat helps support new classroom resources. Thank you—there is never any pressure.',
      milkTeaClose: 'Close support options',
      milkTeaChoose: 'Choose an amount',
      followUs: 'Follow Chen Laoshi',
      xhsTitle: 'Copy the Xiaohongshu ID, then search it in the app',
      xhsCopied: 'Copied!'
    },
    zh: {
      brand: '陈老师教学工具包',
      tagline: '为每一个教室提供实用支持',
      copyright: '&copy; 2026 陈老师教学工具包',
      milkTeaKicker: '可选支持',
      milkTeaTitle: '喜欢这个工具包吗？请陈老师喝一杯奶茶。',
      milkTeaToggle: '请我喝奶茶 🧋',
      milkTeaHeading: '请我喝奶茶 🧋',
      milkTeaBody: '一点小小的、完全自愿的心意可以帮助支持新的教室资源。谢谢你——完全没有压力。',
      milkTeaClose: '关闭支持选项',
      milkTeaChoose: '自选金额',
      followUs: '关注陈老师',
      xhsTitle: '复制小红书号，到小红书 App 里搜索',
      xhsCopied: '已复制！'
    }
  };

  var SOCIAL_LINKS = [
    { name: 'YouTube', href: 'https://www.youtube.com/@clsteachingtools' },
    { name: 'Instagram', href: 'https://www.instagram.com/clsteachingtools/' },
    { name: 'TikTok', href: 'https://www.tiktok.com/@clsteachingtools' },
    { name: 'Facebook', href: 'https://www.facebook.com/people/clsteachingtools/61594210325100/' }
  ];
  var XHS_ID = 'clsteachingtool';

  function buildSocialHtml(t) {
    return '<div class="site-social-links"><span class="site-social-label">' + t.followUs + '</span>' +
      SOCIAL_LINKS.map(function(item) {
        return '<a href="' + item.href + '" target="_blank" rel="noopener noreferrer">' + item.name + '</a>';
      }).join('') +
      '<button type="button" class="site-social-xhs" data-xhs-id="' + XHS_ID + '" title="' + t.xhsTitle + '">小红书号 ' + XHS_ID + '</button>' +
      '</div>';
  }

  function wireXhsCopy(root, t) {
    var button = root.querySelector('.site-social-xhs');
    if (!button) return;
    var original = button.textContent;
    button.addEventListener('click', function () {
      var id = button.getAttribute('data-xhs-id');
      var done = function () {
        button.textContent = t.xhsCopied;
        setTimeout(function () { button.textContent = original; }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(id).then(done, function () { window.prompt(t.xhsTitle, id); });
      } else {
        window.prompt(t.xhsTitle, id);
      }
    });
  }

  function getLang() {
    var match = document.cookie.match(/(?:^|; )lang=([^;]+)/);
    return match && decodeURIComponent(match[1]) === 'zh' ? 'zh' : 'en';
  }

  function linkHtml(item, lang) {
    if (item.comingSoon) {
      return '<span class="site-nav-coming-soon" aria-disabled="true">' + item[lang] + ' · ' + (lang === 'zh' ? '即将推出' : 'Coming soon') + '</span>';
    }
    var label = item[lang].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return '<a href="' + item.href + '">' + label + '</a>';
  }

  function navItemHtml(item, lang) {
    if (!item.categories || !item.categories.length) return '<li>' + linkHtml(item, lang) + '</li>';
    var menuIds = {
      '/teaching-tools': 'siteToolCategories',
      '/theme-activities': 'siteThemeCategories',
      '/textbook-companion': 'siteTextbookSeries'
    };
    var menuId = menuIds[item.href];
    var label = item.href === '/textbook-companion'
      ? (lang === 'zh' ? '教材系列' : 'Textbook series')
      : item[lang] + (lang === 'zh' ? '分类' : ' categories');
    return '<li class="site-tool-nav">' + linkHtml(item, lang) +
      '<button type="button" aria-expanded="false" aria-controls="' + menuId + '" aria-label="' + label + '">▾</button>' +
      '<ul id="' + menuId + '" class="site-tool-categories" aria-label="' + label + '" hidden>' +
      item.categories.map(function(category) { return '<li>' + linkHtml(category, lang) + '</li>'; }).join('') +
      '</ul></li>';
  }

  // Every category menu registers its close function, so opening one closes the rest at once.
  var categoryClosers = [];

  function wireCategories(item) {
    var toggle = item.querySelector('button');
    var menu = item.querySelector('.site-tool-categories');
    var closeTimer = null;
    var openedByHover = false;

    function cancelClose() { clearTimeout(closeTimer); closeTimer = null; }

    // setOpen(true) also re-positions an open menu (on resize/scroll), so only closing clears a pending close.
    function setOpen(open) {
      if (!open) { cancelClose(); openedByHover = false; }
      if (open) categoryClosers.forEach(function(close) { if (close !== closeNow) close(); });
      menu.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      var strip = item.parentElement;
      strip.classList.toggle('has-open-menu', !!strip.querySelector('.site-tool-categories:not([hidden])'));
      if (open) {
        var rect = item.getBoundingClientRect();
        menu.style.left = Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - menu.offsetWidth - 8)) + 'px';
        // Drop below the green bar and its gold rule, not from the middle of the bar.
        // The pointerleave grace period below lets the mouse cross the small gap this leaves.
        var top = Math.max(rect.bottom, strip.getBoundingClientRect().bottom + 3);
        menu.style.top = top + 'px';
        menu.style.maxHeight = Math.max(0, window.innerHeight - top - 8) + 'px';
      }
    }
    function closeNow() { if (!menu.hidden) setOpen(false); }
    categoryClosers.push(closeNow);

    // A hover already opened the menu, so the click that usually follows keeps it open instead of closing it.
    toggle.addEventListener('click', function() {
      cancelClose();
      if (!menu.hidden && openedByHover) { openedByHover = false; return; }
      setOpen(menu.hidden);
    });
    item.addEventListener('pointerenter', function(event) {
      if (event.pointerType !== 'mouse') return;
      cancelClose();
      if (menu.hidden) { setOpen(true); openedByHover = true; }
    });
    // Short grace period, so a mouse that slips off on the way down to the menu doesn't close it.
    item.addEventListener('pointerleave', function(event) {
      if (event.pointerType !== 'mouse' || menu.contains(document.activeElement)) return;
      cancelClose();
      closeTimer = setTimeout(closeNow, 300);
    });
    item.addEventListener('focusout', function(event) {
      if (!item.contains(event.relatedTarget)) setOpen(false);
    });
    item.addEventListener('keydown', function(event) {
      if (event.key === 'Escape' && !menu.hidden) {
        event.preventDefault();
        toggle.focus();
        setOpen(false);
      }
    });
    menu.addEventListener('click', function(event) {
      if (event.target.closest('a')) {
        toggle.focus({ preventScroll: true });
        setOpen(false);
      }
    });
    document.addEventListener('pointerdown', function(event) {
      if (!item.contains(event.target) && !menu.hidden) setOpen(false);
    });
    window.addEventListener('resize', function() { if (!menu.hidden) setOpen(true); });
    window.addEventListener('scroll', function() { if (!menu.hidden) setOpen(false); });
    item.parentElement.addEventListener('scroll', function() {
      if (!menu.hidden) setOpen(true);
    });
  }

  // 简 / 繁 are both lang=zh; the zhScript cookie says which characters to show.
  function getScript() {
    var match = document.cookie.match(/(?:^|; )zhScript=([^;]+)/);
    return match && match[1] === 'hant' ? 'hant' : 'hans';
  }

  function buildLangSwitchHtml(lang) {
    var redirect = encodeURIComponent(window.location.pathname + window.location.search);
    var script = getScript();
    return '<div class="site-lang-switch" role="group" aria-label="Language / 语言">' +
      '<a class="' + (lang === 'en' ? 'is-active' : '') + '" href="/set-language?lang=en&redirect=' + redirect + '" hreflang="en" lang="en">EN</a>' +
      '<a class="' + (lang === 'zh' && script === 'hans' ? 'is-active' : '') + '" href="/set-language?lang=zh&script=hans&redirect=' + redirect + '" hreflang="zh-Hans" lang="zh-Hans" title="简体中文" data-no-convert>简</a>' +
      '<a class="' + (lang === 'zh' && script === 'hant' ? 'is-active' : '') + '" href="/set-language?lang=zh&script=hant&redirect=' + redirect + '" hreflang="zh-Hant" lang="zh-Hant" title="繁體中文">繁</a>' +
      '</div>';
  }

  // The two-tier header (brand strip + green link bar) is used at every width.
  function watchNavFit(nav) {
    if (nav) nav.classList.add('is-compact');
  }

  // In the two-row header the links scroll sideways; mark which edges still have
  // links past them so site-theme.css can fade that edge.
  function watchNavScroll(nav) {
    var links = nav && nav.querySelector('.site-main-nav-links');
    if (!links || links.dataset.scrollWatch) return;
    links.dataset.scrollWatch = '1';
    var queued = false;
    function update() {
      queued = false;
      var max = links.scrollWidth - links.clientWidth;
      links.classList.toggle('can-scroll-left', max > 1 && links.scrollLeft > 1);
      links.classList.toggle('can-scroll-right', max > 1 && links.scrollLeft < max - 1);
    }
    function queue() { if (!queued) { queued = true; requestAnimationFrame(update); } }
    update();
    links.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    if (window.MutationObserver) new MutationObserver(queue).observe(nav, { attributes: true, attributeFilter: ['class'] });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(queue);
  }

  // Keyboard users land on the nav first; let them jump straight to the page's <main>.
  function addSkipLink(lang) {
    var main = document.querySelector('main');
    if (!main || document.getElementById('siteSkipLink')) return;
    if (!main.id) main.id = 'main';
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    var skip = document.createElement('a');
    skip.id = 'siteSkipLink';
    skip.className = 'site-skip-link';
    skip.href = '#' + main.id;
    skip.textContent = lang !== 'zh' ? 'Skip to main content' : getScript() === 'hant' ? '跳到主要內容' : '跳到主要内容';
    document.body.prepend(skip);
  }

  function createFooter() {
    var lang = getLang();
    var t = LABELS[lang];
    if (document.getElementById('milkTeaFooter')) return;

    var style = document.createElement('style');
    style.textContent = [
      '.site-legal-footer { margin: 0; padding: 24px 20px; background: #0f4b43; color: #fffdf7; }',
      '.site-legal-footer, .site-legal-footer * { box-sizing: border-box; }',
      '.site-legal-footer-inner { width: min(1140px, calc(100% - 40px)); margin: 0 auto; }',
      '.site-legal-footer p { margin: 0; color: inherit; font-size: .92rem; line-height: 1.6; }',
      '.site-legal-footer a { color: #fff2c5; font-weight: 900; text-underline-offset: 3px; }',
      '.site-social-links { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 14px; }',
      '.site-social-label { margin-right: 4px; font-size: .92rem; font-weight: 900; }',
      '.site-social-links a, .site-social-xhs { display: inline-flex; align-items: center; min-height: 34px; padding: 6px 13px; border: 1px solid rgba(255, 242, 197, .45); border-radius: 999px; background: rgba(255, 255, 255, .08); color: #fff2c5; font: inherit; font-size: .88rem; font-weight: 900; text-decoration: none; cursor: pointer; }',
      '.site-social-links a:hover, .site-social-xhs:hover { background: rgba(255, 242, 197, .18); }',
      '.site-social-links a:focus-visible, .site-social-xhs:focus-visible { outline: 3px solid #fff2c5; outline-offset: 2px; }',
      '.milk-tea-site-footer { margin: 0; padding: 30px 20px; background: #eef5df; border-top: 1px solid #d4e1c1; color: #194f45; }',
      '.milk-tea-site-footer * { box-sizing: border-box; }',
      '.milk-tea-footer-inner { width: min(1140px, calc(100% - 40px)); margin: 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 22px; }',
      '.milk-tea-footer-copy { display: flex; align-items: center; gap: 13px; }',
      '.milk-tea-footer-icon { display: grid; place-items: center; flex: 0 0 auto; width: 43px; height: 43px; border-radius: 14px; background: #fff2c5; font-size: 1.5rem; }',
      '.milk-tea-footer-copy p { margin: 0; }',
      '.milk-tea-footer-kicker { color: #356e57; font-size: .72rem; font-weight: 900; letter-spacing: .12em; text-transform: uppercase; }',
      '.milk-tea-footer-title { margin-top: 3px !important; color: #194f45; font-size: .98rem; font-weight: 800; line-height: 1.45; }',
      '.milk-tea-footer-actions { position: relative; flex: 0 0 auto; }',
      '.milk-tea-footer-toggle { display: inline-flex; align-items: center; justify-content: center; min-height: 43px; padding: 10px 16px; border: 0; border-radius: 999px; background: #9f6427; box-shadow: 0 4px 0 #7a4718; color: #fff; cursor: pointer; font: inherit; font-weight: 900; transition: transform .18s ease, box-shadow .18s ease; }',
      '.milk-tea-footer-toggle:hover { transform: translateY(-2px); box-shadow: 0 6px 0 #7a4718; }',
      '.milk-tea-footer-toggle:focus-visible, .milk-tea-option:focus-visible, .milk-tea-close:focus-visible { outline: 3px solid #1d6ed8; outline-offset: 3px; }',
      '.milk-tea-menu { position: absolute; z-index: 30; right: 0; bottom: calc(100% + 14px); width: min(360px, calc(100vw - 32px)); padding: 19px; border: 1px solid #d3c079; border-radius: 18px; background: #fffdf7; box-shadow: 0 16px 36px rgba(33, 74, 55, .22); }',
      '.milk-tea-menu[hidden] { display: none; }',
      '.milk-tea-menu-header { display: flex; align-items: start; justify-content: space-between; gap: 12px; }',
      '.milk-tea-menu h2 { margin: 0; color: #194f45; font-family: Georgia, "Noto Serif SC", serif; font-size: 1.38rem; line-height: 1.1; }',
      '.milk-tea-menu p { margin: 7px 0 15px; color: #5d7168; font-size: .87rem; line-height: 1.48; }',
      '.milk-tea-close { display: grid; place-items: center; width: 30px; height: 30px; border: 1px solid #d7e3c7; border-radius: 50%; background: #fff; color: #194f45; cursor: pointer; font: inherit; font-size: 1.15rem; line-height: 1; }',
      '.milk-tea-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }',
      '.milk-tea-option { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 9px 10px; border: 1px solid #d1b459; border-radius: 10px; background: #fffdf7; color: #805512; font-size: .88rem; font-weight: 900; text-align: center; text-decoration: none; }',
      '.milk-tea-option:hover { background: #fff2c5; }',
      '.milk-tea-option.primary { border-color: transparent; background: #9f6427; color: #fff; }',
      '.milk-tea-option.primary:hover { background: #a96828; }',
      '@media (max-width: 640px) { .site-legal-footer { padding: 22px 18px; } .site-legal-footer-inner { width: min(100%, 1140px); } .milk-tea-site-footer { padding: 24px 14px; } .milk-tea-footer-inner { width: min(100%, 1140px); align-items: stretch; flex-direction: column; gap: 15px; } .milk-tea-footer-actions, .milk-tea-footer-toggle { width: 100%; } .milk-tea-menu { right: 0; left: 0; width: 100%; } }',
      '@media print { .site-main-nav, .milk-tea-site-footer, .site-legal-footer { display: none !important; } }'
    ].join('\n');
    document.head.appendChild(style);

    if (!document.getElementById('siteMainNav')) {
      var nav = document.createElement('nav');
      nav.id = 'siteMainNav';
      nav.className = 'site-main-nav is-compact';
      nav.setAttribute('aria-label', 'Main navigation');
      nav.innerHTML = [
        '<div class="site-main-nav-inner">',
        '  <a class="site-main-nav-brand" href="/"><img src="/images/chen-laoshi-logo-96.webp" width="42" height="42" alt=""><span>' + t.brand + '<small>' + t.tagline + '</small></span></a>',
        '  <ul class="site-main-nav-links">',
        SITE_NAV.nav.map(function(item) { return navItemHtml(item, lang); }).join(''),
        '  </ul>',
        '  ' + buildLangSwitchHtml(lang),
        '</div>'
      ].join('');
      var currentPath = window.location.pathname;
      var libraryPage = /^\/teaching-tools\/(word-list-library|question-bank-library)(\/|$)/.test(currentPath);
      Array.prototype.forEach.call(nav.querySelectorAll('.site-main-nav-links a'), function(link) {
        var path = link.getAttribute('href');
        var active = path === '/' ? currentPath === '/' : currentPath === path || currentPath.indexOf(path + '/') === 0;
        if (libraryPage && path === '/teaching-tools') active = false;
        if (active) link.setAttribute('aria-current', 'page');
      });
      document.body.prepend(nav);
      nav.querySelectorAll('.site-tool-nav').forEach(wireCategories);
    }
    watchNavFit(document.getElementById('siteMainNav'));
    watchNavScroll(document.getElementById('siteMainNav'));
    addSkipLink(lang);

    var legalFooters = document.querySelectorAll('footer');
    var legalFooter = legalFooters.length ? legalFooters[legalFooters.length - 1] : document.createElement('footer');
    legalFooter.id = 'siteLegalFooter';
    legalFooter.className = 'site-legal-footer';
    legalFooter.setAttribute('aria-label', 'Site information');
    legalFooter.innerHTML = [
      '<div class="site-legal-footer-inner">',
      '  ' + buildSocialHtml(t),
      '  <p>' + [t.copyright].concat(SITE_NAV.footer.map(function(item) { return linkHtml(item, lang); })).join(' &middot; ') + '</p>',
      '</div>'
    ].join('');
    if (legalFooter.parentElement !== document.body) document.body.appendChild(legalFooter);
    wireXhsCopy(legalFooter, t);

    var footer = document.createElement('aside');
    footer.id = 'milkTeaFooter';
    footer.className = 'milk-tea-site-footer';
    footer.setAttribute('aria-label', 'Site footer');
    footer.innerHTML = [
      '<div class="milk-tea-footer-inner">',
      '  <div class="milk-tea-footer-copy">',
      '    <span class="milk-tea-footer-icon" aria-hidden="true">🧋</span>',
      '    <div><p class="milk-tea-footer-kicker">' + t.milkTeaKicker + '</p><p class="milk-tea-footer-title">' + t.milkTeaTitle + '</p></div>',
      '  </div>',
      '  <div class="milk-tea-footer-actions">',
      '    <div class="milk-tea-menu" id="milkTeaMenu" hidden>',
      '      <div class="milk-tea-menu-header"><div><h2>' + t.milkTeaHeading + '</h2><p>' + t.milkTeaBody + '</p></div><button class="milk-tea-close" type="button" aria-label="' + t.milkTeaClose + '">×</button></div>',
      '      <div class="milk-tea-options">',
      '        <a class="milk-tea-option primary" href="https://paypal.me/chenlaoshitoolkit/1.99USD" target="_blank" rel="noopener noreferrer">$1.99</a>',
      '        <a class="milk-tea-option" href="https://paypal.me/chenlaoshitoolkit/4.99USD" target="_blank" rel="noopener noreferrer">$4.99</a>',
      '        <a class="milk-tea-option" href="https://paypal.me/chenlaoshitoolkit/9.99USD" target="_blank" rel="noopener noreferrer">$9.99</a>',
      '        <a class="milk-tea-option" href="https://paypal.me/chenlaoshitoolkit" target="_blank" rel="noopener noreferrer">' + t.milkTeaChoose + '</a>',
      '      </div>',
      '    </div>',
      '    <button class="milk-tea-footer-toggle" type="button" aria-expanded="false" aria-controls="milkTeaMenu">' + t.milkTeaToggle + '</button>',
      '  </div>',
      '</div>'
    ].join('');

    legalFooter.before(footer);

    var toggle = footer.querySelector('.milk-tea-footer-toggle');
    var menu = footer.querySelector('.milk-tea-menu');
    var close = footer.querySelector('.milk-tea-close');

    function setOpen(open) {
      menu.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      if (open) close.focus();
    }

    toggle.addEventListener('click', function () { setOpen(menu.hidden); });
    close.addEventListener('click', function () { setOpen(false); toggle.focus(); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !menu.hidden) { setOpen(false); toggle.focus(); }
    });
    document.addEventListener('click', function (event) {
      if (!menu.hidden && !footer.contains(event.target)) setOpen(false);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', createFooter);
  else createFooter();
  // Tutorial video button (set at /admin/toolvideos).
  if (!document.getElementById('toolVideoScript')) {
    var videoScript = document.createElement('script');
    videoScript.id = 'toolVideoScript';
    videoScript.src = '/javascripts/tool-video.js';
    videoScript.defer = true;
    document.head.appendChild(videoScript);
  }
  if (!document.getElementById('teacherAccountScript')) {
    var accountScript = document.createElement('script');
    accountScript.id = 'teacherAccountScript';
    accountScript.src = '/shared/teacher-account.js';
    document.head.appendChild(accountScript);
  }
}());
