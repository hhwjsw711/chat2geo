import useROIStore from "@/features/maps/stores/use-roi-store";
import useMapLayersStore from "@/features/maps/stores/use-map-layer-store";
import { useButtonsStore } from "@/stores/use-buttons-store";

export function resetChatStores() {
  useROIStore.getState().reset();
  useButtonsStore.getState().reset();
  useMapLayersStore.getState().reset();
}
