// main.js は各ページの </body> 直前で読み込むので、ヘッダーなどはすぐに差し込める（最初の描画に間に合わせる）
(() => {
    // 現在のURLに '/news/' が含まれているか判定し、基準となるパスを決める
    const basePath = window.location.pathname.includes('/news/') ? '../' : './';

    // ヘッダー・フッターの読み込み（newsフォルダのページでは、リンクと画像のパスを1階層上に書き換える）
    // 前に読み込んだ内容をsessionStorageに覚えておき、2ページ目以降はすぐに表示する（ページ移動時のチラつき防止）。
    // 裏で最新版も読み込み、変わっていたときだけ差し替える
    const loadPartial = (file, id, onReady = () => {}) => {
        const placeholder = document.getElementById(id);
        const key = 'partial:' + file;
        const fix = data => basePath === '../'
            ? data.replace(/href="([^"#:]*\.html)"/g, 'href="../$1"').replace(/src="(img|logo)\//g, 'src="../$1/')
            : data;
        let cached = null;
        try { cached = sessionStorage.getItem(key); } catch (e) { /* 使えない環境では無視 */ }
        if (!placeholder) return;
        if (cached) { placeholder.innerHTML = fix(cached); onReady(placeholder); }
        fetch(basePath + file)
            .then(response => response.text())
            .then(data => {
                try { sessionStorage.setItem(key, data); } catch (e) { /* 無視 */ }
                if (data !== cached) { placeholder.innerHTML = fix(data); onReady(placeholder); }
            });
    };

    loadPartial('header.html', 'header-placeholder', header => {
        // ダーク/ライト切り替えボタンを有効化
        setupThemeToggle(header.querySelector('#theme-toggle'));

        const nav = header.querySelector('nav');
        if (nav) {
            // ナビバーの実際の高さを --nav-h に反映（リンクが折り返して段数が増えても本文が隠れないように）
            if ('ResizeObserver' in window) {
                new ResizeObserver(() => {
                    document.documentElement.style.setProperty('--nav-h', nav.offsetHeight + 'px');
                }).observe(nav);
            }
            // スクロールしたらヘッダーをガラス風に（トップページでは最上部だけ透明）
            // 下へ読み進めるあいだはヘッダーを隠して画面を広く使い、上へ戻すとすぐ出す
            let lastY = window.scrollY;
            const onScroll = () => {
                const y = window.scrollY;
                nav.classList.toggle('is-scrolled', y > 40);
                if (y < 120) nav.classList.remove('is-away');
                else if (Math.abs(y - lastY) < 8) return;
                else nav.classList.toggle('is-away', y > lastY && !nav.contains(document.activeElement));
                lastY = y;
            };
            onScroll();
            window.addEventListener('scroll', onScroll, { passive: true });
        }

        // 現在のページのリンクをハイライト（フォルダで終わるURLは index.html とみなす）
        const currentPath = window.location.pathname;
        const currentPage = currentPath.substring(currentPath.lastIndexOf('/') + 1) || 'index.html';
        header.querySelectorAll('.nav-link').forEach(link => {
            const href = link.getAttribute('href');
            const isCurrent = href.substring(href.lastIndexOf('/') + 1) === currentPage;
            link.classList.toggle('active', isCurrent);
            if (isCurrent) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
        });
    });
    loadPartial('footer.html', 'footer-placeholder');

    // キーボード操作の人が、毎ページのメニューを飛ばして本文へ進めるリンク（Tabキーを最初に押すと出る）
    const main = document.querySelector('main');
    if (main) {
        if (!main.id) main.id = 'main';
        main.tabIndex = -1;
        main.style.outline = 'none';
        const skip = document.createElement('a');
        skip.className = 'skip-link';
        skip.href = '#' + main.id;
        skip.textContent = '本文へ移動';
        skip.addEventListener('click', e => { e.preventDefault(); main.focus({ preventScroll: true }); main.scrollIntoView(); });
        document.body.prepend(skip);
    }

    // スクロールアニメーション
    const sections = document.querySelectorAll('.fade-in-section');
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('is-visible');
                observer.unobserve(entry.target);
            }
        });
    }, { threshold: 0, rootMargin: '0px 0px -10% 0px' });   // 長いセクションでも、少し見えたらすぐ表示する

    sections.forEach(section => observer.observe(section));
})();

