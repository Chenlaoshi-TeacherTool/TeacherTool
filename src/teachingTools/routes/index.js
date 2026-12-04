var express = require('express');
var router = express.Router();
var siteContentStore = require('../services/siteContentStore');
var siteMap = require('../config/siteMap');
var indexNow = require('../config/indexNow');
var membership = require('../config/membership');
var popularTools = require('../services/popularTools');
var tools = require('../config/tools');
var toolSearch = require('../services/toolSearch');
var toolPreviews = require('../config/toolPreviews.json');

router.use(function(req, res, next) {
  res.locals.toolPreviews = toolPreviews;
  next();
});

siteContentStore.refresh().catch(function (err) {
  console.error('Could not load site content from DAB at startup:', err.message);
});

router.get('/set-language', function(req, res) {
  var lang = req.query.lang === 'zh' ? 'zh' : 'en';
  res.cookie('lang', lang, { maxAge: 365 * 24 * 60 * 60 * 1000, sameSite: 'Lax' });
  // 简 / 繁 only changes when Chinese is chosen; EN keeps the last choice for next time.
  if (lang === 'zh') {
    if (req.query.script === 'hant') res.cookie('zhScript', 'hant', { maxAge: 365 * 24 * 60 * 60 * 1000, sameSite: 'Lax' });
    else res.clearCookie('zhScript');
  }
  var redirectTo = req.query.redirect;
  var safeRedirect = (typeof redirectTo === 'string' && redirectTo.charAt(0) === '/' && redirectTo.charAt(1) !== '/') ? redirectTo : '/';
  res.redirect(safeRedirect);
});

/* GET home page. */
var ebayStoreUrl = siteMap.children('shop').find(function(item) { return item.key === 'physical-products'; }).redirect;

router.get('/', async function(req, res, next) {
  try {
    res.locals.t = await require('../services/editablePages').publicText('home', res.locals.lang, res.locals.t);
    res.render('index', { title: 'Home', ebayStoreUrl: ebayStoreUrl, popularTools: await popularTools.getCards(),
      newestTools: tools.newest(4), toolCardsJson: require('../services/toolCards').json(res.locals.lang) });
  } catch (err) { next(err); }
});

router.get('/privacy', function(req, res, next) {
  res.render('privacy', { title: 'Privacy Policy' });
});

router.get('/membership', function(req, res, next) {
  res.render('membership', { title: 'Membership', paymentsOpen: membership.paymentsOpen, plans: membership.plans, paypalMe: membership.paypalMe, foundingEndsAt: membership.foundingEndsAt });
});

router.get('/about', async function(req, res, next) {
  try {
    res.locals.t = await require('../services/editablePages').publicText('about', res.locals.lang, res.locals.t);
    res.render('about', { title: 'About Chen Laoshi' });
  } catch (error) { next(error); }
});

// Contact now lives on the About page.
router.get('/contact', function(req, res, next) {
  res.redirect(301, '/about#contact');
});

router.get('/feedback', function(req, res, next) {
  res.render('feedback', { title: 'Share Feedback' });
});

router.get('/recommendations', function(req, res, next) {
  res.redirect(301, '/classroom-finds');
});

router.get('/resources', function(req, res, next) {
  next(require('http-errors')(410, 'Teaching Resources 已下架 / has been removed.'));
});

router.get('/resources/:slug', function(req, res, next) {
  var articles = siteContentStore.get().articles;
  var article = articles.find(function(item) { return item.slug === req.params.slug; });
  if (!article) return next();

  res.render('resources/article', {
    title: article.title,
    article: article,
    relatedArticles: articles.filter(function(item) { return item.slug !== article.slug; }).slice(0, 3)
  });
});

// Teaching Tools Routes
router.get('/teaching-tools/quiz-city', function(req, res) {
  res.render('teaching-tools/quiz-city', { title: 'CLS Quiz City — Classroom Quick Play' });
});

router.get('/teaching-tools/vocabulary-gacha', function(req, res) {
  res.render('teaching-tools/vocabulary-gacha', { title: 'Vocabulary Gacha' });
});

router.get('/teaching-tools/word-match', function(req, res) {
  res.render('teaching-tools/word-match', { title: 'Word Match' });
});

router.get('/teaching-tools/team-race', function(req, res) {
  res.render('teaching-tools/team-race', { title: 'Team Quiz Race' });
});

router.get('/teaching-tools/lucky-wheel', function(req, res) {
  res.redirect(302, '/teaching-tools/lucky-wheel/');
});

