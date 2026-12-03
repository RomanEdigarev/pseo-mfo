import { LockKeyhole } from 'lucide-react';

export function ScoringPrivacyNote({ className }: { className?: string }) {
  return (
    <p className={`flex items-start gap-2 text-sm font-medium text-teal-900 ${className ?? ''}`}>
      <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      Ответы остаются в браузере. Имя и телефон не нужны.
    </p>
  );
}
