const UNSPECIFIED_WORK_PLACE_NAMES = new Set([
  "미지정",
  "근무지미지정",
  "미지정근무지",
  "업체미지정",
]);

const getWorkPlaceName = (workPlace) => {
  const value = typeof workPlace === "string" ? workPlace : workPlace?.work_place;
  return String(value || "").trim();
};

export const isSpecifiedWorkPlace = (workPlace) => {
  const name = getWorkPlaceName(workPlace);
  if (!name) return false;
  return !UNSPECIFIED_WORK_PLACE_NAMES.has(name.replace(/\s/g, ""));
};

export const normalizeUserWorkPlaceNames = (workPlaces) => {
  if (!Array.isArray(workPlaces)) return [];

  return Array.from(new Set(
    workPlaces
      .filter(isSpecifiedWorkPlace)
      .map(getWorkPlaceName)
  ));
};
