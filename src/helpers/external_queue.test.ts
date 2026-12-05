import { resolveExternalQueuePlayerId } from "@/helpers/external_queue";
import { type Player, type PlayerQueue } from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";

/** A player a Spotify session has taken over, with only the fields that are read. */
function player(overrides: Partial<Player> = {}): Player {
  return {
    player_id: "kitchen",
    powered: true,
    active_source: "spotify",
    source_list: [{ id: "spotify", name: "Spotify" }],
    ...overrides,
  } as Player;
}

describe("resolveExternalQueuePlayerId", () => {
  it("names the player a Spotify session plays on", () => {
    expect(resolveExternalQueuePlayerId(player(), undefined)).toBe("kitchen");
  });

  it.each(["tv", "airplay", "line-in", "spotify_connect--abc://main"])(
    "has nothing to ask the source %s for",
    (sourceId) => {
      expect(
        resolveExternalQueuePlayerId(
          player({
            active_source: sourceId,
            source_list: [
              { id: sourceId, name: "Other" },
              { id: "spotify", name: "Spotify" },
            ],
          } as Partial<Player>),
          undefined,
        ),
      ).toBeUndefined();
    },
  );

  it("leaves a queue's playback to its own items", () => {
    const queue = { queue_id: "kitchen", active: true } as PlayerQueue;

    expect(resolveExternalQueuePlayerId(player(), queue)).toBeUndefined();
    // the own queue is the active source before it shows up in the client
    expect(
      resolveExternalQueuePlayerId(
        player({ active_source: "kitchen" }),
        undefined,
      ),
    ).toBeUndefined();
  });

  it("needs a player that is on and has Spotify among its sources", () => {
    expect(resolveExternalQueuePlayerId(undefined, undefined)).toBeUndefined();
    expect(
      resolveExternalQueuePlayerId(player({ powered: false }), undefined),
    ).toBeUndefined();
    expect(
      resolveExternalQueuePlayerId(player({ active_source: null }), undefined),
    ).toBeUndefined();
    expect(
      resolveExternalQueuePlayerId(player({ source_list: [] }), undefined),
    ).toBeUndefined();
  });
});
