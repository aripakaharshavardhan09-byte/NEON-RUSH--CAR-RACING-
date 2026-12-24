/**
 * 2D Canvas Minimap / Radar
 * Automatically recalculates circuit bounds whenever the track changes.
 */
export class Minimap {
  constructor(canvas, track) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.track = null;
    this.width = canvas ? canvas.width : 160;
    this.height = canvas ? canvas.height : 160;
    this.scale = 1;
    this.offsetX = 0;
    this.offsetZ = 0;
    if (track) this.setTrack(track);
  }

  setTrack(track) {
    this.track = track;
    if (!track || !track.points) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const pt of track.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
    }
    const padding = 18;
    const spanX = (maxX - minX) || 1;
    const spanZ = (maxZ - minZ) || 1;
    this.scale = Math.min((this.width - padding * 2) / spanX, (this.height - padding * 2) / spanZ);
    this.offsetX = (this.width - spanX * this.scale) / 2 - minX * this.scale;
    this.offsetZ = (this.height - spanZ * this.scale) / 2 - minZ * this.scale;
  }

  worldToMap(x, z) {
    return {
      x: x * this.scale + this.offsetX,
      y: z * this.scale + this.offsetZ
    };
  }

  render(carsList = []) {
    if (!this.ctx || !this.track) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.lineWidth = 9;
    ctx.strokeStyle = '#1e3250';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const samples = 100;
    for (let s = 0; s <= samples; s++) {
      const pt = this.track.curve ? this.track.curve.getPointAt(s / samples) : this.track.points[Math.floor((s / samples) * this.track.points.length) % this.track.points.length];
      const m = this.worldToMap(pt.x, pt.z);
      if (s === 0) ctx.moveTo(m.x, m.y);
      else ctx.lineTo(m.x, m.y);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.strokeStyle = '#38bdf8';
    ctx.stroke();

    const startPt = this.track.points[0];
    if (startPt) {
      const sm = this.worldToMap(startPt.x, startPt.z);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const car of carsList) {
      const pos = car.physics ? car.physics.position : car;
      const m = this.worldToMap(pos.x, pos.z);
      const color = (car.config && car.config.color) || car.color || '#00f0ff';
      const isMe = !!car.isMe;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, isMe ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isMe ? '#facc15' : '#ffffff';
      ctx.beginPath();
      ctx.arc(m.x, m.y, isMe ? 2.8 : 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
