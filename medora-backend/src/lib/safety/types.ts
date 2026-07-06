export interface LabelSection {
  label: string;
  text: string;
}

export interface IngredientLabelResult {
  ingredient: string;
  found: boolean;
  sections: LabelSection[];
  sourceUrl?: string;
}
