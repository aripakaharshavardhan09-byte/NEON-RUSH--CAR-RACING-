/**
 * 2D Canvas Minimap / Radar
 * Renders the track circuit layout, start/finish line,
 * and colored real-time dots for all active cars.
 */
export class Minimap {
  constructor(canvas, track) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.track = track;

    this.width = canvas.width;
    this.height = canvas.height;

    // Calculate bounding box of the track spline to auto-scale
    this.bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    this.track.points.forEach(pt => {
      if (pt.x < this.bounds.minX) this.bounds.minX = pt.x;
      if (pt.x > this.bounds.maxX) this.bounds.maxX = pt.x;
      if (pt.z < this.bounds.minZ) this.bounds.minZ = pt.z;
      if (pt.z > this.bounds.maxZ) this.bounds.maxZ = pt.z;
    });

    const padding = 20;
    const spanX = (this.bounds.maxX - this.bounds.minX) || 1;
    const spanZ = (this.bounds.maxZ - this.bounds.minZ) || 1;
    this.scale = Math.min((this.width - padding * 2) / spanX, (this.height - padding * 2) / spanZ);
    this.offsetX = (this.width - spanX * this.scale) / 2 - this.bounds.minX * this.scale;
    this.offsetZ = (this.height - spanZ * this.scale) / 2 - this.bounds.minZ * this.scale;
  }

  worldToMap(x, z) {
    return {
      x: x * this.scale + this.offsetX,
      y: z * this.scale + this.offsetZ
    };
  }

  render(carsList = []) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Draw circuit track path with smooth spline samples
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#1e3250';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const samples = 100;
    for (let s = 0; s <= samples; s++) {
      const pt = this.track.curve.getPointAt(s / samples);
      const m = this.worldToMap(pt.x, pt.z);
      if (s === 0) ctx.moveTo(m.x, m.y);
      else ctx.lineTo(m.x, m.y);
    }
    ctx.closePath();
    ctx.stroke();

    // Center yellow/white lane trace
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#eab308';
    ctx.stroke();

    // 2. Start / Finish checkered mark
    const startPt = this.track.points[0];
    const sm = this.worldToMap(startPt.x, startPt.z);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sm.x, sm.y, 4, 0, Math.PI * 2);
    ctx.fill();

    // 3. Draw player car blips
    carsList.forEach(car => {
      const pos = car.physics.position;
      const m = this.worldToMap(pos.x, pos.z);
      const color = car.config.color || '#00f0ff';

      // Outer glow pulse
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Inner white center
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Driver initial tag
      ctx.font = 'bold 9px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      const initial = (car.config.name || 'P').charAt(0).toUpperCase();
      ctx.fillText(initial, m.x, m.y - 8);
    });
  }
}