// ===== ダークモード / ライトモード切り替え =====
// 初期テーマは各ページの<head>内のスクリプトで設定済み（ちらつき防止のため）。
// ここではボタン操作と、OS設定の変更への追従を担当する。
const THEME_KEY = 'theme';

function applyTheme(theme) {
    document.documentElement.setAttribute('data-bs-theme', theme);
    const btn = document.getElementById('theme-toggle');
    if (btn) {
        const label = theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え';
        btn.setAttribute('aria-label', label);
        btn.setAttribute('title', label);
    }
}

function setupThemeToggle(btn) {
    if (!btn) return;
    applyTheme(document.documentElement.getAttribute('data-bs-theme') || 'light');
    btn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* 保存できない環境では無視 */ }
    });
}

// ユーザーがボタンで選んでいない場合は、OSのダーク/ライト設定の変更に追従する
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (err) { /* 無視 */ }
    if (!saved) applyTheme(e.matches ? 'dark' : 'light');
});

// ===== メッセージウィンドウ（RPG風のセリフ送り）とキャラクターのポーズ =====
// data-typing を付けたウィンドウの中の <ol class="msg-lines"> のセリフを順番に表示する。
// ・文字は1文字ずつ表示（動きを減らす設定の人には全文を一度に表示）
// ・ウィンドウかキャラクターをクリック/タップ（Enter/スペースも可）で次のセリフへ。表示中なら全文を表示
// ・最後のセリフの次は最初に戻る
// ・<li data-pose="jump"> でそのセリフのポーズを指定。画像は <img data-pose-名前="パス|長さms">
//   （長さを書いたポーズは1回だけ再生して、話し中なら talk、話し終わっていれば idle に戻る）
document.addEventListener('DOMContentLoaded', () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelectorAll('[data-typing]').forEach(win => {
        const p = win.querySelector('p');
        if (!p) return;
        const items = Array.from(win.querySelectorAll('.msg-lines li'));
        const lines = items.length ? items.map(li => ({ text: li.textContent.trim(), pose: li.dataset.pose || 'talk' }))
                                   : [{ text: p.textContent.trim(), pose: 'talk' }];
        const scene = win.closest('.msg-scene');
        const count = win.querySelector('.msg-count');
        const chara = scene ? scene.querySelector('.hero-chara') : null;

        // ---- ポーズ（GIF）の管理 ----
        const poses = {};
        if (chara) {
            Object.keys(chara.dataset).forEach(key => {
                if (!key.startsWith('pose')) return;
                const name = key.slice(4).toLowerCase();
                const [src, ms] = chara.dataset[key].split('|');
                poses[name] = { src, ms: ms ? Number(ms) : 0, blob: null };
                // GIFを毎回最初から再生できるよう、先に読み込んでおく（失敗したら通常の読み込みで代用）
                fetch(src).then(r => r.ok ? r.blob() : null).then(b => { poses[name].blob = b; }).catch(() => {});
            });
        }
        let objectUrl = null, poseTimer = null, poseEnd = 0;
        const setPose = name => {
            const pose = poses[name];
            if (!chara || !pose) return;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            objectUrl = pose.blob ? URL.createObjectURL(pose.blob) : null;
            chara.src = objectUrl || pose.src;
        };
        const play = name => {
            clearTimeout(poseTimer);
            if (!poses[name]) name = 'talk';
            setPose(name);
            const ms = poses[name] ? poses[name].ms : 0;
            poseEnd = Date.now() + ms;
            if (ms) poseTimer = setTimeout(() => setPose(timer ? 'talk' : 'idle'), ms);
        };

        // ---- セリフの表示 ----
        let index = 0, pos = 0, timer = null;
        const setTalking = on => {
            win.classList.toggle('is-typing', on);
            if (scene) scene.classList.toggle('is-talking', on);
        };
        const finish = () => {
            clearInterval(timer); timer = null;
            p.textContent = lines[index].text;
            setTalking(false);
            // 1回だけのポーズ（ジャンプなど）は最後まで見せてから待機に戻る
            const rest = poseEnd - Date.now();
            if (rest <= 0) setPose('idle');
        };
        const show = i => {
            index = i; pos = 0;
            if (count) count.textContent = lines.length > 1 ? (index + 1) + '/' + lines.length : '';
            play(lines[index].pose);
            if (reduce) { p.textContent = lines[index].text; finish(); return; }
            p.textContent = '';
            setTalking(true);
            clearInterval(timer);
            timer = setInterval(() => {
                p.textContent = lines[index].text.slice(0, ++pos);
                if (pos >= lines[index].text.length) finish();
            }, 45);
        };
        const next = () => {
            if (timer) finish();                               // 表示中なら全文を出すだけ
            else show((index + 1) % lines.length);             // 表示し終わっていれば次のセリフへ
        };

        win.addEventListener('click', next);
        if (chara) chara.addEventListener('click', next);
        win.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); }
        });

        // 最初のセリフは、ウィンドウが画面に入ってから表示を始める
        p.textContent = reduce ? lines[0].text : '';
        const io = new IntersectionObserver(entries => {
            if (entries.some(e => e.isIntersecting)) { io.disconnect(); setTimeout(() => show(0), 600); }
        });
        io.observe(win);
    });
});

