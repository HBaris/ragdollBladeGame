import { clamp } from './util.js';
import { Sfx } from './audio.js';
import { J } from './ragdoll.js';

// HUD: sol üstte seviye, sağ üstte ayar ve yeniden başlat, ortada duyurular.
// Üst kanvas: yüzen joystick ve 3D'den izdüşürülen yazılar.

const GEAR = '<svg viewBox="0 0 24 24" width="100%" height="100%"><path fill="currentColor" d="M19.4 13a7.7 7.7 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.7 7.7 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1L11 21h4l.4-2.9c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5A3.5 3.5 0 1 1 13 8.5a3.5 3.5 0 0 1 0 7z"/></svg>';
const RESTART = '<svg viewBox="0 0 24 24" width="100%" height="100%"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M19 12a7 7 0 1 1-2.05-4.95"/><path fill="currentColor" d="M20.5 3.5v6h-6z"/></svg>';

export class Hud {
  constructor(game, canvas) {
    this.game = game;
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    const root = document.getElementById('hud');
    root.innerHTML = `
      <div id="lv">Lv 1</div>
      <div id="btns"><button id="b-gear" aria-label="Ayarlar">${GEAR}</button><button id="b-restart" aria-label="Yeniden başlat">${RESTART}</button></div>
      <div id="banner"><div id="b-main"></div><div id="b-sub"></div></div>
      <div id="settings" hidden>
        <button id="s-sound"></button>
        <button id="s-music"></button>
        <button id="s-quality"></button>
        <div class="s-head">Doğrudan git</div>
        <div class="s-jumps">
          <button data-jump="battle">Muharebe</button>
          <button data-jump="grid">Izgara</button>
          <button data-jump="ice">Buz</button>
          <button data-jump="roof">Platform</button>
          <button data-jump="horse">At</button>
          <button data-jump="saw">Testere</button>
          <button data-jump="ship">Gemi</button>
          <button data-jump="waves">Dalga</button>
          <button data-jump="titan">Titan</button>
          <button data-jump="titanwar">Titan savaşı</button>
        </div>
        <button id="s-reset">Seviye 1'e dön</button>
        <button id="s-close">Kapat</button>
      </div>`;
    this.lv = root.querySelector('#lv');
    this.banner = root.querySelector('#banner');
    this.bMain = root.querySelector('#b-main');
    this.bSub = root.querySelector('#b-sub');
    this.settings = root.querySelector('#settings');
    const stop = (e) => e.stopPropagation();
    for (const b of root.querySelectorAll('button')) { b.addEventListener('touchstart', stop, { passive: true }); b.addEventListener('mousedown', stop); }
    root.querySelector('#b-restart').addEventListener('click', () => game.restartLevel());
    root.querySelector('#b-gear').addEventListener('click', () => { this.settings.hidden = !this.settings.hidden; this.refreshSettings(); });
    root.querySelector('#s-close').addEventListener('click', () => { this.settings.hidden = true; });
    // Baştan başla: ilerleme silindiği için ikinci dokunuşta olur (3 sn içinde).
    const reset = root.querySelector('#s-reset');
    reset.addEventListener('click', () => {
      if (!this.resetArm) {
        this.resetArm = true;
        reset.textContent = 'Emin misin? Tekrar dokun';
        clearTimeout(this.resetTimer);
        this.resetTimer = setTimeout(() => { this.resetArm = false; reset.textContent = "Seviye 1'e dön"; }, 3000);
        return;
      }
      this.resetArm = false; clearTimeout(this.resetTimer);
      reset.textContent = "Seviye 1'e dön";
      this.settings.hidden = true;
      game.resetProgress();
    });
    root.querySelector('#s-sound').addEventListener('click', () => { game.toggleSound(); this.refreshSettings(); });
    root.querySelector('#s-quality').addEventListener('click', () => { game.toggleQuality(); this.refreshSettings(); });
    root.querySelector('#s-music').addEventListener('click', () => { Sfx.init(); Sfx.toggleMusic(); this.refreshSettings(); });
    for (const b of root.querySelectorAll('[data-jump]')) b.addEventListener('click', () => { this.settings.hidden = true; game.jumpTo(b.dataset.jump); });
    for (const b of root.querySelectorAll('button')) b.addEventListener('click', () => Sfx.click());
    this.bannerT = 0;
    this.flash = 0;
    this.resize();
  }

  refreshSettings() {
    const g = this.game;
    this.settings.querySelector('#s-sound').textContent = `Ses: ${g.soundOn ? 'Açık' : 'Kapalı'}`;
    this.settings.querySelector('#s-quality').textContent = `Grafik: ${g.highQuality ? 'Yüksek' : 'Düşük'}`;
    this.settings.querySelector('#s-music').textContent = `Müzik: ${Sfx.musicOn ? 'Açık' : 'Kapalı'}`;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.cv.width = Math.round(this.W * dpr);
    this.cv.height = Math.round(this.H * dpr);
    this.cv.style.width = this.W + 'px';
    this.cv.style.height = this.H + 'px';
  }

  setLevel(n) { this.lv.textContent = `Lv ${n}`; }

