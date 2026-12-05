import ExternalQueueItem from "@/layouts/default/PlayerOSD/ExternalQueueItem.vue";
import { MediaType, type PlayerMedia } from "@/plugins/api/interfaces";
import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/plugins/api", () => {
  const api = { baseUrl: "http://server" };
  return { api, default: api };
});

vi.mock("@/plugins/store", async () => {
  const { reactive } = await vi.importActual<typeof import("vue")>("vue");
  return { store: reactive({ mobileLayout: false }) };
});

enableAutoUnmount(afterEach);

function playerMedia(overrides: Partial<PlayerMedia> = {}): PlayerMedia {
  return {
    uri: "spotify:track:1",
    media_type: MediaType.TRACK,
    title: "Song",
    artist: "Artist",
    album: "Album",
    image_url: "https://images.example/cover.jpg",
    palette: null,
    duration: 185,
    source_id: null,
    elapsed_time: null,
    elapsed_time_last_updated: null,
    queue_item_id: null,
    ...overrides,
  };
}

function mountRow(props: {
  media: PlayerMedia;
  playing?: boolean;
  isPlaying?: boolean;
}) {
  return mount(ExternalQueueItem, {
    props,
    global: {
      stubs: {
        // the marquee measures its content, which there is no layout for here
        MarqueeText: { template: "<span><slot /></span>" },
        NowPlayingBadge: { template: "<i data-equalizer />" },
      },
    },
  });
}

describe("ExternalQueueItem", () => {
  it("shows the artwork, title, artist and length of an upcoming track", () => {
    const row = mountRow({ media: playerMedia() });

    expect(row.get("img").attributes("src")).toBe(
      "https://images.example/cover.jpg",
    );
    expect(row.get(".qitem__title").text()).toBe("Song");
    expect(row.get(".qitem__artist").text()).toBe("Artist");
    expect(row.get(".qitem__duration").text()).toBe("03:05");
    expect(row.classes()).not.toContain("qitem--playing");
    expect(row.attributes("aria-current")).toBeUndefined();
  });

  it("leaves out what the source did not send", () => {
    const row = mountRow({
      media: playerMedia({ artist: null, image_url: null, duration: null }),
    });

    expect(row.find("img").exists()).toBe(false);
    expect(row.find(".qitem__subtitle").exists()).toBe(false);
    expect(row.find(".qitem__duration").exists()).toBe(false);
  });

  it("marks the track the source is on, animated only while it sounds", async () => {
    const row = mountRow({ media: playerMedia(), playing: true });

    expect(row.classes()).toContain("qitem--playing");
    expect(row.attributes("aria-current")).toBe("true");
    expect(row.find("[data-equalizer]").exists()).toBe(false);

    await row.setProps({ isPlaying: true });
    expect(row.find("[data-equalizer]").exists()).toBe(true);
  });

  // Spotify's list can be neither reordered nor jumped around in
  it("offers nothing to act on", () => {
    const row = mountRow({ media: playerMedia() });

    expect(row.find("button").exists()).toBe(false);
    expect(row.attributes("role")).toBeUndefined();
    expect(row.attributes("tabindex")).toBeUndefined();
  });
});
