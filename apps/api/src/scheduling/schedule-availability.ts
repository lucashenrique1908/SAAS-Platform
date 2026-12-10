import {
  instantToLocalDateTime,
  localDateTimeToInstant,
} from './schedule-time.js';

type LocalPeriod = { startTime: string; endTime: string };
type BusyPeriod = { startsAt: Date; endsAt: Date };

function minutes(time: string) {
  const [hours, minute] = time.split(':').map(Number);
  return hours * 60 + minute;
}

function clock(minute: number) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return pad(Math.floor(minute / 60)) + ':' + pad(minute % 60);
}

export function* availableScheduleSlots(input: {
  date: string;
  timeZone: string;
  workingPeriods: readonly LocalPeriod[];
  businessPeriods: readonly LocalPeriod[];
  blocked: readonly BusyPeriod[];
  duration: number;
  step: number;
}) {
  const {
    date,
    timeZone,
    workingPeriods,
    businessPeriods,
    blocked,
    duration,
    step,
  } = input;
  if (
    !Number.isSafeInteger(step) ||
    step <= 0 ||
    !Number.isSafeInteger(duration) ||
    duration <= 0
  )
    return;
  for (const work of workingPeriods) {
    for (const business of businessPeriods) {
      const from = Math.max(
        minutes(work.startTime),
        minutes(business.startTime),
      );
      const to = Math.min(minutes(work.endTime), minutes(business.endTime));
      for (
        let minute = Math.ceil(from / step) * step;
        minute + duration <= to;
        minute += step
      ) {
        const startTime = clock(minute);
        let startsAt: Date;
        try {
          startsAt = localDateTimeToInstant(date, startTime, timeZone);
        } catch {
          continue;
        }
        const endsAt = new Date(startsAt.getTime() + duration * 60_000);
        const localEnd = instantToLocalDateTime(endsAt, timeZone);
        if (localEnd.date !== date || minutes(localEnd.time) > to) continue;
        if (
          blocked.some(
            (item) => item.startsAt < endsAt && item.endsAt > startsAt,
          )
        )
          continue;
        yield {
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          startTime,
          endTime: localEnd.time,
        };
      }
    }
  }
}
