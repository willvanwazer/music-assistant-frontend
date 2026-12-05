<!--
  A single row for a track an external source (a Spotify session) is playing or
  has lined up, in the fullscreen player's queue panel.

  Looks like QueueListItem and is read-only: the source owns its list, so the
  row takes no click and offers no menu or reordering.
-->
<template>
  <div
    class="qitem"
    :class="{ 'qitem--playing': playing, 'qitem--mobile': isMobile }"
    :aria-current="playing ? 'true' : undefined"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
  >
    <!-- thumbnail (with now-playing equalizer overlay) -->
    <div class="qitem__thumb">
      <img
        v-if="media.image_url"
        :src="getMediaImageUrl(media.image_url)"
        alt=""
        loading="lazy"
      />
      <div v-if="playing && isPlaying" class="qitem__eq" aria-hidden="true">
        <NowPlayingBadge :show-badge="false" :show-icon="true" />
      </div>
    </div>

    <!-- title + subtitle -->
    <div class="qitem__body">
      <MarqueeText :disabled="!marqueeActive">
        <span class="qitem__title">{{ media.title }}</span>
      </MarqueeText>
      <div v-if="media.artist" class="qitem__subtitle">
        <MarqueeText class="qitem__artist" :disabled="!marqueeActive">
          <span>{{ media.artist }}</span>
        </MarqueeText>
      </div>
    </div>

    <!-- media without a fixed length (a live source) simply shows nothing -->
    <span v-if="media.duration" class="qitem__duration">{{
      formatDuration(media.duration)
    }}</span>
  </div>
</template>

<script setup lang="ts">
import MarqueeText from "@/components/MarqueeText.vue";
import NowPlayingBadge from "@/components/NowPlayingBadge.vue";
import { formatDuration, getMediaImageUrl } from "@/helpers/utils";
import { PlayerMedia } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { computed, ref } from "vue";

interface Props {
  media: PlayerMedia;
  // Whether this is the track the source is on, rather than one it has lined up.
  playing?: boolean;
  // Whether the player is actually rendering audio (drives the equalizer).
  isPlaying?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  playing: false,
  isPlaying: false,
});

const hovered = ref(false);

// As in QueueListItem: only the now-playing track scrolls its title, or a row
// while it is hovered.
const marqueeActive = computed(() => props.playing || hovered.value);

// The mobile layout drops the duration, as QueueListItem does.
const isMobile = computed(() => store.mobileLayout);
</script>

<style scoped>
/* Mirrors the row styling of QueueListItem, minus everything interactive. */
.qitem {
  --qitem-text-2: color-mix(
    in srgb,
    var(--text-color, currentColor) 66%,
    transparent
  );
  --qitem-text-3: color-mix(
    in srgb,
    var(--text-color, currentColor) 48%,
    transparent
  );
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border-radius: 10px;
  color: var(--text-color, currentColor);
  user-select: none;
}

/* Now playing: a soft neutral fill; the title carries the accent. */
.qitem--playing {
  background: color-mix(
    in srgb,
    var(--text-color, currentColor) 10%,
    transparent
  );
}

.qitem__thumb {
  position: relative;
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  border-radius: 3px;
  overflow: hidden;
  /* stands in for artwork the source did not send */
  background: color-mix(
    in srgb,
    var(--text-color, currentColor) 10%,
    transparent
  );
}

.qitem__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.qitem__eq {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
}

.qitem__body {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
}

.qitem__title {
  font-size: var(--queue-title-size, 0.84375rem);
  font-weight: 600;
  line-height: 1.3;
}

.qitem--playing .qitem__title {
  color: var(--primary);
}

.qitem__subtitle {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 1px;
  font-size: var(--queue-subtitle-size, 0.75rem);
  color: var(--qitem-text-2);
}

.qitem__artist {
  min-width: 0;
  overflow: hidden;
}

.qitem__duration {
  flex: 0 0 auto;
  white-space: nowrap;
  font-size: 12px;
  color: var(--qitem-text-3);
  font-variant-numeric: tabular-nums;
}

.qitem--mobile .qitem__duration {
  display: none;
}
</style>
