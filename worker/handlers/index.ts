// Table de dispatch type de job -> handler.
import type { JobType } from "../../lib/enums";
import { handleDiscover } from "./discover";
import { handleIngest } from "./ingest";
import { handleSegment } from "./segment";
import { handleTitle } from "./title";
import { handleRender } from "./render";
import { handlePublish } from "./publish";
import { handleCompile } from "./compile";
import { handleCollectStats } from "./collectStats";

type Handler = (payload: Record<string, unknown>) => Promise<void>;

export const handlers: Record<JobType, Handler> = {
  discover: handleDiscover,
  ingest: handleIngest,
  segment: handleSegment,
  title: handleTitle,
  render: handleRender,
  publish: handlePublish,
  compile: handleCompile,
  "collect-stats": handleCollectStats,
};