router.get('/chinese-teaching', function(req, res) {
  res.render('chinese-teaching', { title: 'Chinese Teaching', groups: tools.chineseGroups(), textbookSeries: require('../config/textbooks').SERIES, articles: siteContentStore.get().articles });
});

router.get('/teaching-tools', function(req, res, next) {
  res.render('teaching-tools/index', { title: 'Teaching Tools', toolSections: tools.sections(), socialTools: tools.socialTools, freshness: tools.freshness, buildSearchText: toolSearch.buildSearchText });
});

router.get('/teaching-tools/qr-code-generator', function(req, res, next) {
  res.render('teaching-tools/qr-code-generator', { title: 'QR Code Generator', toolGuide: siteContentStore.get().toolGuides['qr-code-generator'] });
});

router.get('/teaching-tools/random-group-generator', function(req, res, next) {
  res.render('teaching-tools/random-group-generator', { title: 'Random Group Generator', toolGuide: siteContentStore.get().toolGuides['random-group-generator'] });
});

router.get('/teaching-tools/missing-radicals', function(req, res) {
  res.redirect(301, '/teaching-tools/missing-radicals/');
});

router.get('/teaching-tools/classroom-noise-monitor', function(req, res, next) {
  res.render('teaching-tools/classroom-noise-monitor', { title: 'Classroom Noise Monitor' });
});

router.get('/teaching-tools/time-machine', function(req, res, next) {
  res.render('teaching-tools/time-machine', { title: '时间机器 · Time Machine' });
});

router.get('/teaching-tools/class-pet-points', function(req, res, next) {
  res.render('teaching-tools/class-pet-points', { title: 'Class Pet Points' });
});

router.get('/teaching-tools/yu-duoyinzi-font', function(req, res, next) {
  res.render('teaching-tools/yu-duoyinzi-font', { title: '陈老师多音字拼音文楷合集' });
});

router.get('/teaching-tools/word-sudoku', function(req, res) {
  res.redirect(302, '/low-prep/word-sudoku/word-sudoku-widget.html');
});

router.get('/teaching-tools/word-cloud', function(req, res) {
  res.redirect(302, '/low-prep/word-cloud/word-cloud-widget.html');
});

router.get('/teaching-tools/vocabulary-booklet', function(req, res) {
  res.redirect(302, '/teaching-tools/vocabulary-booklet/vocabulary-booklet.html');
});

router.get('/teaching-tools/word-list-library', function(req, res) {
  res.redirect(302, '/teaching-tools/word-list-library/word-list-library.html');
});

router.get('/teaching-tools/question-bank-library', function(req, res) {
  res.redirect(302, '/teaching-tools/question-bank-library/question-bank-library.html');
});

router.get('/teaching-tools/fakebook-profile', function(req, res) {
  res.redirect(302, '/teaching-tools/fakebook-profile/fakebook-profile.html');
});

router.get('/teaching-tools/hanzi-batch', function(req, res) {
  res.redirect(302, '/teaching-tools/hanzi-batch/index.html');
});

router.get('/teaching-tools/fake-wechat-moments', function(req, res) {
  res.redirect(302, '/teaching-tools/fake-wechat-moments/');
});

router.get('/teaching-tools/fake-wechat-single-post', function(req, res) {
  res.redirect(302, '/teaching-tools/fake-wechat-single-post/');
});

router.get('/teaching-tools/social-media-classroom-tools', function(req, res) {
  res.redirect(302, '/teaching-tools/social-media-classroom-tools/');
});

router.get('/classroom-shop', function(req, res, next) {
  res.redirect(302, ebayStoreUrl);
});

// Low-prep activities now live within Teaching Tools.
router.get('/teaching-tools/independent-reading', function(req, res, next) {
  res.render('low-prep-activities/independent-reading', { title: 'Independent Reading Builder', toolGuide: siteContentStore.get().toolGuides['independent-reading'] });
});

router.get('/teaching-tools/tear-paper-bingo', function(req, res, next) {
  res.render('low-prep-activities/tear-paper-bingo', { title: 'Tear-Paper Bingo', toolGuide: siteContentStore.get().toolGuides['tear-paper-bingo'] });
});

router.get('/teaching-tools/would-you-rather', function(req, res, next) {
  res.render('low-prep-activities/would-you-rather', { title: 'Would You Rather Generator', toolGuide: siteContentStore.get().toolGuides['would-you-rather'] });
});

