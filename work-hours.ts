export type PayMode = 'hourly' | 'biweekly';

export type Person = {
  id: string;
  name: string;
  color: string;
  payMode: PayMode;
  expectedDailyMinutes: number;
  salaryPerBiweekly: number;
};

export type Shift = {
  id: string;
  personId: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  legacyBreakMinutes?: number;
  notes: string;
};

export type Absence = {
  id: string;
  personId: string;
  date: string;
  minutesOwed: number;
  notes: string;
};

export type Store = {
  people: Person[];
  shifts: Shift[];
  absences: Absence[];
};

export const DEFAULT_EXPECTED_DAILY_MINUTES = 6 * 60;
export const EMPTY_STORE: Store = { people: [], shifts: [], absences: [] };

export const isValidTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export const timeInAmPm = (value: string) => {
  if (!isValidTime(value)) return '';
  const [hour, minute] = value.split(':').map(Number);
  const period = hour >= 12 ? 'p. m.' : 'a. m.';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${period}`;
};

export const workedMinutes = (shift: Shift) => {
  if (!isValidTime(shift.startTime) || !isValidTime(shift.endTime)) return 0;
  const [sh, sm] = shift.startTime.split(':').map(Number);
  const [eh, em] = shift.endTime.split(':').map(Number);
  let duration = eh * 60 + em - (sh * 60 + sm);
  if (duration <= 0) duration += 24 * 60;
  return Math.max(0, duration - Math.max(0, shift.legacyBreakMinutes || 0));
};

export const hoursText = (minutes: number) => {
  const safeMinutes = Number.isFinite(minutes) ? Math.trunc(minutes) : 0;
  const sign = safeMinutes < 0 ? '−' : '';
  const absolute = Math.abs(safeMinutes);
  return `${sign}${Math.floor(absolute / 60)}:${String(absolute % 60).padStart(2, '0')}`;
};

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const isValidDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  return localDate(new Date(year, month - 1, day)) === value;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export const normalizeStore = (value: unknown): Store | null => {
  if (!isRecord(value) || !Array.isArray(value.people) || !Array.isArray(value.shifts)) return null;
  if (value.absences !== undefined && !Array.isArray(value.absences)) return null;

  const people = value.people;
  const personIds = new Set<string>();
  for (const item of people) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !item.id ||
      personIds.has(item.id) ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      typeof item.color !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(item.color) ||
      (item.payMode !== undefined && item.payMode !== 'hourly' && item.payMode !== 'biweekly') ||
      (item.expectedDailyMinutes !== undefined &&
        (!Number.isInteger(item.expectedDailyMinutes) ||
          Number(item.expectedDailyMinutes) < 1 ||
          Number(item.expectedDailyMinutes) > 24 * 60)) ||
      (item.salaryPerBiweekly !== undefined &&
        (typeof item.salaryPerBiweekly !== 'number' ||
          !Number.isFinite(item.salaryPerBiweekly) ||
          item.salaryPerBiweekly < 0))
    ) {
      return null;
    }
    personIds.add(item.id);
  }

  const shiftIds = new Set<string>();
  for (const item of value.shifts) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !item.id ||
      shiftIds.has(item.id) ||
      typeof item.personId !== 'string' ||
      !personIds.has(item.personId) ||
      typeof item.title !== 'string' ||
      !isValidDate(item.date) ||
      typeof item.startTime !== 'string' ||
      !isValidTime(item.startTime) ||
      typeof item.endTime !== 'string' ||
      !isValidTime(item.endTime) ||
      ((item.breakMinutes !== undefined || item.legacyBreakMinutes !== undefined) &&
        (!Number.isInteger(item.legacyBreakMinutes ?? item.breakMinutes) ||
          Number(item.legacyBreakMinutes ?? item.breakMinutes) < 0 ||
          Number(item.legacyBreakMinutes ?? item.breakMinutes) > 24 * 60)) ||
      typeof item.notes !== 'string'
    ) {
      return null;
    }
    shiftIds.add(item.id);
  }

  const absenceIds = new Set<string>();
  const absenceDates = new Set<string>();
  for (const item of (value.absences || []) as unknown[]) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !item.id ||
      absenceIds.has(item.id) ||
      typeof item.personId !== 'string' ||
      !personIds.has(item.personId) ||
      !isValidDate(item.date) ||
      !Number.isInteger(item.minutesOwed) ||
      Number(item.minutesOwed) < 1 ||
      typeof item.notes !== 'string'
    ) {
      return null;
    }
    const personDateKey = `${item.personId}:${item.date}`;
    if (absenceDates.has(personDateKey)) return null;
    absenceIds.add(item.id);
    absenceDates.add(personDateKey);
  }

  return {
    people: people.map((item) => {
      const person = item as Record<string, unknown>;
      return {
        id: person.id as string,
        name: (person.name as string).trim(),
        color: person.color as string,
        payMode: person.payMode === 'biweekly' ? 'biweekly' : 'hourly',
        expectedDailyMinutes:
          typeof person.expectedDailyMinutes === 'number'
            ? person.expectedDailyMinutes
            : DEFAULT_EXPECTED_DAILY_MINUTES,
        salaryPerBiweekly:
          typeof person.salaryPerBiweekly === 'number' ? person.salaryPerBiweekly : 0,
      };
    }),
    shifts: value.shifts.map((item) => {
      const shift = item as Record<string, unknown>;
      const { breakMinutes, ...cleanShift } = shift;
      const existingLegacyBreak = cleanShift.legacyBreakMinutes;
      const legacyBreakMinutes =
        typeof existingLegacyBreak === 'number'
          ? existingLegacyBreak
          : typeof breakMinutes === 'number'
            ? breakMinutes
            : undefined;
      return {
        ...cleanShift,
        ...(legacyBreakMinutes === undefined ? {} : { legacyBreakMinutes }),
      } as unknown as Shift;
    }),
    absences: ((value.absences || []) as Record<string, unknown>[]).map((absence) => ({
      id: absence.id as string,
      personId: absence.personId as string,
      date: absence.date as string,
      minutesOwed: absence.minutesOwed as number,
      notes: absence.notes as string,
    })),
  };
};

export const biweeklyBalanceThrough = (
  person: Person,
  shifts: Shift[],
  absences: Absence[],
  throughDate: string,
) => {
  const dailyWork = new Map<string, number>();
  for (const shift of shifts) {
    if (shift.personId !== person.id || shift.date > throughDate) continue;
    dailyWork.set(shift.date, (dailyWork.get(shift.date) || 0) + workedMinutes(shift));
  }

  const dailyChanges = new Map<string, number>();
  for (const [date, worked] of dailyWork) {
    dailyChanges.set(date, person.expectedDailyMinutes - worked);
  }
  for (const absence of absences) {
    if (absence.personId !== person.id || absence.date > throughDate) continue;
    dailyChanges.set(
      absence.date,
      (dailyChanges.get(absence.date) || 0) + absence.minutesOwed,
    );
  }

  let balance = 0;
  for (const [, change] of [...dailyChanges].sort(([a], [b]) => a.localeCompare(b))) {
    balance += change;
  }
  return balance;
};

export const biweeklyPeriodLabel = (dateValue: string) => {
  const [year, month, day] = dateValue.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const monthName = date.toLocaleDateString('es-GT', { month: 'long', year: 'numeric' });
  const finalDay = new Date(year, month, 0).getDate();
  return day <= 15 ? `1–15 de ${monthName}` : `16–${finalDay} de ${monthName}`;
};
