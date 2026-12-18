import { useEffect, useState } from 'react';
import { useT } from '../../i18n/useT';

const LICENSES = [
  ['Caveat', 'Caveat-5.3.0-OFL-1.1.txt'],
  ['DM Sans', 'DM-Sans-5.3.1-OFL-1.1.txt'],
  ['Inter', 'Inter-5.3.0-OFL-1.1.txt'],
  ['Sora', 'Sora-5.3.0-OFL-1.1.txt'],
  ['Source Serif 4', 'Source-Serif-4-5.3.1-OFL-1.1.txt'],
  ['JetBrains Mono', 'JetBrains-Mono-5.3.0-OFL-1.1.txt'],
  ['Lucide React', 'Lucide-React-0.468.0-ISC.txt'],
  ['Feather', 'Feather-4.29.2-MIT.txt'],
  ['MathJax', 'MathJax-Apache-2.0.txt'],
] as const;

export function ThirdPartyLicenses() {
  const t = useT();
  const [file, setFile] = useState('');
  const [result, setResult] = useState<{ file: string; text: string | null }>();

  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    void fetch(import.meta.env.BASE_URL + 'licenses/' + file, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('License unavailable');
        const text = await response.text();
        if (!controller.signal.aborted) setResult({ file, text });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ file, text: null });
      });
    return () => controller.abort();
  }, [file]);

  return (
    <details className="third-party-licenses">
      <summary>{t('help.licenses')}</summary>
      <select
        aria-label={t('help.chooseLicense')}
        value={file}
        onChange={(e) => setFile(e.target.value)}
      >
        <option value="">{t('help.chooseLicense')}</option>
        {LICENSES.map(([name, path]) => (
          <option key={path} value={path}>
            {name}
          </option>
        ))}
      </select>
      {file &&
        (result?.file !== file ? (
          <p role="status">{t('help.loadingLicense')}</p>
        ) : result.text === null ? (
          <p role="status">{t('help.licenseUnavailable')}</p>
        ) : (
          <pre tabIndex={0} aria-label={t('help.licenseText')}>
            {result.text}
          </pre>
        ))}
    </details>
  );
}
