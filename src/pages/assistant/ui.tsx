import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';
import type { Issue } from '../../studio/types';

export const C = {
  ink: '#0B1220',
  soft: 'rgba(11,18,32,0.62)',
  faint: 'rgba(11,18,32,0.42)',
  blue: '#2F6FE0',
  deep: '#071E4D',
  line: 'rgba(11,18,32,0.08)',
  surface: '#F5F8FC',
  ok: '#0E9F6E',
  warn: '#B7791F',
  bad: '#D14343',
};

const fieldBase =
  'w-full rounded-xl border border-[rgba(11,18,32,0.14)] bg-white px-3.5 py-2.5 text-[0.95rem] text-[#0B1220] ' +
  'placeholder:text-[rgba(11,18,32,0.38)] outline-none transition focus:border-[#2F6FE0] focus:ring-4 focus:ring-[rgba(47,111,224,0.14)] ' +
  'disabled:bg-[#F5F8FC] disabled:text-[rgba(11,18,32,0.45)]';

export const TextInput = (p: InputHTMLAttributes<HTMLInputElement>) => (
  <input {...p} className={`${fieldBase} ${p.className ?? ''}`} />
);
export const TextArea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={`${fieldBase} resize-y leading-relaxed ${p.className ?? ''}`} />
);
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={`${fieldBase} ${p.className ?? ''}`} />
);

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[0.82rem] font-semibold text-[#0B1220]">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[0.78rem] leading-snug text-[rgba(11,18,32,0.55)]">{hint}</span>}
    </label>
  );
}

export function Card({
  title, subtitle, icon, action, children, className = '',
}: { title?: string; subtitle?: ReactNode; icon?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-[rgba(11,18,32,0.08)] bg-white p-5 shadow-[0_1px_2px_rgba(11,18,32,0.04)] sm:p-6 ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {icon && <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[rgba(47,111,224,0.09)] text-[#2F6FE0]">{icon}</span>}
            <div>
              <h3 className="malvin-display text-[1.05rem] font-semibold text-[#0B1220]">{title}</h3>
              {subtitle && <p className="mt-0.5 text-[0.84rem] leading-snug text-[rgba(11,18,32,0.58)]">{subtitle}</p>}
            </div>
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-[#2F6FE0] text-white hover:bg-[#2459B8] disabled:bg-[rgba(47,111,224,0.4)]',
  secondary: 'border border-[rgba(11,18,32,0.14)] bg-white text-[#0B1220] hover:bg-[#F5F8FC] disabled:text-[rgba(11,18,32,0.4)]',
  ghost: 'text-[#2F6FE0] hover:bg-[rgba(47,111,224,0.08)] disabled:text-[rgba(11,18,32,0.35)]',
  danger: 'border border-[rgba(209,67,67,0.3)] bg-white text-[#D14343] hover:bg-[rgba(209,67,67,0.06)] disabled:opacity-50',
};

export function Button({
  variant = 'secondary', small, className = '', ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition disabled:cursor-not-allowed ${
        small ? 'px-3 py-1.5 text-[0.82rem]' : 'px-4 py-2.5 text-[0.9rem]'
      } ${variants[variant]} ${className}`}
    />
  );
}

export function Toggle({
  checked, onChange, label, disabled, description,
}: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; description?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <div className="text-[0.92rem] font-semibold text-[#0B1220]">{label}</div>
        {description && <div className="mt-0.5 text-[0.8rem] leading-snug text-[rgba(11,18,32,0.58)]">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-45 ${
          checked ? 'bg-[#2F6FE0]' : 'bg-[rgba(11,18,32,0.22)]'
        }`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </div>
  );
}

type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral';
const tones: Record<Tone, string> = {
  ok: 'bg-[rgba(14,159,110,0.1)] text-[#0A7A55]',
  warn: 'bg-[rgba(183,121,31,0.12)] text-[#8A5A12]',
  bad: 'bg-[rgba(209,67,67,0.1)] text-[#B03030]',
  info: 'bg-[rgba(47,111,224,0.1)] text-[#2459B8]',
  neutral: 'bg-[rgba(11,18,32,0.06)] text-[rgba(11,18,32,0.65)]',
};
export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[0.72rem] font-semibold ${tones[tone]}`}>{children}</span>
);

export function IssueList({ issues, empty }: { issues: Issue[]; empty?: string }) {
  if (issues.length === 0) {
    return empty ? (
      <p className="flex items-center gap-2 text-[0.88rem] text-[#0A7A55]"><CircleCheck size={16} /> {empty}</p>
    ) : null;
  }
  return (
    <ul className="space-y-2">
      {issues.map((i, k) => (
        <li key={k} className={`flex items-start gap-2.5 rounded-xl px-3 py-2 text-[0.85rem] ${i.level === 'error' ? 'bg-[rgba(209,67,67,0.07)] text-[#8F2A2A]' : 'bg-[rgba(183,121,31,0.09)] text-[#7A500F]'}`}>
          {i.level === 'error' ? <CircleX size={16} className="mt-0.5 shrink-0" /> : <TriangleAlert size={16} className="mt-0.5 shrink-0" />}
          <span><strong className="font-semibold">{i.where}:</strong> {i.message}</span>
        </li>
      ))}
    </ul>
  );
}

export const Pill = ({ children }: { children: ReactNode }) => (
  <span className="rounded-md bg-[rgba(11,18,32,0.06)] px-1.5 py-0.5 font-mono text-[0.74rem] text-[rgba(11,18,32,0.7)]">{children}</span>
);

export const formatBytes = (n: number): string =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`;
