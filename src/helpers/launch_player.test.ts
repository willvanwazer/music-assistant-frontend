import { selectPlayingPlayerAtLaunch } from "@/helpers/launch_player";
import { PlaybackState, type Player } from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";

/** A player with only the fields the launch selection reads. */
function player(
  playerId: string,
  playbackState = PlaybackState.IDLE,
  overrides: Partial<Player> = {},
): Player {
  return {
    player_id: playerId,
    playback_state: playbackState,
    ...overrides,
  } as Player;
}

describe("selectPlayingPlayerAtLaunch", () => {
  it("picks the playing player over a silent remembered one", () => {
    const remembered = player("office");
    const kitchen = player("kitchen", PlaybackState.PLAYING);

    expect(selectPlayingPlayerAtLaunch(remembered, [remembered, kitchen])).toBe(
      "kitchen",
    );
  });

  it("leaves a remembered player that is playing alone", () => {
    const remembered = player("office", PlaybackState.PLAYING);
    const kitchen = player("kitchen", PlaybackState.PLAYING);

    expect(
      selectPlayingPlayerAtLaunch(remembered, [kitchen, remembered]),
    ).toBeUndefined();
  });

  it("does not count a paused player as playing", () => {
    const remembered = player("office");
    const kitchen = player("kitchen", PlaybackState.PAUSED);

    expect(
      selectPlayingPlayerAtLaunch(remembered, [remembered, kitchen]),
    ).toBeUndefined();
  });

  it("picks a playing player over a remembered one that is only paused", () => {
    const remembered = player("office", PlaybackState.PAUSED);
    const kitchen = player("kitchen", PlaybackState.PLAYING);

    expect(selectPlayingPlayerAtLaunch(remembered, [remembered, kitchen])).toBe(
      "kitchen",
    );
  });

  it("picks the playing player when none is remembered or it is not known", () => {
    const kitchen = player("kitchen", PlaybackState.PLAYING);

    expect(selectPlayingPlayerAtLaunch(undefined, [kitchen])).toBe("kitchen");
  });

  it("takes the first of several playing players in the given order", () => {
    const attic = player("attic", PlaybackState.PLAYING);
    const kitchen = player("kitchen", PlaybackState.PLAYING);

    expect(selectPlayingPlayerAtLaunch(undefined, [kitchen, attic])).toBe(
      "kitchen",
    );
    expect(selectPlayingPlayerAtLaunch(undefined, [attic, kitchen])).toBe(
      "attic",
    );
  });

  // an external source plays without a queue, which is all that sets it apart
  it("counts a player playing an external source like any other", () => {
    const kitchen = player("kitchen", PlaybackState.PLAYING, {
      active_source: "spotify_connect--abc://audio_source/main",
    });

    expect(selectPlayingPlayerAtLaunch(player("office"), [kitchen])).toBe(
      "kitchen",
    );
  });

  // the caller lists what may be selected: a synced member that is playing is
  // not in there, its leader is
  it("only ever picks from the players it is given", () => {
    const leader = player("leader", PlaybackState.PLAYING);

    expect(selectPlayingPlayerAtLaunch(undefined, [leader])).toBe("leader");
    expect(selectPlayingPlayerAtLaunch(undefined, [])).toBeUndefined();
  });
});
