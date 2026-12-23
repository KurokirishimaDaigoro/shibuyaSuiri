// Draw in CSS pixels after projecting the tips through the HUD's pan/zoom.
// Keep the same purple on the map, mini-map, legend and clear control.
let head;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function drawMapPins(g, pins, player, R, k, color, size, labelBounds) {
  if (!pins.length) return;
  head ??= new Path2D('M0 0C-2 -3 -8 -8 -8 -13A8 8 0 1 1 8 -13C8 -8 2 -3 0 0Z');
  const ratio = g.canvas.width / size;
  const view = g.getTransform();
  const mapX = x => ((x + R) * k * view.a + view.e) / ratio;
  const mapY = z => ((z + R) * k * view.d + view.f) / ratio;
  g.save();
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.font = '700 12px "M PLUS 1p", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const visible = [];
  for (const p of pins) {
    const x = mapX(p.x), y = mapY(p.z);
    if (x < 0 || y < 0 || x > size || y > size) continue;
    const side = x < 11 ? 1 : x > size - 11 ? -1 : 0;
    const down = y < 24;
    const angle = side ? side * (down ? 3 : 1) * Math.PI / 4 : down ? Math.PI : 0;
    visible.push({p, x, y, angle, cx:x + 13 * Math.sin(angle), cy:y - 13 * Math.cos(angle)});
  }
  // Prefer a short, centred caption. Try both sides before stacking farther away.
  const tags = [];
  const radius = size * Math.sqrt(view.a) / 80;
  const markers = [player];
  if (player.target) markers.push(player.target);
  for (const m of player.marks || []) if (!m.local && !m.cells && !m.route) markers.push(m);
  for (const {p,cx,cy} of visible) {
    const text = 'ピン' + p.n + '  ' + Math.round(Math.hypot(p.x-player.x, p.z-player.z)) + 'm';
    const width = Math.ceil(g.measureText(text).width) + 14;
    const left = clamp(cx - width / 2, 4, size - width - 4);
    const positions = [[left,cy-34], [left,cy+16], [cx+13,cy-10], [cx-width-13,cy-10]];
    for (const offset of [24,48,72]) positions.push([left,cy-34-offset], [left,cy+16+offset]);
    let fallback, clearOfMarkers;
    for (const [x,y] of positions) {
      if (x < 4 || x + width > size - 4 || y < 4 || y + 21 > size - 4) continue;
      const covers = (px,py,r) => px > x-r && px < x+width+r && py > y-r && py < y+21+r;
      if (visible.some(q => covers(q.cx,q.cy,10) || covers(q.x,q.y,2))) continue;
      if (tags.some(t => t.x < x+width+2 && t.x+t.width > x-2 && Math.abs(y-t.y)<23)) continue;
      const tag = {x,y,width,text};
      fallback ??= tag;
      if (markers.some(m => covers(mapX(m.x),mapY(m.z),radius))) continue;
      clearOfMarkers ??= tag;
      if (labelBounds.some(b => b.left<x+width && b.right>x && b.top<y+21 && b.bottom>y)) continue;
      clearOfMarkers = tag;
      break;
    }
    if (fallback) tags.push(clearOfMarkers ?? fallback);
  }
  for (const {x,y,width,text} of tags) {
    g.beginPath();
    g.roundRect(x,y,width,21,6);
    g.fillStyle = '#130f25f5'; g.fill();
    g.lineWidth = 1; g.strokeStyle = '#ac87dd'; g.stroke();
    g.fillStyle = '#fff';
    g.fillText(text,x + width / 2,y + 11);
  }
  g.font = 'bold 11px sans-serif';
  for (const {x,y,angle,p,cx,cy} of visible) {
    g.save();
    g.translate(x,y);
    g.rotate(angle);
    g.strokeStyle = '#100821'; g.lineWidth = 4; g.stroke(head);
    g.fillStyle = color; g.fill(head);
    g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.stroke(head);
    g.restore();
    // Numbers stay upright even when the tip points towards a corner.
    g.fillStyle = '#160926';
    g.fillText(String(p.n),cx,cy+0.5,12);
  }
  g.restore();
}

// The context is centred on the player, rotated with the camera and scaled by 1/zoom.
// Keep the tip on the destination ray. At the rim the head faces inwards, leaving
// room for the north indicator. Numbers stay upright in screen space.
export function drawMiniPins(g, pins, st, k, zoom, size, color, pinScale = 1) {
  if (!pins.length) return;
  // Work in icon units so larger mobile pins retain their world-space anchors.
  const limit = (size / 2 - 24) / pinScale;
  zoom *= pinScale;
  const scale = k / zoom;
  g.save();
  g.scale(zoom, zoom);
  const heads = [];
  g.font = 'bold 18px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  for (const p of pins) {
    const x = (p.x - st.x) * scale, y = (p.z - st.z) * scale;
    const d = Math.hypot(x, y);
    // Swing the head away from the player on approach, without a one-frame flip.
    const angle = Math.atan2(-x, y) + Math.PI * clamp((100 - d) / 68, 0, 1);
    let tx = x, ty = y;
    if (d > limit) {
      // Off-map destinations on the same bearing share a ray. Stack them
      // inwards, keeping the direction and all on-map coordinates intact.
      const ux = x / d, uy = y / d;
      let distance = limit - 18;
      for (const head of heads) {
        const lateral = ux * head.y - uy * head.x;
        if (Math.abs(lateral) >= 32) continue;
        const along = ux * head.x + uy * head.y;
        const clearance = Math.sqrt(32 * 32 - lateral * lateral);
        if (Math.abs(distance - along) < clearance) distance = along - clearance;
      }
      tx = ux * (distance + 18);
      ty = uy * (distance + 18);
    }
    heads.push({x:tx + 18 * Math.sin(angle), y:ty - 18 * Math.cos(angle)});
    g.save();
    g.translate(tx, ty);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(-10, -10);
    g.arc(0, -18, 13, Math.PI*.79, Math.PI*.21);
    g.closePath();
    g.strokeStyle = '#100821';
    g.lineWidth = 5;
    g.stroke();
    g.fillStyle = color;
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    g.stroke();
    g.translate(0, -18);
    g.rotate(-angle - st.camYaw);
    g.fillStyle = '#160926';
    g.fillText(String(p.n), 0, 1, 19);
    g.restore();
  }
  g.restore();
}
