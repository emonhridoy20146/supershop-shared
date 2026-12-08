import { describe, expect, it } from "vitest";
import {
  activeDisplayPlaylist,
  createDisplayPlaylistBodySchema,
  recordDisplayPlaysBodySchema,
} from "./display-ads";

const ID = (n: number) => `0190f0e0-0000-7000-8000-${String(n).padStart(12, "0")}`;
const BRANCH = ID(900);
const OTHER = ID(901);
// 2026-12-08 is a Tuesday (ISO 2). 04:00Z = 10:00 in Dhaka.
const TUESDAY_10AM = Date.parse("2026-12-08T04:00:00Z");

function playlist(
  id: number,
  name: string,
  schedules: Array<
    Partial<{
      branchId: string | null;
      priority: number;
      startsOn: string | null;
      endsOn: string | null;
      daysOfWeek: number[];
      windows: { from: string; to: string }[];
    }>
  >,
  isActive = true,
) {
  return {
    id: ID(id),
    name,
    isActive,
    schedules: schedules.map((s) => ({
      branchId: null,
      priority: 0,
      startsOn: null,
      endsOn: null,
      daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
      windows: [],
      ...s,
    })),
  };
}

describe("activeDisplayPlaylist", () => {
  it("picks nothing when no schedule is open", () => {
    const lists = [playlist(1, "Weekend", [{ daysOfWeek: [5, 6] }]), playlist(2, "None", [])];
    expect(activeDisplayPlaylist(lists, BRANCH, TUESDAY_10AM)).toBeNull();
  });

  it("honours windows, branch, date range and active flag", () => {
    const lists = [
      playlist(1, "Evening", [{ windows: [{ from: "17:00", to: "22:00" }] }]),
      playlist(2, "Other branch", [{ branchId: OTHER }]),
      playlist(3, "Expired", [{ endsOn: "2026-12-07" }]),
      playlist(4, "Future", [{ startsOn: "2026-12-09" }]),
      playlist(5, "Off", [{}], false),
      playlist(6, "Morning", [{ windows: [{ from: "08:00", to: "12:00" }] }]),
    ];
    expect(activeDisplayPlaylist(lists, BRANCH, TUESDAY_10AM)?.name).toBe("Morning");
  });

  it("highest priority wins, then own branch, then name", () => {
    const low = playlist(1, "A low", [{ priority: 1 }]);
    const high = playlist(2, "Z high", [{ priority: 5 }]);
    expect(activeDisplayPlaylist([low, high], BRANCH, TUESDAY_10AM)?.name).toBe("Z high");
    const all = playlist(3, "A all", [{ priority: 5 }]);
    const own = playlist(4, "Z own", [{ priority: 5, branchId: BRANCH }]);
    expect(activeDisplayPlaylist([all, own], BRANCH, TUESDAY_10AM)?.name).toBe("Z own");
    const b = playlist(5, "B", [{}]);
    const a = playlist(6, "A", [{}]);
    expect(activeDisplayPlaylist([b, a], BRANCH, TUESDAY_10AM)?.name).toBe("A");
  });

  it("accepts DTO-shaped schedules with a branch ref", () => {
    const schedule = {
      branch: { id: OTHER },
      priority: 0,
      startsOn: null,
      endsOn: null,
      daysOfWeek: [2],
      windows: [],
    };
    const dto = { id: ID(1), name: "Dto", isActive: true, schedules: [schedule] };
    expect(activeDisplayPlaylist([dto], BRANCH, TUESDAY_10AM)).toBeNull();
    expect(activeDisplayPlaylist([dto], OTHER, TUESDAY_10AM)?.name).toBe("Dto");
  });
});

describe("display playlist schemas", () => {
  const item = { id: ID(10), fileId: ID(11), durationSeconds: 10 };
  it("validates items, durations and schedule ranges", () => {
    expect(
      createDisplayPlaylistBodySchema.safeParse({ id: ID(1), name: "Ads", items: [item] }).success,
    ).toBe(true);
    expect(
      createDisplayPlaylistBodySchema.safeParse({
        id: ID(1),
        name: "Ads",
        items: [{ ...item, durationSeconds: 2 }],
      }).success,
    ).toBe(false);
    expect(
      createDisplayPlaylistBodySchema.safeParse({ id: ID(1), name: "Ads", items: [item, item] })
        .success,
    ).toBe(false);
    expect(
      createDisplayPlaylistBodySchema.safeParse({
        id: ID(1),
        name: "Ads",
        items: [item],
        schedules: [{ daysOfWeek: [1], startsOn: "2026-12-10", endsOn: "2026-12-01" }],
      }).success,
    ).toBe(false);
  });

  it("refuses duplicate play ids", () => {
    const play = {
      id: ID(20),
      playlistId: ID(1),
      itemId: ID(10),
      startedAt: "2026-12-08T04:00:00.000Z",
      playedMs: 10000,
      completed: true,
    };
    expect(recordDisplayPlaysBodySchema.safeParse({ plays: [play] }).success).toBe(true);
    expect(recordDisplayPlaysBodySchema.safeParse({ plays: [play, play] }).success).toBe(false);
  });
});
