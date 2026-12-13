"""渋谷駅周辺のOSM由来データを Overture Maps (AWS Open Data) から取得し data/raw_*.parquet に保存する。
実行: AWS_CA_BUNDLE=... python3 tools/fetch_data.py
"""
import sys, os, concurrent.futures as cf
import s3fs, pyarrow.parquet as pq, pyarrow as pa

REL = 'overturemaps-us-west-2/release/2026-11-18.0'
LAT, LON = 35.6595, 139.7005
DLAT, DLON = 0.0090, 0.0110  # 約±1000m / ±1000m
BB = (LON - DLON, LAT - DLAT, LON + DLON, LAT + DLAT)
OUT = os.path.join(os.path.dirname(__file__), '..', 'data')
fs = s3fs.S3FileSystem(anon=True, client_kwargs={'region_name': 'us-west-2'})

def hits(meta, i):
    rg = meta.row_group(i); st = {}
    for c in range(rg.num_columns):
        col = rg.column(c); p = col.path_in_schema
        if p in ('bbox.xmin', 'bbox.xmax', 'bbox.ymin', 'bbox.ymax') and col.statistics and col.statistics.has_min_max:
            st[p] = (col.statistics.min, col.statistics.max)
    if len(st) < 4: return True
    return not (st['bbox.xmax'][1] < BB[0] or st['bbox.xmin'][0] > BB[2] or st['bbox.ymax'][1] < BB[1] or st['bbox.ymin'][0] > BB[3])

def scan(path, cols):
    with fs.open(path, 'rb', block_size=2**20) as f:
        pf = pq.ParquetFile(f)
        rgs = [i for i in range(pf.metadata.num_row_groups) if hits(pf.metadata, i)]
        if not rgs: return None
        t = pf.read_row_groups(rgs, columns=cols)
    b = t.column('bbox').combine_chunks()
    xmin = b.field('xmin').to_numpy(); xmax = b.field('xmax').to_numpy(); ymin = b.field('ymin').to_numpy(); ymax = b.field('ymax').to_numpy()
    m = (xmax >= BB[0]) & (xmin <= BB[2]) & (ymax >= BB[1]) & (ymin <= BB[3])
    return t.filter(pa.array(m))

def theme(t, cols, name):
    files = [p for p in fs.ls(f'{REL}/theme={t}') if p.endswith('.parquet')]
    out = []
    with cf.ThreadPoolExecutor(24) as ex:
        for i, r in enumerate(ex.map(lambda p: scan(p, cols), files)):
            if r is not None and r.num_rows: out.append(r); print(name, 'part', i, r.num_rows, flush=True)
    tab = pa.concat_tables(out)
    pq.write_table(tab, f'{OUT}/raw_{name}.parquet'); print(name, tab.num_rows)

if 'b' in sys.argv[1:] or len(sys.argv) == 1:
    theme('buildings/type=building', ['id', 'geometry', 'bbox', 'height', 'num_floors', 'min_height', 'class', 'names', 'sources'], 'buildings')
if 's' in sys.argv[1:] or len(sys.argv) == 1:
    theme('transportation/type=segment', ['id', 'geometry', 'bbox', 'subtype', 'class', 'names', 'sources', 'connectors', 'road_flags'], 'segments')