  // Sol üstte küçük vücut şeması: kopan uzuv kırmızı ve kesikli çizilir.
  drawBody(c, player, u) {
    if (!player) return;
    const r = this.lv.getBoundingClientRect();
    const x = r.left + 4, y = r.bottom + 4, k = 1.15 * u;
    const P = player.rag.pts;
    const part = (ok, draw) => {
      c.setLineDash(ok ? [] : [3, 3]);
      c.strokeStyle = ok ? 'rgba(255,255,255,0.9)' : 'rgba(255,59,92,0.95)';
      c.fillStyle = c.strokeStyle;
      c.beginPath(); draw(); c.stroke();
    };
    c.save();
    c.lineCap = 'round';
    c.lineWidth = 3.2 * u;
    c.shadowColor = 'rgba(0,0,0,0.35)';
    c.shadowBlur = 3;
    const X = (v) => x + v * k, Y = (v) => y + v * k;
    const alive = player.alive;
    part(alive || P[J.HEAD].attached, () => c.arc(X(14), Y(7), 5.5 * k, 0, Math.PI * 2));
    part(true, () => { c.moveTo(X(14), Y(14)); c.lineTo(X(14), Y(31)); });
    part(P[J.LHAND].attached, () => { c.moveTo(X(14), Y(16)); c.lineTo(X(4), Y(28)); });
    part(P[J.RHAND].attached, () => { c.moveTo(X(14), Y(16)); c.lineTo(X(24), Y(28)); });
    part(P[J.LFOOT].attached, () => { c.moveTo(X(14), Y(31)); c.lineTo(X(7), Y(47)); });
    part(P[J.RFOOT].attached, () => { c.moveTo(X(14), Y(31)); c.lineTo(X(21), Y(47)); });
    c.restore();
  }

  show(main, sub, dur, cls) {
    this.bMain.textContent = main;
    this.bSub.textContent = sub || '';
    this.banner.className = 'show ' + (cls || '');
    this.bannerT = dur || 0;
  }

  hide() { this.banner.className = ''; this.bannerT = 0; }

