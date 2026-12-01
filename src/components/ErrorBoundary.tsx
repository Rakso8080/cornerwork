import { Component, type ErrorInfo, type ReactNode } from 'react';
import { detectLang, dirFor, setLang, t } from '../lib/i18n.ts';
import { buildStamp } from '../lib/version.ts';
import type { Lang } from '../types.ts';

/**
 * The store that normally applies the language sits inside this boundary, so a
 * crash upstream of it would leave the error screen in the default language.
 * Read the saved choice straight from storage instead.
 */
function savedLanguage(): Lang {
  try {
    const raw = localStorage.getItem('cornerwork.state.v1');
    const language = raw ? (JSON.parse(raw) as { settings?: { language?: Lang } }).settings?.language : undefined;
    if (language === 'fa' || language === 'nb' || language === 'en') return language;
  } catch {
    /* a broken save: fall back to the device language */
  }
  return detectLang();
}

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  copied: boolean;
}

/**
 * A crash in one screen must not leave a blank page. Nothing is deleted here:
 * the saved training data is in localStorage and stays put, so the two useful
 * actions are "reload" and "copy what happened" for a bug report.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, copied: false };

  constructor(props: Props) {
    super(props);
    this.syncLanguage();
  }

  private syncLanguage() {
    const language = savedLanguage();
    setLang(language);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language === 'nb' ? 'nb-NO' : language === 'fa' ? 'fa-IR' : 'en';
      document.documentElement.dir = dirFor(language);
    }
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error, copied: false };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep it in the console for anyone with devtools open; no analytics.
    console.error('[cornerwork] screen crashed', error, info.componentStack);
    this.syncLanguage();
  }

  private diagnostics() {
    const error = this.state.error;
    return [
      `CORNERWORK ${buildStamp}`,
      `when: ${new Date().toISOString()}`,
      `where: ${typeof window === 'undefined' ? '' : window.location.href}`,
      `agent: ${typeof navigator === 'undefined' ? '' : navigator.userAgent}`,
      `error: ${error?.name ?? 'Error'}: ${error?.message ?? 'unknown'}`,
      error?.stack ?? '',
    ].join('\n');
  }

  private copy = async () => {
    const text = this.diagnostics();
    try {
      await navigator.clipboard.writeText(text);
      this.setState({ copied: true });
    } catch {
      // Clipboard blocked (http, or a permission prompt): leave the details
      // visible so they can be selected by hand.
      this.setState({ copied: false });
    }
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="screen">
        <header className="page-head">
          <span className="eyebrow">CORNERWORK</span>
          <h1 className="display">{t('Something broke on this screen.')}</h1>
          <p className="muted small">{t('Your training data is saved in this browser. Reload to pick up where you left off.')}</p>
        </header>

        <div className="card stack">
          <button type="button" className="btn btn-primary btn-block" onClick={() => window.location.reload()}>
            {t('Reload the app')}
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => void this.copy()}>
            {this.state.copied ? t('Copied') : t('Copy error details')}
          </button>
          <details>
            <summary>{t('What happened')}</summary>
            <pre className="tiny details-pre">{this.diagnostics()}</pre>
          </details>
        </div>
      </div>
    );
  }
}