router.get('/teaching-tools/jeopardy', function(req, res, next) {
  res.render('low-prep-activities/jeopardy', { title: 'Jeopardy Review Game', toolGuide: siteContentStore.get().toolGuides.jeopardy });
});

router.get('/teaching-tools/character-race', function(req, res, next) {
  res.render('low-prep-activities/character-race', { title: 'Character Race', toolGuide: siteContentStore.get().toolGuides['character-race'] });
});

router.get('/teaching-tools/maze-generator', function(req, res, next) {
  res.render('low-prep-activities/maze-generator', { title: 'Maze Generator', toolGuide: siteContentStore.get().toolGuides['maze-generator'] });
});

router.get('/teaching-tools/tarsia-puzzle', function(req, res, next) {
  res.render('low-prep-activities/tarsia-puzzle', { title: 'Tarsia Puzzle Generator', toolGuide: siteContentStore.get().toolGuides['tarsia-puzzle'] });
});

router.get('/teaching-tools/bingo-generator', function(req, res, next) {
  res.render('low-prep-activities/bingo-generator', { title: 'Bingo Generator', toolGuide: siteContentStore.get().toolGuides['bingo-generator'] });
});

router.get('/teaching-tools/emoji-search', function(req, res, next) {
  res.render('low-prep-activities/emoji-search', { title: 'Emoji Search', toolGuide: siteContentStore.get().toolGuides['emoji-search'] });
});

router.get('/teaching-tools/image-revealer', function(req, res, next) {
  res.render('low-prep-activities/image-revealer', { title: 'Image Revealer', toolGuide: siteContentStore.get().toolGuides['image-revealer'] });
});

router.get('/teaching-tools/zoom-reveal', function(req, res, next) {
  res.render('low-prep-activities/zoom-reveal', { title: 'Zoom Reveal', toolGuide: siteContentStore.get().toolGuides['zoom-reveal'] });
});

router.get('/teaching-tools/name-tent-generator', function(req, res, next) {
  res.render('low-prep-activities/name-tent-generator', { title: 'Desk Name Tent Generator', toolGuide: siteContentStore.get().toolGuides['name-tent-generator'] });
});

router.get('/teaching-tools/flash-card-generator', function(req, res, next) {
  res.render('low-prep-activities/flash-card-generator', { title: 'Chinese Flash Card Generator', toolGuide: siteContentStore.get().toolGuides['flash-card-generator'] });
});

router.get('/teaching-tools/sentence-reorder', function(req, res, next) {
  res.render('low-prep-activities/sentence-reorder', { title: 'Sentence Reorder', toolGuide: siteContentStore.get().toolGuides['sentence-reorder'] });
});
router.get(['/teaching-tools/hanzi-word-choice', '/teaching-tools/hanzi-word-choice/index.html'], function(req, res) {
  res.render('hanzi-word-choice', { title: '形近字选词' });
});

router.get('/teaching-tools/witchs-poison', function(req, res, next) {
  res.render('low-prep-activities/witchs-poison', { title: "Witch's Poison" });
});

router.get('/teaching-tools/uno-card-generator', function(req, res, next) {
  res.render('low-prep-activities/uno-card-generator', { title: 'Chinese UNO Card Generator', toolGuide: siteContentStore.get().toolGuides['uno-card-generator'] });
});

router.get('/teaching-tools/decode-practice', function(req, res, next) {
  res.render('low-prep-activities/decode-practice', { title: '译码练习生成器 · Decode Practice Generator', toolGuide: siteContentStore.get().toolGuides['decode-practice'] });
});

router.get('/teaching-tools/vocab-glossary', function(req, res, next) {
  res.render('low-prep-activities/vocab-glossary', { title: '生词表生成器 · Article Vocabulary Builder', toolGuide: siteContentStore.get().toolGuides['vocab-glossary'] });
});

router.get('/teaching-tools/pixel-art', function(req, res, next) {
  res.render('low-prep-activities/pixel-art', { title: '像素画猜猜看 · Pixel Art Guessing', toolGuide: siteContentStore.get().toolGuides['pixel-art'] });
});

// Free student drawing page: the word list travels in the URL hash, nothing is stored.
router.get('/teaching-tools/pixel-art/draw', function(req, res, next) {
  res.render('low-prep-activities/pixel-art-draw', { title: '像素画 · Pixel Art' });
});

router.get('/teaching-tools/vocab-puzzle', function(req, res, next) {
  res.render('low-prep-activities/vocab-puzzle', { title: '生词拼图生成器 · PDF Puzzle Maker', toolGuide: siteContentStore.get().toolGuides['vocab-puzzle'] });
});