// ===== キャラクター動画のセリフを、動画のループの頭に合わせる =====
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.chara-visual.is-video video').forEach(video => {
        const speech = video.parentElement.querySelector('.chara-speech');
        if (!speech) return;
        video.addEventListener('playing', () => {
            speech.style.animation = 'none';
            void speech.offsetWidth;          // アニメーションを最初からやり直す
            speech.style.animation = '';
        });
    });
});

// =====================================================================
// サイト全体の動き（モーション）
// ・スクロール進捗バー / 見出しの1文字ずつの登場 / 袋文字の横スライド
// ・パララックス（data-parallax="0.2" のように係数を指定。正で遅く、負で速く動く）
// ・カードの順番表示（.stagger の子要素）/ カードの立体的な傾き / ボタンの吸い寄せ
// ・横スクロールの年表（[data-hscroll]）
// 「視差効果を減らす」設定（prefers-reduced-motion）の人には、動きを止めて普通に表示する
// =====================================================================
(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const root = document.documentElement;
    if (!reduce) root.classList.add('js-motion');

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const navH = () => parseFloat(getComputedStyle(root).getPropertyValue('--nav-h')) || 68;

    // スクロールのたびに呼ぶ処理をまとめて、1フレームに1回だけ実行する
    const onFrame = [];
    let ticking = false;
    const requestTick = () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => { ticking = false; onFrame.forEach(fn => fn()); });
    };
    window.addEventListener('scroll', requestTick, { passive: true });
    window.addEventListener('resize', requestTick);

    document.addEventListener('DOMContentLoaded', () => {

        // ---- スクロール進捗バー ----
        const bar = document.createElement('div');
        bar.className = 'scroll-progress';
        bar.setAttribute('aria-hidden', 'true');
        document.body.appendChild(bar);
        onFrame.push(() => {
            const max = document.documentElement.scrollHeight - window.innerHeight;
            bar.style.transform = `scaleX(${max > 0 ? clamp(window.scrollY / max, 0, 1) : 0})`;
        });

        // ---- 見出しを1文字ずつ登場させる（単語の途中で改行しないよう、単語ごとにまとめる） ----
        const splitIO = new IntersectionObserver(entries => {
            entries.forEach(e => {
                if (e.isIntersecting) { e.target.classList.add('is-in'); splitIO.unobserve(e.target); }
            });
        }, { threshold: 0.4 });
        document.querySelectorAll('.sec-title, .page-hero-title').forEach(el => {
            if (reduce || el.children.length || !el.textContent.trim()) return;
            const text = el.textContent.trim();
            el.setAttribute('aria-label', text);
            el.textContent = '';
            let i = 0;
            text.split(/(\s+)/).forEach(part => {
                if (/^\s+$/.test(part)) { el.appendChild(document.createTextNode(' ')); return; }
                const word = document.createElement('span');
                word.className = 'split-word';
                word.setAttribute('aria-hidden', 'true');
                [...part].forEach(ch => {
                    const s = document.createElement('span');
                    s.className = 'split-ch';
                    s.style.setProperty('--i', i++);
                    s.textContent = ch;
                    word.appendChild(s);
                });
                el.appendChild(word);
            });
            el.classList.add('split');
            splitIO.observe(el);
        });

        // ---- 子要素を順番に表示する ----
        const staggerIO = new IntersectionObserver(entries => {
            entries.forEach(e => {
                if (e.isIntersecting) { e.target.classList.add('is-in'); staggerIO.unobserve(e.target); }
            });
        }, { threshold: 0.15 });
        document.querySelectorAll('.stagger, .member-grid, .sns-row, .team-steps, .cal-items').forEach(el => {
            el.classList.add('stagger');
            [...el.children].forEach((c, i) => c.style.setProperty('--i', i));
            if (reduce) el.classList.add('is-in'); else staggerIO.observe(el);
        });

        if (reduce) return;   // ここから下は動きだけの演出

        // ---- クエストログ：活動カレンダーの縦線をスクロールに合わせて伸ばし、通過した月に✓を付ける ----
        // 今月にあたる月には「NOW」（月のラベルの数字と、年度のタブのIDの年から判定）
        const now = new Date();
        const fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;      // 4月始まりの年度
        const fm = now.getMonth() + 1 + (now.getMonth() < 3 ? 12 : 0);                     // 4〜15で数える月
        const fit = n => (n < 4 ? n + 12 : n);
        document.querySelectorAll('.cal-list').forEach(list => {
            const pane = list.closest('.tab-pane');
            const year = pane ? parseInt(pane.id.replace(/\D/g, ''), 10) : NaN;
            if (year !== fy) return;
            list.querySelectorAll('.cal-month').forEach(m => {
                const label = m.querySelector('.cal-month-label');
                const nums = (label && label.textContent.match(/\d+/g)) || [];
                if (!nums.length) return;
                const from = fit(+nums[0]);
                const to = /〜\s*$/.test(label.textContent) ? 15 : fit(+nums[nums.length - 1]);
                if (fm >= from && fm <= to) m.classList.add('is-now');
            });
        });
        onFrame.push(() => {
            const line = window.innerHeight * 0.6;
            document.querySelectorAll('.cal-list').forEach(list => {
                if (!list.offsetParent) return;                    // 表示されていないタブは飛ばす
                const r = list.getBoundingClientRect();
                list.style.setProperty('--prog', clamp((line - r.top) / r.height, 0, 1).toFixed(3));
                list.querySelectorAll('.cal-month').forEach(m => {
                    m.classList.toggle('is-passed', m.getBoundingClientRect().top + 14 < line);
                });
            });
        });

        // ---- 年タブを切り替えたら、カードを1枚ずつ配り直す ----
        document.addEventListener('shown.bs.tab', e => {
            const pane = document.querySelector(e.target.getAttribute('data-bs-target'));
            if (!pane) return;
            const target = pane.querySelector('.member-grid, .cal-list') || pane;
            [...target.children].forEach((c, i) => c.style.setProperty('--i', i));
            target.classList.add('is-in');
            target.classList.remove('is-dealing');
            void target.offsetWidth;                              // アニメーションを最初からやり直す
            target.classList.add('is-dealing');
            requestTick();
        });

        // ---- 写真やカードを、画面に入った順に1つずつ見せる ----
        const revealIO = new IntersectionObserver(entries => {
            entries.forEach(e => {
                if (e.isIntersecting) { e.target.classList.add('is-in'); revealIO.unobserve(e.target); }
            });
        }, { threshold: 0, rootMargin: '0px 0px -12% 0px' });
        document.querySelectorAll('.mosaic img, .team-photo, .chara-visual').forEach(el => { el.classList.add('rv-photo'); revealIO.observe(el); });
        document.querySelectorAll('.team-head, .team-text, .intro-card, .news-panel, .cta-band, .official-cta, .contact-card, .chara-body').forEach(el => { el.classList.add('rv'); revealIO.observe(el); });

        // ---- トップの4つの班のカードが、順番に積み重なる（スマホ・タブレット） ----
        const pile = [...document.querySelectorAll('.pile > *')];
        pile.forEach((el, i) => el.style.setProperty('--n', i));
        const stacked = window.matchMedia('(max-width: 991.98px)');   // PCでは横一列に並べるので重ならない
        if (pile.length) onFrame.push(() => {
            pile.forEach((el, i) => {
                const next = pile[i + 1], tile = el.firstElementChild;
                if (!next || !stacked.matches) { tile.style.scale = ''; return; }
                const covered = clamp(1 - (next.getBoundingClientRect().top - el.getBoundingClientRect().top) / el.offsetHeight, 0, 1);
                tile.style.scale = (1 - covered * 0.06).toFixed(3);   // 上に重なられるほど、少し奥へ下がる
            });
        });

        // ---- 受賞メダル：画面に入ったら「実績解除」 ----
        const medalIO = new IntersectionObserver(entries => {
            entries.forEach(e => {
                if (e.isIntersecting) { e.target.classList.add('is-unlocked'); medalIO.unobserve(e.target); }
            });
        }, { threshold: 0.6 });
        document.querySelectorAll('.stage-medals').forEach(el => {
            [...el.children].forEach((c, i) => c.style.setProperty('--i', i));
            medalIO.observe(el);
        });

        // ---- DNAのドット絵をうねうね動かす（幅8pxの縦切りに分けて、CSSで1本ずつ時間差で上下させる） ----
        document.querySelectorAll('.pixel-divider').forEach(el => {
            const build = () => {
                const n = Math.ceil(el.clientWidth / 8);
                if (el.childElementCount === n) return;
                const frag = document.createDocumentFragment();
                for (let i = 0; i < n; i++) {
                    const seg = document.createElement('span');
                    seg.className = 'dna-seg';
                    seg.style.setProperty('--s', i);
                    frag.appendChild(seg);
                }
                el.replaceChildren(frag);
            };
            build();
            el.classList.add('is-wavy');
            if ('ResizeObserver' in window) new ResizeObserver(build).observe(el);
        });

        // ---- 数字のカウントアップ（data-count="100" data-count-delay="ミリ秒"） ----
        const countIO = new IntersectionObserver(entries => {
            entries.forEach(e => {
                if (!e.isIntersecting) return;
                countIO.unobserve(e.target);
                const el = e.target, target = Number(el.dataset.count) || 0;
                const delay = Number(el.dataset.countDelay) || 0, dur = 1200;
                el.textContent = '0';
                setTimeout(() => {
                    const start = performance.now();
                    const step = now => {
                        const t = Math.min(1, (now - start) / dur);
                        el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3)));
                        if (t < 1) requestAnimationFrame(step);
                    };
                    requestAnimationFrame(step);
                }, delay);
            });
        }, { threshold: 0.6 });
        document.querySelectorAll('[data-count]').forEach(el => countIO.observe(el));

        // ---- パララックス ----
        document.querySelectorAll('.hero-bg').forEach(el => el.dataset.parallax ??= '0.35');
        document.querySelectorAll('.page-hero-inner').forEach(el => el.dataset.parallax ??= '0.3');
        document.querySelectorAll('.mosaic img').forEach((el, i) => el.dataset.parallax ??= ['-0.06', '0.08', '-0.12'][i % 3]);
        const parallaxEls = [...document.querySelectorAll('[data-parallax]')];
        const titleBgs = [...document.querySelectorAll('.sec-title[data-bg]')];
        onFrame.push(() => {
            const vh = window.innerHeight;
            parallaxEls.forEach(el => {
                const r = el.getBoundingClientRect();
                if (r.bottom < -200 || r.top > vh + 200) return;
                const k = parseFloat(el.dataset.parallax) || 0;
                // ページ最上部の要素（ヒーロー）はスクロール量そのもの、それ以外は画面中央からのずれに比例
                const base = el.closest('.hero, .page-hero') ? window.scrollY : (r.top + r.height / 2 - vh / 2) * -1;
                el.style.translate = `0 ${(base * k).toFixed(1)}px`;
            });
            titleBgs.forEach(el => {
                const r = el.getBoundingClientRect();
                if (r.bottom < -200 || r.top > vh + 200) return;
                el.style.setProperty('--bg-shift', `${((r.top - vh / 2) * 0.25).toFixed(1)}px`);
            });
        });

        // ---- カードの立体的な傾き（マウス操作の端末だけ） ----
        if (finePointer) {
            document.querySelectorAll('.award-card, .member-card, .sns-big, .team-photo, .chara-card').forEach(card => {
                card.classList.add('tilt');
                card.addEventListener('pointermove', e => {
                    const r = card.getBoundingClientRect();
                    const x = (e.clientX - r.left) / r.width - 0.5;
                    const y = (e.clientY - r.top) / r.height - 0.5;
                    card.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`);
                    card.style.setProperty('--ry', `${(x * 10).toFixed(2)}deg`);
                    card.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(1)}%`);
                    card.style.setProperty('--my', `${((y + 0.5) * 100).toFixed(1)}%`);
                    card.classList.add('is-tilting');
                });
                card.addEventListener('pointerleave', () => {
                    card.classList.remove('is-tilting');
                    card.style.removeProperty('--rx');
                    card.style.removeProperty('--ry');
                });
            });

            // ---- ボタンがカーソルに少し吸い寄せられる ----
            document.querySelectorAll('.btn-sb').forEach(btn => {
                btn.addEventListener('pointermove', e => {
                    const r = btn.getBoundingClientRect();
                    btn.style.translate = `${((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1)}px ${((e.clientY - r.top - r.height / 2) * 0.3).toFixed(1)}px`;
                });
                btn.addEventListener('pointerleave', () => { btn.style.translate = ''; });
            });
        }
    });

    // ---- 横スクロールの年表 ----
    // 普通の横スクロール（カードが1枚ずつ止まる）。画面を固定したり、縦スクロールで動かしたりはしない
    // ・スマホ：指でスワイプ / PC：矢印・年のボタン・トラックパッドの横スクロール・マウスでドラッグ
    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('[data-hscroll]').forEach(sec => {
            const vp = sec.querySelector('.hscroll-viewport');
            const cards = [...sec.querySelector('.hscroll-track').children].filter(c => !c.classList.contains('hscroll-gap'));
            const fill = sec.querySelector('.hscroll-bar span');
            const steps = [...sec.querySelectorAll('[data-hscroll-to]')];
            const prev = sec.querySelector('[data-hscroll-prev]');
            const next = sec.querySelector('[data-hscroll-next]');
            let current = 0;

            const goTo = i => {
                const card = cards[clamp(i, 0, cards.length - 1)];
                vp.scrollTo({ left: card.offsetLeft - (vp.clientWidth - card.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
            };

            const update = () => {
                // 画面の真ん中に一番近いカードを「今の年」にする
                const mid = vp.scrollLeft + vp.clientWidth / 2;
                let bestD = Infinity;
                cards.forEach((c, i) => {
                    const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
                    if (d < bestD) { bestD = d; current = i; }
                });
                cards.forEach((c, i) => c.classList.toggle('is-current', i === current));
                steps.forEach((s, i) => s.classList.toggle('is-current', i === current));
                if (prev) prev.disabled = current === 0;
                if (next) next.disabled = current === cards.length - 1;
            };

            steps.forEach((btn, i) => btn.addEventListener('click', () => goTo(i)));
            if (prev) prev.addEventListener('click', () => goTo(current - 1));
            if (next) next.addEventListener('click', () => goTo(current + 1));
            vp.addEventListener('keydown', e => {
                if (e.key === 'ArrowRight') { e.preventDefault(); goTo(current + 1); }
                if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(current - 1); }
            });
            // カードをクリックすると、そのカードを真ん中へ
            cards.forEach((c, i) => c.addEventListener('click', () => { if (!dragged) goTo(i); }));

            // マウスでドラッグして動かす（タッチ操作は端末のスワイプに任せる）
            let dragging = false, dragged = false, startX = 0, startLeft = 0;
            vp.addEventListener('pointerdown', e => {
                if (e.pointerType !== 'mouse' || e.button !== 0) return;
                dragging = true; dragged = false; startX = e.clientX; startLeft = vp.scrollLeft;
            });
            window.addEventListener('pointermove', e => {
                if (!dragging) return;
                const dx = e.clientX - startX;
                if (!dragged && Math.abs(dx) > 5) { dragged = true; vp.classList.add('is-dragging'); }
                if (dragged) vp.scrollLeft = startLeft - dx;
            });
            window.addEventListener('pointerup', () => {
                if (!dragging) return;
                dragging = false;
                vp.classList.remove('is-dragging');
                if (dragged) { goTo(current); setTimeout(() => { dragged = false; }, 0); }
            });

            vp.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });

            // 最初は一番右（最新の年）を表示。画面幅が変わっても今の年を真ん中に保つ
            const center = i => {
                const card = cards[i];
                const prevSnap = vp.style.scrollSnapType;
                vp.style.scrollSnapType = 'none';
                vp.scrollLeft = card.offsetLeft - (vp.clientWidth - card.offsetWidth) / 2;
                vp.style.scrollSnapType = prevSnap;
                update();
            };
            current = cards.length - 1;
            center(current);
            window.addEventListener('resize', () => center(current));
            if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => center(current));
        });

        // ---- ABOUT BIOMOD：プロジェクトの横スクロール（[data-stage]） ----
        // 普通の横スクロール（1枚ずつ止まる）。縦スクロールでは動かさない
        // ・スマホ：指でスワイプ / PC：◀▶・下のマップ・マウスでドラッグ・トラックパッドの横スクロール・キーボードの←→
        document.querySelectorAll('[data-stage]').forEach(sec => {
            const vp = sec.querySelector('.stage-viewport');
            const stages = [...sec.querySelectorAll('.stage')];
            const nodes = [...sec.querySelectorAll('[data-stage-to]')];
            const count = sec.querySelector('[data-stage-count]');
            const eraLabel = sec.querySelector('[data-stage-era]');
            const prev = sec.querySelector('[data-stage-prev]');
            const next = sec.querySelector('[data-stage-next]');
            const ERA_NAMES = { 1: 'ERA 1 · TOKYO TECH', 2: 'ERA 2 · CURRENT TEAM' };
            let current = -1;

            const centerOf = st => st.offsetLeft + st.offsetWidth / 2;
            const goTo = (i, instant) => {
                i = clamp(i, 0, stages.length - 1);
                vp.scrollTo({ left: centerOf(stages[i]) - vp.clientWidth / 2, behavior: instant || reduce ? 'instant' : 'smooth' });
            };

            const setCurrent = i => {
                if (i === current) return;
                current = i;
                const st = stages[i];
                stages.forEach((s, k) => s.classList.toggle('is-current', k === i));
                nodes.forEach((n, k) => { n.classList.toggle('is-current', k === i); n.classList.toggle('is-cleared', k < i); });
                sec.dataset.era = st.dataset.era;
                if (count) count.textContent = st.dataset.year;
                if (eraLabel) eraLabel.textContent = ERA_NAMES[st.dataset.era] || '';
                if (prev) prev.disabled = i === 0;
                if (next) next.disabled = i === stages.length - 1;
            };

            // 真ん中からの距離（-1〜1）を各ステージに渡し、CSSで奥行きや薄さを付ける
            const render = () => {
                const mid = vp.scrollLeft + vp.clientWidth / 2;
                let best = 0, bestD = Infinity;
                stages.forEach((s, k) => {
                    const d = (centerOf(s) - mid) / s.offsetWidth;
                    const cd = clamp(d, -1, 1);
                    s.style.setProperty('--d', cd.toFixed(3));
                    s.style.setProperty('--ad', Math.abs(cd).toFixed(3));
                    if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = k; }
                });
                setCurrent(best);
            };

            nodes.forEach(n => n.addEventListener('click', () => goTo(+n.dataset.stageTo)));
            if (prev) prev.addEventListener('click', () => goTo(current - 1));
            if (next) next.addEventListener('click', () => goTo(current + 1));
            vp.addEventListener('keydown', e => {
                if (e.key === 'ArrowRight') { e.preventDefault(); goTo(current + 1); }
                if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(current - 1); }
            });
            stages.forEach((s, k) => s.addEventListener('click', () => { if (!dragged && k !== current) goTo(k); }));
            // 章の扉をクリックすると、その扉を真ん中へ
            sec.querySelectorAll('.stage-era').forEach(e => e.addEventListener('click', () => {
                if (!dragged) vp.scrollTo({ left: centerOf(e) - vp.clientWidth / 2, behavior: reduce ? 'instant' : 'smooth' });
            }));

            // マウスでドラッグして動かす（タッチ操作は端末のスワイプに任せる）
            let dragging = false, dragged = false, startX = 0, startLeft = 0;
            vp.addEventListener('pointerdown', e => {
                if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('a, button, iframe')) return;
                dragging = true; dragged = false; startX = e.clientX; startLeft = vp.scrollLeft;
            });
            window.addEventListener('pointermove', e => {
                if (!dragging) return;
                const dx = e.clientX - startX;
                if (!dragged && Math.abs(dx) > 5) { dragged = true; vp.classList.add('is-dragging'); }
                if (dragged) vp.scrollLeft = startLeft - dx;
            });
            window.addEventListener('pointerup', () => {
                if (!dragging) return;
                dragging = false;
                vp.classList.remove('is-dragging');
                if (dragged) { render(); goTo(current); setTimeout(() => { dragged = false; }, 0); }
            });

            vp.addEventListener('scroll', () => requestAnimationFrame(render), { passive: true });

            // 最初は最新の年。HOMEの「詳しく」（#project-年）から来たときはその年。画面幅が変わっても今の年を真ん中に保つ
            const fromHash = () => stages.findIndex(s => '#' + s.id === location.hash);
            const start = () => { const h = fromHash(); goTo(h >= 0 ? h : stages.length - 1, true); render(); };
            start();
            window.addEventListener('resize', () => { if (current >= 0) goTo(current, true); });
            if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => goTo(current, true));
            window.addEventListener('hashchange', () => {
                const i = fromHash();
                if (i >= 0) { sec.scrollIntoView({ behavior: reduce ? 'instant' : 'smooth' }); goTo(i); }
            });
        });
        requestTick();
    });
})();
