import { BorzoAdapter } from "./borzo";
import { MockCourierAdapter } from "./mock";
import { PorterAdapter } from "./porter";
import { ShiprocketQuickAdapter } from "./shiprocket";
import type { CourierAdapter, LogisticsProviderId } from "./types";

export * from "./types";
export { BorzoAdapter } from "./borzo";
export { MockCourierAdapter } from "./mock";
export { PorterAdapter } from "./porter";
export { ShiprocketQuickAdapter } from "./shiprocket";

export function getCourierAdapter(
  provider?: LogisticsProviderId
): CourierAdapter {
  const id =
    provider ??
    (process.env.LOGISTICS_PROVIDER as LogisticsProviderId | undefined) ??
    "mock";

  switch (id) {
    case "borzo":
      return new BorzoAdapter();
    case "porter":
      return new PorterAdapter();
    case "shiprocket_quick":
      return new ShiprocketQuickAdapter();
    case "rapido":
    case "pidge":
      throw new Error(`[logistics] ${id} adapter is not implemented`);
    case "mock":
      if (process.env.NODE_ENV === "production") {
        throw new Error("[logistics] Mock courier is disabled in production");
      }
      return new MockCourierAdapter();
    default:
      throw new Error(`[logistics] Unsupported provider: ${id}`);
  }
}