router.get('/teaching-tools/character-unscrambler', function(req, res, next) {
  res.render('low-prep-activities/character-unscrambler', { title: '汉字拼图 · Character Unscrambler', toolGuide: siteContentStore.get().toolGuides['character-unscrambler'] });
});

router.get('/teaching-tools/measure-words', function(req, res, next) {
  res.render('low-prep-activities/measure-words', { title: '量词大挑战 · Measure Word Challenge', toolGuide: siteContentStore.get().toolGuides['measure-words'] });
});

router.get('/teaching-tools/secret-message', function(req, res, next) {
  res.render('low-prep-activities/secret-message', { title: '图形密码解密练习纸 · Secret Message Worksheet', toolGuide: siteContentStore.get().toolGuides['secret-message'] });
});

router.get('/teaching-tools/worksheet-generator', function(req, res, next) {
  res.render('low-prep-activities/worksheet-generator', { title: '练习单生成器 · Chinese Worksheet Generator', toolGuide: siteContentStore.get().toolGuides['worksheet-generator'] });
});

router.get('/teaching-tools/stroke-order-worksheet', function(req, res, next) {
  res.render('low-prep-activities/stroke-order-worksheet', { title: '汉字笔顺练习纸 · Stroke Order Worksheet', toolGuide: siteContentStore.get().toolGuides['stroke-order-worksheet'] });
});

router.get('/teaching-tools/student-board-games', function(req, res, next) {
  res.render('low-prep-activities/student-board-games', { title: '学生设计桌游 · Student-Designed Board Games', toolGuide: siteContentStore.get().toolGuides['student-board-games'] });
});

// Escape the Path was its own page before it became the first student game.
router.get('/teaching-tools/escape-the-path', function(req, res) {
  res.redirect(301, '/teaching-tools/student-board-games');
});

router.get('/teaching-tools/vocab-games', function(req, res, next) {
  res.render('low-prep-activities/vocab-games', { title: '一套词换着玩 · Vocab Game Switcher', toolGuide: siteContentStore.get().toolGuides['vocab-games'] });
});

router.get('/teaching-tools/whats-missing', function(req, res, next) {
  res.render('low-prep-activities/whats-missing', { title: '什么不见了 · What\'s Missing', toolGuide: siteContentStore.get().toolGuides['whats-missing'] });
});

router.get('/teaching-tools/spin-wheel', function(req, res, next) {
  res.render('low-prep-activities/spin-wheel', { title: '转盘手工 · Spin Wheel Craft', toolGuide: siteContentStore.get().toolGuides['spin-wheel'] });
});

router.get('/teaching-tools/print-pack', function(req, res, next) {
  res.render('low-prep-activities/print-pack', { title: '打印包 · Print Pack' });
});

router.get('/teaching-tools/speaking-cards', function(req, res, next) {
  res.render('low-prep-activities/speaking-cards', { title: '口语任务卡 · Speaking Task Cards', toolGuide: siteContentStore.get().toolGuides['speaking-cards'] });
});

router.get('/teaching-tools/unit-test-maker', function(req, res, next) {
  res.render('low-prep-activities/unit-test-maker', { title: '单元测试生成器 · Unit Test Maker', toolGuide: siteContentStore.get().toolGuides['unit-test-maker'] });
});

router.get('/teaching-tools/exit-ticket', function(req, res, next) {
  res.render('low-prep-activities/exit-ticket', { title: '出门条 · Exit Tickets', toolGuide: siteContentStore.get().toolGuides['exit-ticket'] });
});

router.get('/teaching-tools/board-games', function(req, res, next) {
  res.render('low-prep-activities/board-games', { title: '棋盘游戏 · Board Game Maker', toolGuide: siteContentStore.get().toolGuides['board-games'] });
});

router.get('/teaching-tools/component-cards', function(req, res, next) {
  res.render('low-prep-activities/component-cards', { title: '部件卡片 · Component Cards', toolGuide: siteContentStore.get().toolGuides['component-cards'] });
});

router.get('/teaching-tools/dice-story', function(req, res, next) {
  res.render('low-prep-activities/dice-story', { title: '骰子故事 · Dice Story', toolGuide: siteContentStore.get().toolGuides['dice-story'] });
});

router.get('/teaching-tools/sentence-ladder', function(req, res, next) {
  res.render('low-prep-activities/sentence-ladder', { title: '扩句阶梯 · Sentence Ladder', toolGuide: siteContentStore.get().toolGuides['sentence-ladder'] });
});

