import { along2, outerWidth, rayTo, resolve } from './cabinet.js';
import { bevelText } from './drawing.js';
import { crestOf, dipOf, extent, reading, tuningOf } from './figures.js';

const formats = new Map();
const fr = (value, digits = 0) => {
  if (!Number.isFinite(value)) return '–';
  if (!formats.has(digits)) formats.set(digits, new Intl.NumberFormat('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  return formats.get(digits).format(value);
};
const upTo = (value, unit) => Math.ceil(value / unit - 1e-9) * unit;
const several = (n, one, many = `${one}s`) => (n > 1 ? many : one);

export function reachable(geometry, driver) {
  const { mount } = geometry;
  if (!mount) return null;
  if (mount.outward) return 'front';
  for (const side of [1, -1]) {
    const axis = [mount.axis[0] * side, mount.axis[1] * side];
    const free = [-0.46, 0, 0.46].every((share) => {
      const start = along2(along2(mount.center, mount.board.dir, share * driver.outer), axis, mount.board.t / 2 + 1);
      return !rayTo(geometry, start, axis, mount.board.id);
    });
    if (free) return 'mouth';
  }
  return null;
}

export function jointsOf(geometry) {
  let total = 0;
  for (const board of geometry.boards) {
    total += 2 * board.length;
    for (const key of ['aOn', 'bOn']) if (board[key] && board[key] !== 'face') total += geometry.width;
  }
  for (const brace of geometry.braces) total += (brace.count ?? 1) * 2 * Math.hypot(brace.points[1][0] - brace.points[0][0], brace.points[1][1] - brace.points[0][1]);
  return total / 1000;
}

function orderOf(geometry) {
  const done = ['bottom', 'back', 'top'];
  const left = geometry.boards.filter(({ role }) => role === 'inner');
  while (left.length) {
    const next = left.findIndex(({ aOn, bOn }) => [aOn, bOn].every((id) => !id || id === 'face' || done.includes(id)));
    done.push(left.splice(Math.max(0, next), 1)[0].id);
  }
  return done;
}

export function wiring(driver, drivers, count) {
  const single = driver.impedance ?? 8;
  const series = drivers > 1 && single / drivers < 4;
  const box = drivers === 1 ? single : series ? single * drivers : single / drivers;
  const rows = [1, 2, 3, 4].map((n) => ({ boxes: n, ohms: box / n, watts: driver.power * drivers * n, cable: [1.5, 2.5, 4, 6].find((size) => size >= (7 * n) / box - 0.05) ?? 10 })).filter(({ ohms }) => ohms >= 1.9);
  return { series, box, rows, channels: Math.ceil(count / rows[rows.length - 1].boxes), least: rows[rows.length - 1] };
}

export function dossier({ cabinet, driver, geometry = resolve(cabinet), parts, nest, weight, list, summary, advice, volumes }) {
  const { count, width, thickness } = { ...cabinet, count: cabinet.count ?? 1 };
  const { drivers } = geometry;
  const nameOf = (id) => parts.find(({ members }) => members.includes(id))?.name ?? '';
  const side = parts.find(({ role }) => role === 'side').name;
  const fb = tuningOf(list);
  const range = extent(list, Math.max(summary.low ?? 40, 25), Math.max(90, (summary.low ?? 40) * 1.5));
  const open = volumes.reduce((sum, volume) => sum + volume.open, 0);
  const wind = Math.max(...list.filter(({ frequency }) => frequency >= (summary.low ?? 30) * 0.9 && frequency < 120).map(({ speed }) => speed));
  const travel = Math.max(...list.map(({ excursion }) => excursion));
  const ebp = driver.fs / driver.qes;
  const access = reachable(geometry, driver);
  const joints = jointsOf(geometry);
  const wires = wiring(driver, drivers, count);
  const [h, w, d] = [cabinet.height, outerWidth(cabinet), cabinet.depth].map((value) => value / 1000);
  const chambers = volumes.map((volume) => {
    const kind = volume.open ? 'ouverte' : 'close';
    const place = volume.rear && volume.front ? 'Chambre' : volume.rear ? 'Chambre arrière' : volume.front ? 'Chambre avant' : 'Chambre isolée';
    return [volumes.length > 1 ? `${place} (${kind})` : 'Volume intérieur (Vb)', `${fr(volume.volume)} L`, volume.rear && !volume.front ? 'L’air derrière la membrane. Trop petit, le grave remonte ; trop grand, la membrane n’est plus tenue.' : volume.front && !volume.rear ? 'L’air devant la membrane, jusqu’à la bouche.' : 'Volume d’air réel, haut-parleur et planches déduits.'];
  });

  const box = [
    fb ? ['Accord (Fb)', `${fr(fb, 1)} Hz`, 'La note où le caisson travaille à la place de la membrane, qui ne bouge presque plus. En dessous, elle n’est plus retenue : il faut un coupe-bas.'] : ['Résonance (Fc)', `${fr(crestOf(list), 1)} Hz`, 'Caisse close : pas d’accord. Le grave descend en pente douce sous cette fréquence.'],
    ['Bande utile (−3 dB)', `${fr(range.low)} – ${range.high ? fr(range.high) : '> 400'} Hz`, 'Où le niveau tient à 3 dB près.'],
    ...chambers,
    ...(open ? [['Surface de sortie d’air', `${fr(open * 1e4)} cm²`, `${fr((open * 1e4 * 100) / (driver.sd * drivers))} % de la membrane. Sous 25 à 30 %, un évent commence à souffler.`], ['Vitesse d’air', `${fr(wind)} m/s`, `Dans l’ouverture, à ${fr(cabinet.watts)} W. ${wind > 25 ? 'Au-dessus de 25 m/s, on entend le souffle : agrandir l’ouverture.' : 'Sous 25 m/s, pas de souffle gênant.'}`]] : []),
    ['Course à cette puissance', `${fr(travel, 1)} mm`, travel > driver.xmax ? `Dépasse le Xmax (${fr(driver.xmax, 1)} mm) : monter le coupe-bas ou baisser la puissance.` : `Reste sous le Xmax (${fr(driver.xmax, 1)} mm) avec le coupe-bas réglé.`],
    ['Sensibilité', `${fr(summary.sensitivity, 1)} dB`, 'Niveau à 1 m pour 1 W, entre 50 et 100 Hz. 3 dB de plus demandent deux fois moins d’ampli.'],
    ['Niveau maximum', `${fr(summary.maximum)} dB`, 'À 1 m, au sol, dehors. Compter 6 dB de moins à chaque fois que la distance double.'],
    ['Encombrement', `${fr(cabinet.height)} × ${fr(outerWidth(cabinet))} × ${fr(cabinet.depth)} mm`, `Hauteur × largeur × profondeur. ${fr(weight.total)} kg${weight.driver ? '' : ' sans le haut-parleur'}.`],
  ];

  const speaker = [
    ['Fs', `${fr(driver.fs, 1)} Hz`, 'Résonance du haut-parleur à l’air libre. Il descend rarement bien plus bas.'],
    ['Qts', fr((driver.qms * driver.qes) / (driver.qms + driver.qes), 2), 'Tenue de la membrane par le moteur. Sous 0,3 : pavillon ou tapped ; 0,3 à 0,45 : évent ; au-dessus : clos.'],
    ['EBP (Fs ÷ Qes)', fr(ebp), ebp > 100 ? 'Au-dessus de 100 : fait pour les pavillons et les évents.' : ebp > 50 ? 'Entre 50 et 100 : va avec presque tout.' : 'Sous 50 : plutôt fait pour le clos.'],
    ['Vas', `${fr(driver.vas)} L`, 'Volume d’air aussi souple que la suspension. Plus il est grand, plus la caisse doit l’être.'],
    ['Xmax', `${fr(driver.xmax, 1)} mm`, 'Course utile dans chaque sens. Avec Sd, elle fixe le niveau possible dans l’extrême grave.'],
    ['Sd', `${fr(driver.sd)} cm²`, 'Surface de membrane qui pousse l’air.'],
    ['Bl', `${fr(driver.bl, 1)} T·m`, 'Force du moteur.'],
    ['Mms', `${fr(driver.mms)} g`, 'Masse en mouvement.'],
    ['Re / impédance', `${fr(driver.re, 1)} / ${fr(driver.impedance ?? 8)} Ω`, 'Résistance au multimètre, et valeur annoncée pour choisir l’ampli.'],
    ['Puissance', `${fr(driver.power)} W`, 'En continu.'],
  ];

  const sheets = [...new Map(nest.sheets.map((sheet) => [sheet.t, nest.sheets.filter(({ t }) => t === sheet.t).length]))];
  const screw = thickness < 17 ? '4 × 40' : thickness < 20 ? '4 × 45' : '4,5 × 55';
  const bolts = 8 * drivers * count;
  const skin = 2 * (h * w + h * d + w * d) * count;
  const grips = weight.total > 45 ? 4 : weight.total > 15 ? 2 : 0;
  const goods = [
    ...sheets.map(([t, n]) => [`wood-${t}`, `${n} ×`, `${several(n, 'panneau')} de contreplaqué bouleau ${fr(t)} mm, ${fr(nest.sheets[0].length)} × ${fr(nest.sheets[0].width)}`.replace('panneaus', 'panneaux')]),
    ['speaker', `${drivers * count} ×`, `${[driver.brand, driver.model].filter(Boolean).join(' ')}`],
    ['screws', `${fr(upTo((joints * 1000 * count) / 150, 50))} ×`, `vis à bois ${screw}, une tous les 15 cm`],
    ['glue', `${fr(upTo(joints * count * 15, 50))} g`, 'colle à bois D3'],
    ['seal', `${upTo((joints * count * 20) / 310, 1)} ×`, `${several(upTo((joints * count * 20) / 310, 1), 'cartouche')} de mastic acrylique ou PU`],
    ['bolts', `${bolts} ×`, `boulons et écrous à griffes, M6 ou M8 selon les trous du haut-parleur, longueur ${fr(upTo(thickness + 20, 5))} mm`],
    ['gasket', `${fr((Math.PI * driver.outer * drivers * count) / 1000, 1)} m`, 'joint mousse adhésif, 10 × 3 mm'],
    ['speakon', `${count} ×`, `${several(count, 'embase')} Speakon NL4`],
    ['wire', `${fr(upTo((h + d) * 1.5 * drivers * count, 0.5), 1)} m`, 'câble souple 2 × 2,5 mm² pour l’intérieur, avec cosses'],
    ...(grips ? [['grips', `${grips * count} ×`, 'poignées encastrées']] : []),
    ['feet', `${4 * count} ×`, 'pieds caoutchouc'],
    ...(weight.total > 40 ? [['wheels', `${4 * count} ×`, 'roulettes, 100 mm']] : []),
    ['paint', `${fr(skin * 0.5, 1)} kg`, `peinture structurée, 2 couches sur ${fr(skin, 1)} m²`],
    ...(open ? [['grille', `${count} ×`, `${several(count, 'grille')} acier perforé pour l’ouverture avant`]] : []),
    ...(access ? [] : [['hatch', `${fr((4 * (driver.outer + 60) * count) / 1000, 1)} m`, 'joint mousse en plus, pour la trappe']]),
  ];

  const bevels = parts.filter((part) => bevelText(part));
  const holed = nameOf(geometry.mount.board.id);
  const order = orderOf(geometry).map(nameOf);
  const run = order.filter((name, i) => name !== order[i - 1]);
  const guard = access ? null : (() => {
    const { mount } = geometry;
    const start = along2(mount.center, mount.axis, mount.board.t / 2 + driver.depth + 2);
    const hit = rayTo(geometry, start, mount.axis, mount.board.id);
    const wall = hit && hit.board.role === 'shell' && hit.board.length > driver.outer + 90 && width >= driver.outer + 60 ? nameOf(hit.board.id) : side;
    return `Prévoir une trappe vissée dans ${wall}, en face du haut-parleur : ouverture de ${fr(upTo(driver.outer + 10, 5))} mm minimum, posée sur un cadre avec joint mousse. Sans elle, le haut-parleur ne peut plus sortir.`;
  })();
  const steps = [
    ['cut', `Débiter les pièces. Celles de ${fr(width)} mm se coupent toutes à la même butée : c’est cette cote qui rend le caisson étanche.`],
    ...(bevels.length ? [['bevel', `Couper les biais : ${bevels.map((part) => `${part.name} ${bevelText(part)}`).join(', ')}.`]] : []),
    ['hole', `Percer ${holed} : ${drivers > 1 ? `${drivers} trous` : 'un trou'} de ${fr(driver.cutout)} mm. Poser le haut-parleur, marquer ses fixations (autour de ${fr(driver.bolts)} mm), percer, puis enfoncer les écrous à griffes du côté opposé.`],
    ['trace', `Tracer la place de chaque planche sur les deux côtés (${side}), en miroir. Les cotes et les lettres sont sur la première page du PDF.`],
    ['dry', `Tout monter sans colle. Les deux diagonales des côtés (${side}) doivent faire ${fr(Math.hypot(cabinet.height, cabinet.depth))} mm.`],
    ...(guard ? [['hatch', guard]] : []),
    ['glue', `Poser un côté (${side}) à plat. Coller et visser dessus, dans l’ordre : ${run.join(', ')}.`],
    ...(geometry.braces.length ? [['brace', `Ajouter les renforts ${[...new Set(parts.filter(({ role }) => role === 'brace').map(({ name }) => name))].join(', ')}.`]] : []),
    ['seal', 'Passer un cordon de mastic dans tous les angles tant que c’est ouvert, et le lisser au doigt.'],
    ['speakon', 'Percer 24 mm dans le dos pour l’embase Speakon. Passer le câble jusqu’au haut-parleur et reboucher chaque passage au mastic.'],
    ...(cabinet.kind === 'line' ? [['fill', 'Garnir le premier tiers de la ligne de laine ou de ouate, sans la tasser.']] : []),
    ['close', `Fermer avec le deuxième côté (${side}), visser tous les 15 cm, laisser sécher 24 h.`],
    ['paint', 'Poncer, casser les arêtes, peindre en deux couches. Fixer poignées, pieds et grille.'],
    ['mount', `Coller le joint mousse, brancher le rouge sur le +, serrer ${drivers > 1 ? 'chaque haut-parleur' : 'le haut-parleur'} en étoile${access === 'mouth' ? ', en passant par la bouche' : access ? '' : ', par la trappe'}.`],
  ];

  const settings = [
    ['Coupe-bas', `${fr(advice.hpf)} Hz`, 'Butterworth 24 dB/octave. Protège la membrane sous l’accord.'],
    ['Coupe-haut', `${fr(cabinet.filters.lpf)} Hz`, 'Linkwitz-Riley 24 dB/octave, le même réglage que le coupe-bas des têtes.'],
    ['Limiteur', `${fr(advice.volts)} V`, `Tension efficace aux bornes d’un haut-parleur, soit ${fr(advice.watts)} W${wires.series ? '. À doubler pour deux en série' : ''}.`],
    ['Retard des têtes', `${fr(reading(list, Math.min(90, cabinet.filters.lpf * 0.8), 'delay'), 1)} ms`, 'Point de départ, à affiner : inverser la polarité du caisson et chercher le creux le plus profond au raccord, puis remettre la polarité.'],
  ];

  const crossing = dipOf(list);
  const checks = [
    ['ohm', `Au multimètre sur la Speakon : environ ${fr(wires.series ? driver.re * drivers : driver.re / drivers, 1)} Ω. Zéro ou infini, revoir le câblage.`],
    ['polarity', 'Une pile de 1,5 V, + sur le 1+ : la membrane doit s’éloigner de l’aimant. Tous les caissons dans le même sens.'],
    ['leak', 'Note de 40 Hz à faible volume, main le long des joints : aucun souffle ailleurs qu’à l’ouverture.'],
    ['rattle', 'Balayage lent de 30 à 150 Hz : pas de vibration ni de claquement.'],
    crossing ? ['impedance', `Mesurer l’impédance : le creux entre les deux bosses doit tomber vers ${fr(crossing, 1)} Hz. Plus haut, l’ouverture est trop grande ou il y a une fuite ; plus bas, elle est trop petite.`] : ['impedance', `Mesurer l’impédance : une seule bosse, vers ${fr(crestOf(list), 1)} Hz. Plus bas et aplatie, il y a une fuite.`],
    ['load', 'Monter le niveau par étapes pendant une heure, puis toucher les vis : les resserrer si elles ont bougé.'],
  ];
  return { box, speaker, goods, steps, wires, settings, checks, fb };
}
