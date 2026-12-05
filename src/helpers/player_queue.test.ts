import { isPlayerQueueControlDisabled } from "@/helpers/player_queue";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { store } = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
}));

vi.mock("@/plugins/store", () => ({ store }));

/** A player the given external source has taken over. */
function playerOn(sourceId: string) {
  return {
    player_id: "kitchen",
    powered: true,
    active_source: sourceId,
    source_list: [{ id: sourceId, name: "Source" }],
  };
}

describe("isPlayerQueueControlDisabled", () => {
  beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key];
    Object.assign(store, {
      activePlayerId: "kitchen",
      activePlayer: { player_id: "kitchen", powered: true },
      activePlayerQueue: undefined,
      curQueueItem: undefined,
      showFullscreenPlayer: false,
      showQueueItems: false,
    });
  });

  it("is off without a queue to show", () => {
    expect(isPlayerQueueControlDisabled()).toBe(true);
  });

  it("is on for a queue, as long as the fullscreen player has an item to show", () => {
    store.activePlayerQueue = { queue_id: "kitchen", active: true };
    expect(isPlayerQueueControlDisabled()).toBe(false);

    store.showFullscreenPlayer = true;
    expect(isPlayerQueueControlDisabled()).toBe(true);

    // an open panel can always be closed again
    store.showQueueItems = true;
    expect(isPlayerQueueControlDisabled()).toBe(false);

    store.showQueueItems = false;
    store.curQueueItem = { queue_item_id: "item-1" };
    expect(isPlayerQueueControlDisabled()).toBe(false);
  });

  // such a session has no queue, and its upcoming items are still there to open
  it("is on for a Spotify session, in and out of the fullscreen player", () => {
    store.activePlayer = playerOn("spotify");
    expect(isPlayerQueueControlDisabled()).toBe(false);

    store.showFullscreenPlayer = true;
    expect(isPlayerQueueControlDisabled()).toBe(false);
  });

  it.each(["line-in", "airplay", "spotify_connect--abc://audio_source/main"])(
    "stays off for the external source %s",
    (sourceId) => {
      store.activePlayer = playerOn(sourceId);

      expect(isPlayerQueueControlDisabled()).toBe(true);
    },
  );
});
