/** The anchor of a heading on a generated page. */
export const slugId = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
