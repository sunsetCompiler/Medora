const REPLACEMENTS: Record<string, string> = {
  "0": "0",
  "1": "1",
  "5": "5",

  "|": " ",
  "/": " ",
  "\\": " ",
  "-": " ",
  "_": " ",
  ".": " ",
  ",": " ",
  ":": " ",
  ";": " ",
  "(": " ",
  ")": " ",
};

export function normalizeOCRText(text: string): string {
  let output = text.toLowerCase();

  /*
   * Common OCR punctuation
   */

  for (const [from, to] of Object.entries(REPLACEMENTS)) {
    output = output.split(from).join(to);
  }

  /*
   * Insert spaces between letters and numbers.
   *
   * Crocin650
   * ->
   * Crocin 650
   */

  output = output.replace(
    /([a-z])(\d)/gi,
    "$1 $2"
  );

  output = output.replace(
    /(\d)([a-z])/gi,
    "$1 $2"
  );

  /*
   * Collapse whitespace
   */

  output = output.replace(/\s+/g, " ");

  /*
   * Remove dosage units from search string.
   *
   * 650mg
   * ->
   * 650
   */

  output = output.replace(
    /\b(\d+)\s*(mg|ml|mcg|g|iu)\b/g,
    "$1"
  );

  return output.trim();
}

export function extractDosages(
  text: string
): number[] {
  const matches =
    text.match(/\b\d+\b/g) ?? [];

  return matches.map(Number);
}