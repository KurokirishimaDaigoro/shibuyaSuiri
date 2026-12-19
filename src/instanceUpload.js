// 描画前の複数更新で未転送のデータを落とさず、転送範囲を一つに保つ。
export function uploadSlots(attribute, first, last) {
  const start = first * attribute.itemSize;
  const end = (last + 1) * attribute.itemSize;
  const pending = attribute.updateRanges[0];
  if (pending) {
    const limit = Math.max(end, pending.start + pending.count);
    pending.start = Math.min(start, pending.start);
    pending.count = limit - pending.start;
  } else {
    attribute.addUpdateRange(start, end - start);
  }
  attribute.needsUpdate = true;
}

// Three.js の初回 bufferData は部分更新範囲を消さない。
export function clearUploadedSlots() {
  this.clearUpdateRanges();
}
