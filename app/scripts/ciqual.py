"""Convert the ANSES-CIQUAL XML tables into app/public/ciqual.json (stdlib only).

Usage: python3 scripts/ciqual.py <dir with alim_*.xml, alim_grp_*.xml, compo_*.xml> [version]

Source: https://ciqual.anses.fr/ (download page) - Licence Ouverte / Etalab 2.0, credit "ANSES-CIQUAL".

Output (compact, values per 100 g):
  {source, licence, keys: [nutrient keys], groups: {code: name},
   foods: [[code, nameEn, nameFr, subgroupCode, values]]}
where values[i] belongs to keys[i] and is "" (not given), "text" (Δ from the digits) or ["text", delta].
"""
import glob
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'es'))
from merge import merge  # noqa: E402

# CIQUAL const_code -> app nutrient key (src/nutrients.js). Units already match.
CONST = {
    328: 'energy',  # kcal, EU Regulation 1169/2011
    25000: 'proteins',
    40000: 'fat',
    40302: 'saturatedFat',
    40303: 'monounsaturatedFat',
    40304: 'polyunsaturatedFat',
    75100: 'cholesterol',
    31000: 'carbohydrates',
    32000: 'sugars',
    34100: 'fibers',
    10110: 'sodium',
    10004: 'salt',
    10190: 'potassium',
    10170: 'chloride',
    10200: 'calcium',
    10150: 'phosphorus',
    10120: 'magnesium',
    10260: 'iron',
    10300: 'zinc',
    10290: 'copper',
    10251: 'manganese',
    10340: 'selenium',
    10530: 'iodine',
    51104: 'vitaminA',  # retinol activity equivalent
    56100: 'vitaminB1',
    56200: 'vitaminB2',
    56310: 'vitaminB3',
    56400: 'vitaminB5',
    56500: 'vitaminB6',
    56700: 'vitaminB9',
    56600: 'vitaminB12',
    55100: 'vitaminC',
    52100: 'vitaminD',
    71010: 'vitaminE',  # alpha-tocopherol, as USDA's (53100 'Vitamin E' is the fallback below)
    54101: 'vitaminK',  # K1 (K2 is rarely given)
    60000: 'alcohol',
    400: 'water',
}
# A key's constituents when a food lacks the one in CONST: each option is a list of const_codes, summed, used only
# when all of them are given; the first such option wins.
FALLBACK = {
    'vitaminE': [[53100]],  # 'Vitamin E': no food has both it and alpha-tocopherol
    'vitaminB9': [[56704, 56708]],  # intrinsic folate + folic acid (enrichment) = total folates
    'vitaminD': [[52300, 52200], [52300]],  # D3 + D2; D3 alone (no food without a total has D2)
}
# Omega-3 (docs/execution/2026-12-09-omega3-mg-epa-dha.md): CIQUAL has no total, only its main parts, in g. The app's
# are in mg: 'omega3Mg' = ALA + EPA + DHA, 'epaDha' = EPA + DHA (omega3_cells).
ALA, EPA, DHA, PUFA = 41833, 42053, 42263, 40304
KEYS = list(dict.fromkeys([*CONST.values(), 'omega3Mg', 'epaDha']))
CODES = set(CONST) | {c for options in FALLBACK.values() for o in options for c in o} | {ALA, EPA, DHA}
# Land plants and the drinks made from them have no EPA or DHA (those come from marine algae, up the food chain): a
# "< x" there is the lab's limit, not a trace, and the few values found (cashews 0.032 g of DHA) are noise. So their
# EPA and DHA are 0 whatever the table says. Seaweed is in group 10 (1007), not here, and keeps its values.
NO_EPA_DHA = ('02', '0601', '060201', '060202', '060203', '060205', '060301', '060302', '060303')
# Elsewhere an EPA or DHA "< x" isn't x/2: where CIQUAL and USDA measured both under 0.01 g, EPA + DHA averaged 1.3 mg
# (median 0): cereal products 0.4, dairy 1.1, confectionery 0.9; mixed dishes 4.5, meat, egg and fish 2.4 (USDA:
# baked goods 1.9, fast food 3.8, poultry 6.9). So each is that share of its limit (1 mg for "< 0,01"; 2.5 in dishes
# and meat), still anywhere from 0 to the limit (docs/execution/2026-12-09-epa-dha-below-limit.md).
BELOW_LIMIT_SHARE = {'01': 0.25, '04': 0.25}  # CIQUAL group -> share; the rest 0.1
BELOW_LIMIT_DEFAULT = 0.1
# CIQUAL has no caffeine, so its caffeinated drinks would count 0 mg: left out, USDA's have it
# (docs/execution/2026-11-08-ciqual-no-caffeinated-drinks.md). Decaffeinated and caffeine-free ones stay.
EXCLUDE = {
    # coffee
    18003, 18004, 18005, 18071, 18073, 18151, 18160, 18163, 19116, 19117, 18150, 18153, 18162,
    # tea, tea soft drinks, kombucha
    18020, 18154, 18155, 18076, 18015, 18062, 18064, 18065, 18075, 18025,
    # cola, energy drinks
    18018, 18037, 18060, 18063, 18324, 18352, 18353, 18354,
    # cocoa and chocolate drinks
    18100, 18101, 18102, 18104, 18106, 18167, 18168, 19118, 19119,
}


