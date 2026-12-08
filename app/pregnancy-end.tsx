import { useEffect, useState } from "react";

import {
  clearPregnancyEndIntent,
  readPregnancyEndIntent,
} from "../src/ui/navigation/route-intent";
import { PregnancyEndScreen } from "../src/ui/screens/pregnancy/PregnancyEndScreen";

export default function PregnancyEndRoute() {
  // The coarse intent arrives in memory, never as a query param (the route
  // stays neutral in navigation state and the web URL). Read once on mount,
  // then cleared; the screen re-derives everything else from storage/service.
  const [reason] = useState(readPregnancyEndIntent);
  useEffect(() => {
    clearPregnancyEndIntent();
  }, []);
  return <PregnancyEndScreen reasonParam={reason ?? undefined} />;
}
