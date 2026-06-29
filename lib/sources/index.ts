// Dispatch de scan selon le type de source.
import type { SourceType } from "../enums";
import { scanKick } from "./kick";
import { scanTwitch } from "./twitch";
import type { DiscoveredItem, ScanContext } from "./types";
import { scanYouTube } from "./youtube";

export async function scanSource(
  type: SourceType,
  ctx: ScanContext,
): Promise<DiscoveredItem[]> {
  switch (type) {
    case "youtube":
      return scanYouTube(ctx);
    case "twitch":
      return scanTwitch(ctx);
    case "kick":
      return scanKick(ctx);
    default:
      return [];
  }
}

export type { DiscoveredItem, ScanContext } from "./types";
