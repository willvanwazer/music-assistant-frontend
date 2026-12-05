// What a Spotify session has lined up on the active player, for the fullscreen
// player's queue panel. Such a session plays without a Music Assistant queue,
// so the list is asked of the server; it is read-only (Spotify's API can neither
// reorder it nor jump to an item) and stays clear of the queue list's machinery.
import { resolveExternalQueuePlayerId } from "@/helpers/external_queue";
import api from "@/plugins/api";
import { PlayerMedia } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { computed, ref, watch } from "vue";

/**
 * @param trackKey Identifies the track the session is playing: the list is asked
 *   for again when it changes, which is how it advances.
 */
export function useExternalQueue(trackKey: () => string | undefined) {
  // The player whose session has upcoming items to ask for, if any.
  const externalQueuePlayerId = computed(() =>
    resolveExternalQueuePlayerId(store.activePlayer, store.activePlayerQueue),
  );

  // The items the session plays next, in order. Undefined until the first
  // answer for this player is in.
  const externalQueueItems = ref<PlayerMedia[]>();

  // Numbers the lookups, so one a newer lookup has overtaken can tell.
  let loadGeneration = 0;

  const fetchExternalQueue = async (playerId: string) => {
    const generation = ++loadGeneration;
    let items: PlayerMedia[] = [];
    try {
      items = await api.getSpotifySessionQueue(playerId);
    } catch {
      // expected from a server without the Spotify provider, so it is not
      // reported: the panel says there is nothing to show
    }
    // a newer lookup started while awaiting; this result is stale
    if (generation !== loadGeneration) return;
    externalQueueItems.value = items;
  };

  // Ask while the queue panel is showing for such a session: as it opens, and
  // again for every track the session moves on to. Nothing polls in between.
  watch(
    [
      externalQueuePlayerId,
      () => store.showFullscreenPlayer && store.showQueueItems,
      trackKey,
    ],
    ([playerId, panelVisible], [previousPlayerId]) => {
      if (playerId !== previousPlayerId) {
        // another session's items must not be shown, not even briefly, and a
        // lookup still under way for it is void
        loadGeneration += 1;
        externalQueueItems.value = undefined;
      }
      if (playerId && panelVisible) fetchExternalQueue(playerId);
    },
    { immediate: true },
  );

  return { externalQueuePlayerId, externalQueueItems };
}
