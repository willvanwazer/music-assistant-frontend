import { resolveExternalLyricsTrack } from "@/helpers/external_lyrics";
import {
  MediaType,
  type Player,
  type PlayerMedia,
  type PlayerQueue,
} from "@/plugins/api/interfaces";
import { describe, expect, it } from "vitest";

const SOURCE_ID = "spotify_connect--abc://audio_source/main";

function playerMedia(overrides: Partial<PlayerMedia> = {}): PlayerMedia {
  return {
    uri: SOURCE_ID,
    media_type: MediaType.AUDIO_SOURCE,
    title: "Song",
    artist: "Artist",
    album: null,
    image_url: null,
    palette: null,
    duration: 200,
    source_id: null,
    elapsed_time: 10,
    elapsed_time_last_updated: 0,
    queue_item_id: null,
    ...overrides,
  };
}

/** A player taken over by Spotify Connect, with only the fields that are read. */
function player(overrides: Partial<Player> = {}): Player {
  return {
    player_id: "kitchen",
    powered: true,
    active_source: SOURCE_ID,
    source_list: [{ id: SOURCE_ID, name: "Spotify Connect" }],
    current_media: playerMedia(),
    ...overrides,
  } as Player;
}

describe("resolveExternalLyricsTrack", () => {
  it("describes the track an external source is playing", () => {
    expect(resolveExternalLyricsTrack(player(), undefined)).toEqual({
      key: expect.any(String),
      playerId: "kitchen",
      title: "Song",
      artist: "Artist",
    });
  });

  it("leaves a queue's playback to its queue item", () => {
    const queue = { queue_id: "kitchen", active: true } as PlayerQueue;

    expect(resolveExternalLyricsTrack(player(), queue)).toBeUndefined();
    // the own queue is the active source before it shows up in the client
    expect(
      resolveExternalLyricsTrack(
        player({ active_source: "kitchen" }),
        undefined,
      ),
    ).toBeUndefined();
  });

  it("needs a player that is on and has a source playing", () => {
    expect(resolveExternalLyricsTrack(undefined, undefined)).toBeUndefined();
    expect(
      resolveExternalLyricsTrack(player({ powered: false }), undefined),
    ).toBeUndefined();
    expect(
      resolveExternalLyricsTrack(player({ active_source: null }), undefined),
    ).toBeUndefined();
    expect(
      resolveExternalLyricsTrack(player({ current_media: null }), undefined),
    ).toBeUndefined();
  });

  // a source that reports nothing shows under its own name, with no artist
  it.each([
    { title: "Spotify Connect", artist: null },
    { title: null, artist: "Artist" },
    { title: "Song", artist: "  " },
  ])("needs both a title and an artist: $title / $artist", (media) => {
    expect(
      resolveExternalLyricsTrack(
        player({ current_media: playerMedia(media) }),
        undefined,
      ),
    ).toBeUndefined();
  });

  describe("key", () => {
    function keyOf(overrides: Partial<Player> = {}): string | undefined {
      return resolveExternalLyricsTrack(player(overrides), undefined)?.key;
    }

    function withTrackUri(
      trackUri: unknown,
      media: Partial<PlayerMedia> = {},
    ): Partial<Player> {
      return {
        current_media: playerMedia({
          custom_data: { track_uri: trackUri },
          ...media,
        }),
      };
    }

    it("stays the same while the track plays on", () => {
      expect(
        keyOf({
          current_media: playerMedia({ elapsed_time: 90, image_url: "art" }),
        }),
      ).toBe(keyOf());
    });

    it("follows the track uri when the source reports one", () => {
      const first = keyOf(withTrackUri("spotify:track:1"));

      expect(keyOf(withTrackUri("spotify:track:2"))).not.toBe(first);
      // the uri names the track, so a retitled one is still the same track
      expect(
        keyOf(withTrackUri("spotify:track:1", { title: "Song - Remastered" })),
      ).toBe(first);
    });

    it("follows the title and artist without a track uri", () => {
      const first = keyOf();

      expect(
        keyOf({ current_media: playerMedia({ title: "Other song" }) }),
      ).not.toBe(first);
      expect(
        keyOf({ current_media: playerMedia({ artist: "Other artist" }) }),
      ).not.toBe(first);
    });

    it.each([null, "", 42])(
      "falls back to the title and artist for the track uri %j",
      (trackUri) => {
        expect(keyOf(withTrackUri(trackUri))).toBe(keyOf());
        expect(
          keyOf({ current_media: playerMedia({ custom_data: null }) }),
        ).toBe(keyOf());
      },
    );

    it("differs per player playing the same track", () => {
      expect(keyOf({ player_id: "office" })).not.toBe(keyOf());
    });
  });
});
