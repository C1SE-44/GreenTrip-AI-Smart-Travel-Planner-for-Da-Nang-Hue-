export interface ExplanationNarrativeFact {
  relationship: string;
  targetLabel: string;
}

export interface ExplanationPersonalizationEvidence {
  interestLabel: string;
  targetLabel: string;
  targetType: 'Activity' | 'Category';
}

export interface ExplanationNarrativeInput {
  poiName?: string | null;
  facts: ExplanationNarrativeFact[];
  personalizationEvidence: ExplanationPersonalizationEvidence[];
}

function uniqueLabels(values: string[]): string[] {
  const seen = new Set<string>();
  return values
    .map((value) => value.trim())
    .filter((value) => {
      const key = value.toLocaleLowerCase('vi-VN');
      if (!value || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function joinVietnamese(values: string[]): string {
  if (values.length < 2) return values[0] ?? '';
  if (values.length === 2) return `${values[0]} và ${values[1]}`;
  return `${values.slice(0, -1).join(', ')} và ${values[values.length - 1]}`;
}

export function generateExplanationParagraph({
  poiName,
  facts,
  personalizationEvidence,
}: ExplanationNarrativeInput): string {
  const sentences: string[] = [];
  const name = poiName?.trim();
  const categories = uniqueLabels(
    facts.filter((fact) => fact.relationship === 'IN_CATEGORY').map((fact) => fact.targetLabel),
  );
  const activities = uniqueLabels(
    facts.filter((fact) => fact.relationship === 'OFFERS_ACTIVITY').map((fact) => fact.targetLabel),
  );
  const locations = uniqueLabels(
    facts.filter((fact) => fact.relationship === 'LOCATED_IN').map((fact) => fact.targetLabel),
  );

  const supportedMatches = personalizationEvidence.filter(
    (match) => match.interestLabel.trim() && match.targetLabel.trim(),
  );
  if (supportedMatches.length > 0) {
    const matchClauses = supportedMatches.map(({ interestLabel, targetLabel, targetType }) =>
      `sở thích ${interestLabel.trim()} được đối chiếu với ${targetType === 'Activity' ? 'hoạt động' : 'danh mục'} ${targetLabel.trim()}`,
    );
    sentences.push(`Trong kết quả gợi ý, ${matchClauses.join('; ')} của địa điểm này.`);
  }

  if (categories.length > 0) {
    sentences.push(`${name ? `${name} ` : 'Địa điểm này '}thuộc danh mục ${joinVietnamese(categories)}.`);
  }
  if (activities.length > 0) {
    sentences.push(`Thông tin hiện có ghi nhận các hoạt động ${joinVietnamese(activities)} tại đây.`);
  }
  if (locations.length > 0) {
    sentences.push(`${name ? `${name} ` : 'Địa điểm này '}nằm tại ${joinVietnamese(locations)}.`);
  }

  return sentences.join(' ');
}