def rows(path, tag):
    for el in ET.parse(path).getroot().iter(tag):
        yield {c.tag: (c.text or '').strip() for c in el}


def num(s):
    return s.replace(',', '.').strip()


def round_sig(x, digits=3):
    return float(f'{x:.{digits}g}')


def cell(teneur, lo, hi, trace_delta):
    """CIQUAL content -> "text" or ["text", delta], or None when not given."""
    t = teneur.strip()
    if t in ('', '-'):
        return None
    zero = ['0', trace_delta or 0]
    if t == 'traces':  # present below the quantification limit: 0 ± about that limit
        return zero
    m = re.fullmatch(r'<\s*([\d,.]+)', t)
    if m:  # below the limit of quantification: midpoint, ± half the limit
        half = round_sig(float(num(m[1])) / 2)
        return [f'{half:g}', half]
    text = num(t)
    try:
        v = float(text)
    except ValueError:
        return None
    if v == 0:  # a table zero is "none found", not "0 ± 1" as the digits rule would give
        return zero
    try:  # the min-max range of the sources, when given, is a better Δ than the digits
        delta = max(v - float(num(lo)), float(num(hi)) - v)
        if delta > 0:
            return [text, round_sig(delta)]
    except ValueError:
        pass
    return text


def parts(v):
    """A cell ("text" or ["text", delta]) -> (value, delta, decimals); a plain text's Δ is from its digits."""
    text, delta = (v, None) if isinstance(v, str) else v
    decimals = len(text.split('.')[1]) if '.' in text else 0
    return float(text), (10 ** -decimals if delta is None else delta), decimals


def total(cells):
    """Sum of cells, errors added (worst case, like calc.js), as ["text", delta]."""
    ps = [parts(c) for c in cells]
    decimals = max(d for _, _, d in ps)
    return [f'{sum(v for v, _, _ in ps):.{decimals}f}', round_sig(sum(d for _, d, _ in ps))]


def interval(c):
    """A cell -> [lo, hi]: its value ± its Δ, never below 0 ("< x" is [0, x])."""
    v, d, _ = parts(c)
    return [max(v - d, 0), v + d]


def mg(x, decimals=None):
    """Grams -> mg as text: `decimals` as the g text had less 3, or 3 significant digits."""
    x *= 1000
    if decimals is None:
        x = round_sig(x)
        decimals = max(0, 2 - int(f'{abs(x):e}'.split('e')[1])) if x else 0
    return f'{x:.{max(decimals, 0)}f}'


def n3_sum(cells, cap):
    """Sum of g cells, as an mg cell ["text", delta]: their values and Δs added (worst case, as calc.js), unless that
    reaches past `cap` (the most the food can hold, as [lo, hi]): then the middle of what's left, ± half of it."""
    ps = [parts(c) for c in cells]
    lo = sum(interval(c)[0] for c in cells)
    hi = sum(interval(c)[1] for c in cells)
    if cap is not None and hi > cap[1]:  # the parts' sum, kept within what's left, ± as far as its ends
        hi = cap[1]
        lo = min(lo, hi)
        v = min(max(sum(v for v, _, _ in ps), lo), hi)
        return [mg(v), round_sig(max(v - lo, hi - v) * 1000)]
    decimals = max(d for _, _, d in ps) - 3
    return [mg(sum(v for v, _, _ in ps), decimals), round_sig(sum(d for _, d, _ in ps) * 1000)]


