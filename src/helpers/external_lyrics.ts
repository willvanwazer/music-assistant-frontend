// Lyrics for a track a player plays from a source outside Music Assistant, such
// as Spotify Connect: there is no queue item to take the track from, so it is
// told apart by what the player reports about it.
import { resolveExternalSource } from "@/composables/externalSource";
import { Player, PlayerQueue } from "@/plugins/api/interfaces";

/** Name of the `current_media.custom_data` entry holding the playing track's uri. */
const CUSTOM_DATA_TRACK_URI = "track_uri";

/**
 * A track playing from an external source, as far as lyrics are concerned.
 */
export interface ExternalLyricsTrack {
  /** Identifies the track on its player: a different key is a different track. */
  key: string;
  /** The player to ask the lyrics of. */
  playerId: string;
  title: string;
  artist: string;
}

/**
 * The track an external source is playing on a player, or undefined when there
 * is none lyrics could be looked up for.
 *
 * That takes a source that has taken the player over and reports both a title
 * and an artist: a source saying nothing lands its own name in the title, which
 * is no track. A queue playing on the player always answers undefined, as its
 * current item is where the lyrics come from.
 *
 * Pass the queue belonging to the same player, i.e. `resolvePlayerQueue(player)`.
 */
export function resolveExternalLyricsTrack(
  player: Player | undefined,
  playerQueue: PlayerQueue | undefined,
): ExternalLyricsTrack | undefined {
  if (!player || player.powered === false) return undefined;
  if (!resolveExternalSource(player, playerQueue)) return undefined;

  const media = player.current_media;
  const title = media?.title?.trim();
  const artist = media?.artist?.trim();
  if (!media || !title || !artist) return undefined;

  // the uri names the track exactly; the title and artist are the next best
  // thing for a source that does not report one
  const trackUri = media.custom_data?.[CUSTOM_DATA_TRACK_URI];
  const track =
    typeof trackUri === "string" && trackUri ? [trackUri] : [title, artist];

  return {
    key: JSON.stringify([player.player_id, ...track]),
    playerId: player.player_id,
    title,
    artist,
  };
}
