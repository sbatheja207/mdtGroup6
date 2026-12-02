import { deep } from './knowledge/deep';
import { topics } from './knowledge/topics';
import { legacy } from './knowledge/legacy';
const references: Record<string, string> = {
  preventiveCare: 'https://www.healthcare.gov/coverage/preventive-care-benefits/',
  patientRights: 'https://www.cms.gov/medical-bill-rights',
  billing: 'https://www.cms.gov/medical-bill-rights',
  claims: 'https://www.healthcare.gov/appeal-insurance-company-decision/',
  governmentInsurance: 'https://www.healthcare.gov/',
  financialAssistance: 'https://www.cms.gov/medical-bill-rights',
};
export const entries = Object.entries(topics).flatMap(([category, rows]) =>
  rows.map((row, i) => {
    const [title, text] = row.split('|');
    return {
      id: `${category}-${i + 1}`,
      category,
      title,
      text,
      sourceUrl: references[category] ?? 'https://www.healthcare.gov/glossary/',
      reviewStatus: 'pending editorial verification' as const,
    };
  }),
);
export const knowledge = [
  ...deep.map(e => ({label: `General guidance: ${e.title}`, text: `${e.facts} Example (hypothetical): ${e.example}`, id:e.id, related:e.related, aliases:e.aliases, sourceUrl:e.sourceUrl})),
  ...entries.map((e) => ({ label: `General guidance: ${e.title}`, text: e.text, sourceUrl: e.sourceUrl })),
  ...legacy.map((e) => ({ ...e, text: e.text.split('\nReference:')[0], sourceUrl: e.text.split('\nReference:')[1]?.trim() })),
];
