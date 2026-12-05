export const MAX_BOOKING_ITEMS = 4;
const MAX_SUGGESTIONS = 24;
const MINUTE_MS = 60_000;

export interface CombinationSlot {
  date: string;
  serviceId: string;
  serviceName: string;
  professionalId: string;
  professionalName: string;
  startsAt: string;
  endsAt: string;
  startTime: string;
  endTime: string;
  priceCents: number;
}

function nextSlot(slots: CombinationSlot[], earliest: string) {
  let low = 0;
  let high = slots.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (slots[mid].startsAt < earliest) low = mid + 1;
    else high = mid;
  }
  return slots[low];
}

export function suggestBookingCombinations(
  services: CombinationSlot[][],
  uniqueStart = false,
) {
  if (!services.length || services.length > MAX_BOOKING_ITEMS) return [];
  const [first, ...remaining] = services.map((slots) =>
    [...slots].sort(
      (a, b) =>
        a.startsAt.localeCompare(b.startsAt) ||
        a.professionalId.localeCompare(b.professionalId),
    ),
  );
  const combinations = [];
  const starts = new Set<string>();
  for (const initial of first) {
    if (uniqueStart && starts.has(initial.startsAt)) continue;
    starts.add(initial.startsAt);
    const items = [{ ...initial, waitMinutes: 0 }];
    let previous = initial;
    for (const slots of remaining) {
      // Duration is fixed per service. The earliest feasible start also ends earliest.
      const following = nextSlot(slots, previous.endsAt);
      if (!following) break;
      items.push({
        ...following,
        waitMinutes:
          (Date.parse(following.startsAt) - Date.parse(previous.endsAt)) /
          MINUTE_MS,
      });
      previous = following;
    }
    if (items.length !== services.length) continue;
    combinations.push({
      items,
      startsAt: initial.startsAt,
      endsAt: previous.endsAt,
      elapsedMinutes:
        (Date.parse(previous.endsAt) - Date.parse(initial.startsAt)) /
        MINUTE_MS,
      waitMinutes: items.reduce((total, item) => total + item.waitMinutes, 0),
      priceCents: items.reduce((total, item) => total + item.priceCents, 0),
    });
  }
  return combinations
    .sort(
      (a, b) =>
        a.waitMinutes - b.waitMinutes || a.startsAt.localeCompare(b.startsAt),
    )
    .slice(0, MAX_SUGGESTIONS);
}