router.get('/teaching-tools/blank-comic', function(req, res, next) {
  res.render('low-prep-activities/blank-comic', { title: '空白漫画模板 · Blank Comic Template Maker', toolGuide: siteContentStore.get().toolGuides['blank-comic'] });
});

router.get('/teaching-tools/chinese-typing', function(req, res, next) {
  res.render('low-prep-activities/chinese-typing', { title: '中文打字练习 · Chinese Typing Practice', toolGuide: siteContentStore.get().toolGuides['chinese-typing'] });
});

// ?student=1 shows only the writing box (the free link teachers send to students).
router.get('/teaching-tools/chinese-input', function(req, res, next) {
  res.render('low-prep-activities/chinese-input', { title: '中文输入框 · Chinese Input Box', studentOnly: req.query.student === '1', toolGuide: siteContentStore.get().toolGuides['chinese-input'] });
});

router.get('/teaching-tools/vocab-ppt', function(req, res, next) {
  res.render('low-prep-activities/vocab-ppt', { title: '中文词汇课 PPT 生成器 · Mandarin Vocabulary PPT Generator', toolGuide: siteContentStore.get().toolGuides['vocab-ppt'] });
});

router.get('/teaching-tools/christmas-name-coloring', function(req, res, next) {
  res.render('low-prep-activities/christmas-name-coloring', { title: '圣诞节快乐 · 名字涂色页 · Christmas Name Coloring Pages', toolGuide: siteContentStore.get().toolGuides['christmas-name-coloring'] });
});

router.get('/low-prep-activities', function(req, res) {
  res.redirect(301, '/teaching-tools#low-prep-activities');
});

[
  'word-sudoku', 'word-cloud', 'independent-reading', 'tear-paper-bingo',
  'would-you-rather', 'jeopardy', 'character-race', 'maze-generator', 'tarsia-puzzle',
  'image-revealer', 'zoom-reveal', 'name-tent-generator', 'flash-card-generator', 'sentence-reorder', 'witchs-poison', 'uno-card-generator', 'decode-practice', 'vocab-glossary',
  'stroke-order-worksheet', 'vocab-puzzle', 'worksheet-generator', 'secret-message',
  'character-unscrambler', 'measure-words', 'vocab-games', 'whats-missing', 'pixel-art',
  'spin-wheel', 'dice-story', 'sentence-ladder', 'component-cards', 'board-games', 'exit-ticket', 'speaking-cards', 'student-board-games', 'blank-comic', 'christmas-name-coloring', 'vocab-ppt', 'chinese-typing', 'chinese-input', 'unit-test-maker'
].forEach(function(slug) {
  router.get('/low-prep-activities/' + slug, function(req, res) {
    res.redirect(301, '/teaching-tools/' + slug);
  });
});

// Theme Activities Routes
router.get('/theme-activities', function(req, res, next) {
  var themes = req.contentCatalog ? req.contentCatalog.themes : siteMap.children('activities');
  var categories = require('../config/themeCategories').map(function(category) {
    return Object.assign({}, category, {
      themes: themes.filter(function(theme) { return category.themes.includes(theme.key); })
    });
  });
  var assigned = new Set(categories.flatMap(function(category) { return category.themes; }));
  res.render('theme-activities/index', {
    title: 'Theme Activities',
    categories: categories,
    otherThemes: themes.filter(function(theme) { return !assigned.has(theme); }),
    showMidAutumnLesson: !themes.some(function(theme) { return theme.key === 'mid-autumn'; })
  });
});

router.get('/theme-activities/weather', function(req, res, next) {
  res.render('theme-activities/weather/index', { title: 'Theme Activities' });
});

router.get('/theme-activities/weather/songs', function(req, res, next) {
  res.render('theme-activities/weather/songs', { title: 'Theme Activities' });
});

router.get('/robots.txt', function(req, res) {
  var baseUrl = res.locals.siteUrl.replace(/\/$/, '');
  // Keep crawlers off URLs that only redirect or repeat a canonical page:
  // the EN/简/繁 toggle (/set-language), sign-in (/.auth/), and the
  // community filter combinations (/community?kind=...), which Search
  // Console counted by the thousand.
  res.type('text/plain').send([
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /admin/',
    'Disallow: /set-language',
    'Disallow: /.auth/',
    'Disallow: /community?',
    'Sitemap: ' + baseUrl + '/sitemap.xml',
    ''
  ].join('\n'));
});

// IndexNow ownership file: search engines fetch it to check submitted URLs.
router.get(indexNow.keyPath, function(req, res) {
  res.type('text/plain').send(indexNow.KEY);
});

