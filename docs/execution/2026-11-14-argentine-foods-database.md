# Argentine foods database (draft, outside the app)

- **Date:** 2026-11-14
- **Status:** proposed
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (foods, reference databases, nutrients); request in chat

## Context

The user asked for "our own database for Argentinians": typical dishes and everything in an asado, the meat checked
against as many sources as possible (Italian and Spanish too) "until you get proper labels". It was to be as complete
as possible, legal fortification included. It is built apart, not in the user's data, to be reviewed and maybe
shipped later in the plain version of the app.

## Decision

The database is a draft in `dont-commit/argentine-foods/` (not committed): 140 foods per 100 g edible portion in the
app's nutrient keys, with a source on every value. It has a reproducible build (`node src/build.mjs`), a
cross-source table for the cuts, and a README report.

- **Sources, Argentine first**:
  - ARGENFOODS (cuts, offal, lamb, chicken, cheese, bread, read by position from the PDFs);
  - INTI 2026 pork cuts;
  - Romero et al. 2013 sausages (Chaco);
  - INTA lean-cut fat and Braford protein;
  - Argentine labels from Open Food Facts.

  These are cross-checked against CREA, BEDCA, USDA SR Legacy and CIQUAL. Where Argentine data is missing or an
  outlier, the median across sources is used and noted.
- **Fills** come from per-cut reference chains, scaled: by protein for lean-tissue nutrients, by fat for fat-soluble
  ones. Fatty acids use Argentine profiles (pasture/mixed beef, INTI pork, Romero sausages) scaled to the fat.
- **Cooked** values are derived from raw by yield, fat kept and USDA retention factors. ARGENFOODS's analysed
  grilled macros are used where they exist. The yields were checked against analysed cooked rows, and three were
  corrected.
- **Dishes** are typical recipes. Flour carries Ley 25.630's iron, folic acid, B1, B2 and B3. Salt is iodized
  (Ley 17.259). The four regulated meats are checked against Ley 26.905's sodium caps.

## Alternatives considered

- **Straight into the user's foods**: they asked not to.
- **Means instead of medians**: one outlier table (e.g. 44 g fat chorizo, 15 mg iron kidney) would move a mean.
- **ARGENFOODS alone**: it lacks most micronutrients and some cuts (entraña, ojo de bife, matambre), and has a few
  implausible values.

## Consequences

- Estimates sit beside analysed values. The per-value `sources` say which is which, but the app has no field for
  them yet.
- Weak spots:
  - chinchulines (a pork proxy);
  - matambre, matambrito, entraña and ojo de bife (no direct analysis);
  - mate's caffeine (a range);
  - selenium in Argentine beef (unmeasured).

  The beef, lamb and chicken fatty-acid profiles and the retention factors are from the literature as remembered,
  not re-fetched.

- **Licences** (asked in chat):
  - USDA is public domain, so it's fine.
  - CIQUAL is under the Licence Ouverte and Open Food Facts under ODbL. Both are fine with credit, and ODbL also
    means share-alike for the label-derived values.
  - CREA allows copying only with "chiara indicazione della fonte originale".
  - ARGENFOODS has no terms; it is © UNLu.
  - BEDCA requires express authorisation for any use that is not personal, educational or non-commercial, and its
    data "no podrán ser modificados". It supplies 161 values in 27 foods; chorizo colorado comes from it alone.

## Open questions

- Ship it as a third reference dataset (`ar:` ids) beside CIQUAL and USDA, or copy rows into foods?
- Is a per-value "estimated" flag (with its own error) wanted before shipping?
