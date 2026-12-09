import { z } from 'zod';
import { categories } from './taxonomy';

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,23}$/, 'Use up to 24 lowercase letters, digits or hyphens.');
const title = z.string().trim().min(3).max(120);
const source = z.object({
  reference: title,
  checkedOn: z.iso.date(),
}).strict();

const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z.array(position).min(4).refine(
  (points) => points[0][0] === points.at(-1)?.[0] && points[0][1] === points.at(-1)?.[1],
  'Polygon rings must close at the starting coordinate.',
);
const polygon = z.array(ring).min(1);
const boundary = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: polygon }).strict(),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(polygon).min(1) }).strict(),
]);

export const pilotSchema = z.object({
  id,
  version: id,
  mode: z.enum(['exercise', 'proposed']),
  district: title,
  reviewDesk: id,
  areas: z.array(z.object({
    id,
    label: title,
    mapLabel: z.string().trim().min(2).max(40),
    kind: z.enum(['Municipality', 'Ward', 'Gram Panchayat', 'Village', 'Block', 'District']),
    lgdCode: z.string().regex(/^\d{1,12}$/).optional(),
    boundary,
    source: source.optional(),
  }).strict()).min(1),
  desks: z.array(z.object({ id, label: title, area: id.nullable(), source: source.optional() }).strict()).min(1),
  rules: z.array(z.object({
    area: id,
    category: z.enum(categories.map((category) => category.id)),
    desk: id,
    source: source.optional(),
  }).strict()),
}).strict().superRefine((pilot, ctx) => {
  const areaIds = new Set<string>();
  const deskIds = new Set<string>();
  const ruleKeys = new Set<string>();
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
  pilot.areas.forEach((area, index) => {
    if (areaIds.has(area.id)) issue(['areas', index, 'id'], 'Area IDs must be unique.');
    areaIds.add(area.id);
  });
  pilot.desks.forEach((desk, index) => {
    if (deskIds.has(desk.id)) issue(['desks', index, 'id'], 'Desk IDs must be unique.');
    deskIds.add(desk.id);
    if (desk.area !== null && !areaIds.has(desk.area)) issue(['desks', index, 'area'], 'Use a configured area.');
    if ((desk.id === pilot.reviewDesk) !== (desk.area === null)) {
      issue(['desks', index], 'The review desk is the only desk without a local service area.');
    }
  });
  if (!deskIds.has(pilot.reviewDesk)) issue(['reviewDesk'], 'Choose an existing review desk.');
  pilot.rules.forEach((rule, index) => {
    const path = ['rules', index];
    const key = `${rule.area}/${rule.category}`;
    if (ruleKeys.has(key)) issue(path, 'Only one desk may be assigned to an area and category.');
    ruleKeys.add(key);
    if (!areaIds.has(rule.area) || !pilot.desks.some((desk) => desk.id === rule.desk && desk.area === rule.area)) {
      issue(path, 'Use an existing desk belonging to the rule’s service area.');
    }
    if (['police', 'revenue', 'government', 'traffic', 'other'].includes(rule.category)) {
      issue([...path, 'category'], 'This category uses official referral or manual review.');
    }
  });
});

export type PilotCatalog = z.infer<typeof pilotSchema>;
export const parsePilot = (input: unknown) => pilotSchema.parse(input);

export function areaBounds(geometry: PilotCatalog['areas'][number]['boundary']): [number, number, number, number] {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const rings of polygons) {
    for (const positions of rings) {
      for (const [lng, lat] of positions) {
        west = Math.min(west, lng);
        south = Math.min(south, lat);
        east = Math.max(east, lng);
        north = Math.max(north, lat);
      }
    }
  }
  return [west, south, east, north];
}

export function reviewGaps(pilot: PilotCatalog) {
  return [
    ...pilot.areas.flatMap((area) => [
      ...(!area.lgdCode ? [`Area ${area.id} needs an official location identifier.`] : []),
      ...(!area.source ? [`Area ${area.id} needs a boundary source and verification date.`] : []),
    ]),
    ...pilot.desks.flatMap((desk) => desk.source ? [] : [`Desk ${desk.id} needs an approved receiving-office reference.`]),
    ...pilot.rules.flatMap((rule) => rule.source ? [] : [`Rule ${rule.area}/${rule.category} needs a responsibility reference.`]),
  ];
}
