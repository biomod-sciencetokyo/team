// メンバーページの3Dカード（タップで全画面・回転・拡大・開閉・AR・演出）
// 表示部品は約1MBあるので、カードの近くまでスクロールしたときに初めて読み込む
(() => {
    const mv = document.getElementById('card3d');
    const btn = document.getElementById('card3d-toggle');
    const stage = document.getElementById('card3d-stage');
    const closeBtn = document.getElementById('card3d-close');
    const soundBtn = document.getElementById('card3d-sound');
    const canvas = document.getElementById('card3d-fx');
    if (!mv || !btn || !stage || !closeBtn || !soundBtn || !canvas) return;

    const SRC = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js';
    const OPEN_MS = 1000; // 開閉にかける時間（ミリ秒）
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const status = document.getElementById('card3d-status');
    const fail = () => { status.hidden = false; status.textContent = 'カードを読み込めませんでした。'; };

    const io = new IntersectionObserver(entries => {
        if (!entries.some(e => e.isIntersecting)) return;
        io.disconnect();
        import(SRC).catch(fail);
    }, { rootMargin: '600px 0px' });
    io.observe(mv);

    let start = null; // 押し始めの位置（押していないときは null）

    // 開くと横幅が約2倍になるので、縦長の画面（スマホ）では全体が入るまでカメラを引く
    let baseRadius = 0, zoomedOut = false;
    let fov = 30; // 全画面にした直後の画角（縦長の画面ほど自動で広くなる）
    const HALF_WIDTH = 0.15; // 開いたカードの横幅の半分＋余白（m）
    const radiusFor = out => out ? Math.max(baseRadius, HALF_WIDTH / (mv.clientWidth / mv.clientHeight * Math.tan(fov * Math.PI / 360)) + 0.03) : baseRadius;
    function fitCamera(out) {
        if (out === zoomedOut) return;
        zoomedOut = out;
        if (radiusFor(true) === baseRadius) return; // 横長の画面では引く必要がない
        const o = mv.getCameraOrbit();
        mv.cameraOrbit = `${o.theta}rad ${o.phi}rad ${radiusFor(out)}m`;
    }
    function resetCamera() {
        zoomedOut = false;
        // 同じ値の再設定は無視されるため、わずかに違う値にして必ず正面へ戻す
        mv.cameraOrbit = `${Math.random() * 1e-4}deg 82deg ${baseRadius}m`;
        mv.fieldOfView = 'auto';
        mv.resetTurntableRotation(0);
        mv.updateComplete.then(() => mv.jumpCameraToGoal());
    }

    // 開き具合 p（0 = 閉、1 = 開）を毎フレーム動かし、アニメーションの再生位置に反映する
    // 途中でタップしても、その位置からなめらかに逆向きへ動く
    let open = false, p = 0, last = 0, raf = 0;
    const draw = () => { mv.currentTime = p * mv.duration * 0.9999; }; // 終端ちょうどは先頭に戻ることがあるため、わずかに手前で止める
    function step(now) {
        const d = reduce.matches ? 1 : Math.min(Math.max(now - last, 0), 50) / OPEN_MS;
        last = now;
        const before = p;
        p = open ? Math.min(1, p + d) : Math.max(0, p - d);
        if (open && before < 0.55 && p >= 0.55) sparkle();
        draw();
        if (open || p < 0.4) fitCamera(open); // 閉じるときは、細くなってから近づく
        raf = p === (open ? 1 : 0) ? 0 : requestAnimationFrame(step);
    }
    function setOpen(v) {
        if (v !== open) rustle(v);
        open = v;
        if (v) wasOpened = true;
        btn.textContent = open ? 'カードを閉じる' : 'カードを開く';
        if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
    }

    // ---- 演出1：ページ内の小さいカードが、マウスやスクロールに合わせてほんの少し傾く（反射がすべって見える） ----
    // 自分で回したあとは動かさない。動きを減らす設定の人にも動かさない
    let touched = false, visible = false, tiltRaf = 0, tiltX = 0, tiltY = 0;
    new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; }).observe(mv);
    const clamp1 = v => Math.max(-1, Math.min(1, v));
    function tilt(x, y) {
        if (full || touched || !visible || !mv.loaded || start || reduce.matches) return;
        tiltX = clamp1(x); tiltY = clamp1(y);
        if (!tiltRaf) tiltRaf = requestAnimationFrame(() => {
            tiltRaf = 0;
            if (!full && !touched && !start) mv.cameraOrbit = `${(-tiltX * 16).toFixed(2)}deg ${(82 - tiltY * 7).toFixed(2)}deg ${baseRadius}m`;
        });
    }
    window.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse') return;
        const b = mv.getBoundingClientRect();
        tilt((e.clientX - b.left - b.width / 2) / (window.innerWidth / 2), (e.clientY - b.top - b.height / 2) / (window.innerHeight / 2));
    }, { passive: true });
    if (window.matchMedia('(hover: none)').matches) window.addEventListener('scroll', () => {
        const b = mv.getBoundingClientRect();
        const y = (b.top + b.height / 2 - window.innerHeight / 2) / (window.innerHeight / 2);
        tilt(y, y * 0.5);
    }, { passive: true });
    mv.addEventListener('camera-change', e => { if (e.detail.source === 'user-interaction') touched = true; });

    // ---- 演出2：開いた瞬間に、六角形・きらめき・A/U/G/C がドット絵風に舞う（約1.5秒） ----
    const PX = 3; // ドットの大きさ
    const COLORS = ['#3f9bff', '#ff6fae', '#7ccb45', '#ffd23f']; // A・U・G・C の宝石の色
    const SHAPES = [ // 各行を2進数で表したドット絵（A・U・G・C・六角形・きらめき）
        ['01110', '10001', '11111', '10001', '10001'], ['10001', '10001', '10001', '10001', '01110'],
        ['01111', '10000', '10011', '10001', '01111'], ['01111', '10000', '10000', '10000', '01111'],
        ['00100', '01110', '11111', '11111', '11111', '01110', '00100'], ['00100', '00100', '11011', '00100', '00100'],
    ];
    let bits = [], fxRaf = 0;
    function stopSparkle() {
        cancelAnimationFrame(fxRaf);
        fxRaf = 0; bits = [];
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    }
    function sparkle() {
        if (!full || reduce.matches) return;
        stopSparkle();
        const w = canvas.width = Math.ceil(stage.clientWidth / PX), h = canvas.height = Math.ceil(stage.clientHeight / PX);
        const n = w < 200 ? 28 : 44, spread = Math.min(w, h * 1.5);
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, v = (0.35 + Math.random() * 0.65) * spread * 0.62;
            const kind = i % 3 === 0 ? (i / 3) % 4 : i % 3 === 1 ? 4 : 5;
            bits.push({ x: w / 2 + Math.cos(a) * spread * 0.12, y: h / 2 + Math.sin(a) * h * 0.12, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.75,
                shape: SHAPES[kind], color: COLORS[kind < 4 ? kind : i % 4], life: 0.9 + Math.random() * 0.6, phase: Math.random() });
        }
        const c = canvas.getContext('2d'), t0 = performance.now();
        fxRaf = requestAnimationFrame(function frame(now) {
            const t = Math.max(0, now - t0) / 1000;
            c.clearRect(0, 0, w, h);
            let alive = false;
            for (const b of bits) {
                if (t >= b.life) continue;
                alive = true;
                const k = 1 - Math.pow(1 - t / b.life, 3); // 勢いよく出て、ふわっと止まる
                const left = 1 - t / b.life;
                if (left < 0.35 && Math.floor((t + b.phase) * 14) % 2) continue; // 消えぎわに点滅
                const x = Math.round(b.x + b.vx * k * 0.8), y = Math.round(b.y + b.vy * k * 0.8 + 14 * t * t);
                c.fillStyle = b.color;
                b.shape.forEach((row, ry) => { for (let rx = 0; rx < row.length; rx++) if (row[rx] === '1') c.fillRect(x + rx - 2, y + ry - 2, 1, 1); });
            }
            if (alive) fxRaf = requestAnimationFrame(frame); else stopSparkle();
        });
    }

    // ---- 演出3：全画面から戻ったとき、紹介欄の姫が1回ジャンプする ----
    const princess = document.querySelector('#chara-2026 .chara-visual img');
    const JUMP = 'img/character/princess/jump.gif', JUMP_MS = 1400;
    let wasOpened = false, jumping = false;
    function jump() {
        if (!princess || jumping || reduce.matches) return;
        jumping = true;
        const idle = princess.getAttribute('src'), pre = new Image();
        const watch = new IntersectionObserver(es => { // 画面の外にいるときは、見えてから跳ぶ
            if (!es[es.length - 1].isIntersecting) return;
            watch.disconnect();
            princess.classList.add('is-jumping');
            princess.src = pre.src;
            setTimeout(() => { princess.src = idle; princess.classList.remove('is-jumping'); jumping = false; }, JUMP_MS);
        }, { threshold: 0.4 });
        pre.onload = () => watch.observe(princess);
        pre.onerror = () => { jumping = false; };
        pre.src = JUMP;
    }

    // ---- 演出4：開閉の紙の音（最初はオフ。音声ファイルは使わず、その場で作る） ----
    let soundOn = false, audio = null;
    try { soundOn = localStorage.getItem('card3d-sound') === 'on'; } catch (e) {}
    function showSound() {
        soundBtn.textContent = soundOn ? '♪ ON' : '♪ OFF';
        soundBtn.setAttribute('aria-pressed', String(soundOn));
    }
    showSound();
    soundBtn.addEventListener('click', () => {
        soundOn = !soundOn;
        try { localStorage.setItem('card3d-sound', soundOn ? 'on' : 'off'); } catch (e) {}
        showSound();
        rustle(true); // オンにしたとき、どんな音か鳴らして知らせる
    });
    function rustle(opening) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!soundOn || !AC) return;
        try {
            audio = audio || new AC();
            audio.resume();
            paper(audio, opening);
        } catch (e) {} // 音が出せない環境では無音のまま続ける
    }
    // 「パ」（紙がふわっと返る短い音）＋「サッ」（空気を切る軽い音）の2つを重ねる
    function paper(ac, opening) {
        const now = ac.currentTime + 0.01;
        const puff = (at, attack, decay, type, from, to, q, level) => {
            const len = attack + decay, buf = ac.createBuffer(1, Math.ceil(len * ac.sampleRate), ac.sampleRate), d = buf.getChannelData(0);
            for (let i = 0; i < d.length; i++) {
                const t = i / ac.sampleRate;
                const env = t < attack ? Math.sin(t / attack * Math.PI / 2) : Math.pow(1 - (t - attack) / decay, 3);
                d[i] = (Math.random() * 2 - 1) * env;
            }
            const src = ac.createBufferSource(), f = ac.createBiquadFilter(), vol = ac.createGain();
            src.buffer = buf;
            f.type = type; f.Q.value = q;
            f.frequency.setValueAtTime(from, now + at);
            f.frequency.exponentialRampToValueAtTime(to, now + at + len);
            vol.gain.value = level;
            src.connect(f).connect(vol).connect(ac.destination);
            src.start(now + at);
        };
        puff(0, 0.004, 0.035, 'bandpass', 1100, 700, 0.8, opening ? 0.22 : 0.26);
        puff(0.03, 0.02, opening ? 0.15 : 0.1, 'bandpass', opening ? 4200 : 5200, opening ? 6500 : 3800, 0.7, 0.1);
    }

    // ---- 全画面 ----
    let full = false, timer = 0, resizeTimer = 0, byKeyboard = false;
    function enter(keyboard) {
        full = true;
        wasOpened = false;
        byKeyboard = keyboard;
        stage.close();
        stage.classList.add('is-full');
        stage.showModal();
        closeBtn.focus();
        mv.disableZoom = false;
        mv.touchAction = 'none';
        resetCamera();
        timer = setTimeout(() => { fov = mv.getFieldOfView(); setOpen(true); }, 250);
    }
    function exit() {
        if (!full) return;
        full = false;
        clearTimeout(timer);
        cancelAnimationFrame(raf);
        raf = 0; open = false; p = 0;
        stopSparkle();
        touched = false;
        if (stage.open) stage.close();
        stage.classList.remove('is-full');
        stage.setAttribute('open', ''); // ページ内の普通の表示に戻す
        mv.disableZoom = true;
        mv.touchAction = 'pan-y';
        draw();
        resetCamera();
        btn.textContent = 'カードを大きく開く';
        if (byKeyboard) btn.focus({ preventScroll: true });
        else if (document.activeElement) document.activeElement.blur();
        if (wasOpened) jump();
    }
    function tap(keyboard) {
        if (!mv.loaded) return;
        if (full) setOpen(!open); else enter(keyboard);
    }
    closeBtn.addEventListener('click', exit);
    stage.addEventListener('cancel', e => { e.preventDefault(); exit(); }); // Escキー
    stage.addEventListener('close', () => { if (full && !stage.open) exit(); });
    window.addEventListener('resize', () => { // 画面の向きを変えたとき
        if (!full) return;
        clearTimeout(resizeTimer);
        resetCamera();
        resizeTimer = setTimeout(() => { if (full) { fov = mv.getFieldOfView(); fitCamera(open); } }, 250);
    });

    mv.addEventListener('load', () => {
        mv.pause();
        mv.currentTime = 0;
        baseRadius = mv.getCameraOrbit().radius;
        status.hidden = true;
        btn.disabled = false;
    });
    mv.addEventListener('error', e => { if (e.detail && e.detail.type === 'loadfailure') fail(); });
    btn.addEventListener('click', () => tap(true));

    // ドラッグ（回転）とタップ（拡大・開閉）を区別する
    mv.addEventListener('pointerdown', e => { start = e.target === mv && e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null; });
    mv.addEventListener('pointerup', e => {
        if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 6) tap(false);
        start = null;
    });
    mv.addEventListener('pointercancel', () => { start = null; });
})();
