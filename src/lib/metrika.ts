type Goal =
  | 'calc_bfl_complete'
  | 'calc_mfo_complete'
  | 'calc_mfo_scoring_complete'
  | 'offer_click'
  | 'doc_form_started'
  | 'doc_docx_downloaded'
  | 'doc_pdf_downloaded'
  | 'doc_text_copied'
  | 'prescoring_calculated'
  | 'prescoring_whatif_used'
  | 'prescoring_route_clicked'
  | 'prescoring_offer_clicked'
  | 'prescoring_whatif_green'
  | 'prescoring_dual_switch'
  | 'offer_sort_changed'
  | 'offer_compare_opened'
  | 'offer_feedback_submitted'
  | 'prescoring_teaser_clicked';

const counterOptions = {
  defer: true,
  clickmap: false,
  trackLinks: false,
  trackHash: false,
  webvisor: false,
  sendTitle: false,
  disableYtm: true,
} as const;

type MetrikaCall =
  | [id: number, method: 'init', options: typeof counterOptions]
  | [id: number, method: 'hit', url: string, options: { referer: string }]
  | [id: number, method: 'reachGoal', target: Goal];

type Metrika = ((...call: MetrikaCall) => void) & { a?: MetrikaCall[]; l?: number };

declare global {
  interface Window {
    ym?: Metrika;
  }
}

const initializedCounters = new Set<number>();

export function loadMetrika(counterId: number): Metrika {
  if (!window.ym) {
    // The tag drains this queue when it loads, including any goals reached before then.
    const queuedCalls: MetrikaCall[] = [];
    window.ym = Object.assign((...call: MetrikaCall) => { queuedCalls.push(call); }, {
      a: queuedCalls,
      l: Date.now(),
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://mc.yandex.ru/metrika/tag.js';
    document.head.append(script);
  }

  const ym = window.ym;
  if (!initializedCounters.has(counterId)) {
    ym(counterId, 'init', counterOptions);
    initializedCounters.add(counterId);
  }
  return ym;
}

export function metrikaPageUrl(pathname: string): string {
  const url = new URL(window.location.origin);
  url.pathname = pathname;
  const request = new URLSearchParams(window.location.search);
  for (const key of ['yclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
    const value = request.get(key);
    if (value) url.searchParams.set(key, value);
  }
  return url.href;
}

export function sendMetrikaGoal(counterId: number | null, goal: Goal): boolean {
  if (counterId === null || typeof window === 'undefined') return false;
  if (typeof window.ym !== 'function') {
    if (goal !== 'offer_click') return false;
    const deadline = Date.now() + 2500;
    const retry = () => {
      if (Date.now() > deadline) return;
      if (typeof window.ym === 'function') deliverGoal(counterId, goal);
      else if (Date.now() < deadline) window.setTimeout(retry, 100);
    };
    window.setTimeout(retry, 100);
    return true;
  }
  return deliverGoal(counterId, goal);
}

function deliverGoal(counterId: number, goal: Goal): boolean {
  try {
    window.ym?.(counterId, 'reachGoal', goal);
    return true;
  } catch {
    // Analytics failures must not prevent the result from being shown.
    return false;
  }
}
