type FaqItem = { question: string; answer: string };

export function SchemaPage({ title, description, faq }: {
  title: string;
  description: string;
  faq?: readonly FaqItem[];
}) {
  const data = {
    '@context': 'https://schema.org',
    '@type': faq?.length ? 'FAQPage' : 'WebPage',
    name: title,
    description,
    inLanguage: 'ru-RU',
    ...(faq?.length && {
      mainEntity: faq.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    }),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
