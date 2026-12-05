import {
  suggestBookingCombinations,
  type CombinationSlot,
} from './booking-combinations.js';

function slot(
  serviceId: string,
  professionalId: string,
  startTime: string,
  endTime: string,
): CombinationSlot {
  const date = '2026-12-10';
  return {
    serviceId,
    serviceName: serviceId,
    professionalId,
    professionalName: professionalId,
    date,
    startTime,
    endTime,
    startsAt: `${date}T${startTime}:00.000Z`,
    endsAt: `${date}T${endTime}:00.000Z`,
    priceCents: 1500,
  };
}

describe('suggestBookingCombinations', () => {
  it('uses the requested order, supports different professionals and rejects overlap', () => {
    const cut = slot('cut', 'A', '15:00', '15:45');
    const overlapping = slot('tattoo', 'B', '15:30', '16:30');
    const tattoo = slot('tattoo', 'B', '15:45', '16:45');
    expect(suggestBookingCombinations([[cut], [overlapping, tattoo]])).toEqual([
      expect.objectContaining({
        elapsedMinutes: 105,
        waitMinutes: 0,
        priceCents: 3000,
        items: [expect.objectContaining(cut), expect.objectContaining(tattoo)],
      }),
    ]);
    expect(suggestBookingCombinations([[tattoo], [cut]])).toEqual([]);
    const laterCut = slot('cut', 'A', '16:45', '17:30');
    expect(suggestBookingCombinations([[tattoo], [cut, laterCut]])).toEqual([
      expect.objectContaining({
        elapsedMinutes: 105,
        waitMinutes: 0,
        items: [
          expect.objectContaining(tattoo),
          expect.objectContaining(laterCut),
        ],
      }),
    ]);
  });

  it('ranks consecutive options ahead of waiting and resolves a tie by professional id', () => {
    const first = [
      slot('cut', 'A', '14:00', '14:45'),
      slot('cut', 'A', '15:00', '15:45'),
    ];
    const second = [
      slot('tattoo', 'C', '15:45', '16:45'),
      slot('tattoo', 'A', '15:45', '16:45'),
    ];
    const suggestions = suggestBookingCombinations([first, second]);
    expect(suggestions.map((item) => item.waitMinutes)).toEqual([0, 60]);
    expect(suggestions[0].items[1].professionalId).toBe('A');
  });
});
