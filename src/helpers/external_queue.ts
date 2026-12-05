// What a source outside Music Assistant has lined up to play next. There is no
// queue to read that from, so the source has to be one the server can ask, and
// Spotify is the only one that tells.
import { resolveExternalSource } from "@/composables/externalSource";
import { Player, PlayerQueue } from "@/plugins/api/interfaces";

/** Id a Spotify session takes in a player's source list. */
const SPOTIFY_SOURCE_ID = "spotify";

/**
 * The id of the player to ask for what its external source plays next, or
 * undefined when there is nothing to ask.
 *
 * That takes a Spotify session that has taken the player over. Any other source
 * (a TV input, AirPlay, line-in) answers undefined, as does a queue playing on
 * the player: its own items are the queue.
 *
 * Pass the queue belonging to the same player, i.e. `resolvePlayerQueue(player)`.
 */
export function resolveExternalQueuePlayerId(
  player: Player | undefined,
  playerQueue: PlayerQueue | undefined,
): string | undefined {
  if (!player || player.powered === false) return undefined;
  const source = resolveExternalSource(player, playerQueue);
  return source?.id === SPOTIFY_SOURCE_ID ? player.player_id : undefined;
}
