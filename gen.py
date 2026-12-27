# Builds the persistent city: registry.json, map.json and one JSON file per chunk.
# Run from the project folder after changing the layout: python3 gen.py
import json, random
random.seed(718)
S, N = 128, 8
kit = {f"b{k['id']}": k['size'] for k in json.load(open('kit.json'))}   # [w, h, d] in metres

reg = {n: {"url": "assets/kit.glb", "node": n, "size": s, "solid": 1} for n, s in kit.items()}
reg["apartments"] = {"url": "assets/house.glb", "height": 20, "size": [23.3, 20, 26.1], "far": "assets/apartments_far.webp", "solid": 1}
reg["tower"] = {"url": "assets/residential.glb", "height": 80, "size": [42.3, 80, 44], "far": "assets/tower_far.webp", "solid": 1}
reg["roundtower"] = {"type": "round", "map": "assets/brutalist.webp", "size": [42.6, 63.1, 42.6], "solid": 1, "round": 1}
reg["warehouse"] = {"type": "warehouse", "size": [45, 11, 27], "solid": 1}
reg["tank"] = {"type": "tank", "size": [10, 14, 10], "solid": 1, "round": 1}
reg["chimney"] = {"type": "chimney", "size": [6, 55, 6], "solid": 1, "round": 1}
reg["monument"] = {"type": "monument", "size": [14, 60, 14], "solid": 1}

TOWERS = ['b0', 'b1', 'b3', 'b4', 'b6', 'b7', 'b10', 'b11', 'b12', 'b14', 'b18', 'b19', 'b22', 'b25', 'tower']
SHOPS = ['b16', 'b17', 'b28', 'b33', 'b34', 'b37', 'b39', 'b41']
WIDE = ['b36', 'b38']
TINT = {'downtown': ['#ffffff', '#dfe9ff', '#fff1e2'], 'commercial': ['#ffffff', '#ffe2cf', '#e2f3e6', '#fff3c4'],
        'residential': ['#ffffff', '#ffd9c4', '#d3e2f7', '#dbeed2', '#f7e6ac'], 'industrial': ['#c5ced4', '#d0ad93', '#aebcae'], 'park': ['#ffffff']}
# Your own buildings: put the .glb in city/assets (city/assets in the deploy folder), add a line, run this file.
# id: (file, width, height, depth in metres, TOWERS or SHOPS)
# e.g. EXTRA = {'hotel': ('hotel.glb', 24, 60, 18, TOWERS)}
EXTRA = {}
for n, (f, w, h, d, group) in EXTRA.items():
    reg[n] = {"url": "assets/" + f, "height": h, "size": [w, h, d], "solid": 1}
    group.append(n)
json.dump(reg, open('city/registry.json', 'w'), indent=1)

PARKS = [(2, 4), (2, 5), (4, 3)]
LANDMARK = (4, 4)

def district(i, j):
    if (i, j) in PARKS: return 'park'
    if i >= 6: return 'industrial' if j >= 5 else 'commercial'
    if 3 <= i <= 5 and 2 <= j <= 5: return 'downtown'
    if i == 5 and j >= 6: return 'industrial'
    return 'residential'

LO, HI, GAP = 20, 122, 3          # buildings stand between these lines of the block, at least GAP apart
HEAVY = ('b0', 'b14')             # detailed models: at most one per block
GREEN = ['#ffffff', '#e6ffd6', '#d4ecc0', '#fff6d0']

