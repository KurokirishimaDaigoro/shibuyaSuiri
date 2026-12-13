"""raw_*.parquet → data/shibuya.json（ゲーム用の軽量地図）"""
import json, math, random, os
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import Polygon, LineString, box
from shapely.ops import substring

LAT, LON = 35.6595, 139.7005
KX = math.cos(math.radians(LAT)) * 111320.0
KZ = 110540.0
R = 900.0
D = os.path.join(os.path.dirname(__file__), '..', 'data')
random.seed(7)

def P(lon, lat):
    return ((lon - LON) * KX, -(lat - LAT) * KZ)

clip = box(-R, -R, R, R)

# ---------------- 建物 ----------------
blds = []
for x in pq.read_table(f'{D}/raw_buildings.parquet').to_pylist():
    if not x['sources'] or x['sources'][0]['dataset'] != 'OpenStreetMap':
        continue
    g = wkb.loads(x['geometry'])
    polys = [g] if g.geom_type == 'Polygon' else list(getattr(g, 'geoms', []))
    for pg in polys:
        ring = [P(*c) for c in pg.exterior.coords]
        p = Polygon(ring)
        if not p.is_valid: p = p.buffer(0)
        if p.geom_type != 'Polygon': continue
        if not p.intersects(clip): continue
        a = p.area
        if a < 18: continue
        p = p.simplify(0.35, preserve_topology=True)
        if p.geom_type != 'Polygon' or p.area < 15: continue
        cx, cz = p.centroid.x, p.centroid.y
        dist = math.hypot(cx, cz)
        h = x['height']
        if not h and x['num_floors']:
            h = x['num_floors'] * 3.4
        cls = x['class']
        if not h:
            # 実データが無い建物：駅前・大通り沿いほど高く、面積が大きいほど高い
            base = 8 + 26 * math.exp(-dist / 380.0)
            scale = min(2.4, 0.55 + math.sqrt(a) / 18.0)
            h = base * scale * random.lognormvariate(0, 0.38)
            if cls in ('house',): h = 6 + random.random() * 3
            h = max(5.0, min(h, 120.0))
        mh = x['min_height'] or 0
        if cls == 'roof' and not mh: mh = 3.5
        if h - mh < 2.5: h = mh + 2.5
        ring = [(round(c[0], 1), round(c[1], 1)) for c in p.exterior.coords[:-1]]
        if Polygon(ring).exterior.is_ccw is False:
            ring = ring[::-1]
        blds.append({'h': round(h, 1), 'm': round(mh, 1), 'p': [v for c in ring for v in c], 'c': cls or ''})

print('buildings', len(blds), 'with real height', sum(1 for _ in blds))

# ---------------- 道路 ----------------
W = {'motorway': 13, 'trunk': 18, 'primary': 14, 'secondary': 11, 'tertiary': 8.5, 'residential': 5.5,
     'unclassified': 5.5, 'service': 4.0, 'living_street': 5, 'pedestrian': 6, 'footway': 2.6, 'steps': 2.6, 'path': 2.2, 'cycleway': 2.2}
nodes = {}; nlist = []
def node(key, xy):
    if key not in nodes:
        nodes[key] = len(nlist); nlist.append((round(xy[0], 1), round(xy[1], 1)))
    return nodes[key]

edges = []
for x in pq.read_table(f'{D}/raw_segments.parquet').to_pylist():
    if x['subtype'] != 'road': continue
    cls = x['class'] or 'unclassified'
    if cls not in W: continue
    flags = x['road_flags'] or []
    def frac(names):
        f = 0
        for r in flags:
            if any(n in r['values'] for n in names):
                bt = r['between'] or [0, 1]; f += bt[1] - bt[0]
        return f
    if frac(['is_tunnel', 'is_indoor', 'is_underground']) > 0.3: continue
    g = wkb.loads(x['geometry'])
    line = LineString([P(*c) for c in g.coords])
    if not line.intersects(clip.buffer(60)): continue
    name = (x['names'] or {}).get('primary') or ''
    elev = 1 if cls == 'motorway' else 0
    cons = sorted(x['connectors'] or [], key=lambda c: c['at'])
    if len(cons) < 2:
        cons = [{'connector_id': x['id'] + 'a', 'at': 0.0}, {'connector_id': x['id'] + 'b', 'at': 1.0}]
    L = line.length
    for a, b in zip(cons, cons[1:]):
        if b['at'] - a['at'] <= 1e-6: continue
        sub = substring(line, a['at'] * L, b['at'] * L)
        if sub.geom_type != 'LineString' or sub.length < 0.5: continue
        if not sub.intersects(clip.buffer(40)): continue
        sub = sub.simplify(0.4)
        pts = [(round(c[0], 1), round(c[1], 1)) for c in sub.coords]
        na = node(a['connector_id'], pts[0]); nb = node(b['connector_id'], pts[-1])
        edges.append({'a': na, 'b': nb, 'c': cls, 'w': W[cls], 'n': name, 'e': elev, 'p': [v for c in pts for v in c]})

print('edges', len(edges), 'nodes', len(nlist))
out = {'origin': [LAT, LON], 'R': R, 'buildings': blds, 'nodes': [v for c in nlist for v in c], 'edges': edges}
json.dump(out, open(f'{D}/shibuya.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('bytes', os.path.getsize(f'{D}/shibuya.json'))
