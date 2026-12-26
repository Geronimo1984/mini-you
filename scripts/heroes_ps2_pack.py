"""Ужать героев из scripts/heroes_ps2.js: повторы точек склеить, числа покороче, картинки — с палитрой.
python3 scripts/heroes_ps2_pack.py <папка с <id>.glb и <id>_t.jpg> → public/models/rocketbox/<id>/ps2.glb, thumb.jpg, files.json"""
import io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'public/models/rocketbox'
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def pack(src):
    b = src.read_bytes()
    n = struct.unpack('<I', b[12:16])[0]
    g, bin_ = json.loads(b[20:20 + n]), b[28 + n:]

    def read(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; t = np.dtype(CT[a['componentType']]); c = NC[a['type']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        assert v.get('byteStride', t.itemsize * c) == t.itemsize * c
        return np.frombuffer(bin_, t, a['count'] * c, o).reshape(-1, c)

    out, views, accs = bytearray(), [], []

    def view(data, target=None):
        while len(out) % 4: out.append(0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data), **({'target': target} if target else {})})
        out.extend(data)
        return len(views) - 1

    def acc(arr, kind, norm=False, target=34962, box=False):
        ct = next(k for k, t in CT.items() if np.dtype(t) == arr.dtype)
        pad = arr
        if target == 34962 and arr.itemsize * arr.shape[1] % 4:  # точка — кратно 4 байтам
            w = 4 // arr.itemsize - arr.shape[1] % (4 // arr.itemsize)
            pad = np.hstack([arr, np.zeros((len(arr), w), arr.dtype)])
        i = view(pad.tobytes(), target)
        if pad is not arr: views[i]['byteStride'] = pad.itemsize * pad.shape[1]
        a = {'bufferView': i, 'componentType': ct, 'count': len(arr), 'type': kind}
        if norm: a['normalized'] = True
        if box: a['min'], a['max'] = arr.min(0).tolist(), arr.max(0).tolist()
        accs.append(a)
        return len(accs) - 1

    for m in g['meshes']:
        for p in m['primitives']:
            at = {k: read(i) for k, i in p['attributes'].items()}
            w = at['WEIGHTS_0'].astype(np.float64); w = w / w.sum(1, keepdims=True)
            q = np.floor(w * 255).astype(int); q[np.arange(len(q)), w.argmax(1)] += 255 - q.sum(1)
            assert at['JOINTS_0'].max() < 256
            cols = {
                'POSITION': (at['POSITION'].astype(np.float32), 'VEC3', False),
                'NORMAL': (np.round(at['NORMAL'] * 127).astype(np.int8), 'VEC3', True),
                'TEXCOORD_0': (at['TEXCOORD_0'].astype(np.float32), 'VEC2', False),
                'COLOR_0': (np.round(np.clip(at['COLOR_0'][:, :3], 0, 1) * 255).astype(np.uint8), 'VEC3', True),
                'JOINTS_0': (np.where(q > 0, at['JOINTS_0'], 0).astype(np.uint8), 'VEC4', False),
                'WEIGHTS_0': (q.astype(np.uint8), 'VEC4', True),
            }
            raw = np.hstack([np.ascontiguousarray(c[0]).view(np.uint8).reshape(len(c[0]), -1) for c in cols.values()])
            _, first, inv = np.unique(raw, axis=0, return_index=True, return_inverse=True)
            idx = inv.reshape(-1)[read(p['indices']).reshape(-1)]
            p['attributes'] = {k: acc(c[0][first], c[1], c[2], box=k == 'POSITION') for k, c in cols.items()}
            p['indices'] = acc(idx.astype(np.uint16 if len(first) < 65536 else np.uint32).reshape(-1, 1), 'SCALAR', target=34963)
    for s in g['skins']: s['inverseBindMatrices'] = acc(read(s['inverseBindMatrices']).copy(), 'MAT4', target=None)
    for im in g['images']:
        v = g['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0)
        pic = Image.open(io.BytesIO(bin_[o:o + v['byteLength']])).convert('RGBA')
        flat = pic.getchannel('A').getextrema()[0] == 255
        pal = pic.convert('RGB').quantize(256, dither=0) if flat else pic.quantize(256, method=Image.Quantize.FASTOCTREE, dither=0)
        f = io.BytesIO(); pal.save(f, 'PNG', optimize=True)
        im.update(bufferView=view(f.getvalue()), mimeType='image/png')
    g.update(bufferViews=views, accessors=accs, buffers=[{'byteLength': len(out)}])
    for k in ('extensionsUsed', 'extensionsRequired'): g[k] = sorted({*g.get(k, []), 'KHR_mesh_quantization'})
    j = json.dumps(g, ensure_ascii=False, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4); out.extend(b'\0' * (-len(out) % 4))
    return struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(out)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(out), b'BIN\0') + bytes(out)


if __name__ == '__main__':
    src, files = Path(sys.argv[1]), json.loads((OUT / 'files.json').read_text())
    for id in files:
        data = pack(src / f'{id}.glb')
        old = sum((OUT / id / f).stat().st_size for f in json.loads((OUT.parent.parent.parent / 'docs/heroes_before_ps2/files.json').read_text())[id])
        (OUT / id / 'ps2.glb').write_bytes(data)
        (OUT / id / 'thumb.jpg').write_bytes((src / f'{id}_t.jpg').read_bytes())
        files[id] = ['ps2.glb']
        print(id, f'{old // 1024}К → {len(data) // 1024}К')
    (OUT / 'files.json').write_text(json.dumps(files, separators=(',', ':')))