def omega3_cells(cells, plant, below, group):
    """{'omega3Mg': cell, 'epaDha': cell} from a food's CIQUAL cells (g): a part above its whole can't be, so the
    total is capped at the polyunsaturated fat's high end and EPA + DHA at the total's (n3_sum). `below`: the limits
    of its EPA and DHA given as "< x" ({const_code: x}), filled in as BELOW_LIMIT_SHARE says."""
    if plant:
        cells = {**cells, EPA: ['0', 0], DHA: ['0', 0]}
    else:
        share = BELOW_LIMIT_SHARE.get(group, BELOW_LIMIT_DEFAULT)
        cells = {**cells, **{c: [f'{round_sig(x * share):g}', round_sig(x * (1 - share))] for c, x in below.items()}}
    out = {}
    pufa = interval(cells[PUFA]) if PUFA in cells else None
    if all(c in cells for c in (ALA, EPA, DHA)):
        out['omega3Mg'] = n3_sum([cells[ALA], cells[EPA], cells[DHA]], pufa)
    if EPA in cells and DHA in cells:
        cap = [x / 1000 for x in interval(out['omega3Mg'])] if 'omega3Mg' in out else pufa
        out['epaDha'] = n3_sum([cells[EPA], cells[DHA]], cap)
    return out


def main(src, version):
    one = lambda pat: glob.glob(os.path.join(src, pat))[0]
    groups = {}
    for g in rows(one('alim_grp_*.xml'), 'ALIM_GRP'):
        groups[g['alim_ssgrp_code']] = g['alim_ssgrp_nom_eng'] if g['alim_ssgrp_code'] != '000000' else g['alim_grp_nom_eng']
    foods = {}
    plants = set()  # NO_EPA_DHA
    groups_of = {}  # alim_code -> CIQUAL group (BELOW_LIMIT_SHARE)
    alim = next(p for p in glob.glob(os.path.join(src, 'alim_*.xml')) if 'alim_grp' not in p)
    for a in rows(alim, 'ALIM'):
        if int(a['alim_code']) in EXCLUDE:
            continue
        foods[a['alim_code']] = [int(a['alim_code']), a['alim_nom_eng'], a['alim_nom_fr'], a['alim_ssgrp_code'], [''] * len(KEYS)]
        groups_of[a['alim_code']] = a['alim_grp_code']
        if any(a[k].startswith(NO_EPA_DHA) for k in ('alim_grp_code', 'alim_ssgrp_code', 'alim_ssssgrp_code') if a.get(k)):
            plants.add(a['alim_code'])
    compo = [c for c in rows(one('compo_*.xml'), 'COMPO') if int(c['const_code']) in CODES and c['alim_code'] in foods]
    # Most common "< x" limit per constituent: the Δ for "traces" and zeros (half of it, like "< x" itself).
    seen = {}
    for c in compo:
        m = re.fullmatch(r'<\s*([\d,.]+)', c['teneur'].strip())
        if m:
            seen.setdefault(int(c['const_code']), Counter())[float(num(m[1]))] += 1
    limits = {k: n.most_common(1)[0][0] for k, n in seen.items()}
    given = {}  # alim_code -> {const_code: cell}
    below = {}  # alim_code -> {EPA or DHA: x of its "< x"}
    for c in compo:
        code = int(c['const_code'])
        m = re.fullmatch(r'<\s*([\d,.]+)', c['teneur'].strip())
        if m and code in (EPA, DHA):
            below.setdefault(c['alim_code'], {})[code] = float(num(m[1]))
        v = cell(c['teneur'], c.get('min', ''), c.get('max', ''), round_sig(limits[code] / 2) if code in limits else None)
        if v is not None:
            given.setdefault(c['alim_code'], {})[code] = v
    for alim, cells in given.items():
        values = foods[alim][4]
        for code, key in CONST.items():
            if code in cells:
                values[KEYS.index(key)] = cells[code]
        for key, options in FALLBACK.items():
            if values[KEYS.index(key)] != '':
                continue
            for o in options:
                if all(code in cells for code in o):
                    values[KEYS.index(key)] = cells[o[0]] if len(o) == 1 else total(cells[code] for code in o)
                    break
        for key, c in omega3_cells(cells, alim in plants, below.get(alim, {}), groups_of[alim]).items():
            values[KEYS.index(key)] = c
    out = {
        'source': f'ANSES-CIQUAL {version}',
        'licence': 'Licence Ouverte / Etalab 2.0',
        'keys': KEYS,
        'groups': groups,
        'foods': sorted(foods.values(), key=lambda f: f[1].lower()),
    }
    dest = os.path.join(os.path.dirname(__file__), '..', 'public', 'ciqual.json')
    with open(dest, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(foods)} foods -> {os.path.normpath(dest)} ({os.path.getsize(dest) // 1024} KB)')
    merge('ciqual')  # the Spanish names (scripts/es/merge.py)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else '2025')
