interface CalendarEvent {
  id: string;
  title: string;
  startsAt: string;
  location?: string;
  durationMin?: number;
  description?: string;
  reminderMin?: number;
}

function stamp(date: Date) {
  return `${date.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;
}

function escapeText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/**
 * Downloads a single-session .ics file, so the plan survives outside the app.
 * Passing `reminderMin` adds a real calendar alarm, which is what wakes the
 * phone when CORNERWORK is closed.
 */
export function downloadEventIcs(event: CalendarEvent) {
  const start = new Date(event.startsAt);
  if (Number.isNaN(start.getTime())) return;
  const minutes = Math.max(5, Math.min(300, Math.round(event.durationMin ?? 90)));
  const end = new Date(start.getTime() + minutes * 60 * 1000);
  const description = event.description ?? 'Private session from CORNERWORK.';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CORNERWORK//Crew session//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@cornerwork`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escapeText(event.title)}`,
    event.location ? `LOCATION:${escapeText(event.location)}` : '',
    `DESCRIPTION:${escapeText(description)}`,
    event.reminderMin
      ? [
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `TRIGGER:-PT${Math.max(0, Math.round(event.reminderMin))}M`,
          `DESCRIPTION:${escapeText(event.title)}`,
          'END:VALARM',
        ].join('\r\n')
      : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${event.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'crew-session'}.ics`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