router.get('/sitemap.xml', async function(req, res, next) {
  try { req.contentCatalog = await require('../services/contentCatalog').load(); next(); }
  catch (error) { next(error); }
}, function(req, res) {
  var catalog = req.contentCatalog;
  var baseUrl = res.locals.siteUrl.replace(/\/$/, '');
  // Section pages come from config/siteMap.js; individual tool pages are listed here.
  var paths = siteMap.allPaths().concat([
    '/feedback',
    '/teaching-tools/quiz-city',
    '/teaching-tools/qr-code-generator', '/teaching-tools/random-group-generator', '/teaching-tools/class-pet-points', '/teaching-tools/yu-duoyinzi-font', '/teaching-tools/time-machine', '/teaching-tools/lucky-wheel/', '/teaching-tools/team-race', '/teaching-tools/vocabulary-gacha',
    '/teaching-tools/word-list-library/word-list-library.html',
    '/teaching-tools/word-match',
    '/teaching-tools/question-bank-library/question-bank-library.html', '/teaching-tools/vocabulary-booklet/vocabulary-booklet.html',
    '/teaching-tools/missing-radicals/',
    '/teaching-tools/fakebook-profile/fakebook-profile.html', '/teaching-tools/fake-wechat-moments/', '/teaching-tools/fake-wechat-single-post/', '/teaching-tools/social-media-classroom-tools/',
    '/low-prep/word-sudoku/word-sudoku-widget.html', '/low-prep/word-cloud/word-cloud-widget.html',
    '/teaching-tools/independent-reading', '/teaching-tools/tear-paper-bingo',
    '/teaching-tools/would-you-rather', '/teaching-tools/jeopardy',
    '/teaching-tools/character-race', '/teaching-tools/maze-generator', '/teaching-tools/tarsia-puzzle',
    '/teaching-tools/bingo-generator', '/teaching-tools/emoji-search', '/teaching-tools/image-revealer', '/teaching-tools/zoom-reveal',
    '/teaching-tools/name-tent-generator', '/teaching-tools/flash-card-generator', '/teaching-tools/sentence-reorder', '/teaching-tools/witchs-poison',
    '/teaching-tools/decode-practice', '/teaching-tools/vocab-glossary', '/teaching-tools/hanzi-word-choice',
    '/teaching-tools/stroke-order-worksheet', '/teaching-tools/vocab-puzzle', '/teaching-tools/worksheet-generator', '/teaching-tools/secret-message',
    '/teaching-tools/character-unscrambler', '/teaching-tools/measure-words', '/teaching-tools/vocab-games', '/teaching-tools/whats-missing',
    '/teaching-tools/pixel-art', '/teaching-tools/spin-wheel', '/teaching-tools/dice-story', '/teaching-tools/sentence-ladder', '/teaching-tools/component-cards', '/teaching-tools/board-games', '/teaching-tools/exit-ticket', '/teaching-tools/speaking-cards', '/teaching-tools/student-board-games', '/teaching-tools/blank-comic', '/teaching-tools/christmas-name-coloring', '/teaching-tools/vocab-ppt', '/teaching-tools/chinese-typing', '/teaching-tools/chinese-input', '/teaching-tools/unit-test-maker', '/teaching-tools/hanzi-batch/index.html'
  ]).concat(siteContentStore.get().articles.map(function(article) { return '/resources/' + article.slug; }));
  var products = siteContentStore.get().recommendations || [];
  paths = paths.concat(catalog.themes.map(function (theme) { return theme.href; }));
  catalog.textbooks.SERIES.filter(function (series) { return series.books; }).forEach(function (series) {
    var base = '/textbook-companion/' + series.key;
    paths.push(base);
    series.books.forEach(function (book) { paths.push(base + '/' + book.slug); });
  });
  paths = paths.concat(products.length ? products.map(function(product) { return '/classroom-finds/' + product.slug; }) : ['/classroom-finds/15-drawer-rolling-cart']);
  var privatePaths = ['/teaching-tools/word-list-library/word-list-library.html', '/teaching-tools/question-bank-library/question-bank-library.html'];
  var urls = paths.filter(function(path, index) {
    return privatePaths.indexOf(path) === -1 && paths.indexOf(path) === index;
  }).map(function(path) {
    var location = (baseUrl + path).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    return '  <url><loc>' + location + '</loc></url>';
  }).join('\n');
  res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + '\n</urlset>');
});

module.exports = router;
