import { ApiGet } from "../../../services/api/requestJson";
import { normalizeUserWorkPlaceNames } from "../utils/workPlaces";

export const normalizeUserWorkPlaces = normalizeUserWorkPlaceNames;

export const fetchUserWorkPlaces = async ({ toast } = {}) => {
  const data = await ApiGet("/api/user-work-places/", { toast });
  return normalizeUserWorkPlaces(data?.work_places);
};
