export const softyRoyalPlanner = 'https://softyroyal.de/';
export const softyRoyalIdPattern = /^[a-z\d_-]{1,64}$/i;

export function softyRoyalPlanUrl(id?: string) {
  return id ? `${softyRoyalPlanner}?t=${id}` : softyRoyalPlanner;
}

export function softyRoyalPreviewUrl(id?: string) {
  return id && `${softyRoyalPlanner}backend/tracks/${id}/preview.png`;
}

export function softyRoyalPlanId(value: string): string | undefined {
  const input = value.trim();
  if (softyRoyalIdPattern.test(input)) {
    return input;
  }
  if (!/^https:\/\//i.test(input)) {
    return undefined;
  }
  try {
    const url = new URL(input);
    const id = url.searchParams.get('t');
    if ((url.origin == 'https://softyroyal.de' || url.origin == 'https://www.softyroyal.de') &&
        url.pathname == '/' && !url.username && !url.password && id && softyRoyalIdPattern.test(id)) {
      return id;
    }
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
  }
  return undefined;
}
