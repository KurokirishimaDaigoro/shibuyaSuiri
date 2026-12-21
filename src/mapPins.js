// Draw in CSS pixels after projecting the tips through the HUD's pan/zoom.
// Keep the same purple on the map, mini-map, legend and clear control.
let head;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function drawMapPins(g, pins, player, R, k, color) {
  if (!pins.length) return;
  head ??= new Path2D('M0 0C-2 -3 -8 -8 -8 -13A8 8 0 1 1 8 -13C8 -8 2 -3 0 0Z');
  const size = g.canvas.getBoundingClientRect().width;
  if (!size) return;
  const ratio = g.canvas.width / size;
  const view = g.getTransform();
  g.save();
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.font = '700 12px "M PLUS 1p", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const visible = [];
  for (const p of pins) {
    const x = ((p.x + R) * k * view.a + view.e) / ratio;
    const y = ((p.z + R) * k * view.d + view.f) / ratio;
    if (x < 0 || y < 0 || x > size || y > size) continue;
    const side = x < 11 ? 1 : x > size - 11 ? -1 : 0;
    const down = y < 24;
    const angle = side ? side * (down ? 3 : 1) * Math.PI / 4 : down ? Math.PI : 0;
    visible.push({p, x, y, angle, cx:x + 13 * Math.sin(angle), cy:y - 13 * Math.cos(angle)});
  }
  // Keep the small distance tags off the pin heads, including at the map edges.
  const tags = [];
  for (const {p,cx,cy} of visible) {
    const text = 'ピン' + p.n + '  ' + Math.round(Math.hypot(p.x-player.x, p.z-player.z)) + 'm';
    const width = Math.ceil(g.measureText(text).width) + 14;
    const left = clamp(cx - width / 2, 4, size - width - 4);
    for (const top of [cy - 34, cy + 12, cy - 58, cy + 36]) {
      if (top < 4 || top + 21 > size - 4) continue;
      if (visible.some(q => q.cx > left-10 && q.cx < left+width+10 && q.cy > top-10 && q.cy < top+31)) continue;
      if (tags.some(t => t.x < left+width+2 && t.right > left-2 && Math.abs(top-t.top)<23)) continue;
      tags.push({x:left,right:left+width,top});
      g.beginPath();
      g.roundRect(left,top,width,21,6);
      g.fillStyle = '#130f25f5'; g.fill();
      g.lineWidth = 1; g.strokeStyle = '#ac87dd'; g.stroke();
      g.fillStyle = '#fff';
      g.fillText(text,left + width / 2,top + 11);
      break;
    }
  }
  for (const {x,y,angle} of visible) {
    g.save();
    g.translate(x,y);
    g.rotate(angle);
    g.strokeStyle = '#100821'; g.lineWidth = 4; g.stroke(head);
    g.fillStyle = color; g.fill(head);
    g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.stroke(head);
    g.beginPath(); g.arc(0,-13,3.5,0,Math.PI*2);
    g.fillStyle = '#1c1035'; g.fill();
    g.restore();
  }
  g.restore();
}
