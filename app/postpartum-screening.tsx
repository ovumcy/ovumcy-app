import { useEffect, useState } from "react";

import {
  clearPostpartumScreeningIntent,
  readPostpartumScreeningIntent,
} from "../src/ui/navigation/route-intent";
import { ScreeningScreen } from "../src/ui/screens/postpartum/ScreeningScreen";

export default function PostpartumScreeningRoute() {
  // The coarse view intent (questionnaire | history) arrives in memory, never
  // as a query param. Read once on mount, then cleared; the screen re-derives
  // everything else from storage/service.
  const [view] = useState(readPostpartumScreeningIntent);
  useEffect(() => {
    clearPostpartumScreeningIntent();
  }, []);
  return <ScreeningScreen initialView={view} />;
}
