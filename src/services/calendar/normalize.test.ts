import { describe, expect, it } from "vitest";
import {
  eventRange,
  normalizeCalendar,
  normalizeEvent,
  readMeetingUrl,
  readSelfResponse,
  type GoogleEvent
} from "./normalize";

const context = {
  accountId: "cal_1",
  calendarRowId: "cal_1:primary",
  accountEmail: "harry@example.com"
};

describe("normalizeCalendar", () => {
  it("prefers the name the user gave a shared calendar", () => {
    const calendar = normalizeCalendar("cal_1", {
      id: "team@example.com",
      summary: "Team (owner's name)",
      summaryOverride: "Design team",
      backgroundColor: "#0b8043",
      selected: true,
      accessRole: "reader"
    });

    expect(calendar?.summary).toBe("Design team");
    expect(calendar?.id).toBe("cal_1:team@example.com");
    expect(calendar?.selected).toBe(true);
  });

  it("always starts the primary calendar selected", () => {
    // Google omits `selected` on the primary calendar surprisingly often; a
    // connection whose own calendar is off by default looks broken.
    const calendar = normalizeCalendar("cal_1", { id: "primary", primary: true });
    expect(calendar?.selected).toBe(true);
    expect(calendar?.is_primary).toBe(true);
  });

  it("drops an entry with no id", () => {
    expect(normalizeCalendar("cal_1", { summary: "Nameless" })).toBeNull();
  });
});

describe("eventRange", () => {
  it("reads a timed event as instants", () => {
    const range = eventRange({
      start: { dateTime: "2026-09-05T09:30:00+02:00" },
      end: { dateTime: "2026-09-05T10:15:00+02:00" }
    });

    expect(range?.allDay).toBe(false);
    expect(new Date(range!.endAt).getTime() - new Date(range!.startAt).getTime()).toBe(
      45 * 60_000
    );
  });

  it("anchors an all-day event to local midnight, with an exclusive end", () => {
    const range = eventRange({ start: { date: "2026-09-05" }, end: { date: "2026-09-06" } });

    expect(range?.allDay).toBe(true);
    expect(new Date(range!.startAt).getHours()).toBe(0);
    expect(new Date(range!.endAt).getDate()).toBe(6);
  });

  it("gives a zero-length event a visible minute", () => {
    const range = eventRange({
      start: { dateTime: "2026-09-05T09:00:00Z" },
      end: { dateTime: "2026-09-05T09:00:00Z" }
    });

    expect(new Date(range!.endAt).getTime() - new Date(range!.startAt).getTime()).toBe(60_000);
  });

  it("returns null when there is no start at all", () => {
    expect(eventRange({ end: { dateTime: "2026-09-05T09:00:00Z" } })).toBeNull();
  });
});

describe("readMeetingUrl", () => {
  it("prefers Google's own field", () => {
    expect(
      readMeetingUrl({
        hangoutLink: "https://meet.google.com/abc-defg-hij",
        location: "https://zoom.us/j/123"
      })
    ).toBe("https://meet.google.com/abc-defg-hij");
  });

  it("falls back to a video conference entry point", () => {
    expect(
      readMeetingUrl({
        conferenceData: {
          entryPoints: [
            { entryPointType: "phone", uri: "tel:+1-555" },
            { entryPointType: "video", uri: "https://example.zoom.us/j/999" }
          ]
        }
      })
    ).toBe("https://example.zoom.us/j/999");
  });

  it("finds a link written into the notes, without trailing prose", () => {
    expect(
      readMeetingUrl({ description: "Join at https://zoom.us/j/12345, see you there." })
    ).toBe("https://zoom.us/j/12345");
  });

  it("is null when there is nothing to join", () => {
    expect(readMeetingUrl({ location: "Meeting room 3" })).toBeNull();
  });
});

describe("readSelfResponse", () => {
  it("treats an event with no attendees as your own", () => {
    expect(readSelfResponse({}, "harry@example.com")).toBe("accepted");
  });

  it("reads the row Google marks as self", () => {
    expect(
      readSelfResponse(
        { attendees: [{ email: "other@example.com" }, { self: true, responseStatus: "declined" }] },
        "harry@example.com"
      )
    ).toBe("declined");
  });

  it("matches on address when `self` is missing", () => {
    expect(
      readSelfResponse(
        { attendees: [{ email: "HARRY@example.com", responseStatus: "tentative" }] },
        "harry@example.com"
      )
    ).toBe("tentative");
  });

  it("counts an invitation you cannot find yourself on as a commitment", () => {
    expect(
      readSelfResponse({ attendees: [{ email: "room-3@example.com" }] }, "harry@example.com")
    ).toBe("accepted");
  });
});

describe("normalizeEvent", () => {
  const base: GoogleEvent = {
    id: "evt_1",
    summary: "Standup",
    status: "confirmed",
    htmlLink: "https://calendar.google.com/event?eid=1",
    start: { dateTime: "2026-09-05T09:30:00Z" },
    end: { dateTime: "2026-09-05T09:45:00Z" },
    attendees: [{ self: true, responseStatus: "accepted" }, { email: "a@example.com" }],
    colorId: "11"
  };

  it("maps an event onto a storable row", () => {
    const event = normalizeEvent(base, context);

    expect(event).toMatchObject({
      id: "cal_1:primary:evt_1",
      event_id: "evt_1",
      title: "Standup",
      all_day: false,
      attendee_count: 2,
      self_response: "accepted",
      color: "#d50000"
    });
  });

  it("labels an untitled event rather than leaving the UI to invent one", () => {
    expect(normalizeEvent({ ...base, summary: undefined }, context)?.title).toBe("(no title)");
  });

  it("drops an event it cannot place on a timeline", () => {
    expect(normalizeEvent({ ...base, start: null, end: null }, context)).toBeNull();
  });

  it("survives fields arriving in the wrong shape", () => {
    const event = normalizeEvent(
      { ...base, location: 42 as unknown as string, attendees: "nope" as unknown as [] },
      context
    );

    expect(event?.location).toBeNull();
    expect(event?.attendee_count).toBe(0);
  });
});
