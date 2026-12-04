// Which player the app opens on.
import { PlaybackState, Player } from "@/plugins/api/interfaces";

/**
 * The player to open the app on because it is the one playing, or undefined
 * when nothing overrides the regular default.
 *
 * Opening the app is mostly done to look at or control what is playing, so a
 * playing player outranks a remembered one that is silent. A remembered player
 * that is playing itself stays the default, and a paused player does not count:
 * it would take the remembered player's place for something nobody hears.
 * Whether a queue or an external source is playing makes no difference.
 *
 * Pass the players that may be selected in the order they are listed in; with
 * several playing the first one is picked.
 */
export function selectPlayingPlayerAtLaunch(
  rememberedPlayer: Player | undefined,
  selectablePlayers: Player[],
): string | undefined {
  if (rememberedPlayer?.playback_state === PlaybackState.PLAYING) {
    return undefined;
  }
  return selectablePlayers.find(
    (player) => player.playback_state === PlaybackState.PLAYING,
  )?.player_id;
}
