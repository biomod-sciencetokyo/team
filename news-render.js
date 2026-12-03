/* ニュース表示用の共通スクリプト（公開ページ・管理画面のプレビューで共用）
 * データは news/news.json。本文は「簡易記法」のテキストで、ここでHTMLに変換する。
 *   空行        … 段落の区切り
 *   ## 見出し   … 太字の小見出し
 *   - 項目      … 箇条書き
 *   **太字** / *斜体* / [表示名](URL) / URLだけでも自動リンク
 * 画像パスは常にサイト直下からの相対パス（例: news/img/20261004.jpg）。
 * 画像は images（配列・複数可）。古い記事の image（1枚）も読める。2枚以上は自動で切り替わるスライドショーで表示。
 */
(function (global) {
    'use strict';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    // http(s) と サイト内の相対パスだけを許可（javascript: などを防ぐ）
    function safeUrl(u) {
        u = String(u).trim();
        return /^(https?:\/\/|mailto:|[\w\-./#?=&%]+$)/i.test(u) && !/^\s*(javascript|data):/i.test(u) ? u : '#';
    }

    function inline(text, prefix) {
        var s = esc(text);
        var links = [];
        // [表示名](URL)
        s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, label, url) {
            url = url.replace(/&amp;/g, '&');
            links.push(linkHtml(label, url, prefix));
            return '\u0000' + (links.length - 1) + '\u0000';
        });
        // URLだけ書かれた場合
        s = s.replace(/(^|[^"\u0000])(https?:\/\/[A-Za-z0-9\-._~:\/?#@!$&;=%+]+)/g, function (_, pre, url) {
            var u = url.replace(/&amp;/g, '&');
            links.push(linkHtml(url, u, prefix));
            return pre + '\u0000' + (links.length - 1) + '\u0000';
        });
        s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');
        return s.replace(/\u0000(\d+)\u0000/g, function (_, i) { return links[+i]; });
    }

    function linkHtml(label, url, prefix) {
        var external = /^https?:\/\//i.test(url);
        var href = safeUrl(url);
        if (!external && href !== '#' && !/^(mailto:|#)/.test(href)) href = (prefix || '') + href;
        return '<a href="' + esc(href) + '" class="custom-link"' +
            (external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + label + '</a>';
    }

    // 本文 → HTML。prefix は内部リンクの前に付けるパス（news/ 内のページなら "../"）
    function renderBody(text, prefix) {
        var blocks = String(text || '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
        var out = [];
        blocks.forEach(function (block) {
            var lines = block.split('\n').filter(function (l) { return l.trim() !== ''; });
            if (!lines.length) return;
            var i = 0;
            var para = [];
            function flushPara() {
                if (para.length) { out.push('<p>' + para.join('<br>') + '</p>'); para = []; }
            }
            while (i < lines.length) {
                var line = lines[i];
                if (/^##\s+/.test(line)) {
                    flushPara();
                    out.push('<h2 class="news-h">' + inline(line.replace(/^##\s+/, ''), prefix) + '</h2>');
                    i++;
                } else if (/^[-・]\s+/.test(line)) {
                    flushPara();
                    var items = [];
                    while (i < lines.length && /^[-・]\s+/.test(lines[i])) {
                        items.push('<li>' + inline(lines[i].replace(/^[-・]\s+/, ''), prefix) + '</li>');
                        i++;
                    }
                    out.push('<ul class="mb-4">' + items.join('') + '</ul>');
                } else {
                    para.push(inline(line, prefix));
                    i++;
                }
            }
            flushPara();
        });
        return out.join('\n');
    }

    // ---------- 画像（1枚 or 複数枚のスライドショー） ----------
    function imagesOf(n) {
        var list = Array.isArray(n.images) ? n.images.filter(Boolean) : [];
        if (!list.length && n.image) list = [n.image];
        return list;
    }

    // srcs はそのまま <img src> に入る値。alt は記事タイトル
    function galleryHtml(srcs, alt) {
        if (!srcs.length) return '';
        if (srcs.length === 1) {
            return '<figure class="news-figure" style="--src: url(\'' + esc(srcs[0]) + '\')"><img src="' + esc(srcs[0]) + '" alt="' + esc(alt) + '"></figure>';
        }
        var slides = srcs.map(function (src, i) {
            return '<figure class="news-slide' + (i === 0 ? ' is-current' : '') + '" style="--src: url(\'' + esc(src) + '\')" aria-hidden="' + (i !== 0) + '">' +
                '<img src="' + esc(src) + '" alt="' + esc(alt) + '（' + (i + 1) + '/' + srcs.length + '）"' + (i ? ' loading="lazy"' : '') + ' draggable="false"></figure>';
        }).join('');
        var dots = srcs.map(function (_, i) {
            return '<button type="button" class="news-gallery-dot' + (i === 0 ? ' is-current' : '') + '" data-go="' + i + '" aria-label="' + (i + 1) + '枚目"></button>';
        }).join('');
        return '<div class="news-gallery" data-gallery tabindex="0" aria-roledescription="スライドショー" aria-label="写真' + srcs.length + '枚（自動で切り替わります）">' +
            '<div class="news-gallery-viewport"><div class="news-gallery-track">' + slides + '</div>' +
            '<span class="news-gallery-count">1 / ' + srcs.length + '</span></div>' +
            '<div class="news-gallery-ui">' +
            '<button type="button" class="news-gallery-btn" data-step="-1" aria-label="前の写真">◀</button>' +
            '<div class="news-gallery-dots">' + dots + '</div>' +
            '<button type="button" class="news-gallery-btn" data-step="1" aria-label="次の写真">▶</button>' +
            '</div>' +
            '<div class="news-gallery-progress" aria-hidden="true"><span></span></div>' +
            '</div>';
    }

    // スライドショー：数秒ごとに自動で次の写真へ（最後の次は最初に戻る）。
    // カーソルを乗せている間・操作中・画面外・タブが裏にある間は止まる。スワイプ／ドラッグ・矢印・点・左右キーでも動かせる。
    // 「視差効果を減らす」設定では自動で流さない
    var SLIDE_MS = 4500;
    function initMedia(root) {
        var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        root.querySelectorAll('[data-gallery]').forEach(function (g) {
            if (g.dataset.ready) return;
            g.dataset.ready = '1';
            var viewport = g.querySelector('.news-gallery-viewport');
            var track = g.querySelector('.news-gallery-track');
            var slides = Array.prototype.slice.call(track.children);
            var dots = g.querySelectorAll('.news-gallery-dot');
            var count = g.querySelector('.news-gallery-count');
            var bar = g.querySelector('.news-gallery-progress span');
            var n = slides.length, current = 0, timer = null, hover = false, visible = true, dragX = null, dragDX = 0;

            function place(animate) {
                track.style.transition = animate && !reduce ? '' : 'none';
                track.style.transform = 'translateX(calc(' + (-current * 100) + '% + ' + dragDX + 'px))';
            }
            function restartBar() {
                if (!bar) return;
                bar.style.animation = 'none';
                void bar.offsetWidth;
                bar.style.animation = '';
            }
            function goTo(i) {
                current = (i + n) % n;
                slides.forEach(function (s, k) {
                    s.classList.toggle('is-current', k === current);
                    s.setAttribute('aria-hidden', String(k !== current));
                });
                Array.prototype.forEach.call(dots, function (d, k) { d.classList.toggle('is-current', k === current); });
                if (count) count.textContent = (current + 1) + ' / ' + n;
                place(true);
                schedule();
            }
            function running() { return !reduce && visible && !hover && dragX === null && !document.hidden; }
            function schedule() {
                clearTimeout(timer);
                restartBar();
                g.classList.toggle('is-paused', !running());
                if (running()) timer = setTimeout(function () { goTo(current + 1); }, SLIDE_MS);
            }

            g.addEventListener('click', function (e) {
                var b = e.target.closest('[data-step],[data-go]');
                if (b) goTo(b.hasAttribute('data-go') ? +b.getAttribute('data-go') : current + +b.getAttribute('data-step'));
            });
            g.addEventListener('keydown', function (e) {
                if (e.key === 'ArrowRight') { e.preventDefault(); goTo(current + 1); }
                if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(current - 1); }
            });
            g.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { hover = true; schedule(); } });
            g.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { hover = false; schedule(); } });

            // スワイプ／ドラッグ（指やマウスに合わせて動き、一定以上動かしたら前後の写真へ）
            viewport.addEventListener('pointerdown', function (e) {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                dragX = e.clientX; dragDX = 0;
                viewport.setPointerCapture(e.pointerId);
                schedule();
            });
            viewport.addEventListener('pointermove', function (e) {
                if (dragX === null) return;
                dragDX = e.clientX - dragX;
                place(false);
            });
            function endDrag() {
                if (dragX === null) return;
                var dx = dragDX, w = viewport.clientWidth;
                dragX = null; dragDX = 0;
                if (Math.abs(dx) > Math.min(80, w * 0.15)) goTo(current + (dx < 0 ? 1 : -1));
                else { place(true); schedule(); }
            }
            viewport.addEventListener('pointerup', endDrag);
            viewport.addEventListener('pointercancel', endDrag);

            document.addEventListener('visibilitychange', schedule);
            if ('IntersectionObserver' in window) {
                new IntersectionObserver(function (entries) {
                    visible = entries[0].isIntersecting;
                    schedule();
                }, { threshold: 0.4 }).observe(g);
            }
            place(false);
            schedule();
        });
    }

    function dotDate(iso) { return String(iso || '').replace(/-/g, '.'); }

    function sortItems(items) {
        return items.slice().sort(function (a, b) {
            return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id < b.id ? 1 : -1);
        });
    }

    function rowHtml(item, last, articleHref) {
        return '<a href="' + esc(articleHref) + '" class="news-item d-flex align-items-center justify-content-between py-3 px-2' + (last ? '' : ' border-bottom') + '">' +
            '<div class="d-flex align-items-start align-items-md-center flex-wrap flex-md-nowrap gap-2 gap-md-4 w-100 overflow-hidden">' +
            '<div class="d-flex align-items-center gap-2" style="min-width: 175px;">' +
            '<time class="text-muted fw-bold" style="min-width: 90px;">' + esc(dotDate(item.date)) + '</time>' +
            (item.category ? '<span class="badge badge-custom-sub px-2 py-1 small fw-normal" style="min-width: 68px; text-align: center;">' + esc(item.category) + '</span>' : '') +
            '</div>' +
            '<span class="fw-bold news-title text-wrap text-md-truncate">' + esc(item.title) + '</span>' +
            '</div><div class="news-arrow text-custom-blue fw-bold ms-2 align-self-center">→</div></a>';
    }

    function load(url) {
        return fetch(url, { cache: 'no-cache' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        });
    }

    // 一覧を target に描画（limit 指定でトップの最新N件）。公開(draft でない)記事のみ
    function renderList(target, url, limit) {
        var el = typeof target === 'string' ? document.querySelector(target) : target;
        if (!el) return;
        load(url).then(function (data) {
            var items = sortItems((data.items || []).filter(function (n) { return !n.draft; }));
            if (limit) items = items.slice(0, limit);
            if (!items.length) { el.innerHTML = '<p class="text-muted text-center my-4">お知らせはまだありません。</p>'; return; }
            el.innerHTML = items.map(function (n, i) {
                return rowHtml(n, i === items.length - 1, 'news/article.html?id=' + encodeURIComponent(n.id));
            }).join('');
        }).catch(function () {
            el.innerHTML = '<p class="text-muted text-center my-4">お知らせを読み込めませんでした。</p>';
        });
    }

    // ---------- ニュース一覧ページ（news.html）：最新記事の特集＋年ごとのカード＋カテゴリの絞り込み ----------
    // 本文の簡易記法を外して、一覧用の短い紹介文にする
    function excerpt(body, max) {
        var text = String(body || '').replace(/\r\n?/g, '\n').split('\n')
            .filter(function (l) { return l.trim() && !/^(##\s|[-・]\s|【)/.test(l.trim()); })
            .join(' ')
            .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
            .replace(/https?:\/\/\S+/g, '')
            .replace(/\*\*?([^*]+)\*\*?/g, '$1')
            .replace(/\s+/g, ' ').trim();
        return text.length > max ? text.slice(0, max) + '…' : text;
    }

    function catIndex(cats, c) { var i = cats.indexOf(c); return i < 0 ? 0 : i % 4; }

    function metaHtml(n, cats) {
        return '<div class="nb-meta"><time datetime="' + esc(n.date) + '">' + esc(dotDate(n.date)) + '</time>' +
            (n.category ? '<span class="nb-cat" data-cat="' + catIndex(cats, n.category) + '">' + esc(n.category) + '</span>' : '') + '</div>';
    }

    function thumbHtml(n, cats, lazy) {
        var img = imagesOf(n)[0];
        var count = imagesOf(n).length;
        return '<div class="nb-thumb">' +
            (img ? '<img src="' + esc(img) + '" alt=""' + (lazy ? ' loading="lazy"' : '') + '>'
                 : '<div class="nb-noimg" data-cat="' + catIndex(cats, n.category) + '"><span>' + esc(n.category || 'NEWS') + '</span></div>') +
            (count > 1 ? '<span class="nb-count" aria-label="写真' + count + '枚">▣ ' + count + '</span>' : '') +
            '</div>';
    }

    function featureHtml(n, cats) {
        return '<a class="nb-feature" href="news/article.html?id=' + encodeURIComponent(n.id) + '">' +
            thumbHtml(n, cats, false) +
            '<div class="nb-feature-body">' +
            '<span class="nb-latest">LATEST</span>' + metaHtml(n, cats) +
            '<h2 class="nb-feature-title">' + esc(n.title) + '</h2>' +
            '<p class="nb-excerpt">' + esc(excerpt(n.body, 110)) + '</p>' +
            '<span class="nb-more">READ MORE</span>' +
            '</div></a>';
    }

    function cardHtml(n, cats, i) {
        return '<a class="nb-card" style="--i:' + i + '" href="news/article.html?id=' + encodeURIComponent(n.id) + '">' +
            thumbHtml(n, cats, true) +
            '<div class="nb-card-body">' + metaHtml(n, cats) +
            '<h3 class="nb-card-title">' + esc(n.title) + '</h3>' +
            '<p class="nb-excerpt">' + esc(excerpt(n.body, 60)) + '</p>' +
            '</div></a>';
    }

    function renderBoard(target, url) {
        var el = typeof target === 'string' ? document.querySelector(target) : target;
        if (!el) return;
        var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        load(url).then(function (data) {
            var all = sortItems((data.items || []).filter(function (n) { return !n.draft; }));
            if (!all.length) { el.innerHTML = '<p class="text-muted text-center my-5">お知らせはまだありません。</p>'; return; }
            // カテゴリの並びは news.json の categories の順。記事のあるものだけタブにする
            var cats = (data.categories || []).slice();
            all.forEach(function (n) { if (n.category && cats.indexOf(n.category) < 0) cats.push(n.category); });
            var used = cats.filter(function (c) { return all.some(function (n) { return n.category === c; }); });
            var tabs = [{ key: '', label: 'すべて', count: all.length }].concat(used.map(function (c) {
                return { key: c, label: c, count: all.filter(function (n) { return n.category === c; }).length };
            }));

            el.innerHTML =
                '<div class="nav year-tabs nb-filter" role="tablist" aria-label="カテゴリで絞り込む">' +
                tabs.map(function (t, i) {
                    return '<button type="button" class="nav-link' + (i === 0 ? ' active' : '') + '" role="tab" aria-selected="' + (i === 0) + '" data-cat-key="' + esc(t.key) + '">' +
                        esc(t.label) + '<span class="nb-filter-count">' + t.count + '</span></button>';
                }).join('') + '</div>' +
                '<div class="nb-board" aria-live="polite"></div>';
            var board = el.querySelector('.nb-board');

            var io = ('IntersectionObserver' in window) && !reduce ? new IntersectionObserver(function (entries) {
                entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
            }, { threshold: 0.12 }) : null;

            function draw(key, deal) {
                var items = key ? all.filter(function (n) { return n.category === key; }) : all;
                var first = items[0], rest = items.slice(1);
                var years = [];
                rest.forEach(function (n) {
                    var y = String(n.date).slice(0, 4);
                    if (!years.length || years[years.length - 1].year !== y) years.push({ year: y, items: [] });
                    years[years.length - 1].items.push(n);
                });
                board.innerHTML = (first ? featureHtml(first, cats) : '') +
                    years.map(function (g) {
                        return '<section class="nb-year">' +
                            '<h2 class="nb-year-label"><span class="nb-year-num">' + esc(g.year) + '</span><span class="nb-year-line" aria-hidden="true"></span><span class="nb-year-count">' + g.items.length + ' POSTS</span></h2>' +
                            '<div class="nb-cards stagger">' + g.items.map(function (n, i) { return cardHtml(n, cats, i); }).join('') + '</div>' +
                            '</section>';
                    }).join('');
                board.querySelectorAll('.nb-cards').forEach(function (c) {
                    if (deal && !reduce) { c.classList.add('is-in', 'is-dealing'); }
                    else if (io) io.observe(c);
                    else c.classList.add('is-in');
                });
                var feature = board.querySelector('.nb-feature');
                if (feature && deal && !reduce) {
                    feature.classList.remove('is-dealing-one'); void feature.offsetWidth; feature.classList.add('is-dealing-one');
                }
            }

            el.querySelector('.nb-filter').addEventListener('click', function (e) {
                var b = e.target.closest('[data-cat-key]');
                if (!b || b.classList.contains('active')) return;
                el.querySelectorAll('.nb-filter .nav-link').forEach(function (x) {
                    x.classList.toggle('active', x === b);
                    x.setAttribute('aria-selected', String(x === b));
                });
                draw(b.getAttribute('data-cat-key'), true);
            });
            draw('', false);
        }).catch(function () {
            el.innerHTML = '<p class="text-muted text-center my-5">お知らせを読み込めませんでした。</p>';
        });
    }

    // 記事ページ（news/article.html）用
    // 構成：カテゴリ・日付 → 大きなタイトル → 写真 → 本文 → 共有ボタン → 前後の記事 → 一覧へ
    function renderArticle(target, url) {
        var el = typeof target === 'string' ? document.querySelector(target) : target;
        if (!el) return;
        var id = new URLSearchParams(location.search).get('id');
        load(url).then(function (data) {
            var all = sortItems((data.items || []).filter(function (x) { return !x.draft || x.id === id; }));
            var idx = all.map(function (x) { return x.id; }).indexOf(id);
            var n = all[idx];
            if (!n) { el.innerHTML = '<p class="text-center my-5">記事が見つかりませんでした。</p>'; return; }
            var cats = (data.categories || []).slice();
            if (n.category && cats.indexOf(n.category) < 0) cats.push(n.category);
            document.title = n.title + ' | BIOMOD Team Science Tokyo';
            var newer = all[idx - 1], older = all[idx + 1];
            var pageUrl = location.href.split('#')[0];

            function navCard(item, dir) {
                if (!item) return '<span class="na-nav-empty" aria-hidden="true"></span>';
                return '<a class="na-nav-card is-' + dir + '" href="article.html?id=' + encodeURIComponent(item.id) + '">' +
                    '<span class="na-nav-dir">' + (dir === 'newer' ? '◀ NEWER' : 'OLDER ▶') + '</span>' +
                    '<span class="na-nav-date">' + esc(dotDate(item.date)) + '</span>' +
                    '<span class="na-nav-title">' + esc(item.title) + '</span></a>';
            }

            el.innerHTML =
                '<header class="na-head">' +
                metaHtml(n, cats) +
                '<h1 class="na-title">' + esc(n.title) + '</h1>' +
                '</header>' +
                galleryHtml(imagesOf(n).map(function (p) { return '../' + p; }), n.title) +
                '<div class="na-body news-content">' + renderBody(n.body, '../') + '</div>' +
                '<div class="na-share">' +
                '<span class="na-share-label">SHARE</span>' +
                '<a class="na-share-btn" href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(n.title) + '&url=' + encodeURIComponent(pageUrl) + '" target="_blank" rel="noopener noreferrer" aria-label="Xでシェア"><img src="../logo/x.jpeg" alt=""></a>' +
                '<button type="button" class="na-share-btn na-copy" aria-label="記事のリンクをコピー">LINK</button>' +
                '<span class="na-toast" role="status" aria-live="polite"></span>' +
                '</div>' +
                '<nav class="na-nav" aria-label="前後の記事">' + navCard(newer, 'newer') + navCard(older, 'older') + '</nav>' +
                '<div class="na-back"><a href="../news.html" class="btn-sb">ニュース一覧へ</a></div>';
            initMedia(el);

            var copy = el.querySelector('.na-copy'), toast = el.querySelector('.na-toast');
            copy.addEventListener('click', function () {
                var done = function () {
                    toast.textContent = '▶ リンクをコピーしました';
                    toast.classList.remove('is-show'); void toast.offsetWidth; toast.classList.add('is-show');
                };
                if (navigator.clipboard) navigator.clipboard.writeText(pageUrl).then(done, function () { window.prompt('この記事のリンク', pageUrl); });
                else window.prompt('この記事のリンク', pageUrl);
            });
        }).catch(function () {
            el.innerHTML = '<p class="text-center my-5">記事を読み込めませんでした。</p>';
        });
    }

    global.NewsRender = { esc: esc, imagesOf: imagesOf, galleryHtml: galleryHtml, initMedia: initMedia, renderBody: renderBody, renderList: renderList, renderBoard: renderBoard, renderArticle: renderArticle, sortItems: sortItems, dotDate: dotDate };
})(window);
