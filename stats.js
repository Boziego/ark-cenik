// Výpočty statů, stejný vzorec jako ARK Smart Breeding.
// i = pořadí statu ve hře
export const STATS = [
  { i: 0, name: 'Životy', short: 'HP' },
  { i: 1, name: 'Výdrž', short: 'STA' },
  { i: 3, name: 'Kyslík', short: 'OXY' },
  { i: 4, name: 'Jídlo', short: 'FOOD' },
  { i: 7, name: 'Váha', short: 'WGT' },
  { i: 8, name: 'Poškození', short: 'DMG' },
];
// Nárůst statů při 100% imprintu (0.2 = 20 %)
const IMPRINT = [0.2, 0, 0.2, 0, 0.2, 0.2, 0, 0.2, 0.2, 0.2, 0, 0];

// Každý bit v displayed znamená jeden stat, který druh používá.
export const shownStats = sp => STATS.filter(s => sp.stats[s.i] && (sp.displayed >> s.i) & 1);
// Rychlost (9) se nezobrazuje, ale do levelu se počítá.
export const level = levels => 1 + STATS.concat({ i: 9 }).reduce((n, s) => n + (levels[s.i] || 0), 0);

/** Hodnota statu po vyklubání (100% efektivita, bez levelů od hráče). imprint = 0 až 1 */
export function statValue(sp, i, lvl, imprint, multipliers) {
  const [base, perWild, , add, affinity] = sp.stats[i];
  const [mAdd, mAff, , mWild] = multipliers?.[i] ?? [1, 1, 1, 1];
  const hp = i === 0 ? sp.hpMult ?? 1 : 1;
  const imp = 1 + imprint * (sp.statImprintMult ?? IMPRINT)[i];
  // záporné bonusy (např. Giga) se násobiči serveru nemění
  const v = base * hp * (1 + perWild * mWild * lvl) * imp + add * (add > 0 ? mAdd : 1);
  return v * (1 + affinity * (affinity > 0 ? mAff : 1));
}

const nf = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 });
// Poškození je v procentech, kromě svítících dinů, kteří mají na jeho místě dosah světla.
export const formatStat = (sp, i, v) => i === 8 && !sp.statNames?.[8] ? nf.format(v * 100) + ' %' : nf.format(v);

/** Převede starší záznamy (bez variant, s více cenami) na dnešní podobu. */
export function withVariants(d) {
  const { levels, colors, prices, ...rest } = d;
  const variants = d.variants?.length ? d.variants : [{ name: '', levels, colors, prices }];
  return { ...rest, variants: variants.map(({ prices, ...v }) => ({ ...v, price: v.price ?? prices?.find(p => p.amount != null)?.amount ?? null })) };
}

/** "Base Male - Var B" → "B", "Base Male" → "Základ", jinak nic. */
export const variantName = name => name.match(/\bVar\.? ?([A-Z])\b/i)?.[1].toUpperCase() ?? (/^Base (Male|Female)$/i.test(name.trim()) ? 'Základ' : '');

export function readLibrary(json, byId) {
  if (!Array.isArray(json?.creatures)) throw new Error('Tohle není knihovna ARK Smart Breeding.');
  return json.creatures.flatMap(c => {
    const sp = byId.get(c.speciesBlueprint);
    if (!sp || !c.levelsWild) return [];
    // Divoké body + mutace. Torpor (2) je jen součet ostatních, neznámá hodnota je -1.
    const levels = c.levelsWild.map((w, i) => i === 2 ? 0 : Math.max(0, w) + Math.max(0, c.levelsMutated?.[i] ?? 0));
    return [{ species: sp.id, name: c.name || 'Beze jména', sex: c.sex, levels, colors: (c.colors ?? []).slice(0, 6) }];
  });
}
