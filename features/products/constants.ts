// PC, BG, GR, BU and DS are units the old system's products are sold by.
export const UNITS_SOLD_BY = [
    'CS',
    'EA',
    'BX',
    'PK',
    'ST',
    'DZ',
    'PC',
    'BG',
    'GR',
    'BU',
    'DS',
] as const;
export type UnitSoldBy = (typeof UNITS_SOLD_BY)[number];
