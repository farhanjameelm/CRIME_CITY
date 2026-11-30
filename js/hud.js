// HUD: bars, wanted stars, money, minimap, clock
export class HUD {
  constructor() {
    this.hpBar = document.getElementById('hp-bar');
    this.stBar = document.getElementById('st-bar');
    this.arBar = document.getElementById('ar-bar');
    this.starsEl = document.getElementById('wanted-stars');
    this.moneyEl = document.getElementById('money');
    this.speedo = document.getElementById('speedo');
    this.speedVal = document.getElementById('speed-val');
    this.prompt = document.getElementById('prompt');
    this.objective = document.getElementById('objective');
    this.clock = document.getElementById('clock');
    this.minimap = document.getElementById('minimap').getContext('2d');
    this.bigmap = document.getElementById('bigmap').getContext('2d');
    this.mapOverlay = document.getElementById('map-overlay');
    this.crosshair = document.getElementById('crosshair');
    this.weaponEl = document.getElementById('weapon-name');
    this.toastEl = document.getElementById('toast');
    this._toastTimer = null;
    this._starCache = -1;
    this.money = 0;
  }

  setBars(hp, maxHp, st, maxSt, ar) {
    this.hpBar.style.width = `${(hp / maxHp) * 100}%`;
    this.stBar.style.width = `${(st / maxSt) * 100}%`;
    this.arBar.style.width = `${(ar / 100) * 100}%`;
  }

  setStars(n) {
    if (n === this._starCache) return;
    this._starCache = n;
    let html = '';
    for (let i = 0; i < 5; i++) html += `<span class="${i < n ? '' : 'off'}">★</span>`;
    this.starsEl.innerHTML = html;
  }

  setMoney(v) {
    this.money = v;
    this.moneyEl.textContent = `₹${Math.floor(v).toLocaleString('en-IN')}`;
  }

  setPrompt(html) {
    if (html) { this.prompt.innerHTML = html; this.prompt.classList.remove('hidden'); }
    else this.prompt.classList.add('hidden');
  }

  setObjective(text) {
    if (text) { this.objective.textContent = text; this.objective.classList.remove('hidden'); }
    else this.objective.classList.add('hidden');
  }

  setSpeed(kmh, visible) {
    this.speedo.classList.toggle('hidden', !visible);
    this.speedVal.textContent = Math.abs(Math.round(kmh));
  }

  setClock(gameMinutes) {
    const h = Math.floor(gameMinutes / 60) % 24;
    const m = Math.floor(gameMinutes % 60);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    this.clock.textContent = `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
  }

  drawMinimap(player, city, vehicles, peds, police, missionMarker) {
    const ctx = this.minimap;
    const S = 180, range = 120; // world units shown
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(10,15,10,0.75)';
    ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); ctx.fill();

    const scale = S / range;
    const toMap = (x, z) => [S / 2 + (x - player.pos.x) * scale, S / 2 + (z - player.pos.z) * scale];

    // roads
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i < city.GRID; i++) {
      const p = city.roadPos(i);
      let [x1, y1] = toMap(p - city.HALF * 2, -city.HALF);
      let [x2, y2] = toMap(p + city.HALF * 2, -city.HALF);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      [x1, y1] = toMap(-city.HALF, p - city.HALF * 2);
      [x2, y2] = toMap(-city.HALF, p + city.HALF * 2);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    // sea
    ctx.fillStyle = 'rgba(40,80,120,0.5)';
    const [sx, sy] = toMap(0, city.WATER_Z);
    ctx.fillRect(0, sy, S, S - sy);

    // vehicles
    ctx.fillStyle = '#ffd23f';
    for (const v of vehicles) {
      const [x, y] = toMap(v.pos.x, v.pos.z);
      if (x > -5 && x < S + 5 && y > -5 && y < S + 5) { ctx.fillRect(x - 1.5, y - 1.5, 3, 3); }
    }
    // police
    ctx.fillStyle = '#4488ff';
    for (const c of police.cops) {
      const [x, y] = toMap(c.pos.x, c.pos.z);
      if (x > -5 && x < S + 5 && y > -5 && y < S + 5) { ctx.fillRect(x - 2, y - 2, 4, 4); }
    }
    // mission marker (gold diamond)
    if (missionMarker) {
      const [x, y] = toMap(missionMarker.x, missionMarker.z);
      if (x > -10 && x < S + 10 && y > -10 && y < S + 10) {
        ctx.fillStyle = '#ffd23f';
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-4, -4, 8, 8);
        ctx.restore();
      }
    }
    // player arrow
    ctx.save();
    const [px, py] = toMap(player.pos.x, player.pos.z);
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(Math.sin(player.camYaw), Math.cos(player.camYaw)));
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  drawBigMap(player, city) {
    const ctx = this.bigmap;
    const S = 700, world = city.HALF * 2 + 120;
    const scale = S / world;
    const toMap = (x, z) => [(x + world / 2) * scale, (z + world / 2) * scale];

    ctx.fillStyle = '#1a2a1a'; ctx.fillRect(0, 0, S, S);
    // sea
    ctx.fillStyle = '#1a4a6a';
    const [, sy] = toMap(0, city.WATER_Z);
    ctx.fillRect(0, sy, S, S - sy);
    // blocks
    for (const b of city.buildings) {
      const [x, y] = toMap(b.x - b.w / 2, b.z - b.d / 2);
      const colors = { downtown: '#8899aa', wealthy: '#d8c8a8', industrial: '#8a6a5a', slums: '#9a8a6a', residential: '#b09060', market: '#aa8866', public: '#5588aa' };
      ctx.fillStyle = colors[b.district] || '#888';
      ctx.fillRect(x, y, b.w * scale, b.d * scale);
    }
    // roads
    ctx.strokeStyle = '#333'; ctx.lineWidth = city.ROAD * scale;
    for (let i = 0; i < city.GRID; i++) {
      const p = city.roadPos(i);
      let [x1, y1] = toMap(p, -city.HALF * 2);
      let [x2, y2] = toMap(p, city.HALF * 2);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      [x1, y1] = toMap(-city.HALF * 2, p);
      [x2, y2] = toMap(city.HALF * 2, p);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    // player
    const [px, py] = toMap(player.pos.x, player.pos.z);
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  }

  setWeapon(name, ammo) {
    if (!name) { this.weaponEl.classList.add('hidden'); return; }
    this.weaponEl.classList.remove('hidden');
    this.weaponEl.innerHTML = `${name} <span class="ammo">${ammo}</span>`;
  }

  toast(text, ms = 2500) {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.add('hidden'), ms);
  }

  toggleBigMap(show) { this.mapOverlay.classList.toggle('hidden', !show); }
}
