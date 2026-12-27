import { appStorage } from "../src/services/app-bootstrap-service";
import { buyPregnancyModule } from "../src/services/pregnancy-begun-purchase-service";
import { PregnancyUnlockScreen } from "../src/ui/screens/pregnancy/PregnancyUnlockScreen";

const purchase = () => buyPregnancyModule(appStorage);

export default function PregnancyUnlockRoute() {
  return <PregnancyUnlockScreen purchase={purchase} />;
}