  update(dt) {
    this.flash = Math.max(0, this.flash - dt * 1.6);
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.hide();
    }
  }

  draw(project, popups, input, hintT, player, mode) {
    const c = this.ctx, dpr = this.dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, this.W, this.H);
    const u = clamp(Math.min(this.W, this.H) / 400, 0.8, 1.6);
    this.drawBody(c, player, u);

    // Yüzen joystick: dokunduğun yerde belirir. Dokunulmuyorsa altta silik bir ipucu.
    const st = input.stick;
    if (st.id !== null || (input.touchMode && hintT > 0)) {
      const R = input.stickR;
      const active = st.id !== null;
      const bx = active ? st.ox : this.W / 2, by = active ? st.oy : this.H - 120 * u;
      c.globalAlpha = active ? 0.45 : 0.25 * clamp(hintT, 0, 1);
      c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = 3;
      c.beginPath(); c.arc(bx, by, R, 0, Math.PI * 2); c.stroke();
      let kx = bx, ky = by;
      if (active) {
        const dx = st.x - st.ox, dy = st.y - st.oy, l = Math.hypot(dx, dy), m = Math.min(l, R) / (l || 1);
        kx += dx * m; ky += dy * m;
      }
      c.beginPath(); c.arc(kx, ky, R * 0.42, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
    }

    // 3D yazılar
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (const p of popups) {
      const q = project(p.x, p.y, p.z);
      if (!q) continue;
      const pop = 1 + 0.6 * Math.max(0, 1 - p.age / 0.1);
      const a = 1 - Math.max(0, (p.age / p.life - 0.7) / 0.3);
      const size = Math.round(p.size * u * pop);
      c.globalAlpha = a;
      c.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      c.lineWidth = Math.max(3, size * 0.2);
      c.strokeStyle = '#1a0d14';
      c.strokeText(p.text, q.x, q.y);
      c.fillStyle = p.col;
      c.fillText(p.text, q.x, q.y);
    }
    c.globalAlpha = 1;

    if (this.flash > 0) {
      const g = c.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.3, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.75);
      g.addColorStop(0, 'rgba(210,0,20,0)');
      g.addColorStop(1, `rgba(210,0,20,${(this.flash * 0.8).toFixed(3)})`);
      c.fillStyle = g;
      c.fillRect(0, 0, this.W, this.H);
    }

    if (hintT > 0) {
      c.globalAlpha = clamp(hintT, 0, 1) * 0.9;
      c.font = `700 ${Math.round(14 * u)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      c.fillStyle = '#fff';
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 3;
      let lines = input.touchMode
        ? ['Parmağını sürükle: kılıç o yöne döner', 'Az it = yerinde çevir · çok it = koş', 'Hızlı çevir = KES']
        : ['WASD ya da fareyle sürükle: kılıç o yöne döner', 'Fareyle az it = yerinde çevir · çok it = koş', 'Hızlı çevir = KES'];
      if (mode === 'titan') lines = [input.touchMode ? 'Kısa dokun: halat at, uç' : 'Tıkla / Boşluk: halat at, uç', 'Titana dokun: ona halat at', 'Sadece BOYNU öldürür (önden de): 4 darbe', 'Çift kılıç: iki bıçak da boyna sayılır', 'Ensesi tütünce uzaklaş: BUHAR savurur'];
      if (mode === 'titanwar') lines = ['Maviler dost, ilk 60 sn arkandan dalga dalga gelir', 'Yeşilimsiler halatla uçar, boynu yarar: son kesiş senin', input.touchMode ? 'Kısa dokun: halat at · titana dokun: ona uç' : 'Tık / Boşluk: halat at · titana tıkla: ona uç', 'Ensesi tütünce uzaklaş: BUHAR savurur'];
      if (mode === 'horse') lines = ['Sürükle: at o yöne koşar, kılıç da', 'Az it = dur · çok it = dörtnala · hızlı çevir = KES', 'Hızlıyken sert dön: at drift atar'];
      if (mode === 'battle') lines = ['Maviler dost, morlar düşman', 'Az it = dur · çok it = dörtnala · hızlı çevir = KES', 'Hızlıyken sert dön: at drift atar'];
      if (mode === 'grid') lines = ['Parlayan karolardan uzak dur', 'Mavi halka ve pembe pistonlar havaya fırlatır', 'Kenardan boşluğa düşen ölür'];
      if (mode === 'roof') lines = ['Dört köşede dört halat platformu tutuyor', 'Birini kes: o köşeye yatar · yan yana iki: devrilir', 'Kenardan düşen ölür'];
      if (mode === 'saw') lines = ['Dönen bıçaklar HERKESİ keser: seni de', 'Kollar durup dinlenir: duruyorken içinden geç', 'Düşmanları dönen kolların yoluna çek'];
      if (mode === 'ship') lines = ['Güverte dalgayla yatar: herkes alçak yana kayar', 'BÜYÜK DALGA uyarısında yüksek yana koş', 'Darbeyle küpeşteden savrulan denize düşer'];
      if (mode === 'waves') lines = ['İki elinde birer kılıç var: kalabalığı biç', 'Düşmanlar dalga dalga gelir', 'Son dalgada boss var'];
      if (mode === 'ice') lines = ['Buz yüzüyor: ağırlık hangi yana toplanırsa o yan batar', 'Batan kenar su olur: orada duran düşer', 'Düşmanları kenara topla, sen ortada kal'];
      lines.forEach((l, i) => { const y = this.H * 0.72 + i * 22 * u; c.strokeText(l, this.W / 2, y); c.fillText(l, this.W / 2, y); });
      c.globalAlpha = 1;
    }

    // Titan eğiticisi: dokunulacak yerde atan bir halka ve parmak, üstte büyük yazı.
    const font = (w, px) => `${w} ${Math.round(px)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    const fitText = (txt, w, px, y, fill, lw) => {
      c.font = font(w, px);
      const k = Math.min(1, (this.W - 28) / c.measureText(txt).width);
      c.font = font(w, px * k);
      c.lineWidth = lw; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.fillStyle = fill;
      c.strokeText(txt, this.W / 2, y); c.fillText(txt, this.W / 2, y);
    };
    const tu = this.tut;
    if (tu) {
      const now = performance.now() / 1000, pulse = (now * 1.4) % 1;
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.fillStyle = 'rgba(0,0,0,0.28)';
      c.fillRect(0, this.H * 0.14, this.W, 92 * u);
      fitText(tu.title, 800, 26 * u, this.H * 0.14 + 30 * u, '#ffd23f', 6);
      fitText(tu.sub, 700, 15 * u, this.H * 0.14 + 64 * u, '#fff', 4);
      if (tu.x !== null && tu.x > 0 && tu.x < this.W && tu.y > 0 && tu.y < this.H) {
        const r0 = 16 * u;
        c.strokeStyle = '#ffd23f';
        c.globalAlpha = 1 - pulse; c.lineWidth = 4;
        c.beginPath(); c.arc(tu.x, tu.y, r0 + pulse * 34 * u, 0, Math.PI * 2); c.stroke();
        c.globalAlpha = 1; c.lineWidth = 3;
        c.beginPath(); c.arc(tu.x, tu.y, r0, 0, Math.PI * 2); c.stroke();
        // Parmak: kısa bir basma hareketi (aşağı-yukarı), sürükleme değil.
        const press = Math.max(0, Math.sin(now * Math.PI * 2.8)) * 8 * u;
        const fx = tu.x + 14 * u, fy = tu.y + 18 * u + press;
        c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 2;
        c.beginPath(); c.ellipse(fx, fy + 22 * u, 13 * u, 17 * u, 0, 0, Math.PI * 2); c.fill(); c.stroke();
        c.beginPath(); c.rect(fx - 6 * u, fy - 4 * u, 12 * u, 30 * u); c.fill(); c.stroke();
      }
      if (tu.warn) fitText(tu.warn, 800, 26 * u, this.H * 0.7, '#ff5a36', 6);
    } else if (this.nag) {
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      fitText(this.nag, 800, 18 * u, this.H * 0.7, '#ffd23f', 5);
    }
  }
}
