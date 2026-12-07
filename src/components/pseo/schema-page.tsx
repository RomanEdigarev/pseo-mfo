type FaqItem = { question: string; answer: string };

export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}

export function SchemaPage({ title, description, faq, locale = 'ru' }: {
  title: string;
  description: string;
  faq?: readonly FaqItem[];
  locale?: string;
}) {
  const data = {
    '@context': 'https://schema.org',
    '@type': faq?.length ? 'FAQPage' : 'WebPage',
    name: title,
    description,
    inLanguage: locale,
    ...(faq?.length && {
      mainEntity: faq.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    }),
  };
  return <JsonLd data={data} />;
}
