const list = [
  ['rcf-lf18g401', 'RCF', 'LF18G401', 18, { fs: 33, re: 4.8, le: 2.4, qms: 7.6, qes: 0.3, qts: 0.29, vas: 268, sd: 1220, xmax: 8.5, mms: 182, bl: 24.6 }, { power: 900, outer: 465, cutout: 424, bolts: 444, depth: 205, weight: 13, coil: 100, limit: 25 }],
  ['rcf-lf18x451', 'RCF', 'LF18X451', 18, { fs: 30, re: 5.4, le: 2.6, qms: 6.7, qes: 0.29, qts: 0.28, vas: 220, sd: 1220, xmax: 13.5, mms: 260, bl: 30.5 }, { power: 1800, outer: 465, cutout: 424, bolts: 444, depth: 194, weight: 15.2, coil: 115, limit: 27 }],
  ['18sound-18lw1400', '18Sound', '18LW1400', 18, { fs: 31, re: 5, le: 2.3, qms: 7.2, qes: 0.31, qts: 0.29, vas: 297, sd: 1225, xmax: 9, mms: 190, bl: 24.7 }, { power: 1000, outer: 462, cutout: 416, bolts: 438, depth: 215, weight: 13.3, coil: 100 }],
  ['18sound-18nlw9601', '18Sound', '18NLW9601', 18, { fs: 39, re: 4.7, le: 2.19, qms: 5.7, qes: 0.3, qts: 0.28, vas: 120, sd: 1130, xmax: 14, mms: 275, bl: 31 }, { power: 1800, outer: 462, cutout: 416, bolts: 440, depth: 236, weight: 12.8, coil: 135, limit: 35 }],
  ['bc-18tbx100', 'B&C', '18TBX100', 18, { fs: 34, re: 5.1, le: 1.6, qms: 7.2, qes: 0.37, qts: 0.35, vas: 212, sd: 1210, xmax: 9, mms: 209, bl: 25.5 }, { power: 1200, outer: 460, cutout: 422, bolts: 440, depth: 209, weight: 12.7, coil: 100 }],
  ['bc-18sw115', 'B&C', '18SW115', 18, { fs: 32, re: 5.3, le: 1.9, qms: 5.6, qes: 0.32, qts: 0.3, vas: 187, sd: 1210, xmax: 14, mms: 275, bl: 30.3 }, { power: 1700, outer: 460, cutout: 425, bolts: 443, depth: 242, weight: 11.9, coil: 116 }],
  ['faital-18hp1060', 'FaitalPRO', '18HP1060', 18, { fs: 35, re: 5, le: 1.26, qms: 11.1, qes: 0.38, qts: 0.37, vas: 190.8, sd: 1174, xmax: 12.45, mms: 211.8, bl: 24.8 }, { power: 1200, outer: 460, cutout: 422, bolts: 440, depth: 194, weight: 7.3, coil: 100, limit: 21 }],
  ['beyma-15lex1000fe', 'Beyma', '15LEX1000Fe', 15, { fs: 41, re: 5.4, le: 1.7, qms: 5.1, qes: 0.37, qts: 0.34, vas: 116, sd: 880, xmax: 11, mms: 142, bl: 23.2 }, { power: 1000, outer: 393, cutout: 352, bolts: 373, depth: 182, weight: 11, coil: 89, limit: 25.5 }],
  ['rcf-lf15x401', 'RCF', 'LF15X401', 15, { fs: 34, re: 5.5, le: 2.1, qms: 7.6, qes: 0.3, qts: 0.29, vas: 146, sd: 910, xmax: 11.5, mms: 170, bl: 26.5 }, { power: 1500, outer: 393, cutout: 354, bolts: 373, depth: 145, weight: 12.6, coil: 100, limit: 25 }],
  ['18sound-15nlw9500', '18Sound', '15NLW9500', 15, { fs: 35, re: 4.9, le: 0.8, qms: 6.7, qes: 0.34, qts: 0.32, vas: 163, sd: 850, xmax: 9, mms: 146, bl: 21.6 }, { power: 1000, outer: 387, cutout: 353, bolts: 370, depth: 177, weight: 7, coil: 100 }],
  ['bc-15tbx100', 'B&C', '15TBX100', 15, { fs: 35, re: 5.1, le: 1.6, qms: 5.2, qes: 0.3, qts: 0.28, vas: 113, sd: 855, xmax: 9, mms: 163, bl: 25.5 }, { power: 1000, outer: 393, cutout: 354, bolts: 374, depth: 181, weight: 12.4, coil: 100 }],
  ['bc-15sw115', 'B&C', '15SW115', 15, { fs: 35, re: 5.2, le: 1.8, qms: 4.4, qes: 0.25, qts: 0.24, vas: 110, sd: 855, xmax: 13.5, mms: 200, bl: 30 }, { power: 1700, outer: 393, cutout: 353, bolts: 374, depth: 193, weight: 11.1, coil: 116 }],
  ['faital-15hp1060', 'FaitalPRO', '15HP1060', 15, { fs: 40, re: 5, le: 1.32, qms: 11.4, qes: 0.32, qts: 0.31, vas: 87.5, sd: 780, xmax: 12.45, mms: 156.3, bl: 24.8 }, { power: 1000, outer: 393, cutout: 354, bolts: 374, depth: 194, weight: 7.1, coil: 100, limit: 21 }],
  ['dayton-um15-22', 'Dayton', 'UM15-22', 15, { fs: 28.4, re: 3.7, le: 0.8, qms: 2.8, qes: 0.95, qts: 0.71, vas: 101.9, sd: 814.6, xmax: 19, mms: 287, bl: 14.1 }, { power: 800, impedance: 4, outer: 388, cutout: 350, bolts: 372, depth: 192, coil: 64, magnet: 181 }],
  ['bc-12tbx100', 'B&C', '12TBX100', 12, { fs: 42, re: 5.1, le: 1.6, qms: 6.9, qes: 0.27, qts: 0.26, vas: 37.5, sd: 531, xmax: 9, mms: 119, bl: 25.5 }, { power: 1000, outer: 319, cutout: 281, bolts: 299, depth: 135, weight: 11.8, coil: 100 }],
  ['18sound-12lw1400', '18Sound', '12LW1400', 12, { fs: 45, re: 5.2, le: 1.5, qms: 5, qes: 0.32, qts: 0.3, vas: 55, sd: 531, xmax: 8.25, mms: 88, bl: 20 }, { power: 900, outer: 315, cutout: 282, bolts: 296, depth: 141, weight: 10.9, coil: 100 }],
  ['eminence-3012lf', 'Eminence', 'Kappalite 3012LF', 12, { fs: 37, re: 5.6, le: 0.98, qms: 6.94, qes: 0.34, qts: 0.32, vas: 106.65, sd: 545.4, xmax: 9.1, mms: 72.4, bl: 16.7 }, { power: 450, outer: 314.5, cutout: 281, bolts: 295, depth: 152, weight: 3.45, coil: 76, limit: 14.5 }],
  ['pd-12sb30', 'Precision Devices', 'PD.12SB30', 12, { fs: 46, re: 5.88, le: 0.85, qms: 16.18, qes: 0.32, qts: 0.31, vas: 66.8, sd: 531, xmax: 7, mms: 68.6, bl: 19.2 }, { power: 400, outer: 330, cutout: 282, bolts: 318, depth: 137, weight: 7.9, coil: 76, magnet: 170, limit: 22 }],
  ['dayton-um12-22', 'Dayton', 'UM12-22', 12, { fs: 31.8, re: 3.7, le: 0.78, qms: 2.9, qes: 1.05, qts: 0.77, vas: 41.1, sd: 490.9, xmax: 19, mms: 206, bl: 12 }, { power: 600, impedance: 4, outer: 314.5, cutout: 285, bolts: 297, depth: 158, coil: 64, magnet: 158 }],
  ['bc-21sw152', 'B&C', '21SW152', 21, { fs: 32, re: 6, le: 2.2, qms: 6.4, qes: 0.38, qts: 0.36, vas: 200, sd: 1680, xmax: 15, mms: 450, bl: 39 }, { power: 2000, outer: 547, cutout: 508, bolts: 527, depth: 261, weight: 18.5, coil: 153 }],
  ['18sound-21nlw9601', '18Sound', '21NLW9601', 21, { fs: 37, re: 5.9, le: 3.1, qms: 5.5, qes: 0.31, qts: 0.29, vas: 175, sd: 1662, xmax: 14, mms: 408, bl: 43 }, { power: 1800, outer: 545, cutout: 492, bolts: 520, depth: 250, weight: 13.5, coil: 135, limit: 35 }],
];

export const DRIVERS = list.map(([id, brand, model, size, electro, body]) => ({ id, brand, model, size, impedance: 8, ...electro, ...body }));

export function findDriver(id, custom = []) {
  return custom.find((driver) => driver.id === id) ?? DRIVERS.find((driver) => driver.id === id) ?? null;
}