districts, skyline = {}, []
for i in range(N):
    for j in range(N):
        d = district(i, j); items = []; placed = []
        def add(name, x, z, r=0, s=1, tint=None):
            items.append([name, round(x, 1), round(z, 1), r, round(s, 2)] + ([tint] if tint else []))
        def build(name, x, z, r=None, s=None):
            add(name, x, z, random.choice([0, 90, 180, 270]) if r is None else r,
                s or random.uniform(.94, 1.06), random.choice(TINT[d]))
        def clear(x, z, m):
            return all(x < a - m or x > c + m or z < b - m or z > e + m for a, b, c, e in placed)
        def fits(x0, z0, x1, z1):
            return x0 >= LO - .01 and z0 >= LO - .01 and x1 <= HI + .01 and z1 <= HI + .01 and all(
                x0 >= c + GAP or x1 <= a - GAP or z0 >= e + GAP or z1 <= b - GAP for a, b, c, e in placed)
        def put(names, side, t, most=2):
            """Try to stand one of `names` against a side of the block, starting `t` metres along it."""
            used = [it[0] for it in items]
            for n in random.sample(names, len(names)):
                if used.count(n) >= (9 if n in ('apartments', 'warehouse') else most): continue
                if n in HEAVY and any(u in HEAVY for u in used): continue
                for r in random.sample([0, 90, 180, 270], 4):
                    s = random.uniform(.94, 1.04); w, _, dp = reg[n]['size']
                    if r % 180: w, dp = dp, w
                    w, dp = w * s, dp * s
                    if side == 0: x0, z0 = t, LO
                    elif side == 1: x0, z0 = HI - w, t
                    elif side == 2: x0, z0 = HI - t - w, HI - dp
                    else: x0, z0 = LO, HI - t - dp
                    if fits(x0, z0, x0 + w, z0 + dp):
                        placed.append((x0, z0, x0 + w, z0 + dp)); build(n, x0 + w / 2, z0 + dp / 2, r, s); return True
            return False
        def perimeter(corners, sides, most=2):
            for side in range(4): put(corners, side, LO, most)      # one on every corner first
            for side in range(4):                                   # then fill the gaps along each street
                for t in range(LO, HI - 12, 2): put(sides, side, t, most)
        def bush(x, z, s=None, m=.9):
            if clear(x, z, m): add('bush', x, z, random.randrange(360), s or random.uniform(.8, 1.3), random.choice(GREEN))
        def greenery(trees, bushes, lo=24, hi=118):
            for kind, count in (('tree', trees), ('bush', bushes)):
                done = 0
                for _ in range(count * 12):
                    if done == count: break
                    x, z = random.uniform(lo, hi), random.uniform(lo, hi)
                    if clear(x, z, 4 if kind == 'tree' else 1.2):
                        if kind == 'tree': add('tree', x, z, random.randrange(360), random.uniform(.6, .95))
                        else: bush(x, z)
                        done += 1

        if (i, j) == LANDMARK:
            add('b4', 71, 71, 0, 1.3, '#ffffff'); placed.append((53, 53, 89, 89))
            for side in range(4): put(['b25', 'b22', 'b18', 'b19'], side, LO, 1)
            greenery(10, 24, 30, 112)
        elif d == 'downtown':
            perimeter(TOWERS, TOWERS + SHOPS, 1)
            greenery(5, 14, 40, 102)
        elif d == 'commercial':
            if random.random() < .3:
                for n, side in zip(random.sample(WIDE, 2), (0, 2)): put([n], side, 43)
                perimeter(['b17', 'b28', 'b41', 'b25', 'b35'], ['b17', 'b28', 'b35', 'b25', 'b22', 'b11'], 2)
            else:
                perimeter(SHOPS, SHOPS + ['b35', 'b22', 'b25', 'b18'], 2)
            greenery(5, 14, 36, 106)
        elif d == 'residential':
            v = random.random()
            if v > .65: put(['roundtower' if v < .83 else 'b37'], random.randrange(4), LO)
            perimeter(['apartments'], ['apartments', 'apartments', 'b35', 'b17'], 2)
            greenery(10, 18, 30, 112)
        elif d == 'industrial':
            if (i, j) in ((7, 6), (6, 7)):
                for n, x, z in (('b29', 42, 42), ('b30', 96, 42), ('b40', 45, 100), ('b35', 98, 100), ('chimney', 112, 72), ('b29', 40, 71)):
                    build(n, x, z, 0, 1); w, _, dp = reg[n]['size']; placed.append((x - w / 2, z - dp / 2, x + w / 2, z + dp / 2))
                put(['b35', 'b30'], 0, 56); put(['b35'], 2, 56)
            else:
                for z in (34, 71, 108):
                    build('warehouse', 43, z, 0, 1); placed.append((20, z - 13.5, 66, z + 13.5))
                for x in (90, 108):
                    for z in (28, 46, 64):
                        add('tank', x, z, 0, random.uniform(.8, 1.15), random.choice(TINT[d])); placed.append((x - 6, z - 6, x + 6, z + 6))
                if (i + j) % 3 == 0: add('chimney', 115, 79, 0, 1); placed.append((112, 76, 118, 82))
                put(['b35', 'b30', 'b17'], 2, LO); put(['b35', 'b30', 'b17'], 1, 82)
            greenery(2, 10)
        else:
            if (i, j) == (4, 3): add('monument', 71, 71, 0, 1); placed.append((64, 64, 78, 78))
            placed += [(66, 20, 76, 122), (20, 66, 122, 76)]                      # keep the paths open
            if (i, j) != (4, 3): placed.append((29, 85, 59, 107))                 # pond
            greenery(30, 40, 22, 120)
            for z in (30, 48, 92, 110):
                add('bench', 66, z, 90); add('lamp', 76, z, 0)
            for v in range(26, 62, 7):                                           # hedges beside the paths
                for x, z in ((66.5, v), (75.5, 142 - v), (v, 75.5), (142 - v, 66.5)):
                    add('bush', x, z, random.randrange(360), .8, '#d4ecc0')

        # street furniture along all four sidewalks
        for v in (30, 59, 88, 117):
            add('lamp', 15.2, v, 0); add('lamp', 126.8, v, 180); add('lamp', v, 15.2, 270); add('lamp', v, 126.8, 90)
        # one signal pole per corner, only where four roads meet (the city limits are not signalled)
        for x, z, r, axis, di, dj in ((15.4, 15.4, 270, 0, 0, 0), (126.6, 15.4, 180, 1, 1, 0),
                                      (15.4, 126.6, 0, 1, 0, 1), (126.6, 126.6, 90, 0, 1, 1)):
            if 0 < i + di < N and 0 < j + dj < N: add(f'signal{axis}', x, z, r)
        add('sign:' + d.upper(), 17.3, 21, 90)
        add(f'sign:{["1ST","2ND","3RD","4TH","5TH","6TH","7TH","8TH"][i]} AVE / {"ABCDEFGH"[j]} ST', 21, 16.8, 0)
        if d != 'park':
            for v in (45, 103):
                add('bench', v, 16.8, 0); add('bin', v + 3, 16.8)
            add('hydrant', 16.6, 74); add('hydrant', 125.4, 44)
        if d in ('downtown', 'commercial'):
            add('busstop', 72, 16.6, 0)
            for v in (36, 58, 84, 108):
                add('tree', 18.6, v, v, .48); add('tree', 123.4, v, v, .48)
            for v in (26, 47, 71, 96, 116):                       # planters
                for x, z in ((18.7, v), (123.3, v), (v, 123.3)): add('bush', x, z, random.randrange(360), .62, random.choice(GREEN))
        elif d == 'residential':
            for v in range(24, 122, 11):                          # front hedges
                for x, z in ((18.6, v), (123.4, v), (v, 123.4)): add('bush', x, z, random.randrange(360), .7, random.choice(GREEN))

        districts[f'{i}_{j}'] = d
        for it in items:
            if reg.get(it[0], {}).get('solid') and it[0] not in ('tank',):
                skyline.append([i, j] + it)
        roads = ['w', 's'] + (['e'] if i == N - 1 else []) + (['n'] if j == N - 1 else [])
        json.dump({"district": d, "roads": roads, "items": items},
                  open(f'city/chunks/{i}_{j}.json', 'w'), separators=(',', ':'))

json.dump({"origin": [4900, -512], "y": 188, "chunk": S, "size": N, "loadRadius": 340, "unloadRadius": 460,
           # each road leaves mountain-road sample "from" at a right angle and ends on the city street at "z"
           "connectors": [{"from": 0, "z": -249, "h": [140, 170]}, {"from": 102, "z": 391, "h": [80, 100]}],
           "districts": districts, "skyline": skyline},
          open('city/map.json', 'w'), separators=(',', ':'))
print(len(skyline), 'buildings')
